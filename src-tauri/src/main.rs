#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Serialize;
use serde_json::{json, Value};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::net::UdpSocket;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, State};
#[cfg(desktop)]
use tauri_plugin_updater::UpdaterExt;

const OFFICIAL_LUA_SCRIPT: &str = include_str!("../resources/rls_telemetry_sender.lua");
const MAX_PATH_INPUT_LEN: usize = 512;
const MAX_URL_LEN: usize = 2048;
static TMP_FILE_COUNTER: AtomicU64 = AtomicU64::new(0);

struct UdpState {
    listening_4444: AtomicBool,
    listening_4446: AtomicBool,
    outgauge_packets: AtomicU64,
    extended_packets: AtomicU64,
    last_outgauge_ms: AtomicU64,
    last_extended_ms: AtomicU64,
    error_4444: Mutex<Option<String>>,
    error_4446: Mutex<Option<String>>,
}

impl Default for UdpState {
    fn default() -> Self {
        Self {
            listening_4444: AtomicBool::new(false),
            listening_4446: AtomicBool::new(false),
            outgauge_packets: AtomicU64::new(0),
            extended_packets: AtomicU64::new(0),
            last_outgauge_ms: AtomicU64::new(0),
            last_extended_ms: AtomicU64::new(0),
            error_4444: Mutex::new(None),
            error_4446: Mutex::new(None),
        }
    }
}

#[derive(Serialize)]
struct UdpStatusDto {
    #[serde(rename = "listening4444")]
    listening_4444: bool,
    #[serde(rename = "listening4446")]
    listening_4446: bool,
    #[serde(rename = "outgaugePackets")]
    outgauge_packets: u64,
    #[serde(rename = "extendedPackets")]
    extended_packets: u64,
    #[serde(rename = "lastOutgaugeMs")]
    last_outgauge_ms: u64,
    #[serde(rename = "lastExtendedMs")]
    last_extended_ms: u64,
    #[serde(rename = "error4444")]
    error_4444: Option<String>,
    #[serde(rename = "error4446")]
    error_4446: Option<String>,
}

#[derive(Serialize)]
struct InstallLuaResult {
    ok: bool,
    #[serde(rename = "installedPaths")]
    installed_paths: Vec<String>,
    message: String,
}

#[derive(Serialize)]
struct PickFolderResult {
    cancelled: bool,
    path: Option<String>,
    error: Option<String>,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn read_u32_le(buf: &[u8], off: usize) -> u32 {
    u32::from_le_bytes([buf[off], buf[off + 1], buf[off + 2], buf[off + 3]])
}

fn read_f32_le(buf: &[u8], off: usize) -> f32 {
    f32::from_le_bytes([buf[off], buf[off + 1], buf[off + 2], buf[off + 3]])
}

fn sanitize_f64(v: f32) -> f64 {
    if v.is_finite() {
        v as f64
    } else {
        0.0
    }
}

fn parse_outgauge_packet(buf: &[u8]) -> Option<Value> {
    if buf.len() < 60 {
        return None;
    }

    let raw_gear = buf[10]; // 0=R, 1=N, 2=1st, 3=2nd, ...
    let gear_index: i32 = match raw_gear {
        0 => -1,
        1 => 0,
        g => (g as i32) - 1,
    };
    let gear_label = match gear_index {
        g if g < 0 => "R".to_string(),
        0 => "N".to_string(),
        g => g.to_string(),
    };

    let speed_ms = sanitize_f64(read_f32_le(buf, 12));
    let rpm = sanitize_f64(read_f32_le(buf, 16));
    let turbo_bar = sanitize_f64(read_f32_le(buf, 20));
    let eng_temp = sanitize_f64(read_f32_le(buf, 24));
    let fuel = sanitize_f64(read_f32_le(buf, 28)).clamp(0.0, 1.0);
    let oil_pressure = sanitize_f64(read_f32_le(buf, 32));
    let oil_temp = sanitize_f64(read_f32_le(buf, 36));
    let _dash_lights = read_u32_le(buf, 40);
    let _show_lights = read_u32_le(buf, 44);
    let throttle = sanitize_f64(read_f32_le(buf, 48)).clamp(0.0, 1.0);
    let brake = sanitize_f64(read_f32_le(buf, 52)).clamp(0.0, 1.0);
    let clutch = sanitize_f64(read_f32_le(buf, 56)).clamp(0.0, 1.0);

    Some(json!({
        "source": "outgauge",
        "engineRunning": rpm > 300.0,
        "rpm": (rpm).round(),
        "speedKmh": ((speed_ms * 3.6) * 10.0).round() / 10.0,
        "gear": gear_index,
        "gearLabel": gear_label,
        "boostBar": (turbo_bar * 100.0).round() / 100.0,
        "engineTempC": (eng_temp * 10.0).round() / 10.0,
        "oilTempC": (oil_temp * 10.0).round() / 10.0,
        "oilPressureBar": if oil_pressure > 0.001 {
            json!((oil_pressure * 100.0).round() / 100.0)
        } else {
            Value::Null
        },
        "fuelPct": (fuel * 1000.0).round() / 10.0,
        "throttle": (throttle * 1000.0).round() / 1000.0,
        "brake": (brake * 1000.0).round() / 1000.0,
        "clutch": (clutch * 1000.0).round() / 1000.0,
        "timestamp": now_ms(),
    }))
}

fn spawn_udp_listeners(app: AppHandle, state: Arc<UdpState>) {
    // 1. OutGauge UDP listener on port 4444
    {
        let app_clone = app.clone();
        let state_clone = state.clone();
        thread::spawn(move || {
            let socket = match UdpSocket::bind("127.0.0.1:4444") {
                Ok(s) => {
                    state_clone.listening_4444.store(true, Ordering::Relaxed);
                    s
                }
                Err(e) => {
                    if let Ok(mut err_slot) = state_clone.error_4444.lock() {
                        *err_slot = Some(format!("Port 4444 bind failed: {}", e));
                    }
                    return;
                }
            };

            let mut buf = [0u8; 512];
            loop {
                if let Ok((len, _addr)) = socket.recv_from(&mut buf) {
                    if let Some(payload) = parse_outgauge_packet(&buf[..len]) {
                        state_clone.outgauge_packets.fetch_add(1, Ordering::Relaxed);
                        state_clone.last_outgauge_ms.store(now_ms(), Ordering::Relaxed);
                        let _ = app_clone.emit("beamng-telemetry", payload);
                    }
                }
            }
        });
    }

    // 2. Extended BeamNG Lua JSON UDP listener on port 4446
    {
        let app_clone = app;
        let state_clone = state;
        thread::spawn(move || {
            let socket = match UdpSocket::bind("127.0.0.1:4446") {
                Ok(s) => {
                    state_clone.listening_4446.store(true, Ordering::Relaxed);
                    s
                }
                Err(e) => {
                    if let Ok(mut err_slot) = state_clone.error_4446.lock() {
                        *err_slot = Some(format!("Port 4446 bind failed: {}", e));
                    }
                    return;
                }
            };

            let mut buf = [0u8; 16384];
            loop {
                if let Ok((len, _addr)) = socket.recv_from(&mut buf) {
                    if let Ok(text) = std::str::from_utf8(&buf[..len]) {
                        if let Ok(mut val) = serde_json::from_str::<Value>(text) {
                            if let Some(obj) = val.as_object_mut() {
                                obj.insert("source".to_string(), Value::String("extended".to_string()));
                                obj.insert("timestamp".to_string(), Value::from(now_ms()));
                            }
                            state_clone.extended_packets.fetch_add(1, Ordering::Relaxed);
                            state_clone.last_extended_ms.store(now_ms(), Ordering::Relaxed);
                            let _ = app_clone.emit("beamng-telemetry", val);
                        }
                    }
                }
            }
        });
    }
}

fn strip_verbatim_prefix(path: &Path) -> String {
    let raw = path.to_string_lossy();
    raw.strip_prefix(r"\\?\").unwrap_or(&raw).to_string()
}

fn sanitize_error_msg(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len().min(240));
    let mut prev_space = false;
    for c in raw.chars() {
        if c.is_control() || c.is_whitespace() {
            if !prev_space && !out.is_empty() {
                out.push(' ');
                prev_space = true;
            }
        } else {
            out.push(c);
            prev_space = false;
        }
        if out.chars().count() >= 240 {
            break;
        }
    }
    out.trim().to_string()
}

#[cfg(target_os = "windows")]
fn resolve_windows_system_exe(rel_under_windir: &str, fallback: &str) -> PathBuf {
    if let Some(windir) = std::env::var_os("WINDIR").or_else(|| std::env::var_os("SystemRoot")) {
        let candidate = PathBuf::from(windir).join(rel_under_windir);
        if candidate.is_file() {
            return candidate;
        }
    }
    PathBuf::from(fallback)
}

#[cfg(target_os = "windows")]
fn is_same_or_descendant_ci(candidate_lower: &str, root_lower: &str) -> bool {
    let root_trimmed = root_lower.trim_end_matches(['\\', '/']);
    if root_trimmed.is_empty() {
        return false;
    }
    if candidate_lower == root_trimmed {
        return true;
    }
    if let Some(rest) = candidate_lower.strip_prefix(root_trimmed) {
        return rest.starts_with('\\') || rest.starts_with('/');
    }
    false
}

fn is_blocked_system_dir(path: &Path) -> bool {
    #[cfg(target_os = "windows")]
    {
        let normalized = strip_verbatim_prefix(path).to_ascii_lowercase();
        let trimmed = normalized.trim_end_matches(['\\', '/']);
        let bytes = trimmed.as_bytes();
        // Block bare drive roots like "C:\" or "D:"
        if bytes.len() == 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
            return true;
        }
        for var in [
            "WINDIR",
            "SystemRoot",
            "ProgramFiles",
            "ProgramFiles(x86)",
            "ProgramData",
        ] {
            if let Ok(val) = std::env::var(var) {
                let root = val.trim().to_ascii_lowercase();
                if !root.is_empty() && is_same_or_descendant_ci(&normalized, &root) {
                    return true;
                }
            }
        }
        false
    }
    #[cfg(not(target_os = "windows"))]
    {
        if path == Path::new("/") {
            return true;
        }
        for blocked in ["/etc", "/usr", "/bin", "/sbin", "/System"] {
            if path == Path::new(blocked) || path.starts_with(blocked) {
                return true;
            }
        }
        false
    }
}

