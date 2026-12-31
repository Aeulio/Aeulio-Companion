# Matriks Command IPC — Aeulio Companion

**Terakhir diperbarui:** 2026-12-31 (Tahap 2)  
**File Rust:** `src-tauri/src/main.rs`  
**Bridge Frontend:** `src/utils/tauriBridge.ts`  
**Capability Aktif:** `src-tauri/capabilities/default.json` (`windows: ["main"]`, `permissions: ["core:event:allow-listen", "core:event:allow-unlisten"]`)

---

## 1. Pemetaan Command Kustom (`#[tauri::command]`)

| Frontend Wrapper (`src/utils/tauriBridge.ts`) | Pemanggil UI / Hook | Rust Command (`src-tauri/src/main.rs`) | Plugin / API Rust | Input & Validasi | Risiko Sebelumnya -> Sesudah |
|---|---|---|---|---|---|
| `fetchNativeUdpStatus()` | `useLiveTelemetry.ts`, `SettingsPage.tsx` | `get_udp_status` | `tauri::State<Arc<UdpState>>`, atomic reads, `Mutex::lock().ok()` | Tidak ada input user | Low -> Low (read-only, aman dari panic mutex poisoning) |
| `pickBeamngLuaFolder(initialPath?, lang?)` | `SettingsPage.tsx` | `pick_beamng_lua_folder` | `spawn_blocking`, Windows `powershell.exe` (`FolderBrowserDialog`) via env var | `initial_path`: divalidasi `validate_existing_dir_path` (≤512, absolut, non-kontrol, bebas `..`, `canonicalize`, `is_dir`, non-system dir); `lang`: `== Some("en")`; `powershell.exe` resolved dari `%WINDIR%`; stderr disanitasi | Medium -> Low (env var mencegah injeksi shell, path divalidasi) |
| `installBeamngLuaExtension(lang?, customPath?)` | `App.tsx`, `SettingsPage.tsx` | `install_beamng_lua` | `include_str!("../resources/rls_telemetry_sender.lua")`, `std::fs`, `atomic_write_file` | Konten Lua tidak lagi diterima dari frontend; `custom_path`: `validate_existing_dir_path` + `ensure_no_symlink_components_within`; tulis atomik (temp sibling + `sync_all` + `rename`); `info.json` memakai `env!("CARGO_PKG_VERSION")`; cleanup legacy hanya jika `file_type().is_file()` | **High** -> Low |
| `openBeamngLuaFolder(customPath?)` | `SettingsPage.tsx` | `open_beamng_lua_folder` | `std::fs::create_dir_all`, Windows `explorer.exe` | `custom_path`: `validate_existing_dir_path` + `ensure_no_symlink_components_within`; `explorer.exe` resolved dari `%WINDIR%`; menolak path kosong atau diawali `-`/`/` | Medium -> Low |
| `checkGithubUpdate(...)` | `SettingsPage.tsx` | `check_github_update` | `spawn_blocking`, Windows `powershell.exe`, optional `gh auth token` | URL API konstanta `GITHUB_LATEST_API`; error/auth handling | High (Tahap 3: `SEC-03` auth token) -> **Deferred ke Tahap 3** |
| `downloadAndInstallUpdate(...)` | `SettingsPage.tsx` | `download_and_install_update` | `spawn_blocking`, Windows `powershell.exe`, `msiexec.exe` / NSIS installer | `asset_url` & `asset_api_url` kini lolos `is_allowed_github_url` ketat; `file_name` disanitasi `sanitize_installer_filename` | **High** (Tahap 3: `SEC-02`/`SEC-03` tanpa hash/signature verification) -> **Deferred ke Tahap 3** (URL validator sudah diperketat) |
| `openExternalUrl(url)` | `SettingsPage.tsx` | `open_external_url` | Windows `explorer.exe` (`%WINDIR%`) | Rust & web fallback memvalidasi `is_allowed_github_url` / `isAllowedGithubUrl` (https, ≤2048, ASCII bersih, tanpa userinfo/port, tanpa `..`/`%2e`/`%2f`/`%5c`, owner/repo eksak) | Medium/Low -> Low (catatan: alias `Aeulio/Companion-BeamNG` menunggu konfirmasi user) |

---

## 2. Event IPC (Backend -> Frontend)

| Event Name | Emitter (Rust) | Listener (Frontend) | Permission Dibutuhkan | Catatan |
|---|---|---|---|---|
| `beamng-telemetry` | `spawn_udp_listeners` (`app_clone.emit`) pada port UDP 4444 & 4446 | `listenNativeTelemetry()` di `src/utils/tauriBridge.ts` <- `src/hooks/useLiveTelemetry.ts` | `core:event:allow-listen`, `core:event:allow-unlisten` | Validasi & pembatasan laju paket UDP dijadwalkan pada **Tahap 5** (`SEC-06`) |

---

## 3. Plugin Tauri Eksternal

- **Tidak ada** plugin Tauri eksternal (`tauri-plugin-fs`, `tauri-plugin-shell`, `tauri-plugin-http`, `tauri-plugin-dialog`, `tauri-plugin-updater`, dll.) di `src-tauri/Cargo.toml`.
- Frontend hanya mengimpor `@tauri-apps/api/core` (`invoke`) dan `@tauri-apps/api/event` (`listen`).
- `assetProtocol` tidak diaktifkan di `src-tauri/tauri.conf.json`.

---

## 4. Pemeriksaan Konsistensi Otomatis

Diperiksa oleh `src/utils/tauriSecurity.test.ts`:
- Himpunan command yang dipanggil via `invoke(...)` di `src/utils/tauriBridge.ts` **persis sama** dengan himpunan `#[tauri::command]` dan `tauri::generate_handler![...]` di `src-tauri/src/main.rs` (7 command).
- `install_beamng_lua` tidak lagi memiliki parameter `lua_content` maupun argumen `luaContent` di bridge TypeScript.
- `src-tauri/resources/rls_telemetry_sender.lua` identik byte-per-byte dengan `BEAMNG_LUA_TELEMETRY_SCRIPT`.
