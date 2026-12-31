import {
  APP_VERSION,
  BUILD_RUN,
  BUILD_SHA,
  GITHUB_RELEASES_URL,
  InstallUpdateResult,
  UpdateCheckResult,
  checkGithubUpdateWeb,
  isAllowedGithubUrl,
} from './appUpdate';

export interface NativeUdpStatus {
  listening4444: boolean;
  listening4446: boolean;
  outgaugePackets: number;
  extendedPackets: number;
  lastOutgaugeMs: number;
  lastExtendedMs: number;
  error4444: string | null;
  error4446: string | null;
}

export interface InstallLuaResult {
  ok: boolean;
  installedPaths: string[];
  message: string;
}

export interface PickFolderResult {
  cancelled: boolean;
  path?: string | null;
  error?: string | null;
}

export interface BrowserLuaInstallResult {
  ok: boolean;
  cancelled?: boolean;
  blockedByFrame?: boolean;
  installedPath?: string;
  message: string;
}

interface FsWritableLike {
  write: (data: string) => Promise<void>;
  close: () => Promise<void>;
}

interface FsFileHandleLike {
  createWritable: () => Promise<FsWritableLike>;
}

interface FsDirectoryHandleLike {
  name: string;
  getDirectoryHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<FsDirectoryHandleLike>;
  getFileHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<FsFileHandleLike>;
}

export async function installBeamngLuaViaBrowserPicker(
  luaContent: string,
  lang: 'en' | 'id' = 'id'
): Promise<BrowserLuaInstallResult> {
  const en = lang === 'en';
  const win = typeof window !== 'undefined'
    ? (window as unknown as {
        showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FsDirectoryHandleLike>;
      })
    : undefined;

  if (!win?.showDirectoryPicker) {
    return {
      ok: false,
      blockedByFrame: true,
      message: en
        ? 'Your browser does not support direct folder picking. Downloaded rls_telemetry_sender.lua so you can place it in <BeamNG Folder>\\lua\\vehicle\\extensions\\auto\\.'
        : 'Browser ini belum mendukung pemilihan folder langsung. File rls_telemetry_sender.lua sudah diunduh agar bisa kamu taruh ke <Folder BeamNG>\\lua\\vehicle\\extensions\\auto\\.',
    };
  }

  try {
    const rootHandle = await win.showDirectoryPicker({ mode: 'readwrite' });
    const nameLower = rootHandle.name.toLowerCase();

    let targetDir = rootHandle;
    let relativeTrail = rootHandle.name;

    if (nameLower === 'auto') {
      targetDir = rootHandle;
    } else if (nameLower === 'extensions') {
      targetDir = await rootHandle.getDirectoryHandle('auto', { create: true });
      relativeTrail = `${rootHandle.name}\\auto`;
    } else if (nameLower === 'vehicle') {
      const ext = await rootHandle.getDirectoryHandle('extensions', { create: true });
      targetDir = await ext.getDirectoryHandle('auto', { create: true });
      relativeTrail = `${rootHandle.name}\\extensions\\auto`;
    } else if (nameLower === 'lua') {
      const veh = await rootHandle.getDirectoryHandle('vehicle', { create: true });
      const ext = await veh.getDirectoryHandle('extensions', { create: true });
      targetDir = await ext.getDirectoryHandle('auto', { create: true });
      relativeTrail = `${rootHandle.name}\\vehicle\\extensions\\auto`;
    } else {
      const lua = await rootHandle.getDirectoryHandle('lua', { create: true });
      const veh = await lua.getDirectoryHandle('vehicle', { create: true });
      const ext = await veh.getDirectoryHandle('extensions', { create: true });
      targetDir = await ext.getDirectoryHandle('auto', { create: true });
      relativeTrail = `${rootHandle.name}\\lua\\vehicle\\extensions\\auto`;
    }

    const fileHandle = await targetDir.getFileHandle('rls_telemetry_sender.lua', {
      create: true,
    });
    const writable = await fileHandle.createWritable();
    await writable.write(luaContent);
    await writable.close();

    const fullPath = `${relativeTrail}\\rls_telemetry_sender.lua`;
    return {
      ok: true,
      installedPath: fullPath,
      message: en
        ? `Installed to ${fullPath}. Reset or respawn your car in BeamNG if the game is open.`
        : `Berhasil dipasang ke ${fullPath}. Reset atau respawn mobil di BeamNG kalau game sudah terbuka.`,
    };
  } catch (err) {
    const errName = err instanceof DOMException ? err.name : '';
    if (errName === 'AbortError') {
      return {
        ok: false,
        cancelled: true,
        message: '',
      };
    }
    return {
      ok: false,
      blockedByFrame: true,
      message: en
        ? 'Embedded preview frames block direct folder writing from the browser. Downloaded rls_telemetry_sender.lua automatically; place it in <BeamNG Folder>\\lua\\vehicle\\extensions\\auto\\, or use the Windows (.exe) app.'
        : 'Preview iframe memblokir akses tulis folder langsung dari browser. File rls_telemetry_sender.lua sudah diunduh otomatis; pindahkan ke <Folder BeamNG>\\lua\\vehicle\\extensions\\auto\\, atau pakai aplikasi Windows (.exe).',
    };
  }
}