fn validate_existing_dir_path(raw: &str) -> Result<PathBuf, &'static str> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("empty_path");
    }
    if trimmed.len() > MAX_PATH_INPUT_LEN {
        return Err("path_too_long");
    }
    if trimmed.chars().any(|c| c.is_control()) {
        return Err("invalid_chars");
    }

    let candidate = Path::new(trimmed);
    if !candidate.is_absolute() {
        return Err("relative_path");
    }
    if candidate
        .components()
        .any(|c| matches!(c, Component::ParentDir))
    {
        return Err("parent_traversal");
    }

    let canonical = fs::canonicalize(candidate).map_err(|_| "not_found")?;
    if !canonical.is_dir() {
        return Err("not_a_directory");
    }
    if is_blocked_system_dir(&canonical) {
        return Err("blocked_system_dir");
    }
    Ok(canonical)
}

fn ensure_no_symlink_components_within(base: &Path, target: &Path) -> Result<(), &'static str> {
    if !target.starts_with(base) {
        return Err("outside_base_dir");
    }
    let rel = target.strip_prefix(base).map_err(|_| "outside_base_dir")?;
    let mut cur = base.to_path_buf();
    for comp in rel.components() {
        cur.push(comp);
        if let Ok(meta) = fs::symlink_metadata(&cur) {
            if meta.file_type().is_symlink() {
                return Err("symlink_detected");
            }
        }
    }
    Ok(())
}

fn atomic_write_file(target_file: &Path, contents: &[u8]) -> Result<(), String> {
    if let Ok(meta) = fs::symlink_metadata(target_file) {
        if meta.file_type().is_symlink() {
            return Err("Refusing to write through symbolic link.".to_string());
        }
        if !meta.file_type().is_file() {
            return Err("Target path is not a regular file.".to_string());
        }
    }

    let fname = target_file
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| "Invalid target file name.".to_string())?;
    let seq = TMP_FILE_COUNTER.fetch_add(1, Ordering::Relaxed);
    let tmp_path = target_file.with_file_name(format!("{}.tmp.{}.{}", fname, std::process::id(), seq));

    if let Ok(meta) = fs::symlink_metadata(&tmp_path) {
        if meta.file_type().is_symlink() || !meta.file_type().is_file() {
            return Err("Unsafe temporary file path.".to_string());
        }
        let _ = fs::remove_file(&tmp_path);
    }

    let write_res = (|| -> std::io::Result<()> {
        let mut f = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp_path)?;
        f.write_all(contents)?;
        f.sync_all()?;
        Ok(())
    })();

    if let Err(e) = write_res {
        let _ = fs::remove_file(&tmp_path);
        return Err(sanitize_error_msg(&e.to_string()));
    }

    if let Err(e) = fs::rename(&tmp_path, target_file) {
        let _ = fs::remove_file(&tmp_path);
        return Err(sanitize_error_msg(&e.to_string()));
    }
    Ok(())
}

