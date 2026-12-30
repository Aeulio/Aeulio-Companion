import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  MessageCircle,
  OctagonAlert,
  Play,
  Radio,
  RotateCcw,
  Send,
  Square,
  Trash2,
  Zap,
} from 'lucide-react';
import { LiveTelemetryController } from '../hooks/useLiveTelemetry';
import {
  AdviceCategory,
  AutoTuneEvent,
  DragTimeMetrics,
  GoalBaselineData,
  MainTabId,
  MechanicAdvice,
  OptimizationState,
  PartialTuningPatch,
  TelemetrySessionSummary,
  TuningState,
  VehicleSetup,
} from '../types/tuning';
import {
  FeedbackRecommendation,
  analyzeUserFeedback,
} from '../utils/feedbackAdvisor';
import { useI18n } from '../i18n/I18nContext';

interface MechanicPanelProps {
  setup: VehicleSetup;
  tune: TuningState;
  adviceList: MechanicAdvice[];
  dragBaseline?: DragTimeMetrics;
  goalBaseline?: GoalBaselineData;
  optimization?: OptimizationState;
  onUnlockOptimization?: (next: OptimizationState) => void;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  onApplyPatch: (patch: PartialTuningPatch, label: string) => void;
  onApplyAll: () => void;
  onJumpToTab?: (tab: MainTabId) => void;
  autoTuneLogs?: AutoTuneEvent[];
  autoTuneEnabled?: boolean;
  onUndoAutoTune?: (eventId: string) => void;
  onClearAutoTuneLogs?: () => void;
  telemetry?: LiveTelemetryController;
  telemetryAnalyzeRequestSeq?: number;
}

type PanelMode = 'chat' | 'checks';

interface ChatMessage {
  id: string;
  sender: 'user' | 'buddy';
  text: string;
  timeLabel: string;
  recommendation?: FeedbackRecommendation;
  applied?: boolean;
}

const CATEGORY_LABEL: Record<AdviceCategory, string> = {
  suspension: 'Suspensi & Ban',
  alignment: 'Alignment & Rem',
  engine: 'Mesin & RLS',
  transmission: 'Transmisi',
};

