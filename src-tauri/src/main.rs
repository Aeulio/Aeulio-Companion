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
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, State};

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

const GITHUB_REPO: &str = "Aeulio/Aeulio-Companion";
const ALLOWED_GITHUB_REPOS: [&str; 2] = ["Aeulio/Aeulio-Companion", "Aeulio/Companion-BeamNG"];
const GITHUB_RELEASES_URL: &str = "https://github.com/Aeulio/Aeulio-Companion/releases";
const GITHUB_LATEST_API: &str = "https://api.github.com/repos/Aeulio/Aeulio-Companion/releases/latest";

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
    #[serde(rename = "usedGhAuth")]
    used_gh_auth: bool,
    message: String,
}

#[derive(Serialize)]
struct InstallUpdateResult {
    ok: bool,
    message: String,
}

fn parse_semver(v: &str) -> [u64; 3] {
    let cleaned = v.trim().trim_start_matches(|c| c == 'v' || c == 'V');
    let core = cleaned.split('-').next().unwrap_or(cleaned);
    let mut parts = [0u64; 3];
    for (i, seg) in core.split('.').take(3).enumerate() {
        parts[i] = seg.parse::<u64>().unwrap_or(0);
    }
    parts
}

fn parse_release_meta(body: &str) -> (Option<String>, Option<String>, Option<u64>, Option<String>) {
    let mut version: Option<String> = None;
    let mut sha: Option<String> = None;
    let mut run: Option<u64> = None;
    let mut published: Option<String> = None;

    if let Some(start_idx) = body.find("<!-- rls-meta:") {
        let after = &body[start_idx + "<!-- rls-meta:".len()..];
        if let Some(end_idx) = after.find("-->") {
            let inner = after[..end_idx].trim();
            for part in inner.split(';') {
                if let Some((k, v)) = part.split_once('=') {
                    let key = k.trim().to_ascii_lowercase();
                    let val = v.trim();
                    if val.is_empty() {
                        continue;
                    }
                    match key.as_str() {
                        "version" => version = Some(val.to_string()),
                        "sha" => {
                            let short: String = val.chars().take(7).collect();
                            sha = Some(short.to_ascii_lowercase());
                        }
                        "run" => {
                            if let Ok(n) = val.parse::<u64>() {
                                if n > 0 {
                                    run = Some(n);
                                }
                            }
                        }
                        "published" => published = Some(val.to_string()),
                        _ => {}
                    }
                }
            }
        }
    }

    if run.is_none() {
        if let Some(idx) = body.to_ascii_lowercase().find("run #") {
            let rest = &body[idx + 5..];
            let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
            if let Ok(n) = digits.parse::<u64>() {
                if n > 0 {
                    run = Some(n);
                }
            }
        }
    }

    if sha.is_none() {
        if let Some(idx) = body.to_ascii_lowercase().find("commit `") {
            let rest = &body[idx + 8..];
            let hex: String = rest
                .chars()
                .take_while(|c| c.is_ascii_hexdigit())
                .take(7)
                .collect();
            if hex.len() >= 7 {
                sha = Some(hex.to_ascii_lowercase());
            }
        }
    }

    (version, sha, run, published)
}

fn strip_release_meta(body: &str) -> String {
    let mut out = body.to_string();
    while let Some(start_idx) = out.find("<!-- rls-meta:") {
        if let Some(rel_end) = out[start_idx..].find("-->") {
            let end_idx = start_idx + rel_end + 3;
            out.replace_range(start_idx..end_idx, "");
        } else {
            break;
        }
    }
    out.trim().to_string()
}