fn collect_beamng_roots(base: &Path, results: &mut Vec<PathBuf>) {
    if !base.exists() {
        return;
    }
    // BeamNG.drive 0.37+ uses a single persistent `current` folder inside the user directory.
    let current = base.join("current");
    if current.is_dir() {
        if !results.contains(&current) {
            results.push(current);
        }
        return;
    }
    let latest = base.join("latest");
    if latest.is_dir() {
        if !results.contains(&latest) {
            results.push(latest);
        }
        return;
    }
    if let Ok(entries) = fs::read_dir(base) {
        let mut versioned: Vec<PathBuf> = entries
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| {
                p.is_dir()
                    && p.file_name()
                        .and_then(|n| n.to_str())
                        .map(|s| s.starts_with("0.") && s.chars().any(|c| c.is_ascii_digit()))
                        .unwrap_or(false)
            })
            .collect();
        versioned.sort();
        if let Some(newest) = versioned.pop() {
            if !results.contains(&newest) {
                results.push(newest);
            }
            return;
        }
    }
    if base.join("lua").is_dir() || base.join("settings").is_dir() || base.join("mods").is_dir() {
        let direct = base.to_path_buf();
        if !results.contains(&direct) {
            results.push(direct);
        }
    }
}

fn read_startup_ini_user_path(base: &Path) -> Option<PathBuf> {
    let ini = base.join("startup.ini");
    let content = fs::read_to_string(ini).ok()?;
    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with(';') || trimmed.starts_with('#') {
            continue;
        }
        if let Some((k, v)) = trimmed.split_once('=') {
            if k.trim().eq_ignore_ascii_case("userpath") {
                let raw = v.trim().trim_matches('"').trim_matches('\'').trim();
                if !raw.is_empty() {
                    return validate_existing_dir_path(raw).ok();
                }
            }
        }
    }
    None
}

fn find_beamng_user_dirs() -> Vec<PathBuf> {
    let mut results = Vec::new();
    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        if !local_app_data.is_empty() {
            let local_base = Path::new(&local_app_data);
            for candidate in [
                local_base.join("BeamNG.drive"),
                local_base.join("BeamNG").join("BeamNG.drive"),
            ] {
                if let Some(custom_root) = read_startup_ini_user_path(&candidate) {
                    collect_beamng_roots(&custom_root, &mut results);
                }
                collect_beamng_roots(&candidate, &mut results);
            }
        }
    }
    if let Ok(user_profile) = std::env::var("USERPROFILE") {
        if !user_profile.is_empty() {
            let docs_beamng = Path::new(&user_profile).join("Documents").join("BeamNG.drive");
            if let Some(custom_root) = read_startup_ini_user_path(&docs_beamng) {
                collect_beamng_roots(&custom_root, &mut results);
            }
            collect_beamng_roots(&docs_beamng, &mut results);
        }
    }
    results
}

fn path_last_lower(path: &Path) -> Option<String> {
    path.file_name()
        .and_then(|n| n.to_str())
        .map(|s| s.to_ascii_lowercase())
}

fn unpacked_mod_lua_dir(root: &Path) -> PathBuf {
    root.join("mods")
        .join("unpacked")
        .join("rls_telemetry")
        .join("lua")
        .join("vehicle")
        .join("extensions")
        .join("auto")
}

fn resolve_custom_lua_target_dirs(chosen: &Path) -> Vec<(PathBuf, Option<PathBuf>)> {
    let name = path_last_lower(chosen);
    let parent_name = chosen.parent().and_then(path_last_lower);

    if name.as_deref() == Some("auto") && parent_name.as_deref() == Some("extensions") {
        return vec![(chosen.to_path_buf(), None)];
    }
    if name.as_deref() == Some("extensions") && parent_name.as_deref() == Some("vehicle") {
        return vec![(chosen.join("auto"), None)];
    }
    if name.as_deref() == Some("vehicle") && parent_name.as_deref() == Some("lua") {
        return vec![(chosen.join("extensions").join("auto"), None)];
    }
    if name.as_deref() == Some("lua") {
        return vec![(chosen.join("vehicle").join("extensions").join("auto"), None)];
    }

    let mut roots = Vec::new();
    collect_beamng_roots(chosen, &mut roots);
    if roots.is_empty() {
        vec![(unpacked_mod_lua_dir(chosen), Some(chosen.to_path_buf()))]
    } else {
        roots
            .into_iter()
            .map(|r| (unpacked_mod_lua_dir(&r), Some(r)))
            .collect()
    }
}

#[tauri::command]
fn get_udp_status(state: State<'_, Arc<UdpState>>) -> UdpStatusDto {
    UdpStatusDto {
        listening_4444: state.listening_4444.load(Ordering::Relaxed),
        listening_4446: state.listening_4446.load(Ordering::Relaxed),
        outgauge_packets: state.outgauge_packets.load(Ordering::Relaxed),
        extended_packets: state.extended_packets.load(Ordering::Relaxed),
        last_outgauge_ms: state.last_outgauge_ms.load(Ordering::Relaxed),
        last_extended_ms: state.last_extended_ms.load(Ordering::Relaxed),
        error_4444: state.error_4444.lock().ok().and_then(|g| g.clone()),
        error_4446: state.error_4446.lock().ok().and_then(|g| g.clone()),
    }
}

