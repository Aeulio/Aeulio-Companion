# Verifikasi Tahap 2 — Tauri Security & IPC Hardening

**Tanggal:** 2026-12-31  
**Lingkungan:** Google AI Studio (Linux container — Bun, Node, TypeScript, Vite; **tanpa** `cargo`, `rustc`, `gh`, dan Windows WebView2).

---

## 1. Pemeriksaan yang Berhasil di Google AI Studio

| Pemeriksaan | Perintah / Tool | Hasil |
|---|---|---|
| TypeScript lint | `bun run lint` (`tsc --noEmit`) | **PASS** (exit 0) |
| TypeScript strict mode | `npx tsc --noEmit --strict` | **PASS** (exit 0) |
| Frontend + Security contract tests | `bunx tsx --test src/utils/*.test.ts` | **PASS** (`60/60 passed`, `fail 0`, `2477.39ms`) |
| Vite production build | `bun run build` | **PASS** (`built in 789ms`, 1701 modul, PWA `16 entries`) |
| JSON config parse | `JSON.parse` pada `src-tauri/tauri.conf.json` & `src-tauri/capabilities/default.json` | **PASS** (`JSON configs valid`) |
| Applet build check | `compile_applet` | **PASS** (`Build succeeded`) |
| Applet lint check | `lint_applet` | **PASS** (`$ tsc --noEmit`) |
| Konsistensi IPC & embedded Lua | Tercakup dalam `src/utils/tauriSecurity.test.ts` | **PASS** (5/5 tes baru lulus) |

### Catatan Non-Blocking dari Vite Build
- Peringatan bawaan Vite 8: `__dirname` di `vite.config.ts:158:40` (akan diganti `import.meta.dirname` di luar scope Tahap 2).
- Peringatan ukuran chunk: `dist/assets/index-ComkPy73.js` (`1,029.06 kB`, gzip `272.32 kB`).

---

## 2. Pemeriksaan yang Gagal
- **Tidak ada** pemeriksaan yang gagal di Google AI Studio.

---

## 3. Pemeriksaan yang Belum Dapat Dijalankan (NOT VERIFIED IN AI STUDIO)

| Pemeriksaan | Alasan | Status |
|---|---|---|
| `cargo check` / `cargo clippy` | Toolchain Rust (`cargo`, `rustc`) tidak tersedia di container AI Studio | **NOT VERIFIED IN AI STUDIO** |
| `cargo test` (termasuk 5 unit test Rust baru di `src-tauri/src/main.rs`) | Toolchain Rust tidak tersedia | **NOT VERIFIED IN AI STUDIO** |
| `cargo audit` | Toolchain Rust tidak tersedia | **NOT VERIFIED IN AI STUDIO** |
| Tauri v2 desktop build (`bunx @tauri-apps/cli@2 build`) & validasi schema `capabilities/default.json` oleh `tauri-build` | Toolchain Rust/Windows tidak tersedia | **NOT VERIFIED IN AI STUDIO** |
| Runtime WebView2 CSP enforcement (produksi & dev) | Memerlukan Windows WebView2 | **NOT VERIFIED IN AI STUDIO** |
| Installer NSIS (`.exe`) & MSI + uji instalasi Lua pada Windows | Memerlukan GitHub Actions Windows runner & PC Windows | **NOT VERIFIED IN AI STUDIO** |

---

## 4. Langkah Verifikasi Wajib di GitHub Actions & Windows (Setelah Push)

1. **Kompilasi & Tes Rust (`src-tauri/`)**
   - `cargo check --manifest-path src-tauri/Cargo.toml --locked` (atau buat/commit `Cargo.lock` lebih dulu jika belum ada)
   - `cargo test --manifest-path src-tauri/Cargo.toml`
   - `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` (atau tinjau warning baru pada helper Tahap 2)
2. **Build Windows Tauri 2**
   - Jalankan workflow `build-windows.yml` dan pastikan `tauri-build` menerima:
     - `src-tauri/tauri.conf.json` (`app.security.csp` & `app.security.devCsp`)
     - `src-tauri/capabilities/default.json` (`core:event:allow-listen`, `core:event:allow-unlisten`)
     - `include_str!("../resources/rls_telemetry_sender.lua")`
3. **Uji Manual Regresi di Aplikasi Windows (.exe/.msi)**
   - **Boot & UI Rendering**: Pastikan font Google Fonts (`Chakra Petch`, `IBM Plex Sans`, `JetBrains Mono`), slider fill dinamis, SVG alignment, dan CSS berjalan normal tanpa diblokir CSP di DevTools WebView2 (klik kanan -> Inspect -> tab Console).
   - **Live Telemetry (UDP 4444 & 4446)**: Pastikan `beamng-telemetry` tetap diterima frontend (`core:event:allow-listen` / `allow-unlisten`) dan counter `4444`/`4446` terus bertambah saat BeamNG berjalan.
   - **Install Lua Extension (Auto & Custom)**:
     - Auto-install ke folder default BeamNG berhasil, membuat `rls_telemetry_sender.lua` & `info.json` (`"version": "1.1.3"`).
     - Memilih folder kustom via **Pilih Folder & Pasang Lua** (`pick_beamng_lua_folder`) berhasil.
     - Memilih folder sistem (mis. `C:\Windows`) atau file (bukan folder) ditolak dengan pesan error yang ramah.
     - **Buka Folder Lua** (`open_beamng_lua_folder`) membuka Windows Explorer ke folder mod yang benar.
   - **Cek Update & Buka GitHub**: Pastikan `check_github_update` berfungsi dan tombol **Buka GitHub** membuka halaman `https://github.com/Aeulio/Aeulio-Companion/releases` di browser.
   - **Service Worker Cleanup**: Pastikan pembersihan `sw.js` di WebView2 tidak diblokir oleh `worker-src 'self'`.
   - **Dev Mode (opsional)**: Bila menjalankan `bunx tauri dev`, pastikan `devCsp` tidak memblokir HMR/preamble Vite di `http://localhost:3000`.