fn evaluate_update_available(
    current_version: &str,
    current_sha: Option<&str>,
    current_run: Option<u64>,
    latest_version: &str,
    latest_sha: Option<&str>,
    latest_run: Option<u64>,
) -> bool {
    let cur_sem = parse_semver(current_version);
    let lat_sem = parse_semver(latest_version);
    if lat_sem > cur_sem {
        return true;
    }
    if lat_sem < cur_sem {
        return false;
    }

    let cur_r = current_run.unwrap_or(0);
    let lat_r = latest_run.unwrap_or(0);
    if cur_r > 0 && lat_r > cur_r {
        return true;
    }

    if let (Some(c_sha), Some(l_sha)) = (current_sha, latest_sha) {
        let cs: String = c_sha.trim().to_ascii_lowercase().chars().take(7).collect();
        let ls: String = l_sha.trim().to_ascii_lowercase().chars().take(7).collect();
        if !cs.is_empty() && !ls.is_empty() && cs != ls {
            if cur_r > 0 && lat_r > 0 && lat_r < cur_r {
                return false;
            }
            return true;
        }
    }

    false
}

fn extract_semver_from_str(s: &str) -> Option<String> {
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i].is_ascii_digit() {
            let start = i;
            let mut dots = 0;
            let mut valid = true;
            while i < bytes.len() && (bytes[i].is_ascii_digit() || bytes[i] == b'.') {
                if bytes[i] == b'.' {
                    dots += 1;
                    if i == start || bytes[i - 1] == b'.' {
                        valid = false;
                        break;
                    }
                }
                i += 1;
            }
            if valid && dots == 2 && i > start && bytes[i - 1] != b'.' {
                return Some(s[start..i].to_string());
            }
        } else {
            i += 1;
        }
    }
    None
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

fn sanitize_installer_filename(name: &str) -> Option<String> {
    let cleaned: String = name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
        .collect();
    if cleaned.is_empty() || cleaned.contains("..") {
        return None;
    }
    let lower = cleaned.to_ascii_lowercase();
    if lower.ends_with(".exe") || lower.ends_with(".msi") {
        Some(cleaned)
    } else {
        None
    }
}

fn pick_installer_asset(assets: &[Value]) -> Option<(String, String, String)> {
    let pick_matching = |predicate: &dyn Fn(&str) -> bool| -> Option<(String, String, String)> {
        for asset in assets {
            let name = asset.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let lower = name.to_ascii_lowercase();
            if predicate(&lower) {
                if let Some(browser_url) = asset.get("browser_download_url").and_then(|v| v.as_str()) {
                    let api_url = asset
                        .get("url")
                        .and_then(|v| v.as_str())
                        .unwrap_or(browser_url);
                    return Some((name.to_string(), browser_url.to_string(), api_url.to_string()));
                }
            }
        }
        None
    };

    pick_matching(&|n| n.contains("setup") && n.ends_with(".exe"))
        .or_else(|| pick_matching(&|n| n.ends_with(".exe")))
        .or_else(|| pick_matching(&|n| n.ends_with(".msi")))
}