#[cfg(target_os = "windows")]
fn pick_folder_dialog_blocking(initial_path: Option<String>, en: bool) -> PickFolderResult {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let title = if en {
        "Choose your BeamNG user folder (e.g. F:\\BeamNG.drive) or lua\\vehicle\\extensions\\auto folder"
    } else {
        "Pilih folder user BeamNG (misal F:\\BeamNG.drive) atau langsung folder lua\\vehicle\\extensions\\auto"
    };
    let script = r#"
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms | Out-Null
Add-Type -AssemblyName System.Drawing | Out-Null
[System.Windows.Forms.Application]::EnableVisualStyles()

$owner = New-Object System.Windows.Forms.Form
$owner.TopMost = $true
$owner.StartPosition = 'Manual'
$owner.Location = New-Object System.Drawing.Point(-32000, -32000)
$owner.Size = New-Object System.Drawing.Size(1, 1)
$owner.ShowInTaskbar = $false

$dlg = New-Object System.Windows.Forms.FolderBrowserDialog
$dlg.Description = $env:RLS_PICK_TITLE
$dlg.ShowNewFolderButton = $true
$dlg.RootFolder = [System.Environment+SpecialFolder]::MyComputer
if ($env:RLS_PICK_INIT -and (Test-Path -LiteralPath $env:RLS_PICK_INIT)) {
  $dlg.SelectedPath = $env:RLS_PICK_INIT
}
$result = $dlg.ShowDialog($owner)
$owner.Dispose()
if ($result -eq [System.Windows.Forms.DialogResult]::OK -and $dlg.SelectedPath) {
  Write-Output "OK:$($dlg.SelectedPath)"
} else {
  Write-Output "CANCEL"
}
"#;
    let ps_exe = resolve_windows_system_exe(
        r"System32\WindowsPowerShell\v1.0\powershell.exe",
        "powershell",
    );
    let mut cmd = std::process::Command::new(ps_exe);
    cmd.args(["-NoProfile", "-STA", "-Command", script])
        .env("RLS_PICK_TITLE", title)
        .creation_flags(CREATE_NO_WINDOW);
    if let Some(valid_init) = initial_path
        .as_deref()
        .and_then(|s| validate_existing_dir_path(s).ok())
    {
        cmd.env("RLS_PICK_INIT", strip_verbatim_prefix(&valid_init));
    } else {
        cmd.env_remove("RLS_PICK_INIT");
    }

    match cmd.output() {
        Ok(output) => {
            let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if let Some(picked) = stdout.strip_prefix("OK:") {
                let p = picked.trim().to_string();
                if p.is_empty() {
                    PickFolderResult {
                        cancelled: true,
                        path: None,
                        error: None,
                    }
                } else {
                    PickFolderResult {
                        cancelled: false,
                        path: Some(p),
                        error: None,
                    }
                }
            } else if stdout == "CANCEL" || output.status.success() {
                PickFolderResult {
                    cancelled: true,
                    path: None,
                    error: None,
                }
            } else {
                let stderr = sanitize_error_msg(&String::from_utf8_lossy(&output.stderr));
                PickFolderResult {
                    cancelled: true,
                    path: None,
                    error: Some(if stderr.is_empty() {
                        if en {
                            "Failed to open folder picker.".to_string()
                        } else {
                            "Gagal membuka pemilih folder.".to_string()
                        }
                    } else {
                        stderr
                    }),
                }
            }
        }
        Err(e) => PickFolderResult {
            cancelled: true,
            path: None,
            error: Some(sanitize_error_msg(&e.to_string())),
        },
    }
}

#[cfg(not(target_os = "windows"))]
fn pick_folder_dialog_blocking(_initial_path: Option<String>, en: bool) -> PickFolderResult {
    PickFolderResult {
        cancelled: true,
        path: None,
        error: Some(if en {
            "Folder picker is only available on Windows.".to_string()
        } else {
            "Pemilih folder hanya tersedia di Windows.".to_string()
        }),
    }
}

#[tauri::command]
async fn pick_beamng_lua_folder(
    initial_path: Option<String>,
    lang: Option<String>,
) -> PickFolderResult {
    let en = lang.as_deref() == Some("en");
    tauri::async_runtime::spawn_blocking(move || pick_folder_dialog_blocking(initial_path, en))
        .await
        .unwrap_or_else(|e| PickFolderResult {
            cancelled: true,
            path: None,
            error: Some(sanitize_error_msg(&e.to_string())),
        })
}

fn format_invalid_dir_error(reason: &str, en: bool) -> String {
    match (reason, en) {
        ("blocked_system_dir", true) => {
            "System or root folders are not allowed. Please select your BeamNG user folder.".to_string()
        }
        ("blocked_system_dir", false) => {
            "Folder sistem atau root drive tidak diizinkan. Pilih folder user BeamNG kamu.".to_string()
        }
        ("parent_traversal" | "invalid_chars" | "relative_path" | "path_too_long", true) => {
            "Selected folder path is invalid. Click Choose Folder & Install Lua to pick it again.".to_string()
        }
        ("parent_traversal" | "invalid_chars" | "relative_path" | "path_too_long", false) => {
            "Path folder pilihan tidak valid. Klik Pilih Folder & Pasang Lua untuk memilih ulang.".to_string()
        }
        ("not_a_directory", true) => {
            "Selected path must be a folder, not a file.".to_string()
        }
        ("not_a_directory", false) => {
            "Path pilihan harus berupa folder, bukan file.".to_string()
        }
        (_, true) => {
            "Selected folder was not found. Click Choose Folder & Install Lua to pick it again.".to_string()
        }
        (_, false) => {
            "Folder pilihan tidak ditemukan. Klik Pilih Folder & Pasang Lua untuk memilih ulang.".to_string()
        }
    }
}

