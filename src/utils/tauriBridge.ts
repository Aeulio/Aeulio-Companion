import {
  APP_VERSION,
  BUILD_RUN,
  BUILD_SHA,
  GITHUB_RELEASES_URL,
  InstallUpdateResult,
  UpdateCheckResult,
  checkGithubUpdateWeb,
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

export async function installBeamngLuaExtension(
  luaContent: string,
  lang: 'en' | 'id' = 'id'
): Promise<InstallLuaResult | null> {
  if (!isTauriRuntime()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<InstallLuaResult>('install_beamng_lua', { luaContent, lang });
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

export async function openBeamngLuaFolder(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<boolean>('open_beamng_lua_folder');
  } catch {
    return false;
  }
}

export async function checkGithubUpdate(
  currentVersion = APP_VERSION,
  currentSha = BUILD_SHA,
  currentRun = BUILD_RUN
): Promise<UpdateCheckResult> {
  if (!isTauriRuntime()) {
    return checkGithubUpdateWeb(currentVersion, currentSha, currentRun);
  }
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<UpdateCheckResult>('check_github_update', {
      currentVersion,
      currentSha: currentSha || null,
      currentRun: currentRun > 0 ? currentRun : null,
    });
  } catch (err) {
    return {
      status: 'error',
      currentVersion,
      releasePageUrl: GITHUB_RELEASES_URL,
      message: `Gagal mengecek update: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function downloadAndInstallUpdate(
  assetUrl: string,
  assetApiUrl: string | null | undefined,
  fileName: string
): Promise<InstallUpdateResult> {
  if (!isTauriRuntime()) {
    return {
      ok: false,
      message: 'Instalasi otomatis hanya tersedia di aplikasi Windows (.exe).',
    };
  }
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<InstallUpdateResult>('download_and_install_update', {
      assetUrl,
      assetApiUrl: assetApiUrl ?? null,
      fileName,
    });
  } catch (err) {
    return {
      ok: false,
      message: `Gagal mengunduh update: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function openExternalUrl(url: string): Promise<boolean> {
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