#[cfg(target_os = "windows")]
fn try_get_gh_token() -> Option<String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let output = std::process::Command::new("gh")
        .args(["auth", "token"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let token = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if token.is_empty() {
        None
    } else {
        Some(token)
    }
}

#[cfg(not(target_os = "windows"))]
fn try_get_gh_token() -> Option<String> {
    None
}

#[cfg(target_os = "windows")]
fn fetch_github_json(url: &str, token: Option<&str>, en: bool) -> Result<(u16, String), String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let script = r#"
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$headers = @{
  'Accept' = 'application/vnd.github+json'
  'User-Agent' = 'BeamNG-RLS-Mechanic-Companion'
  'Cache-Control' = 'no-cache'
}
if ($env:RLS_GH_TOKEN) {
  $headers['Authorization'] = "Bearer $($env:RLS_GH_TOKEN)"
}
try {
  $resp = Invoke-WebRequest -UseBasicParsing -MaximumRedirection 10 -Uri $env:RLS_GH_URL -Headers $headers -TimeoutSec 20
  Write-Output "STATUS:$($resp.StatusCode)"
  Write-Output $resp.Content
} catch {
  $code = 0
  if ($_.Exception.Response -and $_.Exception.Response.StatusCode) {
    $code = [int]$_.Exception.Response.StatusCode
  }
  Write-Output "STATUS:$code"
  Write-Output $_.Exception.Message
}
"#;
    let mut cmd = std::process::Command::new("powershell");
    cmd.args(["-NoProfile", "-NonInteractive", "-Command", script])
        .env("RLS_GH_URL", url)
        .creation_flags(CREATE_NO_WINDOW);
    if let Some(tok) = token {
        cmd.env("RLS_GH_TOKEN", tok);
    } else {
        cmd.env_remove("RLS_GH_TOKEN");
    }

    let output = cmd.output().map_err(|e| {
        if en {
            format!("Failed to launch PowerShell: {}", e)
        } else {
            format!("PowerShell gagal dijalankan: {}", e)
        }
    })?;
    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let mut lines = stdout.splitn(2, '\n');
    let first = lines.next().unwrap_or("").trim();
    let body = lines.next().unwrap_or("").trim().to_string();

    if let Some(code_str) = first.strip_prefix("STATUS:") {
        let code = code_str.trim().parse::<u16>().unwrap_or(0);
        Ok((code, body))
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        Err(if stderr.is_empty() {
            if en {
                "Invalid response while checking GitHub.".to_string()
            } else {
                "Respons tidak valid saat mengecek GitHub.".to_string()
            }
        } else {
            stderr
        })
    }
}

#[cfg(not(target_os = "windows"))]
fn fetch_github_json(_url: &str, _token: Option<&str>, en: bool) -> Result<(u16, String), String> {
    Err(if en {
        "Native update checks are only available on Windows.".to_string()
    } else {
        "Fitur cek update native hanya tersedia di Windows.".to_string()
    })
}

#[cfg(target_os = "windows")]
fn download_file_ps(url: &str, dest: &Path, token: Option<&str>, octet_stream: bool, en: bool) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let script = r#"
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$headers = @{
  'User-Agent' = 'BeamNG-RLS-Mechanic-Companion'
}
if ($env:RLS_GH_ACCEPT) {
  $headers['Accept'] = $env:RLS_GH_ACCEPT
}
if ($env:RLS_GH_TOKEN) {
  $headers['Authorization'] = "Bearer $($env:RLS_GH_TOKEN)"
}
if (Test-Path $env:RLS_OUT_FILE) {
  Remove-Item $env:RLS_OUT_FILE -Force -ErrorAction SilentlyContinue
}
Invoke-WebRequest -UseBasicParsing -MaximumRedirection 10 -Uri $env:RLS_GH_URL -Headers $headers -OutFile $env:RLS_OUT_FILE -TimeoutSec 180
"#;
    let mut cmd = std::process::Command::new("powershell");
    cmd.args(["-NoProfile", "-NonInteractive", "-Command", script])
        .env("RLS_GH_URL", url)
        .env("RLS_OUT_FILE", dest)
        .creation_flags(CREATE_NO_WINDOW);
    if octet_stream {
        cmd.env("RLS_GH_ACCEPT", "application/octet-stream");
    } else {
        cmd.env_remove("RLS_GH_ACCEPT");
    }
    if let Some(tok) = token {
        cmd.env("RLS_GH_TOKEN", tok);
    } else {
        cmd.env_remove("RLS_GH_TOKEN");
    }

    let output = cmd.output().map_err(|e| {
        if en {
            format!("Failed to launch PowerShell: {}", e)
        } else {
            format!("PowerShell gagal dijalankan: {}", e)
        }
    })?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            if en {
                "Failed to download installer from GitHub.".to_string()
            } else {
                "Gagal mengunduh file installer dari GitHub.".to_string()
            }
        } else {
            stderr
        });
    }
    Ok(())
}

#[cfg(not(target_os = "windows"))]
fn download_file_ps(_url: &str, _dest: &Path, _token: Option<&str>, _octet_stream: bool, en: bool) -> Result<(), String> {
    Err(if en {
        "Automatic updates are only available on Windows.".to_string()
    } else {
        "Instalasi otomatis hanya tersedia di Windows.".to_string()
    })
}

