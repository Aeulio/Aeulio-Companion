export const APP_VERSION = '1.1.0';
export const GITHUB_REPO = 'Aeulio/Companion-BeamNG';
export const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_REPO}/releases`;
export const GITHUB_LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;

export type UpdateStatusKind =
  | 'idle'
  | 'up_to_date'
  | 'update_available'
  | 'private_auth_required'
  | 'no_release'
  | 'error';

export interface UpdateCheckResult {
  status: UpdateStatusKind;
  currentVersion: string;
  latestVersion?: string | null;
  releaseName?: string | null;
  releaseNotes?: string | null;
  publishedAt?: string | null;
  assetName?: string | null;
  assetUrl?: string | null;
  assetApiUrl?: string | null;
  releasePageUrl?: string | null;
  commitSha?: string | null;
  usedGhAuth?: boolean;
  message: string;
}

export interface InstallUpdateResult {
  ok: boolean;
  message: string;
}

/**
 * Membandingkan dua versi semver sederhana (mis. "1.0.0" vs "1.1.0" atau "v1.2.3").
 * Mengembalikan >0 jika candidate lebih baru dari current.
 */
export function compareSemver(current: string, candidate: string): number {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => {
        const parsed = Number.parseInt(n, 10);
        return Number.isFinite(parsed) ? parsed : 0;
      });

  const a = parse(current);
  const b = parse(candidate);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i++) {
    const diff = (b[i] ?? 0) - (a[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function extractInstallerAsset(
  assets: { name?: string; browser_download_url?: string; url?: string }[] | undefined
): { name: string; browserUrl: string; apiUrl: string } | null {
  if (!Array.isArray(assets) || assets.length === 0) return null;
  const nsis = assets.find(
    (a) => typeof a.name === 'string' && /setup.*\.exe$/i.test(a.name)
  );
  const anyExe = assets.find(
    (a) => typeof a.name === 'string' && /\.exe$/i.test(a.name)
  );
  const msi = assets.find(
    (a) => typeof a.name === 'string' && /\.msi$/i.test(a.name)
  );
  const picked = nsis ?? anyExe ?? msi;
  if (!picked || !picked.name || !picked.browser_download_url) return null;
  return {
    name: picked.name,
    browserUrl: picked.browser_download_url,
    apiUrl: picked.url ?? picked.browser_download_url,
  };
}

/**
 * Fallback pengecekan versi via fetch di browser / PWA (hanya bisa membaca repo public).
 */
export async function checkGithubUpdateWeb(
  currentVersion = APP_VERSION
): Promise<UpdateCheckResult> {
  try {
    const res = await fetch(GITHUB_LATEST_RELEASE_API, {
      headers: { Accept: 'application/vnd.github+json' },
    });

    if (res.status === 401 || res.status === 403 || res.status === 404) {
      return {
        status: 'private_auth_required',
        currentVersion,
        releasePageUrl: GITHUB_RELEASES_URL,
        message:
          'Repo GitHub masih bersifat Private atau belum ada GitHub Release. Buka halaman Releases di browser (login GitHub kamu) atau ubah repo ke Public agar cek otomatis bekerja tanpa login.',
      };
    }

    if (!res.ok) {
      return {
        status: 'error',
        currentVersion,
        releasePageUrl: GITHUB_RELEASES_URL,
        message: `Gagal mengecek update dari GitHub (HTTP ${res.status}).`,
      };
    }

    const data = (await res.json()) as {
      tag_name?: string;
      name?: string;
      body?: string;
      published_at?: string;
      html_url?: string;
      assets?: { name?: string; browser_download_url?: string; url?: string }[];
    };

    const rawTag = data.tag_name ?? data.name ?? '';
    const versionMatch = rawTag.match(/(\d+\.\d+\.\d+)/);
    const latestVersion = versionMatch ? versionMatch[1] : rawTag.replace(/^v/i, '');
    const asset = extractInstallerAsset(data.assets);

    if (latestVersion && compareSemver(currentVersion, latestVersion) > 0) {
      return {
        status: 'update_available',
        currentVersion,
        latestVersion,
        releaseName: data.name ?? rawTag,
        releaseNotes: data.body ?? '',
        publishedAt: data.published_at ?? null,
        assetName: asset?.name ?? null,
        assetUrl: asset?.browserUrl ?? data.html_url ?? GITHUB_RELEASES_URL,
        assetApiUrl: asset?.apiUrl ?? null,
        releasePageUrl: data.html_url ?? GITHUB_RELEASES_URL,
        message: `Update baru tersedia: v${latestVersion}!`,
      };
    }

    return {
      status: 'up_to_date',
      currentVersion,
      latestVersion: latestVersion || currentVersion,
      releaseName: data.name ?? rawTag,
      publishedAt: data.published_at ?? null,
      releasePageUrl: data.html_url ?? GITHUB_RELEASES_URL,
      message: `Aplikasi sudah versi paling baru (v${currentVersion}).`,
    };
  } catch {
    return {
      status: 'error',
      currentVersion,
      releasePageUrl: GITHUB_RELEASES_URL,
      message: 'Tidak bisa terhubung ke GitHub. Cek koneksi internet kamu lalu coba lagi.',
    };
  }
}
