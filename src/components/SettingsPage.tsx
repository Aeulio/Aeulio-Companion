import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileCode,
  FileJson,
  FolderOpen,
  HardDriveDownload,
  Languages,
  Loader2,
  Lock,
  Menu,
  Radio,
  RefreshCw,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { SAMPLE_PC_CONFIG } from '../data/presets';
import {
  BEAMNG_LUA_TELEMETRY_SCRIPT,
  PYTHON_DUAL_UDP_BRIDGE_SCRIPT,
} from '../data/telemetryScripts';
import { AppLanguage, useI18n } from '../i18n/I18nContext';
import { ParsedPcResult } from '../types/tuning';
import {
  APP_VERSION,
  BUILD_RUN,
  BUILD_SHA,
  GITHUB_RELEASES_URL,
  GITHUB_REPO,
  UpdateCheckResult,
  canInstallSignedDesktopUpdate,
  localizeUpdateMessage,
} from '../utils/appUpdate';
import { parseBeamNgPcJson } from '../utils/pcParser';
import {
  InstallLuaResult,
  NativeUdpStatus,
  checkGithubUpdate,
  downloadAndInstallUpdate,
  fetchNativeUdpStatus,
  getSavedBeamngLuaFolder,
  installBeamngLuaExtension,
  installBeamngLuaViaBrowserPicker,
  isTauriRuntime,
  openBeamngLuaFolder,
  openExternalUrl,
  pickBeamngLuaFolder,
  setSavedBeamngLuaFolder,
} from '../utils/tauriBridge';

export type SettingsSectionFocus = 'language' | 'lua' | 'import' | 'updates';