fn check_github_update_blocking(
    current_version: String,
    current_sha: Option<String>,
    current_run: Option<u64>,
    en: bool,
) -> UpdateCheckResult {
    let mut used_gh_auth = false;
    let api_url = format!("{}?t={}", GITHUB_LATEST_API, now_ms());
    let mut response = fetch_github_json(&api_url, None, en);

    if let Ok((code, _)) = &response {
        if matches!(*code, 401 | 403 | 404) {
            if let Some(tok) = try_get_gh_token() {
                used_gh_auth = true;
                response = fetch_github_json(&api_url, Some(&tok), en);
            }
        }
    }

    let (status_code, body) = match response {
        Ok(pair) => pair,
        Err(err) => {
            return UpdateCheckResult {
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
                used_gh_auth,
                message: if en {
                    format!("Could not connect to GitHub: {}", err)
                } else {
                    format!("Tidak bisa terhubung ke GitHub: {}", err)
                },
            };
        }
    };

    if matches!(status_code, 401 | 403 | 404) {
        return UpdateCheckResult {
            status: "private_auth_required".to_string(),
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
            used_gh_auth,
            message: if en {
                "GitHub repo is still Private or has no GitHub Release yet. Click 'Open GitHub' to download in your browser, or run 'gh auth login' once on your Windows PC / set the repo to Public for 1-click in-app updates.".to_string()
            } else {
                "Repo GitHub masih Private atau belum ada GitHub Release. Klik 'Buka GitHub' untuk download lewat browser, atau jalankan 'gh auth login' sekali di PC Windows kamu / ubah repo ke Public agar download 1-klik berjalan langsung di aplikasi.".to_string()
            },
        };
    }

    if status_code < 200 || status_code >= 300 {
        return UpdateCheckResult {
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
            used_gh_auth,
            message: if en {
                format!("GitHub returned HTTP status {}. Please try again later.", status_code)
            } else {
                format!("GitHub mengembalikan status HTTP {}. Coba lagi nanti.", status_code)
            },
        };
    }

    let parsed: Value = match serde_json::from_str(&body) {
        Ok(v) => v,
        Err(_) => {
            return UpdateCheckResult {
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
                used_gh_auth,
                message: if en {
                    "Could not parse release data from GitHub.".to_string()
                } else {
                    "Data rilis dari GitHub tidak bisa dibaca.".to_string()
                },
            };
        }
    };

    let tag_name = parsed.get("tag_name").and_then(|v| v.as_str()).unwrap_or("");
    let release_name = parsed.get("name").and_then(|v| v.as_str()).unwrap_or(tag_name);
    let release_notes_raw = parsed.get("body").and_then(|v| v.as_str()).unwrap_or("");
    let (meta_ver, meta_sha, meta_run, meta_published) = parse_release_meta(release_notes_raw);
    let release_notes = strip_release_meta(release_notes_raw);
    let asset = parsed
        .get("assets")
        .and_then(|v| v.as_array())
        .and_then(|arr| pick_installer_asset(arr));
    let asset_updated_at = asset.as_ref().and_then(|a| {
        parsed
            .get("assets")
            .and_then(|v| v.as_array())
            .and_then(|arr| {
                arr.iter().find(|item| {
                    item.get("name").and_then(|n| n.as_str()) == Some(a.0.as_str())
                })
            })
            .and_then(|item| item.get("updated_at").and_then(|u| u.as_str()))
            .map(|s| s.to_string())
    });
    let published_at = meta_published.or(asset_updated_at).or_else(|| {
        parsed
            .get("published_at")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
    });
    let release_page_url = parsed
        .get("html_url")
        .and_then(|v| v.as_str())
        .unwrap_or(GITHUB_RELEASES_URL)
        .to_string();

    let latest_version = meta_ver
        .or_else(|| extract_semver_from_str(tag_name))
        .or_else(|| extract_semver_from_str(release_name))
        .unwrap_or_else(|| current_version.clone());

    let has_update = evaluate_update_available(
        &current_version,
        current_sha.as_deref(),
        current_run,
        &latest_version,
        meta_sha.as_deref(),
        meta_run,
    );

    if has_update {
        let build_info = match (meta_run, meta_sha.as_deref()) {
            (Some(r), Some(s)) => format!(" (build #{} · {})", r, s),
            (None, Some(s)) => format!(" (commit {})", s),
            (Some(r), None) => format!(" (build #{})", r),
            (None, None) => String::new(),
        };
        UpdateCheckResult {
            status: "update_available".to_string(),
            current_version,
            latest_version: Some(latest_version.clone()),
            release_name: Some(release_name.to_string()),
            release_notes: Some(release_notes),
            published_at,
            asset_name: asset.as_ref().map(|a| a.0.clone()),
            asset_url: asset.as_ref().map(|a| a.1.clone()),
            asset_api_url: asset.as_ref().map(|a| a.2.clone()),
            release_page_url: Some(release_page_url),
            commit_sha: meta_sha,
            run_number: meta_run,
            used_gh_auth,
            message: if en {
                format!("New update available: v{}{}", latest_version, build_info)
            } else {
                format!("Update baru tersedia: v{}{}", latest_version, build_info)
            },
        }
    } else {
        UpdateCheckResult {
            status: "up_to_date".to_string(),
            current_version: current_version.clone(),
            latest_version: Some(latest_version),
            release_name: Some(release_name.to_string()),
            release_notes: Some(release_notes),
            published_at,
            asset_name: asset.as_ref().map(|a| a.0.clone()),
            asset_url: asset.as_ref().map(|a| a.1.clone()),
            asset_api_url: asset.as_ref().map(|a| a.2.clone()),
            release_page_url: Some(release_page_url),
            commit_sha: meta_sha,
            run_number: meta_run,
            used_gh_auth,
            message: if en {
                format!("App is already up to date (v{}).", current_version)
            } else {
                format!("Aplikasi sudah versi paling baru (v{}).", current_version)
            },
        }
    }
}