function formatChatTime(date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function MechanicAvatar({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const dim = size === 'sm' ? 'w-7 h-7' : 'w-9 h-9';
  return (
    <div
      className={`${dim} rounded-full bg-[#1f1f26] border border-orange-500/60 flex items-center justify-center shrink-0 shadow-[0_0_12px_rgba(249,115,22,0.18)]`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 36 36" className="w-[82%] h-[82%]">
        {/* Pit-crew helmet dome */}
        <path
          d="M8 19 C8 11, 28 11, 28 19 L28 24 C28 26, 25 27, 23 27 L13 27 C11 27, 8 26, 8 24 Z"
          fill="#f97316"
        />
        {/* Helmet stripe */}
        <rect x="16.5" y="12.5" width="3" height="6" rx="1" fill="#fff7ed" opacity="0.9" />
        {/* Friendly visor */}
        <rect x="10.5" y="18.5" width="15" height="6.5" rx="3" fill="#121215" />
        {/* Cute glowing eyes */}
        <circle cx="15" cy="21.7" r="1.4" fill="#fb923c" />
        <circle cx="21" cy="21.7" r="1.4" fill="#fb923c" />
        {/* Headset mic */}
        <path d="M9 22 L12 26" stroke="#a1a1aa" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="12.5" cy="26.2" r="1.2" fill="#e4e4e7" />
      </svg>
    </div>
  );
}

export function MechanicPanel({
  setup,
  tune,
  adviceList,
  dragBaseline,
  goalBaseline,
  optimization,
  onUnlockOptimization,
  inputRef,
  onApplyPatch,
  onApplyAll,
  onJumpToTab,
  autoTuneLogs = [],
  autoTuneEnabled = true,
  onUndoAutoTune,
  onClearAutoTuneLogs,
  telemetry,
  telemetryAnalyzeRequestSeq = 0,
}: MechanicPanelProps) {
  const { lang, t } = useI18n();
  const en = lang === 'en';
  const [mode, setMode] = useState<PanelMode>('chat');
  const [filter, setFilter] = useState<'all' | 'issues'>('all');
  const [feedbackInput, setFeedbackInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isTyping, setIsTyping] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const lastCompletedSeqRef = useRef<number>(telemetry?.completedRunEvent?.seq ?? 0);
  const lastAnalyzeReqRef = useRef<number>(telemetryAnalyzeRequestSeq);

  const isOptimized = Boolean(optimization?.requested);
  const criticalCount = adviceList.filter((a) => a.severity === 'critical').length;
  const warningCount = adviceList.filter((a) => a.severity === 'warning').length;
  const issueTotal = criticalCount + warningCount;
  const fixableCount = adviceList.filter((a) => a.patch !== undefined).length;
  const allOptimal = isOptimized && issueTotal === 0;

  const visible =
    filter === 'issues'
      ? adviceList.filter((a) => a.severity !== 'optimal')
      : adviceList;

  useEffect(() => {
    return () => {
      if (typingTimerRef.current) {
        window.clearTimeout(typingTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (mode === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages, isTyping, autoTuneLogs.length, mode]);

  const submitFeedbackText = (
    text: string,
    overrideSession?: TelemetrySessionSummary
  ) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    const nowLabel = formatChatTime();
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sender: 'user',
      text: trimmed,
      timeLabel: nowLabel,
    };

    setMode('chat');
    setMessages((prev) => [...prev, userMsg]);
    setFeedbackInput('');
    setIsTyping(true);

    const rec = analyzeUserFeedback(trimmed, setup, tune, lang, {
      dragBaseline,
      goalBaseline,
      optimizationRequested: isOptimized,
      telemetrySession: overrideSession ?? telemetry?.session,
    });

    if (typingTimerRef.current) {
      window.clearTimeout(typingTimerRef.current);
    }

    typingTimerRef.current = window.setTimeout(() => {
      if (rec.armTelemetryWatch && telemetry) {
        telemetry.armTelemetryWatch();
      }
      if (rec.unlockOptimization && onUnlockOptimization) {
        onUnlockOptimization(rec.unlockOptimization);
      }

      const replyLead =
        rec.matchedTopics.length > 0
          ? en
            ? `Got it. Checking ${rec.matchedTopics.join(' and ')} on your ${setup.carName}:`
            : `Siap Bos, aku cek ${rec.matchedTopics.join(' dan ')} di ${setup.carName} kamu:`
          : en
            ? `Got it. Here is what stands out on your ${setup.carName}:`
            : `Oke Bos, buat ${setup.carName} kamu:`;

      const buddyMsg: ChatMessage = {
        id: `buddy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sender: 'buddy',
        text: `${replyLead} ${rec.reply}`,
        timeLabel: formatChatTime(),
        recommendation: rec,
        applied: false,
      };
      setMessages((prev) => [...prev, buddyMsg]);
      setIsTyping(false);
    }, 260);
  };

  // Trigger interactive buddy readout automatically when a watched BeamNG run finishes
  useEffect(() => {
    const ev = telemetry?.completedRunEvent;
    if (!ev || ev.seq <= lastCompletedSeqRef.current) return;
    lastCompletedSeqRef.current = ev.seq;
    const prompt = en
      ? 'Run completed, read telemetry and optimize my setup'
      : 'Run selesai, baca telemetry dan kasih optimisasi buat setup aku';
    submitFeedbackText(prompt, ev.summary);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [telemetry?.completedRunEvent?.seq]);

  // Trigger buddy telemetry analysis when clicked from Pit Wall / Telemetry tab
  useEffect(() => {
    if (telemetryAnalyzeRequestSeq <= lastAnalyzeReqRef.current) return;
    lastAnalyzeReqRef.current = telemetryAnalyzeRequestSeq;
    const prompt = en
      ? 'Read live telemetry and optimize my setup'
      : 'Baca telemetry barusan dan kasih optimisasi buat setup aku';
    submitFeedbackText(prompt, telemetry?.session);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [telemetryAnalyzeRequestSeq]);

  const handleArmWatchClick = () => {
    if (!telemetry) return;
    telemetry.armTelemetryWatch();
    setMode('chat');
    const buddyMsg: ChatMessage = {
      id: `buddy-watch-${Date.now()}`,
      sender: 'buddy',
      text: en
        ? `Run watcher is active for ${setup.carName}. Drive or do a pass in BeamNG now, and as soon as you finish (or click Finish & Analyze) I will read your telemetry and optimize your setup.`
        : `Pantau run udah aktif buat ${setup.carName} kamu. Langsung gas aja di BeamNG sekarang, nanti pas kelar (atau klik Selesai & Analisa) aku langsung baca telemetry dan kasih optimisasi.`,
      timeLabel: formatChatTime(),
    };
    setMessages((prev) => [...prev, buddyMsg]);
  };

  const handleFeedbackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitFeedbackText(feedbackInput);
  };

  const markMessageApplied = (msgId: string) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, applied: true } : m))
    );
  };

  const greetingText = !isOptimized
    ? issueTotal > 0
      ? en
        ? `Hey! Before optimizing ${setup.carName}, please enter your real car settings across the tabs (and baseline timeslip if you have one). I also noticed ${issueTotal} safety ${issueTotal === 1 ? 'warning' : 'warnings'} to check first. Once ready, tell me your target here (for example: "Optimize for an 8.5s 1/4 mile").`
        : `Halo Bos! Isi dulu angka asli ${setup.carName} kamu di tiap tab (plus catatan timeslip kalau ada). Aku juga lihat ada ${issueTotal} catatan keamanan yang perlu dicek dulu. Kalau datanya udah masuk, langsung bilang target kamu di sini (misal: "Optimalin dong mau ngejar 8.5 detik").`
      : en
        ? `Hey! Enter your current ${setup.carName} setup numbers in Suspension, Alignment, Engine, and Transmission (plus your baseline timeslip in the Lab tab). When you are ready, tell me your target here and I will cross-check the car and build custom recommendations for every slider.`
        : `Halo Bos! Masukin dulu angka setelan ${setup.carName} kamu di tab Suspensi, Alignment, Mesin, dan Transmisi (plus catatan waktu di tab Lab kalau ada). Kalau udah siap, ketik target kamu di sini nanti aku crosscheck dan kasih rekomendasi khusus ke semua slider.`
    : allOptimal
      ? en
        ? `Everything on your ${setup.carName} now matches your requested target${optimization?.targetSummary ? ` (${optimization.targetSummary})` : ''}. Take it out for a test pass and tell me if anything still needs adjusting.`
        : `Setelan ${setup.carName} kamu sekarang udah sesuai target yang diminta${optimization?.targetSummary ? ` (${optimization.targetSummary})` : ''}. Coba gas dulu di jalan, kabari aja di sini kalau ada yang mau dipoles lagi.`
      : en
        ? `I cross-checked your ${setup.carName} against your target${optimization?.targetSummary ? ` (${optimization.targetSummary})` : ''} and found ${issueTotal} ${issueTotal === 1 ? 'parameter' : 'parameters'} outside the recommended window. Want me to apply them now, or tell me how it handles first?`
        : `Aku udah crosscheck ${setup.carName} kamu buat target${optimization?.targetSummary ? ` (${optimization.targetSummary})` : ''} dan ada ${issueTotal} bagian di luar rentang rekomendasi. Mau langsung diterapin sekarang, atau cerita dulu keluhan mobilnya?`;

  return (
    <aside
      aria-label={t.mechanic.panelAria}
      className="cockpit-card rounded-lg flex flex-col lg:sticky lg:top-20 lg:h-[calc(100vh-6rem)] lg:max-h-[780px] min-h-[520px] overflow-hidden"
    >
      {/* Pit-Crew Chat Header */}
      <div className="px-4 py-3 border-b border-zinc-800/90 bg-[#141418]/90 space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative">
              <MechanicAvatar />
              <span
                className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#141418]"
                aria-hidden="true"
              />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-sm sm:text-base text-zinc-100 truncate">
                {t.mechanic.title}
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                {isTyping
                  ? en
                    ? 'Typing...'
                    : 'Lagi ngetik...'
                  : en
                    ? 'Online · Mechanic'
                    : 'Online · Mekanik'}
              </p>
            </div>
          </div>

          {messages.length > 0 && mode === 'chat' && (
            <button
              type="button"
              onClick={() => setMessages([])}
              title={en ? 'Clear chat' : 'Bersihkan chat'}
              aria-label={en ? 'Clear chat' : 'Bersihkan chat'}
              className="p-1.5 rounded text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Mode Switcher: Chat vs Checklist */}
        <div className="grid grid-cols-2 gap-1 bg-[#101013] p-1 rounded-md border border-zinc-800">
          <button
            type="button"
            onClick={() => setMode('chat')}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 text-xs rounded transition-colors cursor-pointer ${
              mode === 'chat'
                ? 'bg-orange-500 text-[#101013] font-semibold shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>{en ? 'Chat' : 'Obrolan'}</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('checks')}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 text-xs rounded transition-colors cursor-pointer ${
              mode === 'checks'
                ? 'bg-zinc-700 text-zinc-100 font-semibold'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>
              {en ? 'Checks' : 'Ceklis'} ({allOptimal ? adviceList.length : issueTotal})
            </span>
          </button>
        </div>

        {/* Interactive UDP Telemetry Run Watcher Bar */}
        {telemetry && (
          <div
            data-testid="mechanic-telemetry-bar"
            className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-md bg-[#101013] border border-zinc-800/90 text-[11px]"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <Radio
                className={`w-3.5 h-3.5 shrink-0 ${
                  telemetry.watchMode === 'watching'
                    ? 'text-emerald-400 animate-pulse'
                    : telemetry.isLiveConnected
                      ? 'text-emerald-400'
                      : 'text-zinc-500'
                }`}
              />
              <span className="text-zinc-300 font-mono truncate">
                {telemetry.watchMode === 'watching'
                  ? en
                    ? `Watching ${telemetry.session.runDistanceM.toFixed(0)}m`
                    : `Pantau ${telemetry.session.runDistanceM.toFixed(0)}m`
                  : telemetry.session.sampleCount > 0
                    ? `${telemetry.session.maxSpeedKmh.toFixed(0)} km/h`
                    : telemetry.isLiveConnected
                      ? 'UDP LIVE'
                      : en
                        ? 'UDP Standby'
                        : 'UDP Siaga'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {telemetry.watchMode === 'watching' ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const snap = telemetry.completeTelemetryWatchNow();
                      submitFeedbackText(
                        en
                          ? 'Run finished, analyze telemetry and optimize my setup'
                          : 'Run selesai, baca telemetry dan kasih optimisasi ya',
                        snap
                      );
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500 text-[#101013] font-semibold hover:bg-emerald-400 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    {en ? 'Analyze Run' : 'Analisa Run'}
                  </button>
                  <button
                    type="button"
                    onClick={telemetry.cancelTelemetryWatch}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-zinc-700 text-zinc-300 hover:border-zinc-500 cursor-pointer"
                  >
                    <Square className="w-2.5 h-2.5" />
                    {en ? 'Stop' : 'Batal'}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleArmWatchClick}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-orange-500/15 border border-orange-500/50 text-orange-300 hover:bg-orange-500 hover:text-[#101013] font-semibold transition-colors cursor-pointer"
                  >
                    <Play className="w-3 h-3" />
                    {en ? 'Watch Run' : 'Pantau Run'}
                  </button>
                  {telemetry.session.sampleCount > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        submitFeedbackText(
                          en
                            ? 'Read live telemetry and optimize my setup'
                            : 'Baca telemetry barusan dan kasih optimisasi ya',
                          telemetry.session
                        )
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-orange-500 text-[#101013] font-semibold hover:bg-orange-400 transition-colors cursor-pointer"
                    >
                      {en ? 'Read Data' : 'Baca Data'}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* MODE 1: CONVERSATIONAL CHAT STREAM */}
      {mode === 'chat' ? (
        <>
          <div
            key="buddy-mode-chat"
            className="flex-1 overflow-y-auto p-3.5 space-y-3.5 animate-tab-enter bg-[#0e0e11]/70"
          >
            {/* Opening Mechanic Greeting Bubble */}
            <div className="flex items-end gap-2 animate-chat-pop">
              <MechanicAvatar size="sm" />
              <div className="max-w-[88%] space-y-2">
                <div className="bg-[#1a1a21] border border-zinc-800 rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-xs text-zinc-200 leading-relaxed shadow-sm">
                  <p>{greetingText}</p>

                  {issueTotal > 0 && (
                    <div className="mt-2.5 pt-2.5 border-t border-zinc-800/90 flex flex-wrap items-center gap-1.5">
                      {fixableCount > 0 && (
                        <button
                          type="button"
                          onClick={onApplyAll}
                          className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-orange-500 text-[#101013] hover:bg-orange-400 transition-colors cursor-pointer"
                        >
                          {t.mechanic.applyAll(fixableCount)}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setMode('checks')}
                        className="px-2.5 py-1 rounded-md text-[11px] font-medium border border-zinc-700 text-zinc-300 hover:border-zinc-500 transition-colors cursor-pointer"
                      >
                        {en ? 'See details' : 'Lihat detail'}
                      </button>
                    </div>
                  )}
                </div>
                <span className="text-[10px] font-mono text-zinc-500 pl-1 block">
                  {t.mechanic.title} · {en ? 'just checked' : 'baru dicek'}
                </span>
              </div>
            </div>

            {/* Live Auto-Tune alerts inside chat */}
            {autoTuneEnabled && setup.dataSource === 'udp' && autoTuneLogs.length === 0 && (
              <div className="flex justify-center">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#15151a] border border-zinc-800 text-[10px] text-zinc-400">
                  <Zap className="w-3 h-3 text-emerald-400" />
                  {t.mechanic.autoTuneActive}
                </span>
              </div>
            )}

            {autoTuneLogs.slice(0, 2).map((ev) => (
              <div key={ev.id} className="flex items-end gap-2 animate-chat-pop">
                <MechanicAvatar size="sm" />
                <div className="max-w-[88%] bg-[#141a17] border border-emerald-500/45 rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                      <Zap className="w-3 h-3" />
                      {ev.title}
                    </span>
                    <span className="text-[10px] font-mono text-zinc-500">
                      {ev.undone ? t.mechanic.undoneLabel : t.mechanic.autoLabel}
                    </span>
                  </div>
                  <p className="text-zinc-300 text-[11px] leading-relaxed">{ev.message}</p>
                  {!ev.undone && onUndoAutoTune && (
                    <button
                      type="button"
                      onClick={() => onUndoAutoTune(ev.id)}
                      className="inline-flex items-center gap-1 text-[11px] text-zinc-300 hover:text-amber-300 underline underline-offset-2 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      {t.mechanic.undoPrevious}
                    </button>
                  )}
                </div>
              </div>
            ))}

            {/* User & Buddy Chat History */}
            {messages.map((msg) => {
              if (msg.sender === 'user') {
                return (
                  <div key={msg.id} className="flex justify-end animate-chat-pop">
                    <div className="max-w-[82%] space-y-1 flex flex-col items-end">
                      <div className="bg-orange-500 text-[#101013] font-medium rounded-2xl rounded-br-sm px-3.5 py-2 text-xs leading-relaxed shadow-sm">
                        {msg.text}
                      </div>
                      <span className="text-[10px] font-mono text-zinc-500 pr-1">
                        {en ? 'You' : 'Kamu'} · {msg.timeLabel}
                      </span>
                    </div>
                  </div>
                );
              }

              const rec = msg.recommendation;
              return (
                <div key={msg.id} className="flex items-end gap-2 animate-chat-pop">
                  <MechanicAvatar size="sm" />
                  <div className="max-w-[88%] space-y-1">
                    <div className="bg-[#1a1a21] border border-zinc-700/80 rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-xs text-zinc-200 leading-relaxed space-y-2.5 shadow-sm">
                      <p>{msg.text}</p>

                      {rec?.crossCheckNotes && rec.crossCheckNotes.length > 0 && (
                        <div className="rounded-md bg-[#121217] border border-zinc-800/90 px-2.5 py-2 space-y-1 text-[11px] text-zinc-300">
                          <div className="text-[10px] font-mono uppercase tracking-wider text-orange-400">
                            {en ? 'Cross-Check' : 'Hasil Crosscheck'}
                          </div>
                          {rec.crossCheckNotes.map((note, idx) => (
                            <p key={idx} className="leading-relaxed text-zinc-300">
                              • {note}
                            </p>
                          ))}
                        </div>
                      )}

                      {rec && rec.changes.length > 0 && (
                        <div className="pt-2 border-t border-zinc-800 space-y-1 font-mono tabular-nums text-[11px]">
                          {rec.changes.map((c) => (
                            <div key={c.label} className="flex items-center justify-between gap-2">
                              <span className="text-zinc-400 font-sans truncate">{c.label}</span>
                              <span className="whitespace-nowrap shrink-0 flex items-center gap-1">
                                <span className="text-zinc-400">{c.fromText}</span>
                                <ArrowRight className="w-3 h-3 text-zinc-500" />
                                <span className="text-emerald-400 font-semibold">{c.toText}</span>
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {rec?.patch && (
                        <div className="flex items-center gap-1.5 pt-1">
                          {msg.applied ? (
                            <span className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-[11px] font-semibold bg-emerald-500/15 border border-emerald-500/50 text-emerald-300">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {t.mechanic.recommendationApplied}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                onApplyPatch(
                                  rec.patch!,
                                  rec.matchedTopics.join(' + ') || t.mechanic.replyHeader
                                );
                                markMessageApplied(msg.id);
                              }}
                              className="flex-1 py-1.5 px-2.5 rounded-md text-[11px] font-semibold bg-orange-500 text-[#101013] hover:bg-orange-400 transition-colors cursor-pointer"
                            >
                              {t.mechanic.applyRecommendation}
                            </button>
                          )}

                          {rec.suggestedTab && onJumpToTab && (
                            <button
                              type="button"
                              onClick={() => onJumpToTab(rec.suggestedTab!)}
                              className="py-1.5 px-2.5 rounded-md text-[11px] font-medium border border-zinc-700 text-zinc-200 hover:border-orange-500 hover:text-orange-300 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              {t.mechanic.jumpTab}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    <span className="text-[10px] font-mono text-zinc-500 pl-1 block">
                      {t.mechanic.title} · {msg.timeLabel}
                    </span>
                  </div>
                </div>
              );
            })}

            {/* Cute Typing Indicator */}
            {isTyping && (
              <div className="flex items-end gap-2 animate-chat-pop" aria-live="polite">
                <MechanicAvatar size="sm" />
                <div className="bg-[#1a1a21] border border-zinc-800 rounded-2xl rounded-bl-sm px-3.5 py-2.5 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-orange-400 typing-dot-1" />
                  <span className="w-1.5 h-1.5 rounded-full bg-orange-400 typing-dot-2" />
                  <span className="w-1.5 h-1.5 rounded-full bg-orange-400 typing-dot-3" />
                </div>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {/* Bottom Pinned Chat Input + Quick Prompts */}
          <form
            onSubmit={handleFeedbackSubmit}
            className="p-3 border-t border-zinc-800/90 bg-[#121216] space-y-2 shrink-0"
          >
            <div className="flex flex-wrap gap-1.5">
              {(t.mechanic.quickPrompts[setup.goal] ?? []).slice(0, 2).map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => submitFeedbackText(prompt)}
                  className="text-left text-[11px] px-2.5 py-1 rounded-full bg-[#1a1a20] border border-zinc-700/80 text-zinc-300 hover:border-orange-500/70 hover:text-orange-200 transition-colors cursor-pointer truncate max-w-full"
                >
                  {prompt}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <label htmlFor="mechanic-feedback-input" className="sr-only">
                {t.mechanic.feedbackLabel}
              </label>
              <input
                ref={inputRef}
                id="mechanic-feedback-input"
                type="text"
                value={feedbackInput}
                onChange={(e) => setFeedbackInput(e.target.value)}
                placeholder={t.mechanic.feedbackPlaceholder}
                className="flex-1 min-w-0 h-9 px-3 rounded-full bg-[#0c0c0f] border border-zinc-700 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-orange-500 outline-none"
              />
              <button
                type="submit"
                aria-label={t.mechanic.sendAria}
                className="w-9 h-9 rounded-full bg-orange-500 text-[#101013] hover:bg-orange-400 transition-colors cursor-pointer shrink-0 inline-flex items-center justify-center"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </>
      ) : (
        /* MODE 2: PARAMETER CHECKLIST + AUTO-TUNE LOG */
        <div
          key="buddy-mode-checks"
          className="flex-1 overflow-y-auto p-4 space-y-3 animate-tab-enter"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 bg-[#121215] p-1 rounded border border-zinc-700">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`px-2.5 py-1 text-xs rounded transition-colors cursor-pointer whitespace-nowrap ${
                  filter === 'all'
                    ? 'bg-zinc-700 text-zinc-100 font-medium'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {t.mechanic.allTab(adviceList.length)}
              </button>
              <button
                type="button"
                onClick={() => setFilter('issues')}
                className={`px-2.5 py-1 text-xs rounded transition-colors cursor-pointer whitespace-nowrap ${
                  filter === 'issues'
                    ? 'bg-zinc-700 text-zinc-100 font-medium'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {t.mechanic.issuesTab(issueTotal)}
              </button>
            </div>

            {fixableCount > 1 && (
              <button
                type="button"
                onClick={onApplyAll}
                className="px-2.5 py-1.5 text-xs font-semibold rounded bg-orange-500 text-[#18181b] hover:bg-orange-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {t.mechanic.applyAll(fixableCount)}
              </button>
            )}
          </div>

          {autoTuneLogs.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
                  <Zap className="w-3.5 h-3.5" />
                  {t.mechanic.autoTuneTitle(autoTuneLogs.length)}
                </span>
                {onClearAutoTuneLogs && (
                  <button
                    type="button"
                    onClick={onClearAutoTuneLogs}
                    className="text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                  >
                    {t.mechanic.clearLog}
                  </button>
                )}
              </div>
              {autoTuneLogs.slice(0, 3).map((ev) => (
                <div
                  key={ev.id}
                  className={`bg-[#121215] border rounded-md p-3 space-y-2 ${
                    ev.undone ? 'border-zinc-700 opacity-70' : 'border-emerald-500/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-100 leading-snug">
                      {ev.title}
                    </span>
                    <span className={`text-[11px] font-mono shrink-0 ${ev.undone ? 'text-zinc-400' : 'text-emerald-400'}`}>
                      {ev.undone ? t.mechanic.undoneLabel : t.mechanic.autoLabel}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-300 leading-relaxed">{ev.message}</p>
                  {!ev.undone && onUndoAutoTune && (
                    <button
                      type="button"
                      onClick={() => onUndoAutoTune(ev.id)}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded text-[11px] font-medium border border-zinc-700 text-zinc-300 hover:border-amber-500/70 hover:text-amber-300 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      {t.mechanic.undoPrevious}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {visible.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-400 leading-relaxed px-2">
              {!isOptimized
                ? en
                  ? 'No target optimization requested yet and zero safety hazards found. Enter your car data first, then ask Mechanic Buddy for a target setup.'
                  : 'Belum ada target optimasi dan tidak ada bahaya keamanan. Isi dulu data mobil kamu, lalu minta racikan target ke Teman Mekanik.'
                : t.mechanic.emptyIssues}
            </div>
          ) : (
            visible.map((item) => {
              const isCrit = item.severity === 'critical';
              const isWarn = item.severity === 'warning';
              const iconColor = isCrit
                ? 'text-red-400'
                : isWarn
                  ? 'text-amber-400'
                  : 'text-emerald-400';
              const sevLabel = isCrit
                ? t.mechanic.critical
                : isWarn
                  ? t.mechanic.warning
                  : t.mechanic.optimalBadge;

              return (
                <div key={item.id} className="cockpit-well p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2 min-w-0">
                    {isCrit ? (
                      <OctagonAlert className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
                    ) : isWarn ? (
                      <AlertTriangle className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
                    ) : (
                      <CheckCircle2 className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
                    )}
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-zinc-100 leading-snug">
                        {item.title}
                      </h3>
                      <div className="text-[11px] text-zinc-400 mt-0.5">
                        <span className={iconColor}>{sevLabel}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{t.categories[item.category] ?? CATEGORY_LABEL[item.category]}</span>
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-zinc-300 leading-relaxed">{item.message}</p>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-800 text-[11px] font-mono tabular-nums">
                    <div>
                      <span className="text-zinc-400 block">{t.mechanic.current}</span>
                      <span className="text-zinc-200 font-medium">{item.currentText}</span>
                    </div>
                    <div>
                      <span className="text-zinc-400 block">{t.mechanic.target}</span>
                      <span className="text-emerald-400 font-medium">{item.targetText}</span>
                    </div>
                  </div>

                  {item.patch && (
                    <button
                      type="button"
                      onClick={() => onApplyPatch(item.patch!, item.title)}
                      className="w-full py-2 px-3 rounded text-xs font-semibold bg-orange-500/15 border border-orange-500/70 text-orange-300 hover:bg-orange-500 hover:text-[#18181b] transition-colors cursor-pointer"
                    >
                      {t.mechanic.applyOne}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </aside>
  );
}