#[tauri::command]
fn install_beamng_lua(custom_path: Option<String>, lang: Option<String>) -> InstallLuaResult {
    let en = lang.as_deref() == Some("en");
    let custom_trimmed = custom_path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());

    let target_entries: Vec<(PathBuf, Option<PathBuf>, PathBuf)> = if let Some(raw_custom) = custom_trimmed {
        let canonical_chosen = match validate_existing_dir_path(raw_custom) {
            Ok(p) => p,
            Err(reason) => {
                return InstallLuaResult {
                    ok: false,
                    installed_paths: vec![],
                    message: format_invalid_dir_error(reason, en),
                };
            }
        };
        resolve_custom_lua_target_dirs(&canonical_chosen)
            .into_iter()
            .map(|(dir, root_opt)| (dir, root_opt, canonical_chosen.clone()))
            .collect()
    } else {
        let dirs = find_beamng_user_dirs();
        if dirs.is_empty() {
            return InstallLuaResult {
                ok: false,
                installed_paths: vec![],
                message: if en {
                    "Default BeamNG folder was not found (or you moved it to another drive like F:\\). Click Choose Folder & Install Lua to select your folder.".to_string()
                } else {
                    "Folder BeamNG default tidak ditemukan (atau dipindahkan ke drive lain seperti F:\\). Klik Pilih Folder & Pasang Lua untuk memilih foldernya.".to_string()
                },
            };
        }
        dirs.into_iter()
            .filter_map(|dir| {
                let canonical = fs::canonicalize(&dir).ok()?;
                if !canonical.is_dir() || is_blocked_system_dir(&canonical) {
                    return None;
                }
                Some((unpacked_mod_lua_dir(&canonical), Some(canonical.clone()), canonical))
            })
            .collect()
    };

    let mut installed = Vec::new();
    let mut last_err = String::new();
    for (target_dir, root_opt, base_dir) in target_entries {
        if let Err(reason) = ensure_no_symlink_components_within(&base_dir, &target_dir) {
            last_err = reason.to_string();
            continue;
        }
        if let Err(e) = fs::create_dir_all(&target_dir) {
            last_err = sanitize_error_msg(&e.to_string());
            continue;
        }
        let target_file = target_dir.join("rls_telemetry_sender.lua");
        if let Err(reason) = ensure_no_symlink_components_within(&base_dir, &target_file) {
            last_err = reason.to_string();
            continue;
        }
        match atomic_write_file(&target_file, OFFICIAL_LUA_SCRIPT.as_bytes()) {
            Ok(()) => {
                if let Some(root) = root_opt {
                    let mod_root = root.join("mods").join("unpacked").join("rls_telemetry");
                    let info_path = mod_root.join("info.json");
                    if ensure_no_symlink_components_within(&base_dir, &info_path).is_ok() {
                        let info_json = json!({
                            "name": "RLS Telemetry Sender",
                            "author": "BeamNG RLS Mechanic Companion",
                            "description": "Streams live 4-wheel suspension, slip, AFR, and G-force telemetry over local UDP 127.0.0.1:4446.",
                            "version": env!("CARGO_PKG_VERSION")
                        });
                        if let Ok(serialized) = serde_json::to_string_pretty(&info_json) {
                            if let Err(e) = atomic_write_file(&info_path, serialized.as_bytes()) {
                                last_err = e;
                            }
                        }
                    }
                    // Clean up legacy loose file to prevent double-loading (never follow symlinks).
                    let legacy_loose = root
                        .join("lua")
                        .join("vehicle")
                        .join("extensions")
                        .join("auto")
                        .join("rls_telemetry_sender.lua");
                    if ensure_no_symlink_components_within(&base_dir, &legacy_loose).is_ok() {
                        if let Ok(meta) = fs::symlink_metadata(&legacy_loose) {
                            if meta.file_type().is_file() {
                                let _ = fs::remove_file(legacy_loose);
                            }
                        }
                    }
                }
                installed.push(strip_verbatim_prefix(&target_file));
            }
            Err(e) => last_err = e,
        }
    }

    if installed.is_empty() {
        InstallLuaResult {
            ok: false,
            installed_paths: vec![],
            message: if en {
                format!("Failed to write Lua extension file: {}", last_err)
            } else {
                format!("Gagal menulis file ekstensi Lua: {}", last_err)
            },
        }
    } else {
        InstallLuaResult {
            ok: true,
            installed_paths: installed.clone(),
            message: if en {
                format!(
                    "Installed unpacked mod to {} BeamNG folder(s). Press Ctrl+R / Ctrl+L in BeamNG (or add -nosandbox in Steam Launch Options if UDP 4446 stays 0).",
                    installed.len()
                )
            } else {
                format!(
                    "Terpasang sebagai mod unpacked ke {} folder BeamNG. Tekan Ctrl+R / Ctrl+L di BeamNG (atau tambahkan -nosandbox di Launch Options Steam kalau UDP 4446 tetap 0).",
                    installed.len()
                )
            },
        }
    }
}

#[tauri::command]
fn open_beamng_lua_folder(custom_path: Option<String>) -> bool {
    let custom_trimmed = custom_path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());

    let first_entry: Option<(PathBuf, PathBuf)> = if let Some(raw_custom) = custom_trimmed {
        let canonical_chosen = match validate_existing_dir_path(raw_custom) {
            Ok(p) => p,
            Err(_) => return false,
        };
        resolve_custom_lua_target_dirs(&canonical_chosen)
            .into_iter()
            .next()
            .map(|(dir, _)| (dir, canonical_chosen))
    } else {
        find_beamng_user_dirs().into_iter().find_map(|first| {
            let canonical = fs::canonicalize(&first).ok()?;
            if !canonical.is_dir() || is_blocked_system_dir(&canonical) {
                return None;
            }
            Some((unpacked_mod_lua_dir(&canonical), canonical))
        })
    };

    if let Some((target, base_dir)) = first_entry {
        if ensure_no_symlink_components_within(&base_dir, &target).is_err() {
            return false;
        }
        if fs::create_dir_all(&target).is_err() {
            return false;
        }
        let display_target = strip_verbatim_prefix(&target);
        if display_target.is_empty()
            || display_target.starts_with('-')
            || display_target.starts_with('/')
        {
            return false;
        }
        #[cfg(target_os = "windows")]
        {
            let explorer = resolve_windows_system_exe("explorer.exe", "explorer");
            return std::process::Command::new(explorer)
                .arg(&display_target)
                .spawn()
                .is_ok();
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = display_target;
            return false;
        }
    }
    false
}

const ALLOWED_GITHUB_REPOS: [&str; 1] = ["Aeulio/Aeulio-Companion"];
const GITHUB_RELEASES_URL: &str = "https://github.com/Aeulio/Aeulio-Companion/releases";

#[cfg(desktop)]
#[derive(Default)]
struct PendingUpdateState(Mutex<Option<tauri_plugin_updater::Update>>);

#[cfg(not(desktop))]
#[derive(Default)]
struct PendingUpdateState;

#[derive(Serialize)]
struct UpdateCheckResult {
    status: String,
    #[serde(rename = "currentVersion")]
    current_version: String,
    #[serde(rename = "latestVersion")]
    latest_version: Option<String>,
    #[serde(rename = "releaseName")]
    release_name: Option<String>,
    #[serde(rename = "releaseNotes")]
    release_notes: Option<String>,
    #[serde(rename = "publishedAt")]
    published_at: Option<String>,
    #[serde(rename = "assetName")]
    asset_name: Option<String>,
    #[serde(rename = "assetUrl")]
    asset_url: Option<String>,
    #[serde(rename = "assetApiUrl")]
    asset_api_url: Option<String>,
    #[serde(rename = "releasePageUrl")]
    release_page_url: Option<String>,
    #[serde(rename = "commitSha")]
    commit_sha: Option<String>,
    #[serde(rename = "runNumber")]
    run_number: Option<u64>,
    signed: bool,
    message: String,
}

#[derive(Serialize)]
struct InstallUpdateResult {
    ok: bool,
    message: String,
}

#[derive(Debug, PartialEq, Eq)]
enum PrereleaseIdent {
    Numeric(u64),
    Alpha(String),
}

#[derive(Debug, PartialEq, Eq)]
struct ParsedSemver {
    core: [u64; 3],
    prerelease: Vec<PrereleaseIdent>,
}