#[tauri::command]
async fn check_github_update(
    current_version: String,
    current_sha: Option<String>,
    current_run: Option<u64>,
    lang: Option<String>,
) -> UpdateCheckResult {
    let en = lang.as_deref() == Some("en");
    tauri::async_runtime::spawn_blocking(move || {
        check_github_update_blocking(current_version, current_sha, current_run, en)
    })
    .await
    .unwrap_or_else(|e| UpdateCheckResult {
        status: "error".to_string(),
        current_version: String::new(),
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
        used_gh_auth: false,
        message: if en {
            format!("Failed to run update check: {}", e)
        } else {
            format!("Gagal menjalankan pengecekan update: {}", e)
        },
    })
}

#[cfg(target_os = "windows")]
fn spawn_silent_update_helper(installer: &Path, is_msi: bool) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;

    let current_pid = std::process::id().to_string();
    let current_exe = std::env::current_exe().ok();
    let install_dir = current_exe
        .as_ref()
        .and_then(|p| p.parent())
        .map(|p| p.to_path_buf());

    let script = r#"
$ErrorActionPreference = 'SilentlyContinue'
$oldPid = 0
[void][int]::TryParse($env:RLS_OLD_PID, [ref]$oldPid)
$installer = $env:RLS_INSTALLER
$exePath = $env:RLS_EXE_PATH
$installDir = $env:RLS_INSTALL_DIR
$isMsi = ($env:RLS_IS_MSI -eq '1')

if ($oldPid -gt 0) {
  $deadline = (Get-Date).AddSeconds(12)
  while ((Get-Date) -lt $deadline) {
    $proc = Get-Process -Id $oldPid -ErrorAction SilentlyContinue
    if (-not $proc) { break }
    Start-Sleep -Milliseconds 250
  }
  $still = Get-Process -Id $oldPid -ErrorAction SilentlyContinue
  if ($still) {
    Stop-Process -Id $oldPid -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 500
  }
}

