export const APP_VERSION = '1.2.0';
export const GITHUB_REPO = 'Aeulio/Aeulio-Companion';
export const ALLOWED_GITHUB_REPOS = ['Aeulio/Aeulio-Companion'] as const;
export const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_REPO}/releases`;
export const GITHUB_LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;

const MAX_EXTERNAL_URL_LEN = 2048;

export function isAllowedGithubUrl(url: string): boolean {
  if (!url || url.length > MAX_EXTERNAL_URL_LEN) return false;
  if (/[\s"'`\\]/.test(url)) return false;
  for (let i = 0; i < url.length; i++) {
    const code = url.charCodeAt(i);
    if (code <= 0x1f || code >= 0x7f) return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') return false;
  if (parsed.username !== '' || parsed.password !== '' || parsed.port !== '') return false;

  const rawAfterScheme = url.slice('https://'.length);
  const rawPathStart = rawAfterScheme.search(/[/?#]/);
  const rawAuthority = rawPathStart === -1 ? rawAfterScheme : rawAfterScheme.slice(0, rawPathStart);
  if (rawAuthority.includes('@') || rawAuthority.includes(':')) return false;

  const rawPathPart = rawPathStart === -1 ? '' : rawAfterScheme.slice(rawPathStart);
  const rawPathOnly = rawPathPart.split(/[?#]/, 1)[0];
  const rawSegments = rawPathOnly.split('/').filter((s) => s.length > 0);
  for (const seg of rawSegments) {
    const segLower = seg.toLowerCase();
    if (
      seg === '.' ||
      seg === '..' ||
      segLower.includes('%2e') ||
      segLower.includes('%2f') ||
      segLower.includes('%5c')
    ) {
      return false;
    }
  }

  const host = parsed.hostname.toLowerCase();
  const segments = parsed.pathname
    .split('/')
    .filter((s) => s.length > 0)
    .map((s) => s.toLowerCase());

  for (const repo of ALLOWED_GITHUB_REPOS) {
    const [owner, name] = repo.toLowerCase().split('/');
    if (host === 'github.com' && segments[0] === owner && segments[1] === name) {
      return true;
    }
    if (
      host === 'api.github.com' &&
      segments[0] === 'repos' &&
      segments[1] === owner &&
      segments[2] === name
    ) {
      return true;
    }
  }

  return false;
}

const safeEnv: Record<string, string | undefined> =
  typeof import.meta !== 'undefined' &&
  (import.meta as { env?: Record<string, string | undefined> }).env
    ? ((import.meta as { env?: Record<string, string | undefined> }).env ?? {})
    : {};

export const BUILD_SHA: string = (safeEnv.VITE_BUILD_SHA ?? '').trim().slice(0, 7);
export const BUILD_RUN: number = (() => {
  const n = Number.parseInt(safeEnv.VITE_BUILD_RUN ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
})();
export const BUILD_TIME: string = (safeEnv.VITE_BUILD_TIME ?? '').trim();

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
  runNumber?: number | null;
  signed?: boolean;
  message: string;
}

export interface InstallUpdateResult {
  ok: boolean;
  message: string;
}

export interface ReleaseMeta {
  version: string | null;
  commitSha: string | null;
  runNumber: number | null;
  publishedAt: string | null;
}

/**
 * Membandingkan dua versi semver sederhana (mis. "1.0.0" vs "1.1.0" atau "v1.2.3").
 * Mengembalikan >0 jika candidate lebih baru dari current.
 */
export function compareSemver(current: string, candidate: string): number {
  const parse = (v: string) => {
    const cleaned = v.trim().replace(/^v/i, '').split('+')[0];
    const dashIdx = cleaned.indexOf('-');
    const coreStr = dashIdx === -1 ? cleaned : cleaned.slice(0, dashIdx);
    const preStr = dashIdx === -1 ? '' : cleaned.slice(dashIdx + 1);
    const core = coreStr.split('.').map((n) => {
      const parsed = Number.parseInt(n, 10);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    });
    const pre = preStr
      ? preStr.split('.').filter((s) => s.length > 0)
      : [];
    return { core, pre };
  };

  const a = parse(current);
  const b = parse(candidate);
  const len = Math.max(a.core.length, b.core.length, 3);
  for (let i = 0; i < len; i++) {
    const diff = (b.core[i] ?? 0) - (a.core[i] ?? 0);
    if (diff !== 0) return diff;
  }

  if (a.pre.length === 0 && b.pre.length === 0) return 0;
  if (a.pre.length === 0) return -1;
  if (b.pre.length === 0) return 1;

  const preLen = Math.min(a.pre.length, b.pre.length);
  for (let i = 0; i < preLen; i++) {
    const pa = a.pre[i];
    const pb = b.pre[i];
    if (pa === pb) continue;
    const na = /^\d+$/.test(pa);
    const nb = /^\d+$/.test(pb);
    if (na && nb) return Number.parseInt(pb, 10) - Number.parseInt(pa, 10);
    if (na) return 1;
    if (nb) return -1;
    return pb > pa ? 1 : -1;
  }
  return b.pre.length - a.pre.length;
}

/**
 * Membaca metadata build dari komentar `<!-- rls-meta: ... -->` di body GitHub Release
 * (atau fallback dari teks "run #12, commit `abc1234`" pada rilis lama).
 */
export function parseReleaseMeta(body: string | null | undefined): ReleaseMeta {
  const text = body ?? '';
  const result: ReleaseMeta = {
    version: null,
    commitSha: null,
    runNumber: null,
    publishedAt: null,
  };

  const metaMatch = text.match(/<!--\s*rls-meta:\s*([^>]+?)\s*-->/i);
  if (metaMatch) {
    const parts = metaMatch[1].split(';');
    for (const part of parts) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const key = part.slice(0, idx).trim().toLowerCase();
      const val = part.slice(idx + 1).trim();
      if (!val) continue;
      if (key === 'version') result.version = val;
      if (key === 'sha') result.commitSha = val.slice(0, 7).toLowerCase();
      if (key === 'run') {
        const num = Number.parseInt(val, 10);
        if (Number.isFinite(num) && num > 0) result.runNumber = num;
      }
      if (key === 'published') result.publishedAt = val;
    }
  }

  if (result.runNumber === null) {
    const runMatch = text.match(/run\s*#(\d+)/i);
    if (runMatch) {
      const num = Number.parseInt(runMatch[1], 10);
      if (Number.isFinite(num) && num > 0) result.runNumber = num;
    }
  }
  if (!result.commitSha) {
    const shaMatch = text.match(/commit\s*`?([0-9a-f]{7,40})`?/i);
    if (shaMatch) result.commitSha = shaMatch[1].slice(0, 7).toLowerCase();
  }

  return result;
}

export function stripReleaseMeta(body: string | null | undefined): string {
  return (body ?? '')
    .replace(/<!--\s*rls-meta:\s*[^>]+?-->\s*/gi, '')
    .trim();
}

export function evaluateUpdateAvailability(input: {
  currentVersion: string;
  currentSha?: string | null;
  currentRun?: number | null;
  latestVersion: string;
  latestSha?: string | null;
  latestRun?: number | null;
}): { isUpdate: boolean; reason: 'semver' | 'run' | 'sha' | 'none' } {
  const semverDiff = compareSemver(input.currentVersion, input.latestVersion);
  if (semverDiff > 0) {
    return { isUpdate: true, reason: 'semver' };
  }
  if (semverDiff < 0) {
    return { isUpdate: false, reason: 'none' };
  }

  const curRun = input.currentRun ?? 0;
  const latRun = input.latestRun ?? 0;
  if (curRun > 0 && latRun > curRun) {
    return { isUpdate: true, reason: 'run' };
  }

  const curSha = (input.currentSha ?? '').trim().toLowerCase().slice(0, 7);
  const latSha = (input.latestSha ?? '').trim().toLowerCase().slice(0, 7);
  if (curSha && latSha && curSha !== latSha) {
    // Hindari false-positive jika nomor run lokal sudah lebih baru dari release
    if (curRun > 0 && latRun > 0 && latRun < curRun) {
      return { isUpdate: false, reason: 'none' };
    }
    return { isUpdate: true, reason: 'sha' };
  }

  return { isUpdate: false, reason: 'none' };
}

export function extractInstallerAsset(
  assets: { name?: string; browser_download_url?: string; url?: string }[] | undefined
): { name: string; browserUrl: string; apiUrl: string } | null {
  if (!Array.isArray(assets) || assets.length === 0) return null;
  const safeAssets = assets.filter(
    (a) =>
      typeof a.name === 'string' &&
      typeof a.browser_download_url === 'string' &&
      isAllowedGithubUrl(a.browser_download_url)
  );
  const nsis = safeAssets.find(
    (a) => typeof a.name === 'string' && /setup.*\.exe$/i.test(a.name)
  );
  const anyExe = safeAssets.find(
    (a) => typeof a.name === 'string' && /\.exe$/i.test(a.name)
  );
  const msi = safeAssets.find(
    (a) => typeof a.name === 'string' && /\.msi$/i.test(a.name)
  );
  const picked = nsis ?? anyExe ?? msi;
  if (!picked || !picked.name || !picked.browser_download_url) return null;
  const safeApiUrl =
    typeof picked.url === 'string' && isAllowedGithubUrl(picked.url)
      ? picked.url
      : picked.browser_download_url;
  return {
    name: picked.name,
    browserUrl: picked.browser_download_url,
    apiUrl: safeApiUrl,
  };
}

export function canInstallSignedDesktopUpdate(input: {
  updateResult: UpdateCheckResult | null;
  inDesktopApp: boolean;
  installAttemptConsumed?: boolean;
}): boolean {
  return Boolean(
    input.inDesktopApp &&
      !input.installAttemptConsumed &&
      input.updateResult?.status === 'update_available' &&
      input.updateResult.signed === true
  );
}

/**
 * Menghasilkan pesan status update sesuai bahasa UI saat ini.
 */
export function localizeUpdateMessage(
  result: UpdateCheckResult,
  lang: 'en' | 'id' = 'id'
): string {
  const en = lang === 'en';
  if (result.status === 'update_available') {
    const ver = result.latestVersion || result.currentVersion;
    const buildTag =
      result.runNumber && result.commitSha
        ? ` (build #${result.runNumber} · ${result.commitSha})`
        : result.commitSha
          ? ` (commit ${result.commitSha})`
          : result.runNumber
            ? ` (build #${result.runNumber})`
            : '';
    if (result.signed === true) {
      return en
        ? `Update available: v${ver}${buildTag}. Signature will be verified before installation.`
        : `Update tersedia: v${ver}${buildTag}. Tanda tangan akan diverifikasi sebelum instalasi.`;
    }
    return en
      ? `New update available: v${ver}${buildTag}!`
      : `Update baru tersedia: v${ver}${buildTag}!`;
  }
  if (result.status === 'up_to_date') {
    return en
      ? `App is already up to date (v${result.currentVersion}).`
      : `Aplikasi sudah versi paling baru (v${result.currentVersion}).`;
  }
  if (result.status === 'private_auth_required') {
    return en
      ? 'GitHub repo is still Private or has no GitHub Release yet. Open Releases in your browser or set the repo to Public for automatic checks.'
      : 'Repo GitHub masih bersifat Private atau belum ada GitHub Release. Buka halaman Releases di browser atau ubah repo ke Public agar cek otomatis bekerja.';
  }
  return result.message;
}

/**
 * Fallback pengecekan versi via fetch di browser / PWA (hanya bisa membaca repo public).
 */
export async function checkGithubUpdateWeb(
  currentVersion = APP_VERSION,
  currentSha = BUILD_SHA,
  currentRun = BUILD_RUN,
  lang: 'en' | 'id' = 'id'
): Promise<UpdateCheckResult> {
  const en = lang === 'en';
  try {
    const res = await fetch(`${GITHUB_LATEST_RELEASE_API}?t=${Date.now()}`, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
    });

    if (res.status === 401 || res.status === 403 || res.status === 404) {
      return {
        status: 'private_auth_required',
        currentVersion,
        releasePageUrl: GITHUB_RELEASES_URL,
        message: en
          ? 'GitHub repo is still Private or has no GitHub Release yet. Open Releases in your browser (logged into GitHub) or set the repo to Public for automatic checks without logging in.'
          : 'Repo GitHub masih bersifat Private atau belum ada GitHub Release. Buka halaman Releases di browser (login GitHub kamu) atau ubah repo ke Public agar cek otomatis bekerja tanpa login.',
      };
    }

    if (!res.ok) {
      return {
        status: 'error',
        currentVersion,
        releasePageUrl: GITHUB_RELEASES_URL,
        message: en
          ? `Failed to check for updates from GitHub (HTTP ${res.status}).`
          : `Gagal mengecek update dari GitHub (HTTP ${res.status}).`,
      };
    }

    const data = (await res.json()) as {
      tag_name?: string;
      name?: string;
      body?: string;
      published_at?: string;
      html_url?: string;
      assets?: { name?: string; browser_download_url?: string; url?: string; updated_at?: string }[];
    };

    const rawTag = data.tag_name ?? data.name ?? '';
    const meta = parseReleaseMeta(data.body);
    const versionMatch = rawTag.match(/(\d+\.\d+\.\d+)/);
    const nameMatch = (data.name ?? '').match(/(\d+\.\d+\.\d+)/);
    const latestVersion =
      meta.version || versionMatch?.[1] || nameMatch?.[1] || currentVersion;
    const asset = extractInstallerAsset(data.assets);
    const assetUpdatedAt = asset
      ? (data.assets?.find((a) => a.name === asset.name)?.updated_at ?? null)
      : null;
    const cleanNotes = stripReleaseMeta(data.body);
    const publishedAt = meta.publishedAt ?? assetUpdatedAt ?? data.published_at ?? null;

    const evalRes = evaluateUpdateAvailability({
      currentVersion,
      currentSha,
      currentRun,
      latestVersion,
      latestSha: meta.commitSha,
      latestRun: meta.runNumber,
    });

    const safeReleasePageUrl =
      typeof data.html_url === 'string' && isAllowedGithubUrl(data.html_url)
        ? data.html_url
        : GITHUB_RELEASES_URL;

    if (evalRes.isUpdate) {
      const buildTag =
        meta.runNumber && meta.commitSha
          ? ` (build #${meta.runNumber} · ${meta.commitSha})`
          : meta.commitSha
            ? ` (commit ${meta.commitSha})`
            : meta.runNumber
              ? ` (build #${meta.runNumber})`
              : '';
      return {
        status: 'update_available',
        currentVersion,
        latestVersion,
        releaseName: data.name ?? rawTag,
        releaseNotes: cleanNotes,
        publishedAt,
        assetName: asset?.name ?? null,
        assetUrl: asset?.browserUrl ?? safeReleasePageUrl,
        assetApiUrl: asset?.apiUrl ?? null,
        releasePageUrl: safeReleasePageUrl,
        commitSha: meta.commitSha,
        runNumber: meta.runNumber,
        message: en
          ? `New update available: v${latestVersion}${buildTag}!`
          : `Update baru tersedia: v${latestVersion}${buildTag}!`,
      };
    }

    return {
      status: 'up_to_date',
      currentVersion,
      latestVersion: latestVersion || currentVersion,
      releaseName: data.name ?? rawTag,
      releaseNotes: cleanNotes,
      publishedAt,
      releasePageUrl: safeReleasePageUrl,
      commitSha: meta.commitSha,
      runNumber: meta.runNumber,
      message: en
        ? `App is already up to date (v${currentVersion}).`
        : `Aplikasi sudah versi paling baru (v${currentVersion}).`,
    };
  } catch {
    return {
      status: 'error',
      currentVersion,
      releasePageUrl: GITHUB_RELEASES_URL,
      message: en
        ? 'Could not reach GitHub. Check your internet connection and try again.'
        : 'Tidak bisa terhubung ke GitHub. Cek koneksi internet kamu lalu coba lagi.',
    };
  }
}