interface SettingsPageProps {
  hasActiveProject: boolean;
  activeCarName?: string;
  initialFocus?: SettingsSectionFocus;
  onOpenSidebar: () => void;
  onBack: () => void;
  onApplyPcImport: (result: ParsedPcResult) => void;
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

export function SettingsPage({
  hasActiveProject,
  activeCarName,
  initialFocus,
  onOpenSidebar,
  onBack,
  onApplyPcImport,
}: SettingsPageProps) {
  const { lang, setLang, t } = useI18n();
  const en = lang === 'en';
  const inDesktopApp = useMemo(() => isTauriRuntime(), []);

  // Lua & Script state
  const [customLuaDir, setCustomLuaDir] = useState<string | null>(() => getSavedBeamngLuaFolder());
  const [luaInstallResult, setLuaInstallResult] = useState<InstallLuaResult | null>(null);
  const [luaInstalling, setLuaInstalling] = useState(false);
  const [luaPicking, setLuaPicking] = useState(false);
  const [udpStatus, setUdpStatus] = useState<NativeUdpStatus | null>(null);
  const [showScripts, setShowScripts] = useState(false);
  const [scriptTab, setScriptTab] = useState<'lua' | 'python'>('lua');
  const [copiedScript, setCopiedScript] = useState<'lua' | 'python' | null>(null);

  // .pc Import state
  const [dragOver, setDragOver] = useState(false);
  const [parsedPc, setParsedPc] = useState<ParsedPcResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // App Update state
  const [checking, setChecking] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [updateInstallConsumed, setUpdateInstallConsumed] = useState(false);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);
  const [installMessage, setInstallMessage] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  // Optional scroll target when jumped from Telemetry or Empty Garage
  const luaSectionRef = useRef<HTMLElement>(null);
  const importSectionRef = useRef<HTMLElement>(null);
  const updatesSectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!inDesktopApp) return;
    let disposed = false;
    setLuaInstalling(true);
    installBeamngLuaExtension(lang, customLuaDir).then((res) => {
      if (disposed) return;
      setLuaInstallResult(res);
      setLuaInstalling(false);
    });
    return () => {
      disposed = true;
    };
  }, [inDesktopApp, lang, customLuaDir]);

  useEffect(() => {
    if (!inDesktopApp) return;
    let disposed = false;
    const poll = () => {
      fetchNativeUdpStatus().then((status) => {
        if (!disposed && status) setUdpStatus(status);
      });
    };
    poll();
    const id = window.setInterval(poll, 1000);
    return () => {
      disposed = true;
      window.clearInterval(id);
    };
  }, [inDesktopApp]);

  useEffect(() => {
    const map = {
      lua: luaSectionRef,
      import: importSectionRef,
      updates: updatesSectionRef,
      language: undefined,
    } as const;
    const ref = initialFocus ? map[initialFocus] : undefined;
    if (ref?.current) {
      ref.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [initialFocus]);

  const handleInstallLua = async () => {
    setLuaInstalling(true);
    const res = await installBeamngLuaExtension(lang, customLuaDir);
    setLuaInstallResult(res);
    setLuaInstalling(false);
  };

  const handleChooseAndInstallLua = async () => {
    setLuaPicking(true);

    if (!inDesktopApp) {
      const browserRes = await installBeamngLuaViaBrowserPicker(
        BEAMNG_LUA_TELEMETRY_SCRIPT,
        lang
      );
      setLuaPicking(false);
      if (browserRes.cancelled) return;
      if (browserRes.blockedByFrame) {
        downloadScript('lua');
      }
      setLuaInstallResult({
        ok: browserRes.ok,
        installedPaths: browserRes.installedPath ? [browserRes.installedPath] : [],
        message: browserRes.message,
      });
      return;
    }

    const picked = await pickBeamngLuaFolder(customLuaDir, lang);
    setLuaPicking(false);

    if (picked.error) {
      setLuaInstallResult({
        ok: false,
        installedPaths: [],
        message: picked.error,
      });
      return;
    }

    if (picked.cancelled || !picked.path) return;

    setSavedBeamngLuaFolder(picked.path);
    setCustomLuaDir(picked.path);
    setLuaInstalling(true);
    const res = await installBeamngLuaExtension(lang, picked.path);
    setLuaInstallResult(res);
    setLuaInstalling(false);
  };

  const handleResetAutoLuaDir = async () => {
    setSavedBeamngLuaFolder(null);
    setCustomLuaDir(null);
    setLuaInstalling(true);
    const res = await installBeamngLuaExtension(lang, null);
    setLuaInstallResult(res);
    setLuaInstalling(false);
  };

  const copyScript = async (which: 'lua' | 'python') => {
    const content =
      which === 'python' ? PYTHON_DUAL_UDP_BRIDGE_SCRIPT : BEAMNG_LUA_TELEMETRY_SCRIPT;
    try {
      await navigator.clipboard.writeText(content);
      setCopiedScript(which);
      window.setTimeout(() => setCopiedScript(null), 2000);
    } catch {
      setCopiedScript(null);
    }
  };

  const downloadScript = (which: 'lua' | 'python') => {
    const content =
      which === 'python' ? PYTHON_DUAL_UDP_BRIDGE_SCRIPT : BEAMNG_LUA_TELEMETRY_SCRIPT;
    const filename =
      which === 'python' ? 'beamng_udp_bridge.py' : 'rls_telemetry_sender.lua';
    const mime = which === 'python' ? 'text/x-python' : 'text/x-lua';
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handlePcFile = async (file: File) => {
    const text = await file.text();
    setParsedPc(parseBeamNgPcJson(text, file.name));
  };

  const handlePcDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handlePcFile(file);
  };

  const handleLoadSamplePc = () => {
    setParsedPc(
      parseBeamNgPcJson(
        JSON.stringify(SAMPLE_PC_CONFIG, null, 2),
        'sunburst_rls_sample.pc'
      )
    );
  };

  const handleDownloadSamplePc = () => {
    const blob = new Blob([JSON.stringify(SAMPLE_PC_CONFIG, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sunburst_rls_sample.pc';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const canInstallUpdate = canInstallSignedDesktopUpdate({
    updateResult,
    inDesktopApp,
    installAttemptConsumed: updateInstallConsumed,
  });

  const handleCheckUpdate = async () => {
    setChecking(true);
    setInstallMessage(null);
    const res = await checkGithubUpdate(APP_VERSION, BUILD_SHA, BUILD_RUN, lang);
    setUpdateInstallConsumed(false);
    setUpdateResult(res);
    setChecking(false);
  };

  const handleInstallUpdate = async () => {
    if (!inDesktopApp) {
      await openExternalUrl(updateResult?.releasePageUrl ?? updateResult?.assetUrl ?? GITHUB_RELEASES_URL);
      return;
    }
    if (!canInstallUpdate) {
      if (updateResult && updateResult.signed !== true) {
        await openExternalUrl(updateResult.releasePageUrl ?? GITHUB_RELEASES_URL);
      }
      return;
    }
    setInstalling(true);
    setInstallMessage(null);
    const res = await downloadAndInstallUpdate(lang);
    setInstallMessage({ ok: res.ok, text: res.message });
    if (!res.ok) {
      setUpdateInstallConsumed(true);
      setInstalling(false);
    }
  };

  const publishedLabel = formatPublishedDate(updateResult?.publishedAt, lang);

  const langOptions: { id: AppLanguage; code: string; title: string; desc: string }[] = [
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

  const activeScript =
    scriptTab === 'python' ? PYTHON_DUAL_UDP_BRIDGE_SCRIPT : BEAMNG_LUA_TELEMETRY_SCRIPT;
  const activeFileName =
    scriptTab === 'python' ? 'beamng_udp_bridge.py' : 'rls_telemetry_sender.lua';

  return (
    <div className="min-h-screen pitwall-canvas text-zinc-100 flex flex-col">
      {/* Simplistic Top Bar */}
      <header className="sticky top-0 z-30 bg-[#141418]/95 backdrop-blur-md border-b border-zinc-800/90 px-4 md:px-6 h-14 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenSidebar}
            aria-label={en ? 'Open menu' : 'Buka menu'}
            className="inline-flex items-center justify-center w-8 h-8 rounded border border-zinc-700/90 bg-[#1a1a20] text-zinc-200 hover:border-orange-500 hover:text-orange-300 transition-colors cursor-pointer shrink-0"
          >
            <Menu className="w-4 h-4" />
          </button>
          <h1 className="font-display font-bold text-base sm:text-lg text-zinc-100 truncate">
            {t.settings}
          </h1>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-zinc-700 text-zinc-200 hover:border-orange-500 hover:text-orange-300 transition-colors cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>
            {hasActiveProject
              ? activeCarName
                ? `${en ? 'Back to' : 'Kembali ke'} ${activeCarName}`
                : t.backToProject
              : t.backToGarage}
          </span>
        </button>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 md:px-6 py-7 space-y-5">
        {/* 1. Language */}
        <section className="cockpit-card p-5 space-y-3.5">
          <div className="flex items-center gap-2">
            <Languages className="w-4 h-4 text-orange-400" />
            <h2 className="font-display font-bold text-base text-zinc-100">
              {t.settingsModal.languageLabel}
            </h2>
          </div>
          <p className="text-xs text-zinc-400">
            {t.settingsModal.languageDesc}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {langOptions.map((opt) => {
              const active = lang === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setLang(opt.id)}
                  className={`text-left rounded-md border p-3.5 transition-colors cursor-pointer ${
                    active
                      ? 'border-orange-500 bg-orange-500/10 text-zinc-100'
                      : 'border-zinc-800 bg-[#121215] text-zinc-300 hover:border-zinc-600'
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
                  <div className="text-[11px] text-zinc-400 mt-0.5">
                    {opt.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* 2. BeamNG Lua Extension & UDP Connection */}
        <section ref={luaSectionRef} className="cockpit-card p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-emerald-400" />
                <h2 className="font-display font-bold text-base text-zinc-100">
                  {en ? 'BeamNG Lua Extension & UDP' : 'Ekstensi Lua BeamNG & UDP'}
                </h2>
              </div>
              <p className="text-xs text-zinc-400 max-w-xl">
                {inDesktopApp
                  ? en
                    ? 'The Windows app listens natively on UDP ports 4444 (OutGauge) and 4446 (Lua) without Python, and auto-syncs the Lua script to BeamNG.'
                    : 'Aplikasi Windows sudah menerima UDP port 4444 (OutGauge) & 4446 (Lua) bawaan tanpa Python, dan otomatis menyinkronkan file Lua ke BeamNG.'
                  : en
                    ? 'Enable OutGauge (port 4444) and place rls_telemetry_sender.lua in BeamNG for live telemetry.'
                    : 'Nyalakan OutGauge (port 4444) dan pasang rls_telemetry_sender.lua di BeamNG untuk telemetry live.'}
              </p>
            </div>
            <span className="font-mono text-[11px] font-medium text-emerald-400 shrink-0">
              {inDesktopApp
                ? t.settingsModal.desktopReadyBadge
                : t.settingsModal.webBridgeBadge}
            </span>
          </div>

          <div className="cockpit-well p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-zinc-100">
                    rls_telemetry_sender.lua
                  </span>
                  {customLuaDir && (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-orange-500/15 border border-orange-500/40 text-orange-300">
                      {en ? 'Custom folder' : 'Folder pilihan'}
                    </span>
                  )}
                </div>

                {customLuaDir && (
                  <div className="text-[11px] font-mono text-zinc-300 break-all">
                    Folder: {customLuaDir}
                  </div>
                )}

                {luaInstallResult ? (
                  <>
                    <p
                      className={`text-xs ${
                        luaInstallResult.ok ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {luaInstallResult.message}
                    </p>
                    {luaInstallResult.installedPaths.length > 0 && (
                      <ul className="space-y-0.5 text-[10px] font-mono text-zinc-400 break-all pt-0.5">
                        {luaInstallResult.installedPaths.map((p) => (
                          <li key={p}>{p}</li>
                        ))}
                      </ul>
                    )}
                  </>
                ) : inDesktopApp ? (
                  <p className="text-xs text-zinc-400">
                    {en ? 'Checking BeamNG user folder...' : 'Mengecek folder BeamNG...'}
                  </p>
                ) : null}

                <p className="text-[11px] text-zinc-400 pt-0.5">
                  {en
                    ? 'Keep the file in your BeamNG User Folder (not the Steam game root). On v0.37+ (including 0.41), the app installs an unpacked mod under current\\mods\\unpacked\\rls_telemetry\\. If UDP 4444 works but UDP 4446 stays 0, BeamNG’s network sandbox is blocking Lua sockets: add -nosandbox to BeamNG Steam Launch Options, then restart the game.'
                    : 'Taruh di folder User BeamNG (bukan folder instalasi Steam). Di v0.37+ (termasuk 0.41), aplikasi memasangnya sebagai mod unpacked di current\\mods\\unpacked\\rls_telemetry\\. Kalau UDP 4444 sudah jalan tapi UDP 4446 tetap 0, tambahkan -nosandbox di Launch Options Steam BeamNG lalu restart game.'}
                </p>

                {inDesktopApp && udpStatus && (
                  <div className="pt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono">
                    <span className={udpStatus.outgaugePackets > 0 ? 'text-emerald-400' : udpStatus.error4444 ? 'text-red-400' : 'text-zinc-400'}>
                      UDP 4444 (OutGauge): {udpStatus.listening4444 ? `${udpStatus.outgaugePackets} pkt` : udpStatus.error4444 ?? 'off'}
                    </span>
                    <span className={udpStatus.extendedPackets > 0 ? 'text-emerald-400' : udpStatus.error4446 ? 'text-red-400' : 'text-amber-300'}>
                      UDP 4446 (Lua): {udpStatus.listening4446 ? `${udpStatus.extendedPackets} pkt` : udpStatus.error4446 ?? 'off'}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-zinc-800/80">
              <button
                type="button"
                disabled={luaPicking || luaInstalling}
                onClick={handleChooseAndInstallLua}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded bg-emerald-500 text-[#101013] hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                {luaPicking
                  ? en
                    ? 'Choosing folder...'
                    : 'Memilih folder...'
                  : en
                    ? 'Choose Folder & Install Lua'
                    : 'Pilih Folder & Pasang Lua'}
              </button>

              {inDesktopApp ? (
                <>
                  <button
                    type="button"
                    disabled={luaInstalling || luaPicking}
                    onClick={handleInstallLua}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-zinc-700 text-zinc-200 hover:border-orange-500 disabled:opacity-60 cursor-pointer"
                  >
                    <HardDriveDownload className="w-3.5 h-3.5" />
                    {luaInstalling
                      ? en
                        ? 'Syncing...'
                        : 'Menyinkronkan...'
                      : en
                        ? 'Re-install'
                        : 'Pasang Ulang'}
                  </button>

                  <button
                    type="button"
                    onClick={() => openBeamngLuaFolder(customLuaDir)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-zinc-700 text-zinc-200 hover:border-zinc-500 cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    {en ? 'Open Folder' : 'Buka Folder'}
                  </button>

                  {customLuaDir && (
                    <button
                      type="button"
                      disabled={luaInstalling || luaPicking}
                      onClick={handleResetAutoLuaDir}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer ml-auto"
                    >
                      <RotateCcw className="w-3 h-3" />
                      {en ? 'Reset to Auto' : 'Reset Auto'}
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => downloadScript('lua')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-zinc-700 text-zinc-200 hover:border-orange-500 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download .lua
                </button>
              )}
            </div>
          </div>

          {/* Collapsible manual Lua / Python script area */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowScripts((s) => !s)}
              className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
            >
              <FileCode className="w-3.5 h-3.5 text-orange-400" />
              <span>
                {showScripts
                  ? en
                    ? 'Hide manual script & browser bridge'
                    : 'Sembunyikan script manual & bridge browser'
                  : en
                    ? 'Manual Lua script & optional browser Python bridge'
                    : 'Script Lua manual & bridge Python browser opsional'}
              </span>
              {showScripts ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {showScripts && (
              <div className="mt-3 space-y-3 pt-3 border-t border-zinc-800/80">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded bg-[#121215] border border-zinc-700 p-0.5">
                    <button
                      type="button"
                      onClick={() => setScriptTab('lua')}
                      className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                        scriptTab === 'lua'
                          ? 'bg-orange-500 text-[#18181b] font-semibold'
                          : 'text-zinc-300 hover:text-zinc-100'
                      }`}
                    >
                      rls_telemetry_sender.lua
                    </button>
                    <button
                      type="button"
                      onClick={() => setScriptTab('python')}
                      className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                        scriptTab === 'python'
                          ? 'bg-orange-500 text-[#18181b] font-semibold'
                          : 'text-zinc-300 hover:text-zinc-100'
                      }`}
                    >
                      {en ? 'Browser Python Bridge' : 'Bridge Python Browser'}
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => copyScript(scriptTab)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-zinc-700 text-zinc-200 hover:border-orange-500 cursor-pointer"
                    >
                      {copiedScript === scriptTab ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          {en ? 'Copied' : 'Tersalin'}
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          {en ? 'Copy' : 'Salin'}
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadScript(scriptTab)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-orange-500 text-[#101013] hover:bg-orange-400 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download {activeFileName}
                    </button>
                  </div>
                </div>

                <pre className="cockpit-well p-3.5 text-[11px] font-mono text-zinc-300 overflow-x-auto max-h-52">
                  {activeScript}
                </pre>
              </div>
            )}
          </div>
        </section>

        {/* 3. Import BeamNG .pc File */}
        <section ref={importSectionRef} className="cockpit-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileJson className="w-4 h-4 text-orange-400" />
              <h2 className="font-display font-bold text-base text-zinc-100">
                {t.importModal.title}
              </h2>
            </div>
            {hasActiveProject && activeCarName && (
              <span className="text-[11px] font-mono text-zinc-400">
                {en ? `Target: ${activeCarName}` : `Target: ${activeCarName}`}
              </span>
            )}
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handlePcDrop}
            className={`border border-dashed rounded-md p-5 text-center transition-colors ${
              dragOver
                ? 'border-orange-500 bg-orange-500/10'
                : 'border-zinc-700 bg-[#121215]'
            }`}
          >
            <input
              ref={fileRef}
              type="file"
              accept=".pc,.json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handlePcFile(file);
              }}
            />
            <Upload className="w-6 h-6 text-zinc-400 mx-auto mb-2" />
            <p className="text-xs text-zinc-300">
              {t.importModal.dropPrefix}
              <span className="font-mono text-orange-400">.pc</span>
              {t.importModal.dropMiddle}
              <code className="text-[11px] font-mono text-zinc-400">vehicles/&lt;car&gt;/</code>
            </p>
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="px-3.5 py-1.5 text-xs font-semibold rounded bg-orange-500 text-[#101013] hover:bg-orange-400 cursor-pointer"
              >
                {t.importModal.pickFile}
              </button>
              <button
                type="button"
                onClick={handleLoadSamplePc}
                className="px-3 py-1.5 text-xs font-medium rounded border border-zinc-700 text-zinc-200 hover:border-zinc-500 cursor-pointer"
              >
                {t.importModal.loadSample}
              </button>
              <button
                type="button"
                onClick={handleDownloadSamplePc}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {t.importModal.downloadSample}
              </button>
            </div>
          </div>

          {parsedPc && !parsedPc.success && (
            <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/50 rounded p-3">
              {parsedPc.error}
            </div>
          )}

          {parsedPc && parsedPc.success && (
            <div className="cockpit-well overflow-hidden space-y-0">
              <div className="px-4 py-2.5 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-emerald-400 font-medium">
                  {t.importModal.varsRead(parsedPc.fileName, parsedPc.matchedFields.length)}
                </span>
                <div className="flex items-center gap-2">
                  {parsedPc.modelName && (
                    <span className="font-mono text-zinc-400 text-[11px]">
                      {parsedPc.modelName}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onApplyPcImport(parsedPc)}
                    className="px-3 py-1 rounded bg-orange-500 text-[#101013] text-xs font-semibold hover:bg-orange-400 cursor-pointer"
                  >
                    {hasActiveProject
                      ? t.importModal.apply
                      : en
                        ? 'Create Project from .pc'
                        : 'Buat Proyek dari .pc'}
                  </button>
                </div>
              </div>
              <div className="max-h-48 overflow-y-auto divide-y divide-zinc-800/80 text-xs">
                {parsedPc.matchedFields.map((f) => (
                  <div key={f.rawKey} className="px-4 py-2 flex items-center justify-between gap-2">
                    <span className="text-zinc-200">{f.label}</span>
                    <div className="font-mono tabular-nums flex items-center gap-3">
                      <span className="text-zinc-500 hidden sm:inline">{f.rawKey}</span>
                      <span className="text-orange-400 font-medium">{f.mappedValue}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* 4. App Version & Updates */}
        <section ref={updatesSectionRef} className="cockpit-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-base text-zinc-100">
                {t.updateModal.title}
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5 font-mono">
                v{APP_VERSION}
                {(BUILD_RUN > 0 || BUILD_SHA) && (
                  <span className="text-zinc-500">
                    {' · '}
                    {BUILD_RUN > 0 ? `#${BUILD_RUN}` : ''}
                    {BUILD_RUN > 0 && BUILD_SHA ? ' ' : ''}
                    {BUILD_SHA}
                  </span>
                )}
                {' · '}
                {GITHUB_REPO}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openExternalUrl(updateResult?.releasePageUrl ?? GITHUB_RELEASES_URL)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-zinc-700 text-zinc-200 hover:border-zinc-500 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {t.updateModal.openReleasesBtn}
              </button>

              {canInstallUpdate && (
                <button
                  type="button"
                  disabled={installing}
                  onClick={handleInstallUpdate}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded bg-emerald-500 text-[#101013] hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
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
                onClick={handleCheckUpdate}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded bg-orange-500 text-[#101013] hover:bg-orange-400 disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
                {checking
                  ? t.updateModal.checkingBtn
                  : updateResult
                    ? t.updateModal.recheckBtn
                    : t.updateModal.checkNowBtn}
              </button>
            </div>
          </div>

          {checking && (
            <div className="flex items-center gap-2 rounded border border-zinc-800 bg-[#121215] px-4 py-3 text-xs text-zinc-300">
              <Loader2 className="w-4 h-4 text-orange-400 animate-spin shrink-0" />
              {t.updateModal.checking}
            </div>
          )}

          {updateResult && !checking && (
            <div
              className={`rounded border p-4 space-y-2 text-xs ${
                updateResult.status === 'update_available'
                  ? 'border-emerald-500/50 bg-emerald-950/20 text-zinc-100'
                  : updateResult.status === 'up_to_date'
                    ? 'border-emerald-500/40 bg-[#121215] text-zinc-200'
                    : updateResult.status === 'private_auth_required'
                      ? 'border-amber-500/40 bg-amber-950/20 text-zinc-200'
                      : 'border-red-500/40 bg-red-950/20 text-zinc-200'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {updateResult.status === 'update_available' && (
                  <Download className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                )}
                {updateResult.status === 'up_to_date' && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                )}
                {updateResult.status === 'private_auth_required' && (
                  <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                )}
                {(updateResult.status === 'error' || updateResult.status === 'no_release') && (
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1 min-w-0">
                  <div className="font-semibold text-zinc-100">
                    {updateResult.status === 'update_available'
                      ? t.updateModal.newAvailable(updateResult.latestVersion ?? '')
                      : updateResult.status === 'up_to_date'
                        ? t.updateModal.upToDate
                        : updateResult.status === 'private_auth_required'
                          ? t.updateModal.restricted
                          : t.updateModal.failed}
                  </div>
                  <p className="text-zinc-300 leading-relaxed">
                    {localizeUpdateMessage(updateResult, lang)}
                  </p>
                  {(publishedLabel || updateResult.runNumber || updateResult.commitSha) && (
                    <p className="text-[11px] font-mono text-zinc-400">
                      {updateResult.runNumber ? `Build #${updateResult.runNumber}` : ''}
                      {updateResult.runNumber && updateResult.commitSha ? ' · ' : ''}
                      {updateResult.commitSha ? updateResult.commitSha : ''}
                      {(updateResult.runNumber || updateResult.commitSha) && publishedLabel ? ' · ' : ''}
                      {publishedLabel ? `${t.updateModal.releasedLabel}: ${publishedLabel}` : ''}
                    </p>
                  )}
                </div>
              </div>

              {updateResult.status === 'update_available' && updateResult.releaseNotes && (
                <pre className="max-h-28 overflow-y-auto whitespace-pre-wrap rounded bg-[#121215] border border-zinc-800 p-2.5 text-[11px] font-mono text-zinc-300">
                  {updateResult.releaseNotes}
                </pre>
              )}
            </div>
          )}

          {installMessage && (
            <div
              className={`rounded border px-3.5 py-2.5 text-xs space-y-1 ${
                installMessage.ok
                  ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                  : 'border-red-500/40 bg-red-950/30 text-red-300'
              }`}
            >
              <p>{installMessage.text}</p>
              {!installMessage.ok && updateInstallConsumed && (
                <p className="text-[11px] text-red-200/90">
                  {en
                    ? "Click 'Check Again' to refresh the update state, or open GitHub Releases to download manually."
                    : "Klik 'Cek Ulang' untuk memuat ulang status update, atau buka GitHub Releases untuk unduh manual."}
                </p>
              )}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