Start-Sleep -Milliseconds 400

if ($installer -and (Test-Path -LiteralPath $installer)) {
  Unblock-File -LiteralPath $installer -ErrorAction SilentlyContinue
  if ($isMsi) {
    $p = Start-Process -FilePath 'msiexec.exe' -ArgumentList @('/i', "`"$installer`"", '/qn', '/norestart') -WindowStyle Hidden -PassThru -Wait
  } else {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $installer
    if ($installDir -and (Test-Path -LiteralPath $installDir)) {
      $psi.Arguments = "/S /D=$installDir"
    } else {
      $psi.Arguments = "/S"
    }
    $psi.UseShellExecute = $true
    $psi.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
    $p = [System.Diagnostics.Process]::Start($psi)
    if ($p) {
      $p.WaitForExit()
    }
  }
  Start-Sleep -Milliseconds 700
  try {
    Remove-Item -LiteralPath $installer -Force -ErrorAction SilentlyContinue
  } catch {}
}

$launchTarget = $null
$candidates = @()
if ($exePath) { $candidates += $exePath }
if ($installDir) {
  $candidates += (Join-Path $installDir 'BeamNG RLS Mechanic Companion.exe')
}
if ($env:LOCALAPPDATA) {
  $candidates += (Join-Path $env:LOCALAPPDATA 'BeamNG RLS Mechanic Companion\BeamNG RLS Mechanic Companion.exe')
  $candidates += (Join-Path $env:LOCALAPPDATA 'Programs\BeamNG RLS Mechanic Companion\BeamNG RLS Mechanic Companion.exe')
  $candidates += (Join-Path $env:LOCALAPPDATA 'Programs\beamng-rls-mechanic-companion\BeamNG RLS Mechanic Companion.exe')
}
if ($env:ProgramFiles) {
  $candidates += (Join-Path $env:ProgramFiles 'BeamNG RLS Mechanic Companion\BeamNG RLS Mechanic Companion.exe')
}

$waitDeadline = (Get-Date).AddSeconds(6)
while (-not $launchTarget -and (Get-Date) -lt $waitDeadline) {
  foreach ($cand in $candidates) {
    if ($cand -and (Test-Path -LiteralPath $cand)) {
      $launchTarget = $cand
      break
    }
  }
  if (-not $launchTarget) {
    Start-Sleep -Milliseconds 250
  }
}

if ($launchTarget) {
  $wd = Split-Path -Parent $launchTarget
  Start-Process -FilePath $launchTarget -WorkingDirectory $wd
}
"#;

    let mut cmd = std::process::Command::new("powershell");
    cmd.args([
        "-NoProfile",
        "-NonInteractive",
        "-WindowStyle",
        "Hidden",
        "-Command",
        script,
    ])
    .env("RLS_OLD_PID", current_pid)
    .env("RLS_INSTALLER", installer)
    .env("RLS_IS_MSI", if is_msi { "1" } else { "0" })
    .creation_flags(CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP);

    let strip_verbatim = |p: &Path| -> String {
        let s = p.to_string_lossy();
        s.strip_prefix(r"\\?\").unwrap_or(&s).to_string()
    };

    if let Some(exe) = &current_exe {
        cmd.env("RLS_EXE_PATH", strip_verbatim(exe));
    } else {
        cmd.env_remove("RLS_EXE_PATH");
    }

    if let Some(dir) = &install_dir {
        cmd.env("RLS_INSTALL_DIR", strip_verbatim(dir));
    } else {
        cmd.env_remove("RLS_INSTALL_DIR");
    }

    cmd.spawn()
        .map(|_| ())
        .map_err(|e| format!("{}", e))
}

#[tauri::command]
async fn download_and_install_update(
    app: AppHandle,
    asset_url: String,
    asset_api_url: Option<String>,
    file_name: String,
    lang: Option<String>,
) -> InstallUpdateResult {
    let en = lang.as_deref() == Some("en");
    tauri::async_runtime::spawn_blocking(move || {
        if !is_allowed_github_url(&asset_url) {
            return InstallUpdateResult {
                ok: false,
                message: if en {
                    "Download URL is not allowed (not from the official GitHub repository).".to_string()
                } else {
                    "URL download tidak diizinkan (bukan dari repo resmi GitHub).".to_string()
                },
            };
        }

        let safe_name = match sanitize_installer_filename(&file_name) {
            Some(n) => n,
            None => {
                return InstallUpdateResult {
                    ok: false,
                    message: if en {
                        "Invalid installer file name.".to_string()
                    } else {
                        "Nama file installer tidak valid.".to_string()
                    },
                };
            }
        };

        let update_dir = std::env::temp_dir().join("BeamNG-RLS-Update");
        if let Err(e) = fs::create_dir_all(&update_dir) {
            return InstallUpdateResult {
                ok: false,
                message: if en {
                    format!("Failed to create temporary update folder: {}", e)
                } else {
                    format!("Gagal membuat folder sementara: {}", e)
                },
            };
        }
        let dest = update_dir.join(&safe_name);

        let token = try_get_gh_token();
        let dl_res = if let (Some(tok), Some(api_url)) = (token.as_deref(), asset_api_url.as_deref()) {
            if is_allowed_github_url(api_url) {
                download_file_ps(api_url, &dest, Some(tok), true, en)
                    .or_else(|_| download_file_ps(&asset_url, &dest, Some(tok), false, en))
            } else {
                download_file_ps(&asset_url, &dest, None, false, en)
            }
        } else {
            download_file_ps(&asset_url, &dest, None, false, en)
        };

        if let Err(err) = dl_res {
            return InstallUpdateResult {
                ok: false,
                message: if en {
                    format!("Failed to download update: {}", err)
                } else {
                    format!("Gagal mengunduh update: {}", err)
                },
            };
        }

        let file_size = fs::metadata(&dest).map(|m| m.len()).unwrap_or(0);
        if file_size < 100_000 {
            let _ = fs::remove_file(&dest);
            return InstallUpdateResult {
                ok: false,
                message: if en {
                    "Downloaded installer is incomplete or corrupted. Please try again.".to_string()
                } else {
                    "File installer yang terunduh tidak lengkap atau rusak. Silakan coba lagi.".to_string()
                },
            };
        }

        #[cfg(target_os = "windows")]
        {
            let is_msi = safe_name.to_ascii_lowercase().ends_with(".msi");
            return match spawn_silent_update_helper(&dest, is_msi) {
                Ok(()) => {
                    thread::spawn(move || {
                        thread::sleep(std::time::Duration::from_millis(450));
                        app.exit(0);
                    });
                    InstallUpdateResult {
                        ok: true,
                        message: if en {
                            format!(
                                "Update {} downloaded. Restarting automatically to finish installation...",
                                safe_name
                            )
                        } else {
                            format!(
                                "Update {} berhasil diunduh. Aplikasi akan restart otomatis untuk memasang update...",
                                safe_name
                            )
                        },
                    }
                }
                Err(e) => InstallUpdateResult {
                    ok: false,
                    message: if en {
                        format!("Downloaded installer, but failed to start silent updater: {}", e)
                    } else {
                        format!("File terunduh, tapi gagal menjalankan updater otomatis: {}", e)
                    },
                },
            };
        }

        #[cfg(not(target_os = "windows"))]
        {
            let _ = app;
            InstallUpdateResult {
                ok: false,
                message: if en {
                    "Automatic updates are only available on Windows.".to_string()
                } else {
                    "Instalasi otomatis hanya tersedia di Windows.".to_string()
                },
            }
        }
    })
    .await
    .unwrap_or_else(|e| InstallUpdateResult {
        ok: false,
        message: if en {
            format!("Update interrupted: {}", e)
        } else {
            format!("Proses update terhenti: {}", e)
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
        .setup(move |app| {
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
        assert!(is_allowed_github_url(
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
}
