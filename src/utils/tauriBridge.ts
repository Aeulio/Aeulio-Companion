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
  luaContent: string
): Promise<InstallLuaResult | null> {
  if (!isTauriRuntime()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<InstallLuaResult>('install_beamng_lua', { luaContent });
  } catch (err) {
    return {
      ok: false,
      installedPaths: [],
      message: `Gagal memasang ekstensi Lua: ${err instanceof Error ? err.message : String(err)}`,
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