const BEAMNG_LUA_DIR_STORAGE_KEY = 'beamng_rls_lua_dir_v1';

export function getSavedBeamngLuaFolder(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.localStorage.getItem(BEAMNG_LUA_DIR_STORAGE_KEY);
    return val && val.trim().length > 0 ? val.trim() : null;
  } catch {
    return null;
  }
}

export function setSavedBeamngLuaFolder(path: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (path && path.trim().length > 0) {
      window.localStorage.setItem(BEAMNG_LUA_DIR_STORAGE_KEY, path.trim());
    } else {
      window.localStorage.removeItem(BEAMNG_LUA_DIR_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  return '__TAURI_INTERNALS__' in window;
}

export async function listenNativeTelemetry(
  onPacket: (payload: Record<string, unknown>) => void
): Promise<(() => void) | null> {
  if (!isTauriRuntime()) return null;
  try {
    const { listen } = await import('@tauri-apps/api/event');
    const unlisten = await listen<Record<string, unknown>>('beamng-telemetry', (event) => {
      if (event.payload && typeof event.payload === 'object') {
        onPacket(event.payload);
      }
    });
    return unlisten;
  } catch {
    return null;
  }
}

export async function fetchNativeUdpStatus(): Promise<NativeUdpStatus | null> {
  if (!isTauriRuntime()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<NativeUdpStatus>('get_udp_status');
  } catch {
    return null;
  }
}

export async function pickBeamngLuaFolder(
  initialPath?: string | null,
  lang: 'en' | 'id' = 'id'
): Promise<PickFolderResult> {
  if (!isTauriRuntime()) {
    return {
      cancelled: true,
      error:
        lang === 'en'
          ? 'Folder picker is only available in the Windows desktop app.'
          : 'Pemilih folder hanya tersedia di aplikasi Windows (.exe).',
    };
  }
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<PickFolderResult>('pick_beamng_lua_folder', {
      initialPath: initialPath ?? null,
      lang,
    });
  } catch (err) {
    return {
      cancelled: true,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function installBeamngLuaExtension(
  lang: 'en' | 'id' = 'id',
  customPath?: string | null
): Promise<InstallLuaResult | null> {
  if (!isTauriRuntime()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<InstallLuaResult>('install_beamng_lua', {
      customPath: customPath ?? null,
      lang,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      installedPaths: [],
      message:
        lang === 'en'
          ? `Failed to install Lua extension: ${msg}`
          : `Gagal memasang ekstensi Lua: ${msg}`,
    };
  }
}

export async function openBeamngLuaFolder(customPath?: string | null): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<boolean>('open_beamng_lua_folder', {
      customPath: customPath ?? null,
    });
  } catch {
    return false;
  }
}

export async function checkGithubUpdate(
  currentVersion = APP_VERSION,
  currentSha = BUILD_SHA,
  currentRun = BUILD_RUN,
  lang: 'en' | 'id' = 'id'
): Promise<UpdateCheckResult> {
  if (!isTauriRuntime()) {
    return checkGithubUpdateWeb(currentVersion, currentSha, currentRun, lang);
  }
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<UpdateCheckResult>('check_github_update', {
      currentVersion,
      currentSha: currentSha || null,
      currentRun: currentRun > 0 ? currentRun : null,
      lang,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      status: 'error',
      currentVersion,
      releasePageUrl: GITHUB_RELEASES_URL,
      message:
        lang === 'en'
          ? `Failed to check for updates: ${msg}`
          : `Gagal mengecek update: ${msg}`,
    };
  }
}

export async function downloadAndInstallUpdate(
  assetUrl: string,
  assetApiUrl: string | null | undefined,
  fileName: string,
  lang: 'en' | 'id' = 'id'
): Promise<InstallUpdateResult> {
  if (!isTauriRuntime()) {
    return {
      ok: false,
      message:
        lang === 'en'
          ? 'Automatic updates are only available in the Windows desktop app (.exe).'
          : 'Instalasi otomatis hanya tersedia di aplikasi Windows (.exe).',
    };
  }
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<InstallUpdateResult>('download_and_install_update', {
      assetUrl,
      assetApiUrl: assetApiUrl ?? null,
      fileName,
      lang,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      message:
        lang === 'en'
          ? `Failed to download update: ${msg}`
          : `Gagal mengunduh update: ${msg}`,
    };
  }
}

export async function openExternalUrl(url: string): Promise<boolean> {
  if (!isAllowedGithubUrl(url)) {
    return false;
  }
  if (isTauriRuntime()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      return await invoke<boolean>('open_external_url', { url });
    } catch {
      return false;
    }
  }
  try {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
    return true;
  } catch {
    return false;
  }
}
