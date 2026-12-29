#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Serialize;
use serde_json::{json, Value};
use std::fs;
use std::net::UdpSocket;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, State};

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
        "oilPressureBar": (oil_pressure * 100.0).round() / 100.0,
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
                        *err_slot = Some(format!("Port 4444 tidak bisa dibuka: {}", e));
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
                        *err_slot = Some(format!("Port 4446 tidak bisa dibuka: {}", e));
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

fn find_beamng_user_dirs() -> Vec<PathBuf> {
    let mut results = Vec::new();
    let local_app_data = std::env::var("LOCALAPPDATA").unwrap_or_default();
    if local_app_data.is_empty() {
        return results;
    }

    let candidates = [
        Path::new(&local_app_data).join("BeamNG.drive"),
        Path::new(&local_app_data).join("BeamNG").join("BeamNG.drive"),
    ];

    for base in &candidates {
        if !base.exists() {
            continue;
        }
        let latest = base.join("latest");
        if latest.is_dir() {
            results.push(latest);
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
            }
        }
    }

    results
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

#[tauri::command]
fn install_beamng_lua(lua_content: String) -> InstallLuaResult {
    let dirs = find_beamng_user_dirs();
    if dirs.is_empty() {
        return InstallLuaResult {
            ok: false,
            installed_paths: vec![],
            message: "Folder user BeamNG.drive tidak ditemukan otomatis di %LOCALAPPDATA%. Download file rls_telemetry_sender.lua lalu taruh manual ke lua\\vehicle\\extensions\\auto\\.".to_string(),
        };
    }

    let mut installed = Vec::new();
    let mut last_err = String::new();
    for dir in dirs {
        let target_dir = dir.join("lua").join("vehicle").join("extensions").join("auto");
        if let Err(e) = fs::create_dir_all(&target_dir) {
            last_err = e.to_string();
            continue;
        }
        let target_file = target_dir.join("rls_telemetry_sender.lua");
        match fs::write(&target_file, lua_content.as_bytes()) {
            Ok(_) => installed.push(target_file.to_string_lossy().to_string()),
            Err(e) => last_err = e.to_string(),
        }
    }

    if installed.is_empty() {
        InstallLuaResult {
            ok: false,
            installed_paths: vec![],
            message: format!("Gagal menulis file ekstensi Lua: {}", last_err),
        }
    } else {
        InstallLuaResult {
            ok: true,
            installed_paths: installed.clone(),
            message: format!(
                "Berhasil dipasang ke {} lokasi BeamNG! Tinggal restart/spawn ulang mobil di BeamNG.",
                installed.len()
            ),
        }
    }
}

#[tauri::command]
fn open_beamng_lua_folder() -> bool {
    let dirs = find_beamng_user_dirs();
    if let Some(first) = dirs.first() {
        let target = first.join("lua").join("vehicle").join("extensions").join("auto");
        let _ = fs::create_dir_all(&target);
        #[cfg(target_os = "windows")]
        {
            let _ = std::process::Command::new("explorer").arg(&target).spawn();
            return true;
        }
    }
    false
}

fn main() {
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
            install_beamng_lua,
            open_beamng_lua_folder
        ])
        .run(tauri::generate_context!())
        .expect("Gagal menjalankan BeamNG RLS Mechanic Companion");
}