fn parse_semver_strict(input: &str) -> Option<ParsedSemver> {
    let cleaned = input.trim().trim_start_matches(|c| c == 'v' || c == 'V');
    if cleaned.is_empty() {
        return None;
    }
    let without_build = cleaned.split('+').next().unwrap_or(cleaned);
    let (core_str, pre_str) = match without_build.split_once('-') {
        Some((c, p)) => (c, Some(p)),
        None => (without_build, None),
    };

    let core_parts: Vec<&str> = core_str.split('.').collect();
    if core_parts.len() != 3 {
        return None;
    }
    let mut core = [0u64; 3];
    for (i, part) in core_parts.iter().enumerate() {
        if part.is_empty() || !part.chars().all(|c| c.is_ascii_digit()) {
            return None;
        }
        core[i] = part.parse::<u64>().ok()?;
    }

    let mut prerelease = Vec::new();
    if let Some(pre) = pre_str {
        if pre.is_empty() {
            return None;
        }
        for ident in pre.split('.') {
            if ident.is_empty()
                || !ident
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '-')
            {
                return None;
            }
            if ident.chars().all(|c| c.is_ascii_digit()) {
                prerelease.push(PrereleaseIdent::Numeric(ident.parse::<u64>().ok()?));
            } else {
                prerelease.push(PrereleaseIdent::Alpha(ident.to_string()));
            }
        }
    }

    Some(ParsedSemver { core, prerelease })
}

fn compare_prerelease(a: &[PrereleaseIdent], b: &[PrereleaseIdent]) -> std::cmp::Ordering {
    use std::cmp::Ordering;
    match (a.is_empty(), b.is_empty()) {
        (true, true) => return Ordering::Equal,
        (true, false) => return Ordering::Greater,
        (false, true) => return Ordering::Less,
        (false, false) => {}
    }

    let len = a.len().min(b.len());
    for i in 0..len {
        let ord = match (&a[i], &b[i]) {
            (PrereleaseIdent::Numeric(x), PrereleaseIdent::Numeric(y)) => x.cmp(y),
            (PrereleaseIdent::Numeric(_), PrereleaseIdent::Alpha(_)) => Ordering::Less,
            (PrereleaseIdent::Alpha(_), PrereleaseIdent::Numeric(_)) => Ordering::Greater,
            (PrereleaseIdent::Alpha(x), PrereleaseIdent::Alpha(y)) => x.cmp(y),
        };
        if ord != Ordering::Equal {
            return ord;
        }
    }
    a.len().cmp(&b.len())
}

fn is_newer_semver(current: &str, candidate: &str) -> bool {
    let (Some(cur), Some(cand)) = (parse_semver_strict(current), parse_semver_strict(candidate))
    else {
        return false;
    };
    match cand.core.cmp(&cur.core) {
        std::cmp::Ordering::Greater => true,
        std::cmp::Ordering::Less => false,
        std::cmp::Ordering::Equal => {
            compare_prerelease(&cand.prerelease, &cur.prerelease) == std::cmp::Ordering::Greater
        }
    }
}

fn is_allowed_github_url(url: &str) -> bool {
    if url.is_empty() || url.len() > MAX_URL_LEN {
        return false;
    }
    if url.chars().any(|c| {
        !c.is_ascii()
            || c.is_whitespace()
            || c.is_control()
            || matches!(c, '"' | '\'' | '`' | '\\')
    }) {
        return false;
    }

    let Some(after_scheme) = url
        .get(..8)
        .filter(|p| p.eq_ignore_ascii_case("https://"))
        .and_then(|_| url.get(8..))
    else {
        return false;
    };

    let split_idx = after_scheme
        .find(|c| matches!(c, '/' | '?' | '#'))
        .unwrap_or(after_scheme.len());
    let authority = &after_scheme[..split_idx];
    if authority.contains('@') || authority.contains(':') {
        return false;
    }
    let host_lower = authority.to_ascii_lowercase();

    let rest = &after_scheme[split_idx..];
    let path_end = rest.find(|c| matches!(c, '?' | '#')).unwrap_or(rest.len());
    let path_only = &rest[..path_end];

    let mut segments = Vec::new();
    for seg in path_only.split('/') {
        if seg.is_empty() {
            continue;
        }
        let seg_lower = seg.to_ascii_lowercase();
        if seg == "."
            || seg == ".."
            || seg_lower.contains("%2e")
            || seg_lower.contains("%2f")
            || seg_lower.contains("%5c")
        {
            return false;
        }
        segments.push(seg_lower);
    }

    for repo in ALLOWED_GITHUB_REPOS {
        let mut parts = repo.split('/');
        let (Some(owner), Some(name)) = (parts.next(), parts.next()) else {
            continue;
        };
        let owner_l = owner.to_ascii_lowercase();
        let name_l = name.to_ascii_lowercase();
        if host_lower == "github.com"
            && segments.len() >= 2
            && segments[0] == owner_l
            && segments[1] == name_l
        {
            return true;
        }
        if host_lower == "api.github.com"
            && segments.len() >= 3
            && segments[0] == "repos"
            && segments[1] == owner_l
            && segments[2] == name_l
        {
            return true;
        }
    }
    false
}

#[cfg(desktop)]
fn build_error_update_result(current_version: String, en: bool, detail: &str) -> UpdateCheckResult {
    let cleaned = sanitize_error_msg(detail);
    UpdateCheckResult {
        status: "error".to_string(),
        current_version,
        latest_version: None,
        release_name: None,
        release_notes: None,
        published_at: None,
        asset_name: None,
        asset_url: None,
        asset_api_url: None,
        release_page_url: Some(GITHUB_RELEASES_URL.to_string()),
        commit_sha: None,
        run_number: None,
        signed: true,
        message: if en {
            format!(
                "Could not verify updates from GitHub ({}). You can still open Releases to download manually.",
                cleaned
            )
        } else {
            format!(
                "Tidak bisa memverifikasi update dari GitHub ({}). Kamu tetap bisa membuka Releases untuk download manual.",
                cleaned
            )
        },
    }
}

