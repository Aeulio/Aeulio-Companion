import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Check, Languages, Radio, RefreshCw, X } from 'lucide-react';
import { AppLanguage, useI18n } from '../i18n/I18nContext';
import { APP_VERSION } from '../utils/appUpdate';
import { isTauriRuntime } from '../utils/tauriBridge';

interface SettingsModalProps {
  onClose: () => void;
  onOpenUpdate: () => void;
}

export function SettingsModal({ onClose, onOpenUpdate }: SettingsModalProps) {
  const { lang, setLang, t } = useI18n();
  const inDesktopApp = isTauriRuntime();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const options: { id: AppLanguage; code: string; title: string; desc: string }[] = [
    {
      id: 'en',
      code: 'EN',
      title: t.settingsModal.enTitle,
      desc: t.settingsModal.enDesc,
    },
    {
      id: 'id',
      code: 'ID',
      title: t.settingsModal.idTitle,
      desc: t.settingsModal.idDesc,
    },
  ];

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md cockpit-card shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800/90 bg-[#101013]">
          <div>
            <h2
              id="settings-modal-title"
              className="font-display font-bold text-base text-zinc-100"
            >
              {t.settingsModal.title}
            </h2>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              {t.settingsModal.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.settingsModal.closeAria}
            className="p-1.5 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Language switcher */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
              <Languages className="w-4 h-4 text-orange-400" />
              <span>{t.settingsModal.languageLabel}</span>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              {t.settingsModal.languageDesc}
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              {options.map((opt) => {
                const active = lang === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setLang(opt.id)}
                    className={`text-left rounded-md border p-3.5 transition-colors cursor-pointer ${
                      active
                        ? 'border-orange-500 bg-orange-500/12 text-zinc-100'
                        : 'border-zinc-700 bg-[#121215] text-zinc-300 hover:border-zinc-500'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-orange-400">
                        {opt.code}
                      </span>
                      {active && <Check className="w-4 h-4 text-orange-400" />}
                    </div>
                    <div className="font-display font-semibold text-sm mt-1">
                      {opt.title}
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                      {opt.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Native UDP / Python info */}
          <div className="cockpit-well p-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                <Radio className="w-3.5 h-3.5 text-emerald-400" />
                <span>{t.settingsModal.udpTitle}</span>
              </div>
              <span className="text-[10px] font-mono font-semibold text-emerald-400">
                {inDesktopApp
                  ? t.settingsModal.desktopReadyBadge
                  : t.settingsModal.webBridgeBadge}
              </span>
            </div>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              {inDesktopApp
                ? t.settingsModal.udpDesktopDesc
                : t.settingsModal.udpWebDesc}
            </p>
          </div>

          {/* Version & updates */}
          <div className="flex items-center justify-between gap-3 pt-1 border-t border-zinc-800">
            <div className="text-xs">
              <span className="text-zinc-400">{t.settingsModal.versionLabel}: </span>
              <span className="font-mono font-semibold text-zinc-200">
                v{APP_VERSION}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenUpdate();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-zinc-700 text-xs font-medium text-zinc-200 hover:border-emerald-500 hover:text-emerald-300 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {t.settingsModal.checkUpdatesBtn}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 rounded bg-orange-500 text-[#18181b] text-xs font-semibold hover:bg-orange-400 transition-colors cursor-pointer"
              >
                {t.settingsModal.doneBtn}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
