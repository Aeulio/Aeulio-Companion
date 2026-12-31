# Audit Keamanan Tauri 2 & IPC — Tahap 2 (Aeulio Companion)

**Tanggal:** 2026-12-31  
**Cakupan:** Content Security Policy (CSP), Tauri Capabilities & Permissions, IPC Command Security, Lua Extension Installation, External URL Validation, dan Error Handling pada `src-tauri/src/main.rs`.  
**Di luar cakupan (ditangani tahap lain):** Self-updater/Ed25519 signing/GitHub auth (`Tahap 3`), integritas storage/parser frontend (`Tahap 4`), refactor WebSocket/UDP telemetry (`Tahap 5`), hardening workflow GitHub Actions (`Tahap 6`).

---

## 1. Ringkasan Kondisi Sebelum vs Sesudah

| Area | Sebelum (Before) | Sesudah (After) |
|---|---|---|
| Production CSP (`src-tauri/tauri.conf.json`) | `"csp": null` (tidak aktif) | CSP ketat tanpa `unsafe-eval`, `script-src 'self'`, `connect-src` terbatas ke IPC lokal |
| Dev CSP (`src-tauri/tauri.conf.json`) | Tidak ada | `devCsp` khusus Vite dev server (`localhost:3000` / `127.0.0.1:3000`) |
| Capabilities (`src-tauri/capabilities/default.json`) | `core:default` (akses luas ke window/webview/menu/tray/path/resources/app/emit) | Least-privilege: hanya `core:event:allow-listen` & `core:event:allow-unlisten` |
| Konten Lua IPC (`install_beamng_lua`) | WebView mengirim `lua_content: String` arbitrer tanpa batas ukuran | Script resmi disematkan di Rust (`include_str!("../resources/rls_telemetry_sender.lua")`), parameter `lua_content` dihapus |
| Validasi Path (`install_beamng_lua`, `open_beamng_lua_folder`, `pick_beamng_lua_folder`, `startup.ini`) | Hanya cek `exists()`, tanpa batas panjang, tanpa blokir `..` / folder sistem / symlink | `validate_existing_dir_path` (batas 512 karakter, non-kontrol, absolut, bebas `..`, `canonicalize`, `is_dir`, blokir folder sistem & root drive) + `ensure_no_symlink_components_within` |
| Penulisan File Lua & `info.json` | `fs::write` langsung (risiko file parsial & symlink), versi hardcoded `"1.1.3"` | `atomic_write_file` (temp sibling file + `sync_all` + `rename`), cek symlink & regular file, versi dari `env!("CARGO_PKG_VERSION")` |
| Penghapusan Legacy Lua | `legacy_loose.exists()` lalu `remove_file` | Validasi confinement + `symlink_metadata().file_type().is_file()` sebelum hapus |
| Eksekusi Executable Windows (`powershell`, `explorer`) | Memanggil nama relatif via `PATH` | `resolve_windows_system_exe` memakai `%WINDIR%` / `%SystemRoot%` bila tersedia |
| Validasi URL GitHub (`is_allowed_github_url` & `isAllowedGithubUrl`) | Prefix `starts_with` (lolos path traversal `..` & `%2e%2e`) | Parser URL ketat (panjang ≤ 2048, ASCII bersih, `https://`, tanpa userinfo/port, tolak `.`/`..`/`%2e`/`%2f`/`%5c`, cocok segmen owner/repo eksak) |
| Fallback Browser `openExternalUrl` (`src/utils/tauriBridge.ts`) | Tidak memvalidasi allowlist | Memanggil `isAllowedGithubUrl(url)` sebelum `<a>.click()` |

---

## 2. Daftar Temuan & Klasifikasi

| ID | Severity | Status Verifikasi | Status Perbaikan | Ringkasan Temuan |
|---|---|---|---|---|
| `SEC-01` | **High** | Confirmed | **Fixed** | `src-tauri/tauri.conf.json` menyetel `"csp": null`. Diperbaiki dengan CSP produksi ketat + `devCsp`. |
| `SEC-04A` | **High** | Confirmed | **Fixed** | `install_beamng_lua` menerima `lua_content` arbitrer dari WebView. Diperbaiki dengan `include_str!` di sisi Rust dan penghapusan argumen IPC. |
| `SEC-04B` | **Medium** | Confirmed | **Fixed** | Path arbitrer tanpa cek `is_dir()`, `..`, symlink, batas panjang, atau penulisan atomik pada `install_beamng_lua`, `open_beamng_lua_folder`, `pick_beamng_lua_folder`, dan `read_startup_ini_user_path`. |
| `SEC-05` | **Medium** | Confirmed | **Fixed** | `is_allowed_github_url` (Rust) dan `isAllowedGithubUrl` (TS) memakai pencocokan prefix `starts_with` sehingga rentan terhadap `..` / `%2e%2e` traversal. |
| `CAP-01` | **Medium** | Confirmed | **Fixed** | `src-tauri/capabilities/default.json` memakai `core:default` padahal frontend hanya menggunakan `listen`/`unlisten` event. |
| `WIN-01` | **Low** | Confirmed | **Fixed** | Pemanggilan `powershell` dan `explorer` di Windows memakai nama relatif (`PATH`). Diperbaiki dengan `resolve_windows_system_exe`. |
| `SEC-07` | **Low** | Confirmed | **Fixed** | Fallback browser `openExternalUrl` di `src/utils/tauriBridge.ts` tidak memeriksa allowlist URL. |
| `ERR-01` | **Low** | Confirmed | **Fixed** | Pesan error OS/PowerShell dikembalikan tanpa sanitasi karakter kontrol/batas panjang, dan `info.json` menulis versi hardcoded `"1.1.3"` serta menelan error. |
| `SEC-05B` | **Low** | Confirmed | **Not Fixed** (perlu konfirmasi user) | `ALLOWED_GITHUB_REPOS` masih mencantumkan alias lama `Aeulio/Companion-BeamNG` (masih diuji oleh `src/utils/appUpdate.test.ts`). |
| `SEC-02` | **High** | Confirmed | **Deferred (Tahap 3)** | Self-updater (`download_and_install_update`, `spawn_silent_update_helper`) belum memverifikasi SHA-256/Ed25519/Authenticode. |
| `SEC-03` | **High** | Confirmed | **Deferred (Tahap 3)** | Pengambilan `gh auth token` otomatis dan pengiriman ke PowerShell `-MaximumRedirection 10`. |
| `SEC-06` | **Medium** | Confirmed | **Deferred (Tahap 5)** | Listener UDP 4444/4446 tanpa shutdown flag/timeout/rate-limit, serta validasi JSON non-objek. |
| `FONT-01` | **Informational** | Confirmed | **Not Fixed** (opsional) | `index.html` masih memuat Google Fonts secara eksternal; CSP mengizinkan `fonts.googleapis.com` dan `fonts.gstatic.com`. Self-hosting font dapat menghilangkan ketergantungan eksternal agar 100% offline. |