#[cfg(desktop)]
#[tauri::command]
async fn check_github_update(
    app: AppHandle,
    pending: State<'_, PendingUpdateState>,
    current_version: String,
    current_sha: Option<String>,
    current_run: Option<u64>,
    lang: Option<String>,
) -> Result<UpdateCheckResult, String> {
    let _ = (current_version, current_sha, current_run);
    let en = lang.as_deref() == Some("en");
    let app_version = app.package_info().version.to_string();

    if let Ok(mut guard) = pending.0.lock() {
        *guard = None;
    }

    let updater = match app
        .updater_builder()
        // Covers both check and download requests on the returned Update handle.
        .timeout(Duration::from_secs(120))
        .version_comparator(|current, remote| {
            is_newer_semver(&current.to_string(), &remote.version.to_string())
        })
        .on_before_exit(|| {})
        .build()
    {
        Ok(u) => u,
        Err(e) => return Ok(build_error_update_result(app_version, en, &e.to_string())),
    };

    match updater.check().await {
        Ok(Some(update)) => {
            if !is_newer_semver(&update.current_version, &update.version) {
                return Ok(UpdateCheckResult {
                    status: "up_to_date".to_string(),
                    current_version: app_version.clone(),
                    latest_version: Some(app_version.clone()),
                    release_name: None,
                    release_notes: None,
                    published_at: None,
                    asset_name: None,
                    asset_url: None,
                    asset_api_url: None,
                    release_page_url: Some(GITHUB_RELEASES_URL.to_string()),
                    commit_sha: None,
                    run_number: None,
                    signed: true,
                    message: if en {
                        format!("App is already up to date (v{}).", app_version)
                    } else {
                        format!("Aplikasi sudah versi paling baru (v{}).", app_version)
                    },
                });
            }

            let raw_url = update.download_url.as_str();
            if !is_allowed_github_url(raw_url) {
                return Ok(build_error_update_result(
                    app_version,
                    en,
                    "download URL is not from the official repository",
                ));
            }

            let latest_version = update.version.to_string();
            let current_ver = update.current_version.clone();
            let release_notes = update.body.clone();
            let published_at = update.date.map(|d| d.to_string());
            let asset_name = update
                .download_url
                .path_segments()
                .and_then(|mut s| s.next_back())
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string());
            let asset_url = Some(raw_url.to_string());

            if let Ok(mut guard) = pending.0.lock() {
                *guard = Some(update);
            }

            Ok(UpdateCheckResult {
                status: "update_available".to_string(),
                current_version: current_ver,
                latest_version: Some(latest_version.clone()),
                release_name: Some(format!("v{}", latest_version)),
                release_notes,
                published_at,
                asset_name,
                asset_url,
                asset_api_url: None,
                release_page_url: Some(GITHUB_RELEASES_URL.to_string()),
                commit_sha: None,
                run_number: None,
                signed: true,
                message: if en {
                    format!(
                        "Update available: v{}. Signature will be verified before installation.",
                        latest_version
                    )
                } else {
                    format!(
                        "Update tersedia: v{}. Tanda tangan akan diverifikasi sebelum instalasi.",
                        latest_version
                    )
                },
            })
        }
        Ok(None) => Ok(UpdateCheckResult {
            status: "up_to_date".to_string(),
            current_version: app_version.clone(),
            latest_version: Some(app_version.clone()),
            release_name: None,
            release_notes: None,
            published_at: None,
            asset_name: None,
            asset_url: None,
            asset_api_url: None,
            release_page_url: Some(GITHUB_RELEASES_URL.to_string()),
            commit_sha: None,
            run_number: None,
            signed: true,
            message: if en {
                format!("App is already up to date (v{}).", app_version)
            } else {
                format!("Aplikasi sudah versi paling baru (v{}).", app_version)
            },
        }),
        Err(e) => Ok(build_error_update_result(app_version, en, &e.to_string())),
    }
}

#[cfg(not(desktop))]
#[tauri::command]
async fn check_github_update(
    app: AppHandle,
    _pending: State<'_, PendingUpdateState>,
    _current_version: String,
    _current_sha: Option<String>,
    _current_run: Option<u64>,
    lang: Option<String>,
) -> Result<UpdateCheckResult, String> {
    let en = lang.as_deref() == Some("en");
    let app_version = app.package_info().version.to_string();
    Ok(UpdateCheckResult {
        status: "error".to_string(),
        current_version: app_version,
        latest_version: None,
        release_name: None,
        release_notes: None,
        published_at: None,
        asset_name: None,
        asset_url: None,
        asset_api_url: None,
        release_page_url: Some(GITHUB_RELEASES_URL.to_string()),
        commit_sha: None,
        run_number: None,
        signed: true,
        message: if en {
            "Signed native updates are only available on desktop.".to_string()
        } else {
            "Update bertanda tangan hanya tersedia di aplikasi desktop.".to_string()
        },
    })
}

#[cfg(desktop)]
#[tauri::command]
async fn download_and_install_update(
    pending: State<'_, PendingUpdateState>,
    lang: Option<String>,
) -> Result<InstallUpdateResult, String> {
    let en = lang.as_deref() == Some("en");
    let update = match pending.0.lock() {
        Ok(mut guard) => guard.take(),
        Err(_) => None,
    };

    let Some(update) = update else {
        return Ok(InstallUpdateResult {
            ok: false,
            message: if en {
                "No pending update is queued. Click 'Check for Updates' first.".to_string()
            } else {
                "Belum ada update yang siap dipasang. Klik 'Cek Update' terlebih dahulu."
                    .to_string()
            },
        });
    };

    if !is_newer_semver(&update.current_version, &update.version) {
        return Ok(InstallUpdateResult {
            ok: false,
            message: if en {
                "Update rejected: version downgrade or identical version is not allowed."
                    .to_string()
            } else {
                "Update ditolak: downgrade versi atau versi yang sama tidak diizinkan.".to_string()
            },
        });
    }

    if !is_allowed_github_url(update.download_url.as_str()) {
        return Ok(InstallUpdateResult {
            ok: false,
            message: if en {
                "Update rejected: download URL is not from the official repository.".to_string()
            } else {
                "Update ditolak: URL download bukan dari repository resmi.".to_string()
            },
        });
    }

    let version_label = update.version.clone();
    match update
        .download_and_install(|_chunk_len, _content_len| {}, || {})
        .await
    {
        Ok(()) => Ok(InstallUpdateResult {
            ok: true,
            message: if en {
                format!(
                    "Verified update v{} downloaded. Restarting to finish installation...",
                    version_label
                )
            } else {
                format!(
                    "Update terverifikasi v{} berhasil diunduh. Aplikasi akan restart untuk memasang update...",
                    version_label
                )
            },
        }),
        Err(e) => {
            let cleaned = sanitize_error_msg(&e.to_string());
            Ok(InstallUpdateResult {
                ok: false,
                message: if en {
                    format!(
                        "Update verification or installation failed: {}. Check for updates again before retrying.",
                        cleaned
                    )
                } else {
                    format!(
                        "Verifikasi atau instalasi update gagal: {}. Cek update ulang sebelum mencoba lagi.",
                        cleaned
                    )
                },
            })
        }
    }
}

#[cfg(not(desktop))]
#[tauri::command]
async fn download_and_install_update(
    _pending: State<'_, PendingUpdateState>,
    lang: Option<String>,
) -> Result<InstallUpdateResult, String> {
    let en = lang.as_deref() == Some("en");
    Ok(InstallUpdateResult {
        ok: false,
        message: if en {
            "Automatic updates are only available on desktop.".to_string()
        } else {
            "Instalasi otomatis hanya tersedia di aplikasi desktop.".to_string()
        },
    })
}

