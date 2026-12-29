import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Download, ExternalLink, Monitor, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { useI18n } from '../i18n/I18nContext';
import { isTauriRuntime } from '../utils/tauriBridge';

export const PWAInstallButton: React.FC = () => {
  const { t } = useI18n();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled || isTauriRuntime()) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label={t.pwa.installAria}
        title={t.pwa.installTitle}
        className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          isInstallable
            ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
            : 'border-zinc-700 text-zinc-200 hover:border-orange-500 hover:text-orange-300'
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden lg:inline">
          {isInstallable ? t.pwa.installApp : t.pwa.installWindows}
        </span>
      </button>

      {showGuide &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-guide-title"
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4"
            onClick={() => setShowGuide(false)}
          >
          <div
            className="w-full max-w-md rounded-lg border border-zinc-700 bg-[#18181b] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-md bg-orange-500/15 border border-orange-500/40 flex items-center justify-center shrink-0">
                  <Monitor className="w-4 h-4 text-orange-400" />
                </div>
                <div>
                  <h2 id="pwa-guide-title" className="font-display font-bold text-base text-zinc-100">
                    {isIOS ? t.pwa.modalTitleIos : t.pwa.modalTitleDesktop}
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {t.pwa.modalSubtitle}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label={t.pwa.closeAria}
                className="text-zinc-400 hover:text-zinc-100 p-1 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2 text-xs text-zinc-300 leading-relaxed list-decimal list-inside">
                {t.pwa.iosSteps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            ) : (
              <div className="space-y-3 text-xs text-zinc-300 leading-relaxed">
                <ol className="space-y-2 list-decimal list-inside">
                  <li>
                    {t.pwa.desktopStep1Before}
                    <strong className="text-zinc-100">Microsoft Edge</strong>
                    {t.pwa.desktopStep1Mid}
                    <strong className="text-zinc-100">Google Chrome</strong>
                    {t.pwa.desktopStep1After}
                  </li>
                  <li>
                    {t.pwa.desktopStep2Before}
                    <strong className="text-emerald-400">{t.pwa.desktopStep2Strong}</strong>
                    {t.pwa.desktopStep2Mid}
                    <strong className="text-zinc-100">Apps → Install this site as an app</strong>
                    {t.pwa.desktopStep2After}
                  </li>
                  <li>
                    {t.pwa.desktopStep3Before}
                    <strong className="text-zinc-100">Create Desktop shortcut</strong>
                    {t.pwa.desktopStep3Mid}
                    <strong className="text-zinc-100">Pin to taskbar</strong>
                    {t.pwa.desktopStep3After}
                  </li>
                </ol>

                <div className="rounded-md bg-[#121215] border border-zinc-800 p-3 space-y-1.5 text-[11px] text-zinc-400">
                  <div className="flex items-center gap-1.5 text-emerald-400 font-medium">
                    <Check className="w-3.5 h-3.5" />
                    <span>{t.pwa.tipsHeading}</span>
                  </div>
                  <p>
                    {t.pwa.tipsBodyBefore}
                    <code className="font-mono text-zinc-200">.pc</code>
                    {t.pwa.tipsBodyMid}
                    <code className="font-mono text-orange-300">beamng_udp_bridge.py</code>
                    {t.pwa.tipsBodyAfter}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                  <ExternalLink className="w-3 h-3 shrink-0" />
                  <span>
                    {t.pwa.nativeTipBefore}
                    <code className="font-mono text-zinc-200">.exe</code>
                    {t.pwa.nativeTipAfter}
                  </span>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2 text-xs font-semibold rounded bg-orange-500 text-[#18181b] hover:bg-orange-400 transition-colors cursor-pointer"
            >
              {t.pwa.gotIt}
            </button>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const { t } = useI18n();
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-md border border-amber-500/50 bg-[#121215] px-3 py-1.5 text-xs font-medium text-amber-300 shadow-lg"
    >
      <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
      {t.pwa.offlineBanner}
    </div>
  );
};