---

## 3. Alasan Setiap Directive CSP Produksi

```text
default-src 'self';
script-src 'self';
style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
font-src 'self' https://fonts.gstatic.com;
img-src 'self' data:;
connect-src 'self' ipc: http://ipc.localhost https://ipc.localhost;
worker-src 'self';
object-src 'none';
media-src 'none';
frame-src 'none';
base-uri 'self';
form-action 'none'
```

- `default-src 'self'`: menolak semua jenis resource eksternal secara default.
- `script-src 'self'`: hanya menjalankan bundle Vite lokal tanpa `'unsafe-eval'` dan tanpa `'unsafe-inline'`. Tauri 2 otomatis menyertakan hash/nonce untuk skrip bootstrap internalnya saat build.
- `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`: React merender lebih dari 20 properti `style={{ ... }}` dinamis (slider fill, bar pedal, posisi indikator AFR, rotasi roda SVG pada `AlignmentTab`, dll.) dan `index.html` memuat stylesheet Google Fonts.
- `font-src 'self' https://fonts.gstatic.com`: dibutuhkan oleh `@font-face` dari Google Fonts di `index.html`.
- `img-src 'self' data:`: mengizinkan ikon/aset lokal dan URI `data:` bila diperlukan oleh SVG/CSS. Tidak ada gambar eksternal.
- `connect-src 'self' ipc: http://ipc.localhost https://ipc.localhost`: dibutuhkan oleh IPC Tauri 2 di WebView2 Windows. Tidak menyertakan `https://api.github.com`, `ws://`, maupun endpoint Gemini karena:
  - Desktop Tauri mengecek update melalui backend Rust (`check_github_update`), bukan `fetch()` dari browser.
  - Desktop Tauri menerima telemetri melalui event Rust UDP (`beamng-telemetry`), bukan WebSocket. Input WebSocket di `TelemetryTab.tsx` hanya dirender pada mode web/PWA (`!inDesktopApp`).
  - Tidak ada pemanggilan API Gemini di `src/` maupun `src-tauri/`.
- `worker-src 'self'`: dibutuhkan untuk pembersihan Service Worker lama (`src/main.tsx` -> `sw.js`).
- `object-src 'none'`, `media-src 'none'`, `frame-src 'none'`: fitur plugin/embed/media/iframe tidak digunakan.
- `base-uri 'self'`, `form-action 'none'`: mencegah hijacking URL relatif dan pengiriman form lintas origin.
- Catatan `frame-ancestors`: tidak disisipkan di string CSP meta karena sebagian engine mengabaikannya di `<meta http-equiv>` dan memunculkan peringatan konsol; framing eksternal tidak terekspos pada desktop WebView.

---

## 4. Verifikasi & Risiko Tersisa

- `src-tauri/resources/rls_telemetry_sender.lua` disinkronkan identik byte-per-byte dengan `BEAMNG_LUA_TELEMETRY_SCRIPT` (`src/data/telemetryScripts.ts`) dan dijaga oleh tes otomatis `src/utils/tauriSecurity.test.ts`.
- Windows directory junction (reparse point `0x0400`) di dalam folder BeamNG sengaja **tidak** ditolak secara blanket karena dapat memengaruhi folder OneDrive cloud placeholder; deteksi symlink standar (`meta.file_type().is_symlink()`) aktif pada setiap komponen path di dalam `base_dir`.
- Pada Windows, `open_external_url` tetap menggunakan `explorer.exe` dengan path absolut dari `%WINDIR%` setelah URL lolos validasi ketat `is_allowed_github_url`.
- `devCsp` mengizinkan `'unsafe-inline'` pada `script-src` khusus saat `tauri dev` agar preamble React Fast Refresh milik Vite tetap berjalan tanpa mengganggu produksi.