#[tauri::command]
fn open_external_url(url: String) -> bool {
    if !is_allowed_github_url(&url) {
        return false;
    }
    #[cfg(target_os = "windows")]
    {
        let explorer = resolve_windows_system_exe("explorer.exe", "explorer");
        return std::process::Command::new(explorer)
            .arg(&url)
            .spawn()
            .is_ok();
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = url;
        false
    }
}

#[cfg(target_os = "windows")]
fn clear_stale_webview_sw_cache() {
    // Membersihkan cache Service Worker PWA lama di WebView2 tanpa menghapus Local Storage
    // (setup mobil & tuning user tetap aman tersimpan).
    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        let default_dir = Path::new(&local_app_data)
            .join("com.beamngrls.mechaniccompanion")
            .join("EBWebView")
            .join("Default");
        let _ = fs::remove_dir_all(default_dir.join("Service Worker"));
        let _ = fs::remove_dir_all(default_dir.join("Cache"));
    }
}

#[cfg(not(target_os = "windows"))]
fn clear_stale_webview_sw_cache() {}

fn main() {
    clear_stale_webview_sw_cache();

    let udp_state = Arc::new(UdpState::default());
    let udp_state_setup = udp_state.clone();

    tauri::Builder::default()
        .manage(udp_state)
        .manage(PendingUpdateState::default())
        .setup(move |app| {
            #[cfg(desktop)]
            app.handle()
                .plugin(tauri_plugin_updater::Builder::new().build())?;
            spawn_udp_listeners(app.handle().clone(), udp_state_setup);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_udp_status,
            pick_beamng_lua_folder,
            install_beamng_lua,
            open_beamng_lua_folder,
            check_github_update,
            download_and_install_update,
            open_external_url
        ])
        .run(tauri::generate_context!())
        .expect("Failed to start BeamNG RLS Mechanic Companion");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn official_lua_script_is_embedded() {
        assert!(OFFICIAL_LUA_SCRIPT.contains("rls_telemetry_sender.lua"));
        assert!(OFFICIAL_LUA_SCRIPT.contains("ensureUdp"));
        assert!(OFFICIAL_LUA_SCRIPT.contains("udp:sendto"));
    }

    #[test]
    fn allowed_github_url_accepts_official_and_blocks_bypasses() {
        assert!(is_allowed_github_url(
            "https://github.com/Aeulio/Aeulio-Companion/releases/download/latest/app.exe"
        ));
        assert!(is_allowed_github_url(
            "https://api.github.com/repos/Aeulio/Aeulio-Companion/releases/assets/123"
        ));
        assert!(!is_allowed_github_url(
            "https://github.com/Aeulio/Companion-BeamNG/releases/tag/latest"
        ));
        assert!(!is_allowed_github_url(
            "https://github.com/Aeulio/Aeulio-Companion/../../other/repo"
        ));
        assert!(!is_allowed_github_url(
            "https://github.com/Aeulio/Aeulio-Companion/%2e%2e/other/repo"
        ));
        assert!(!is_allowed_github_url(
            "https://github.com/Aeulio/Aeulio-Companion/%2fother"
        ));
        assert!(!is_allowed_github_url(
            "https://user:pass@github.com/Aeulio/Aeulio-Companion/releases"
        ));
        assert!(!is_allowed_github_url(
            "https://github.com:443/Aeulio/Aeulio-Companion/releases"
        ));
        assert!(!is_allowed_github_url(
            "http://github.com/Aeulio/Aeulio-Companion/releases"
        ));
        assert!(!is_allowed_github_url(
            "https://github.com/Aeulio/Aeulio-Companion-evil/releases"
        ));
        assert!(!is_allowed_github_url(
            "https://github.com/Aeulio/Aeulio-Companion\\evil"
        ));
        let long_url = format!(
            "https://github.com/Aeulio/Aeulio-Companion/releases/{}",
            "a".repeat(MAX_URL_LEN)
        );
        assert!(!is_allowed_github_url(&long_url));
    }

    #[test]
    fn validate_existing_dir_path_rejects_invalid_inputs() {
        assert_eq!(validate_existing_dir_path(""), Err("empty_path"));
        assert_eq!(validate_existing_dir_path("relative/path"), Err("relative_path"));
        #[cfg(target_os = "windows")]
        assert_eq!(
            validate_existing_dir_path("C:\\BeamNG\\..\\Windows"),
            Err("parent_traversal")
        );
        #[cfg(not(target_os = "windows"))]
        assert_eq!(
            validate_existing_dir_path("/tmp/../etc"),
            Err("parent_traversal")
        );
        assert!(validate_existing_dir_path("/bad\0path").is_err());
        assert!(validate_existing_dir_path(&"a".repeat(MAX_PATH_INPUT_LEN + 1)).is_err());
    }

    #[test]
    fn sanitize_error_msg_strips_control_chars_and_bounds_length() {
        let cleaned = sanitize_error_msg("err\nline2\x00\t  tail");
        assert_eq!(cleaned, "err line2 tail");
        let long = sanitize_error_msg(&"x".repeat(400));
        assert_eq!(long.chars().count(), 240);
    }

    #[test]
    fn atomic_write_and_confinement_work_in_temp_dir() {
        let base = std::env::temp_dir().join(format!("aeulio_sec_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&base).unwrap();
        let canonical = fs::canonicalize(&base).unwrap();
        let target = canonical.join("rls_telemetry_sender.lua");
        assert!(ensure_no_symlink_components_within(&canonical, &target).is_ok());
        assert!(ensure_no_symlink_components_within(&canonical, Path::new("C:\\outside")).is_err());
        atomic_write_file(&target, b"local M = {}\nreturn M\n").unwrap();
        assert_eq!(fs::read_to_string(&target).unwrap(), "local M = {}\nreturn M\n");
        atomic_write_file(&target, b"local M = { ok = true }\nreturn M\n").unwrap();
        assert_eq!(
            fs::read_to_string(&target).unwrap(),
            "local M = { ok = true }\nreturn M\n"
        );
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn is_newer_semver_enforces_strict_upgrade_and_prerelease_rules() {
        assert!(is_newer_semver("1.1.3", "1.2.0"));
        assert!(is_newer_semver("1.2.0-rc.1", "1.2.0"));
        assert!(is_newer_semver("1.2.0-rc.1", "1.2.0-rc.2"));
        assert!(!is_newer_semver("1.2.0", "1.2.0"));
        assert!(!is_newer_semver("1.2.0", "1.1.9"));
        assert!(!is_newer_semver("1.2.0", "1.2.0-rc.1"));
        assert!(!is_newer_semver("1.2.0", "invalid"));
    }
}
