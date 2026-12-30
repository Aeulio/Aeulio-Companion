import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  Lock,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  APP_VERSION,
  BUILD_RUN,
  BUILD_SHA,
  GITHUB_RELEASES_URL,
  GITHUB_REPO,
  UpdateCheckResult,
  localizeUpdateMessage,
} from '../utils/appUpdate';
import {
  checkGithubUpdate,
  downloadAndInstallUpdate,
  isTauriRuntime,
  openExternalUrl,
} from '../utils/tauriBridge';
import { AppLanguage, useI18n } from '../i18n/I18nContext';

interface UpdateModalProps {
  onClose: () => void;
}

function formatPublishedDate(
  iso: string | null | undefined,
  lang: AppLanguage
): string | null {
  if (!iso) return null;
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return null;
    return dt.toLocaleDateString(lang === 'en' ? 'en-US' : 'id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return null;
  }
}

export function UpdateModal({ onClose }: UpdateModalProps) {
  const { lang, t } = useI18n();
  const inDesktopApp = isTauriRuntime();
  const [checking, setChecking] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [result, setResult] = useState<UpdateCheckResult | null>(null);
  const [installMessage, setInstallMessage] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleCheck = async () => {
    setChecking(true);
    setInstallMessage(null);
    const res = await checkGithubUpdate(APP_VERSION, BUILD_SHA, BUILD_RUN, lang);
    setResult(res);
    setChecking(false);
  };

  const handleInstall = async () => {
    if (!result?.assetUrl || !result?.assetName) {
      await openExternalUrl(result?.releasePageUrl ?? GITHUB_RELEASES_URL);
      return;
    }
    if (!inDesktopApp) {
      await openExternalUrl(result.releasePageUrl ?? result.assetUrl);
      return;
    }
    setInstalling(true);
    setInstallMessage(null);
    const res = await downloadAndInstallUpdate(
      result.assetUrl,
      result.assetApiUrl,
      result.assetName,
      lang
    );
    setInstallMessage({ ok: res.ok, text: res.message });
    if (!res.ok) {
      setInstalling(false);
    }
  };

  const handleOpenReleases = async () => {
    await openExternalUrl(result?.releasePageUrl ?? GITHUB_RELEASES_URL);
  };

  const publishedLabel = formatPublishedDate(result?.publishedAt, lang);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg cockpit-card shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800/90 bg-[#101013]">
          <div>
            <h2
              id="update-modal-title"
              className="font-display font-bold text-base text-zinc-100"
            >
              {t.updateModal.title}
            </h2>
            <p className="text-[11px] font-mono text-zinc-400 mt-0.5">
              {GITHUB_REPO}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.updateModal.closeAria}
            className="p-1.5 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 cockpit-well px-4 py-3">
            <div>
              <div className="text-[11px] text-zinc-400">{t.updateModal.installedVersion}</div>
              <div className="font-mono text-lg font-bold text-zinc-100">
                v{APP_VERSION}
                {(BUILD_RUN > 0 || BUILD_SHA) && (
                  <span className="ml-2 text-xs font-normal text-zinc-400">
                    {BUILD_RUN > 0 ? `#${BUILD_RUN}` : ''}
                    {BUILD_RUN > 0 && BUILD_SHA ? ' · ' : ''}
                    {BUILD_SHA}
                  </span>
                )}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-zinc-400">{t.updateModal.mode}</div>
              <div className="text-xs font-medium text-emerald-400">
                {inDesktopApp ? t.updateModal.desktopMode : t.updateModal.webMode}
              </div>
            </div>
          </div>

          {!result && !checking && (
            <p className="text-xs text-zinc-400 leading-relaxed">
              {t.updateModal.introPrefix}
              <strong className="text-zinc-200">{t.updateModal.introBtn}</strong>
              {t.updateModal.introSuffix}
            </p>
          )}

          {checking && (
            <div className="flex items-center gap-2.5 rounded border border-zinc-700 bg-[#27272a] px-4 py-3 text-xs text-zinc-200">
              <Loader2 className="w-4 h-4 text-orange-400 animate-spin shrink-0" />
              {t.updateModal.checking}
            </div>
          )}

          {result && !checking && (
            <div
              className={`rounded border p-4 space-y-2.5 text-xs ${
                result.status === 'update_available'
                  ? 'border-emerald-500/50 bg-emerald-950/25 text-zinc-100'
                  : result.status === 'up_to_date'
                    ? 'border-emerald-500/40 bg-[#121215] text-zinc-200'
                    : result.status === 'private_auth_required'
                      ? 'border-amber-500/40 bg-amber-950/20 text-zinc-200'
                      : 'border-red-500/40 bg-red-950/20 text-zinc-200'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {result.status === 'update_available' && (
                  <Download className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                )}
                {result.status === 'up_to_date' && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                )}
                {result.status === 'private_auth_required' && (
                  <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                )}
                {(result.status === 'error' || result.status === 'no_release') && (
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1 min-w-0">
                  <div className="font-semibold text-zinc-100">
                    {result.status === 'update_available'
                      ? t.updateModal.newAvailable(result.latestVersion ?? '')
                      : result.status === 'up_to_date'
                        ? t.updateModal.upToDate
                        : result.status === 'private_auth_required'
                          ? t.updateModal.restricted
                          : t.updateModal.failed}
                  </div>
                  <p className="text-zinc-300 leading-relaxed">
                    {localizeUpdateMessage(result, lang)}
                  </p>
                  {(publishedLabel || result.runNumber || result.commitSha) && (
                    <p className="text-[11px] font-mono text-zinc-400">
                      {result.runNumber ? `Build #${result.runNumber}` : ''}
                      {result.runNumber && result.commitSha ? ' · ' : ''}
                      {result.commitSha ? result.commitSha : ''}
                      {(result.runNumber || result.commitSha) && publishedLabel ? ' · ' : ''}
                      {publishedLabel ? `${t.updateModal.releasedLabel}: ${publishedLabel}` : ''}
                      {result.usedGhAuth ? ' · via gh auth' : ''}
                    </p>
                  )}
                </div>
              </div>

              {result.status === 'update_available' && result.releaseNotes && (
                <pre className="mt-2 max-h-32 overflow-y-auto whitespace-pre-wrap rounded bg-[#121215] border border-zinc-800 p-2.5 text-[11px] font-mono text-zinc-300">
                  {result.releaseNotes}
                </pre>
              )}

              {result.status === 'private_auth_required' && inDesktopApp && (
                <div className="rounded bg-[#121215] border border-zinc-800 p-3 text-[11px] text-zinc-400 space-y-1">
                  <div className="font-semibold text-zinc-200">
                    {t.updateModal.tipsTitle}
                  </div>
                  <div>
                    {t.updateModal.tip1Prefix}
                    <code className="font-mono text-orange-300">gh auth login</code>
                    {t.updateModal.tip1Suffix}
                  </div>
                  <div>
                    {t.updateModal.tip2Prefix}
                    <strong className="text-zinc-300">{t.updateModal.tip2Bold}</strong>
                    {t.updateModal.tip2Suffix}
                  </div>
                </div>
              )}

              {result.status === 'update_available' && result.assetName && (
                <div className="text-[11px] font-mono text-zinc-400 truncate">
                  {t.updateModal.installerFile}{' '}
                  <span className="text-zinc-200">{result.assetName}</span>
                </div>
              )}
            </div>
          )}

          {installMessage && (
            <div
              className={`rounded border px-3.5 py-2.5 text-xs ${
                installMessage.ok
                  ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                  : 'border-red-500/40 bg-red-950/30 text-red-300'
              }`}
            >
              {installMessage.text}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={handleOpenReleases}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded border border-zinc-700 text-zinc-200 hover:border-zinc-500 transition-colors cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {t.updateModal.openReleasesBtn}
            </button>

            {result?.status === 'update_available' && inDesktopApp && (
              <button
                type="button"
                disabled={installing}
                onClick={handleInstall}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded bg-emerald-500 text-[#18181b] hover:bg-emerald-400 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {installing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                {installing ? t.updateModal.downloading : t.updateModal.downloadInstallBtn}
              </button>
            )}

            <button
              type="button"
              disabled={checking || installing}
              onClick={handleCheck}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded bg-orange-500 text-[#18181b] hover:bg-orange-400 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
              {checking
                ? t.updateModal.checkingBtn
                : result
                  ? t.updateModal.recheckBtn
                  : t.updateModal.checkNowBtn}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
