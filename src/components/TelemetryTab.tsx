import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Play,
  Radio,
  RotateCcw,
  Settings,
  Square,
  Unplug,
  Zap,
} from 'lucide-react';
import { LiveTelemetryController } from '../hooks/useLiveTelemetry';
import { useI18n } from '../i18n/I18nContext';
import { TuningState, VehicleSetup, WheelTelemetry } from '../types/tuning';
import { SettingsSectionFocus } from './SettingsPage';

interface TelemetryTabProps {
  setup: VehicleSetup;
  tune: TuningState;
  telemetry: LiveTelemetryController;
  autoTuneEnabled: boolean;
  onToggleAutoTune: (enabled: boolean) => void;
  onOpenSettings?: (focus?: SettingsSectionFocus) => void;
  onAnalyzeTelemetry?: () => void;
}

function TachometerSvg({
  rpm,
  maxRpm,
  speedKmh,
  gearLabel,
  lang,
}: {
  rpm: number;
  maxRpm: number;
  speedKmh: number;
  gearLabel: string;
  lang: 'en' | 'id';
}) {
  const en = lang === 'en';
  const pct = Math.max(0, Math.min(1, rpm / Math.max(1000, maxRpm)));
  const r = 78;
  const cx = 112;
  const cy = 98;
  const circumference = Math.PI * r;
  const dashOffset = circumference * (1 - pct);
  const strokeColor = pct > 0.88 ? '#ef4444' : pct > 0.72 ? '#f97316' : '#22c55e';

  return (
    <svg
      viewBox="0 0 224 128"
      className="w-full max-w-[230px]"
      aria-label={en ? 'Real-time RPM tachometer' : 'Tachometer RPM real-time'}
    >
      <path
        d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
        fill="none"
        stroke="#27272d"
        strokeWidth="12"
        strokeLinecap="round"
      />
      <path
        d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
        fill="none"
        stroke={strokeColor}
        strokeWidth="12"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={dashOffset}
      />
      <text
        x={cx}
        y={cy - 26}
        textAnchor="middle"
        fill="#f4f4f5"
        fontSize="30"
        fontWeight="700"
        fontFamily="JetBrains Mono"
      >
        {Math.round(rpm)}
      </text>
      <text
        x={cx}
        y={cy - 10}
        textAnchor="middle"
        fill="#a1a1aa"
        fontSize="10"
        fontFamily="IBM Plex Sans"
      >
        RPM / {maxRpm}
      </text>
      <text
        x={cx - 42}
        y={cy + 20}
        textAnchor="middle"
        fill="#e4e4e7"
        fontSize="15"
        fontWeight="700"
        fontFamily="JetBrains Mono"
      >
        {Math.round(speedKmh)}{' '}
        <tspan fontSize="9.5" fill="#a1a1aa">
          km/h
        </tspan>
      </text>
      <text
        x={cx + 46}
        y={cy + 20}
        textAnchor="middle"
        fill="#f97316"
        fontSize="15"
        fontWeight="700"
        fontFamily="Chakra Petch"
      >
        {en ? 'Gear' : 'Gigi'} {gearLabel}
      </text>
    </svg>
  );
}

function WheelCornerCard({
  label,
  title,
  wheel,
  lang,
}: {
  label: 'FL' | 'FR' | 'RL' | 'RR';
  title: string;
  wheel: WheelTelemetry;
  lang: 'en' | 'id';
}) {
  const en = lang === 'en';
  const slipPct = Math.round(wheel.slipRatio * 100);
  const barColor = wheel.bottomedOut
    ? 'bg-red-500'
    : wheel.suspensionPct >= 78
      ? 'bg-orange-500'
      : wheel.suspensionPct <= 20
        ? 'bg-sky-400'
        : 'bg-emerald-500';
  const borderClass = wheel.bottomedOut
    ? 'border-red-500/70'
    : wheel.slipRatio >= 0.25
      ? 'border-amber-500/70'
      : 'border-zinc-700/80';

  return (
    <div className={`cockpit-well border ${borderClass} p-2.5 space-y-1.5`}>
      <div className="flex items-center justify-between gap-2 whitespace-nowrap">
        <div className="min-w-0">
          <span className="font-mono text-[11px] font-bold text-orange-400">{label}</span>
          <span className="text-[10px] text-zinc-400 ml-1">{title}</span>
        </div>
        {wheel.bottomedOut ? (
          <span className="text-[10px] font-mono font-semibold text-red-400 shrink-0">
            {en ? 'BOTTOM' : 'MENTOK'}
          </span>
        ) : wheel.slipRatio >= 0.25 ? (
          <span className="text-[10px] font-mono font-semibold text-amber-400 shrink-0">SLIP</span>
        ) : (
          <span className="text-[10px] font-mono tabular-nums text-zinc-400 shrink-0">
            {wheel.tireTempC.toFixed(0)}°C
          </span>
        )}
      </div>

      <div className="flex items-stretch gap-2.5">
        <div
          className="relative w-3.5 h-[58px] bg-zinc-900 border border-zinc-800 rounded overflow-hidden shrink-0"
          aria-label={en ? `${label} suspension compression` : `Kompresi suspensi ${label}`}
        >
          <div className="absolute left-0 right-0 top-1/2 h-px bg-zinc-500/80 z-10" />
          <div
            className={`absolute left-0 right-0 bottom-0 ${barColor}`}
            style={{ height: `${Math.max(4, Math.min(100, wheel.suspensionPct))}%` }}
          />
        </div>
        <div className="flex-1 min-w-0 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-[10px] font-mono tabular-nums items-center">
          <span className="text-zinc-500">Travel</span>
          <span className="text-right text-zinc-100">
            {wheel.suspensionPosMm >= 0 ? '+' : ''}
            {wheel.suspensionPosMm.toFixed(0)} mm
          </span>
          <span className="text-zinc-500">Shock</span>
          <span className="text-right text-zinc-200">
            {wheel.suspensionVelMs >= 0 ? '+' : ''}
            {wheel.suspensionVelMs.toFixed(2)} m/s
          </span>
          <span className="text-zinc-500">Slip</span>
          <span
            className={`text-right ${
              slipPct >= 25
                ? 'text-amber-400'
                : slipPct >= 14
                  ? 'text-orange-300'
                  : 'text-emerald-400'
            }`}
          >
            {slipPct}%
          </span>
          <span className="text-zinc-500">{en ? 'Wheel' : 'Roda'}</span>
          <span className="text-right text-zinc-300">{wheel.wheelSpeedKmh.toFixed(0)} km/h</span>
        </div>
      </div>
    </div>
  );
}

function ChassisTopDownSvg({
  fl,
  fr,
  rl,
  rr,
  steering,
  lang,
}: {
  fl: WheelTelemetry;
  fr: WheelTelemetry;
  rl: WheelTelemetry;
  rr: WheelTelemetry;
  steering: number;
  lang: 'en' | 'id';
}) {
  const wheelFill = (w: WheelTelemetry) =>
    w.bottomedOut
      ? '#ef4444'
      : w.slipRatio >= 0.25
        ? '#f59e0b'
        : w.slipRatio >= 0.14
          ? '#f97316'
          : '#22c55e';
  const steerDeg = Math.max(-32, Math.min(32, steering * 30));

  return (
    <svg
      viewBox="0 0 110 176"
      className="w-20 h-32 shrink-0"
      aria-label={lang === 'en' ? 'Top-down 4-wheel chassis diagram' : 'Diagram sasis atas 4 roda'}
    >
      <rect
        x="26"
        y="18"
        width="58"
        height="140"
        rx="18"
        fill="#18181b"
        stroke="#52525b"
        strokeWidth="1.5"
      />
      <path d="M 35 54 Q 55 44 75 54 L 72 78 L 38 78 Z" fill="#27272a" />
      <path d="M 38 118 L 72 118 L 74 134 Q 55 140 36 134 Z" fill="#27272a" />
      <line
        x1="48"
        y1="26"
        x2="62"
        y2="26"
        stroke="#f97316"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <g transform={`translate(22 44) rotate(${steerDeg})`}>
        <rect x="-7" y="-15" width="14" height="30" rx="3" fill={wheelFill(fl)} />
      </g>
      <g transform={`translate(88 44) rotate(${steerDeg})`}>
        <rect x="-7" y="-15" width="14" height="30" rx="3" fill={wheelFill(fr)} />
      </g>
      <rect x="15" y="117" width="14" height="30" rx="3" fill={wheelFill(rl)} />
      <rect x="81" y="117" width="14" height="30" rx="3" fill={wheelFill(rr)} />
    </svg>
  );
}

function GForceCircleSvg({
  gLat,
  gLong,
  lang,
}: {
  gLat: number;
  gLong: number;
  lang: 'en' | 'id';
}) {
  const en = lang === 'en';
  const maxG = 1.6;
  const cx = 64;
  const cy = 64;
  const radius = 48;
  const dotX = cx + (Math.max(-maxG, Math.min(maxG, gLat)) / maxG) * radius;
  const dotY = cy + (Math.max(-maxG, Math.min(maxG, gLong)) / maxG) * radius;
  const totalG = Math.hypot(gLat, gLong);

  return (
    <svg
      viewBox="0 0 128 128"
      className="w-28 h-28 shrink-0"
      aria-label={en ? 'G-Force friction circle diagram' : 'Diagram lingkaran G-Force'}
    >
      <circle cx={cx} cy={cy} r={radius} fill="#101013" stroke="#3f3f46" strokeWidth="1" />
      <circle
        cx={cx}
        cy={cy}
        r={radius * 0.66}
        fill="none"
        stroke="#27272a"
        strokeWidth="1"
        strokeDasharray="3 3"
      />
      <circle
        cx={cx}
        cy={cy}
        r={radius * 0.33}
        fill="none"
        stroke="#27272a"
        strokeWidth="1"
        strokeDasharray="3 3"
      />
      <line x1={cx - radius} y1={cy} x2={cx + radius} y2={cy} stroke="#27272a" strokeWidth="1" />
      <line x1={cx} y1={cy - radius} x2={cx} y2={cy + radius} stroke="#27272a" strokeWidth="1" />
      <text x={cx} y={10} textAnchor="middle" fill="#71717a" fontSize="8" fontFamily="JetBrains Mono">
        {en ? 'BRK' : 'REM'}
      </text>
      <text x={cx} y={123} textAnchor="middle" fill="#71717a" fontSize="8" fontFamily="JetBrains Mono">
        GAS
      </text>
      <text x={8} y={cy + 3} textAnchor="middle" fill="#71717a" fontSize="7.5" fontFamily="JetBrains Mono">
        L
      </text>
      <text x={120} y={cy + 3} textAnchor="middle" fill="#71717a" fontSize="7.5" fontFamily="JetBrains Mono">
        R
      </text>
      <line x1={cx} y1={cy} x2={dotX} y2={dotY} stroke="#f97316" strokeWidth="1.8" opacity="0.55" />
      <circle
        cx={dotX}
        cy={dotY}
        r={5}
        fill={totalG >= 1.1 ? '#ef4444' : '#f97316'}
        stroke="#fef3c7"
        strokeWidth="1.5"
      />
    </svg>
  );
}

function MiniSensorChip({
  label,
  value,
  accentClass = 'text-zinc-100',
}: {
  label: string;
  value: string;
  accentClass?: string;
}) {
  return (
    <div className="cockpit-well px-2 py-1.5 min-w-0 flex items-center justify-between gap-1">
      <span className="text-[10px] font-medium text-zinc-400 whitespace-nowrap">
        {label}
      </span>
      <span className={`font-mono tabular-nums text-[11px] font-bold whitespace-nowrap ${accentClass}`}>
        {value}
      </span>
    </div>
  );
}

export function TelemetryTab({
  setup,
  tune,
  telemetry,
  autoTuneEnabled,
  onToggleAutoTune,
  onOpenSettings,
  onAnalyzeTelemetry,
}: TelemetryTabProps) {
  const { lang } = useI18n();
  const en = lang === 'en';

  const {
    inDesktopApp,
    packet,
    obd,
    liveAlerts,
    isLiveConnected,
    wsConnected,
    wsUrl,
    setWsUrl,
    wsError,
    connectWs,
    disconnectWs,
    nativeStatus,
    session,
    watchMode,
    armTelemetryWatch,
    cancelTelemetryWatch,
    completeTelemetryWatchNow,
    resetTelemetrySession,
  } = telemetry;

  const [activeAlertIdx, setActiveAlertIdx] = useState(0);

  const shiftLightsPct = packet.rpm / Math.max(1000, packet.maxRpm);
  const afrVal = packet.afr;
  const targetAfr = tune.engine.targetAfr;
  const afrDelta = afrVal !== null && afrVal !== undefined ? afrVal - targetAfr : null;
  const afrPct =
    afrVal !== null && afrVal !== undefined
      ? Math.max(0, Math.min(100, ((afrVal - 10) / 8) * 100))
      : 50;
  const targetAfrPct = Math.max(0, Math.min(100, ((targetAfr - 10) / 8) * 100));
  const boostCutBar = Math.max(0.5, tune.engine.boostCutBar);
  const boostPct = Math.max(0, Math.min(100, (Math.max(0, packet.boostBar) / boostCutBar) * 100));

  return (
    <div className="space-y-3" data-testid="compact-telemetry-screen">
      {/* Compact Header: Connection, Auto-Tune & Run Session Watcher */}
      <div className="cockpit-card p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <span
              className={`inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold px-2 py-0.5 rounded border ${
                isLiveConnected
                  ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300'
                  : inDesktopApp
                    ? 'border-sky-500/40 bg-sky-500/10 text-sky-300'
                    : 'border-zinc-700 bg-[#101013] text-zinc-400'
              }`}
            >
              {isLiveConnected && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
              )}
              {isLiveConnected
                ? 'LIVE'
                : inDesktopApp
                  ? en
                    ? 'LISTENING'
                    : 'MENDENGARKAN'
                  : en
                    ? 'STANDBY'
                    : 'SIAGA'}
            </span>
            <h2 className="font-display text-base sm:text-lg font-bold text-zinc-100 truncate">
              {obd.vehicleName}
            </h2>
            <span className="text-[11px] font-mono text-zinc-400 truncate">
              {setup.goal.replace('_', ' ').toUpperCase()} · {setup.drivetrain.toUpperCase()}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {inDesktopApp ? (
              <div className="flex items-center gap-2.5 text-[11px] font-mono">
                <span className={nativeStatus?.listening4444 ? 'text-emerald-400' : 'text-zinc-500'}>
                  4444 ({nativeStatus?.outgaugePackets ?? 0})
                </span>
                <span className={nativeStatus?.listening4446 ? 'text-emerald-400' : 'text-zinc-500'}>
                  4446 ({nativeStatus?.extendedPackets ?? 0})
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  aria-label={en ? 'Local bridge WebSocket URL' : 'URL WebSocket bridge lokal'}
                  value={wsUrl}
                  onChange={(e) => setWsUrl(e.target.value)}
                  className="w-40 h-7 px-2 rounded bg-[#0e0e11] border border-zinc-700 text-[11px] font-mono text-zinc-100 focus:border-orange-500 outline-none"
                />
                {wsConnected ? (
                  <button
                    type="button"
                    onClick={disconnectWs}
                    className="inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-medium rounded border border-red-500/70 text-red-300 hover:bg-red-500/15 cursor-pointer"
                  >
                    <Unplug className="w-3 h-3" />
                    {en ? 'Disconnect' : 'Putus'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={connectWs}
                    className="inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-semibold rounded bg-orange-500 text-[#101013] hover:bg-orange-400 cursor-pointer"
                  >
                    <Radio className="w-3 h-3" />
                    {en ? 'Connect' : 'Hubungkan'}
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              aria-pressed={autoTuneEnabled}
              title={
                autoTuneEnabled
                  ? en
                    ? 'Live Auto-Tune is ON — telemetry alerts adjust sliders automatically'
                    : 'Auto-Tune Live AKTIF — gejala telemetri akan menggeser slider otomatis'
                  : en
                    ? 'Live Auto-Tune is OFF — sliders only change when you click Apply Fix'
                    : 'Auto-Tune Live NONAKTIF — slider hanya berubah saat kamu klik Apply Fix'
              }
              onClick={() => onToggleAutoTune(!autoTuneEnabled)}
              className={`inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-semibold rounded border cursor-pointer ${
                autoTuneEnabled
                  ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-300'
                  : 'bg-[#18181b] border-zinc-700 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Zap className="w-3 h-3" />
              Auto-Tune: {autoTuneEnabled ? 'ON' : 'OFF'}
            </button>

            {onOpenSettings && (
              <button
                type="button"
                onClick={() => onOpenSettings('lua')}
                title={en ? 'Lua & Connection Settings' : 'Setelan Lua & Koneksi'}
                aria-label={en ? 'Lua & Connection Settings' : 'Setelan Lua & Koneksi'}
                className="inline-flex items-center gap-1 h-7 px-2.5 text-[11px] rounded border border-zinc-700 text-zinc-300 hover:border-orange-500 hover:text-orange-300 cursor-pointer"
              >
                <Settings className="w-3 h-3" />
                <span className="hidden sm:inline">Lua</span>
              </button>
            )}
          </div>
        </div>

        {/* Interactive Run Session Recorder + Buddy Trigger */}
        <div className="cockpit-well px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums text-[11px]">
            <span className="font-sans text-zinc-400">
              {en ? 'Run Session:' : 'Sesi Run:'}{' '}
              <strong className={watchMode === 'watching' ? 'text-emerald-400' : 'text-zinc-200'}>
                {watchMode === 'watching'
                  ? en
                    ? 'WATCHING'
                    : 'MEMANTAU'
                  : session.sampleCount > 0
                    ? `${session.sampleCount} pkt`
                    : en
                      ? 'Waiting UDP'
                      : 'Menunggu UDP'}
              </strong>
            </span>
            {session.sampleCount > 0 && (
              <>
                <span className="text-zinc-200">Max {session.maxSpeedKmh.toFixed(0)} km/h</span>
                <span className="text-orange-400">
                  {session.maxBoostBar >= 0 ? '+' : ''}
                  {session.maxBoostBar.toFixed(2)} Bar
                </span>
                <span className={session.launchSlipPct >= 28 ? 'text-amber-400' : 'text-emerald-400'}>
                  Slip {session.launchSlipPct.toFixed(0)}%
                </span>
                {session.quarterMileSec !== null && session.quarterMileSec !== undefined && (
                  <span className="text-emerald-300 font-semibold">
                    1/4mi {session.quarterMileSec.toFixed(2)}s
                  </span>
                )}
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {watchMode === 'watching' ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    completeTelemetryWatchNow();
                    onAnalyzeTelemetry?.();
                  }}
                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded text-[11px] font-semibold bg-emerald-500 text-[#101013] hover:bg-emerald-400 cursor-pointer"
                >
                  <CheckCircle2 className="w-3 h-3" />
                  {en ? 'Finish & Analyze' : 'Selesai & Analisa'}
                </button>
                <button
                  type="button"
                  onClick={cancelTelemetryWatch}
                  className="inline-flex items-center gap-1 h-7 px-2 rounded text-[11px] font-medium border border-zinc-700 text-zinc-300 hover:border-zinc-500 cursor-pointer"
                >
                  <Square className="w-2.5 h-2.5" />
                  {en ? 'Cancel' : 'Batal'}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={armTelemetryWatch}
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded text-[11px] font-semibold bg-orange-500/15 border border-orange-500/60 text-orange-300 hover:bg-orange-500 hover:text-[#101013] transition-colors cursor-pointer"
              >
                <Play className="w-3 h-3" />
                {en ? 'Watch Run (Auto-Optimize)' : 'Pantau Run (Auto-Optimasi)'}
              </button>
            )}

            {session.sampleCount > 0 && onAnalyzeTelemetry && watchMode !== 'watching' && (
              <button
                type="button"
                onClick={onAnalyzeTelemetry}
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded text-[11px] font-semibold bg-orange-500 text-[#101013] hover:bg-orange-400 cursor-pointer"
              >
                {en ? 'Optimize from Data' : 'Optimasi dari Data'}
              </button>
            )}

            {session.sampleCount > 0 && (
              <button
                type="button"
                onClick={resetTelemetrySession}
                aria-label={en ? 'Reset telemetry session' : 'Reset sesi telemetry'}
                title={en ? 'Reset telemetry session' : 'Reset sesi telemetry'}
                className="h-7 px-2 rounded border border-zinc-700 text-zinc-400 hover:text-zinc-200 cursor-pointer inline-flex items-center"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {wsError && (
        <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/40 rounded-md px-3 py-2">
          {wsError}
        </div>
      )}

      {(() => {
        const safeIdx = liveAlerts.length > 0 ? activeAlertIdx % liveAlerts.length : 0;
        const primary = liveAlerts[safeIdx] ?? null;
        const hasAlert = primary !== null;
        const isCritical = primary?.severity === 'critical';
        return (
          <div
            aria-label={en ? 'Live telemetry alerts' : 'Peringatan telemetry live'}
            data-testid="live-alert-strip"
            className={`h-9 min-h-[36px] flex items-center justify-between gap-2 text-xs rounded-md px-3 border overflow-hidden transition-colors duration-200 ${
              hasAlert
                ? isCritical
                  ? 'bg-red-500/10 border-red-500/50 text-red-200'
                  : 'bg-amber-500/10 border-amber-500/50 text-amber-200'
                : isLiveConnected
                  ? 'bg-[#121614] border-emerald-500/25 text-emerald-300/90'
                  : 'bg-[#121216] border-zinc-800/80 text-zinc-500'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {hasAlert ? (
                <>
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span
                    className="truncate"
                    title={liveAlerts.map((a) => a.message).join(' | ')}
                  >
                    {primary.message}
                  </span>
                </>
              ) : isLiveConnected ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                  <span className="truncate">
                    {en ? 'All live sensors normal' : 'Semua sensor live normal'}
                  </span>
                </>
              ) : (
                <>
                  <span className="w-2 h-2 rounded-full bg-zinc-600 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {en
                      ? 'No active alerts — live warnings stay locked here without shifting gauges'
                      : 'Tidak ada peringatan aktif — notifikasi live dikunci di baris ini agar layar tidak naik-turun'}
                  </span>
                </>
              )}
            </div>
            {liveAlerts.length > 1 && (
              <button
                type="button"
                onClick={() => setActiveAlertIdx((i) => (i + 1) % liveAlerts.length)}
                className={`shrink-0 h-5 px-2 rounded text-[10px] font-mono font-semibold border cursor-pointer ${
                  isCritical
                    ? 'border-red-500/50 bg-red-500/15 text-red-200 hover:bg-red-500/25'
                    : 'border-amber-500/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                }`}
                title={en ? 'Cycle active alerts' : 'Lihat peringatan aktif berikutnya'}
              >
                {safeIdx + 1}/{liveAlerts.length}
              </button>
            )}
          </div>
        );
      })()}

      {/* ROW 1: Compact 3-Column Telemetry Matrix (Cluster | Engine & AFR | G-Force & Drivetrain) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-stretch">
        {/* Col 1: Tachometer + Shift Lights + Pedals */}
        <section className="cockpit-card p-3.5 xl:col-span-4 flex flex-col justify-between gap-3">
          <div className="grid grid-cols-10 gap-1" aria-label={en ? 'RPM shift light' : 'Shift light RPM'}>
            {Array.from({ length: 10 }, (_, idx) => {
              const lit = shiftLightsPct >= (idx + 1) * 0.095;
              const color = idx >= 8 ? 'bg-red-500' : idx >= 6 ? 'bg-orange-500' : 'bg-emerald-500';
              return (
                <div
                  key={idx}
                  className={`h-1.5 rounded-sm ${lit ? color : 'bg-[#0e0e11] border border-zinc-800/80'}`}
                />
              );
            })}
          </div>

          <div className="flex justify-center">
            <TachometerSvg
              rpm={packet.rpm}
              maxRpm={packet.maxRpm}
              speedKmh={packet.speedKmh}
              gearLabel={packet.gearLabel}
              lang={lang}
            />
          </div>

          <div className="cockpit-well p-2.5 space-y-1.5">
            <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums">
              <span className="w-14 text-zinc-400 shrink-0">{en ? 'Throttle' : 'Gas'}</span>
              <div className="flex-1 h-2 bg-[#0a0a0d] border border-zinc-800 rounded overflow-hidden">
                <div className="h-full bg-emerald-500" style={{ width: `${Math.round(packet.throttle * 100)}%` }} />
              </div>
              <span className="w-8 text-right text-emerald-400">{Math.round(packet.throttle * 100)}%</span>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums">
              <span className="w-14 text-zinc-400 shrink-0">{en ? 'Brake' : 'Rem'}</span>
              <div className="flex-1 h-2 bg-[#0a0a0d] border border-zinc-800 rounded overflow-hidden">
                <div className="h-full bg-red-500" style={{ width: `${Math.round(packet.brake * 100)}%` }} />
              </div>
              <span className="w-8 text-right text-red-400">{Math.round(packet.brake * 100)}%</span>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums">
              <span className="w-14 text-zinc-400 shrink-0">{en ? 'Clutch' : 'Kopling'}</span>
              <div className="flex-1 h-2 bg-[#0a0a0d] border border-zinc-800 rounded overflow-hidden">
                <div className="h-full bg-sky-400" style={{ width: `${Math.round(packet.clutch * 100)}%` }} />
              </div>
              <span className="w-8 text-right text-sky-400">{Math.round(packet.clutch * 100)}%</span>
            </div>
          </div>
        </section>

        {/* Col 2: Engine Vitals, AFR, Boost & Compact Diagnostics */}
        <section className="cockpit-card p-3.5 xl:col-span-4 flex flex-col justify-between gap-2.5">
          <div className="grid grid-cols-2 gap-1.5">
            <MiniSensorChip
              label={en ? 'Coolant' : 'Air Rad'}
              value={`${packet.engineTempC.toFixed(0)}°C`}
              accentClass={packet.engineTempC > 103 ? 'text-red-400' : 'text-sky-300'}
            />
            <MiniSensorChip
              label={en ? 'Oil Temp' : 'Suhu Oli'}
              value={`${packet.oilTempC.toFixed(0)}°C`}
              accentClass={packet.oilTempC > 125 ? 'text-orange-400' : 'text-sky-300'}
            />
            <MiniSensorChip
              label={en ? 'Oil Press' : 'Tek. Oli'}
              value={
                packet.oilPressureBar !== null && packet.oilPressureBar !== undefined
                  ? `${packet.oilPressureBar.toFixed(1)} bar`
                  : '--'
              }
            />
            <MiniSensorChip
              label={en ? 'Fuel' : 'BBM'}
              value={`${packet.fuelPct.toFixed(0)}%`}
              accentClass={packet.fuelPct < 15 ? 'text-amber-400' : 'text-emerald-400'}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="cockpit-well p-2.5 space-y-1.5">
              <div className="flex justify-between text-[11px]">
                <span className="text-zinc-400">AFR</span>
                <span className="font-mono text-zinc-400">Tgt {targetAfr.toFixed(1)}</span>
              </div>
              <div className="flex items-baseline gap-1 font-mono tabular-nums">
                <span className="text-lg font-bold text-zinc-100">
                  {afrVal !== null && afrVal !== undefined ? afrVal.toFixed(2) : '--'}
                </span>
                {afrDelta !== null && (
                  <span className="text-[10px] text-zinc-400">
                    ({afrDelta >= 0 ? '+' : ''}
                    {afrDelta.toFixed(2)})
                  </span>
                )}
              </div>
              <div className="relative h-2 rounded bg-zinc-900 overflow-hidden">
                <div
                  className="absolute inset-0 opacity-65"
                  style={{
                    background:
                      'linear-gradient(90deg, #38bdf8 0%, #22c55e 40%, #eab308 68%, #ef4444 100%)',
                  }}
                />
                <div className="absolute top-0 bottom-0 w-0.5 bg-white z-10" style={{ left: `${targetAfrPct}%` }} />
                {afrVal !== null && afrVal !== undefined && (
                  <div
                    className="absolute top-0 bottom-0 w-1 -ml-[2px] bg-white z-20"
                    style={{ left: `${afrPct}%` }}
                  />
                )}
              </div>
            </div>

            <div className="cockpit-well p-2.5 space-y-1.5">
              <div className="flex justify-between text-[11px]">
                <span className="text-zinc-400">Boost</span>
                <span className="font-mono text-zinc-400">Cut {boostCutBar.toFixed(2)}</span>
              </div>
              <div className="font-mono tabular-nums text-lg font-bold text-orange-400">
                {packet.boostBar >= 0 ? '+' : ''}
                {packet.boostBar.toFixed(2)} <span className="text-[11px] text-zinc-400">Bar</span>
              </div>
              <div className="h-2 rounded bg-zinc-900 overflow-hidden">
                <div
                  className={`h-full ${boostPct >= 90 ? 'bg-red-500' : 'bg-orange-500'}`}
                  style={{ width: `${boostPct}%` }}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <MiniSensorChip
              label={en ? 'Timing' : 'Timing'}
              value={
                packet.ignitionTimingDeg !== null && packet.ignitionTimingDeg !== undefined
                  ? `${packet.ignitionTimingDeg.toFixed(1)}°`
                  : '--'
              }
            />
            <MiniSensorChip
              label={en ? 'Fuel Flow' : 'Aliran BBM'}
              value={
                packet.fuelFlowLph !== null && packet.fuelFlowLph !== undefined
                  ? `${packet.fuelFlowLph.toFixed(1)} L/h`
                  : '--'
              }
              accentClass="text-emerald-400"
            />
            <MiniSensorChip
              label={en ? 'Intake IAT' : 'Suhu IAT'}
              value={
                packet.intakeTempC !== null && packet.intakeTempC !== undefined
                  ? `${packet.intakeTempC.toFixed(0)}°C`
                  : '--'
              }
              accentClass="text-sky-300"
            />
            <MiniSensorChip
              label={en ? 'Exhaust EGT' : 'Suhu EGT'}
              value={
                packet.exhaustTempC !== null && packet.exhaustTempC !== undefined
                  ? `${packet.exhaustTempC.toFixed(0)}°C`
                  : '--'
              }
              accentClass={(packet.exhaustTempC ?? 0) > 880 ? 'text-red-400' : 'text-orange-400'}
            />
          </div>

          <div className="cockpit-well px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]">
            <span className="text-zinc-400">
              {en ? 'Load' : 'Beban'}: <strong className="font-mono text-zinc-100">{obd.engineLoadPct}%</strong>
            </span>
            <span
              className={`font-semibold truncate ${
                obd.diagnosticHealthy ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {obd.diagnosticSummary}
            </span>
          </div>
        </section>

        {/* Col 3: G-Force + Body Angle + Compact Drivetrain Status */}
        <section className="cockpit-card p-3.5 xl:col-span-4 flex flex-col justify-between gap-2.5">
          <div className="cockpit-well p-2.5 flex items-center gap-2">
            <GForceCircleSvg gLat={packet.gLat ?? 0} gLong={packet.gLong ?? 0} lang={lang} />
            <div className="flex-1 min-w-0 space-y-1.5 text-[10.5px] font-mono tabular-nums">
              <div className="flex justify-between gap-1 whitespace-nowrap">
                <span className="text-zinc-400">Lat G</span>
                <span className="text-zinc-100 font-semibold">
                  {(packet.gLat ?? 0) >= 0 ? '+' : ''}
                  {(packet.gLat ?? 0).toFixed(2)} G
                </span>
              </div>
              <div className="flex justify-between gap-1 whitespace-nowrap">
                <span className="text-zinc-400">Long G</span>
                <span className="text-zinc-100 font-semibold">
                  {(packet.gLong ?? 0) >= 0 ? '+' : ''}
                  {(packet.gLong ?? 0).toFixed(2)} G
                </span>
              </div>
              <div className="flex justify-between gap-1 whitespace-nowrap">
                <span className="text-zinc-400">Roll</span>
                <span className={`font-semibold ${Math.abs(packet.rollDeg ?? 0) >= 3.0 ? 'text-amber-400' : 'text-emerald-400'}`}>
                  {(packet.rollDeg ?? 0) >= 0 ? '+' : ''}
                  {(packet.rollDeg ?? 0).toFixed(1)}°
                </span>
              </div>
              <div className="flex justify-between gap-1 whitespace-nowrap">
                <span className="text-zinc-400">Pitch</span>
                <span className="text-zinc-200 font-semibold">
                  {(packet.pitchDeg ?? 0) >= 0 ? '+' : ''}
                  {(packet.pitchDeg ?? 0).toFixed(1)}°
                </span>
              </div>
            </div>
          </div>

          <div className="cockpit-well p-2.5 space-y-1.5 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-400">{en ? 'Drivetrain' : 'Penggerak'}</span>
              <span className="font-mono text-zinc-100 truncate">
                {obd.drivetrainInfo.forwardGears} · {obd.drivetrainInfo.shiftResponse}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-400">Diff F / R</span>
              <span className="font-mono text-zinc-200 truncate">
                {obd.drivetrainInfo.frontFinalDrive.toFixed(2)} / {obd.drivetrainInfo.rearFinalDrive.toFixed(2)} · {obd.drivetrainInfo.rearPreloadNm} Nm
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-400">{en ? 'Clutch' : 'Kopling'}</span>
              <span className="font-mono text-emerald-400 truncate">
                {obd.drivetrainInfo.clutchTempC}°C · {obd.drivetrainInfo.clutchCondition}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* ROW 2: Compact 4-Wheel Suspension & Tire Strip */}
      <section className="cockpit-card p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display font-semibold text-sm text-zinc-100">
            {en
              ? '4-Wheel Suspension & Tire Telemetry (FL / FR / RL / RR)'
              : 'Telemetry Suspensi & Ban 4 Roda (FL / FR / RL / RR)'}
          </h3>
          <span className="text-[11px] font-mono text-zinc-400">
            {en ? 'Green OK · Orange slip · Red bottom-out' : 'Hijau aman · Oranye slip · Merah mentok'}
          </span>
        </div>

        {packet.wheels ? (
          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 gap-2 min-w-0">
              <WheelCornerCard label="FL" title={en ? 'Front Left' : 'Depan Kiri'} wheel={packet.wheels.fl} lang={lang} />
              <WheelCornerCard label="RL" title={en ? 'Rear Left' : 'Belakang Kiri'} wheel={packet.wheels.rl} lang={lang} />
            </div>
            <div className="hidden md:flex flex-col items-center justify-center cockpit-well px-3 py-2">
              <ChassisTopDownSvg
                fl={packet.wheels.fl}
                fr={packet.wheels.fr}
                rl={packet.wheels.rl}
                rr={packet.wheels.rr}
                steering={packet.steering ?? 0}
                lang={lang}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 gap-2 min-w-0">
              <WheelCornerCard label="FR" title={en ? 'Front Right' : 'Depan Kanan'} wheel={packet.wheels.fr} lang={lang} />
              <WheelCornerCard label="RR" title={en ? 'Rear Right' : 'Belakang Kanan'} wheel={packet.wheels.rr} lang={lang} />
            </div>
          </div>
        ) : (
          <div
            className="cockpit-well border border-dashed border-zinc-700 px-4 py-3.5 text-xs space-y-2"
            data-testid="wheel-telemetry-empty-state"
          >
            {inDesktopApp ? (
              (() => {
                const ogPkts = nativeStatus?.outgaugePackets ?? 0;
                const luaPkts = nativeStatus?.extendedPackets ?? 0;
                const title =
                  luaPkts > 0
                    ? en
                      ? `Lua UDP (4446) is connected (${luaPkts} pkt), waiting for FL/FR/RL/RR wheel data.`
                      : `Lua UDP (4446) sudah masuk (${luaPkts} pkt), menunggu nama roda FL/FR/RL/RR.`
                    : ogPkts > 0
                      ? en
                        ? `OutGauge (4444) is live (${ogPkts} pkt), but rls_telemetry_sender.lua (4446) has sent 0 packets.`
                        : `OutGauge (4444) sudah aktif (${ogPkts} pkt), tapi rls_telemetry_sender.lua (4446) masih 0 paket.`
                      : en
                        ? 'No UDP packets received from BeamNG yet (4444: 0 · 4446: 0).'
                        : 'Belum ada paket UDP dari BeamNG yang masuk (4444: 0 · 4446: 0).';

                return (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`font-semibold ${
                          luaPkts > 0
                            ? 'text-emerald-300'
                            : ogPkts > 0
                              ? 'text-amber-300'
                              : 'text-zinc-200'
                        }`}
                      >
                        {title}
                      </span>
                      {onOpenSettings && (
                        <button
                          type="button"
                          onClick={() => onOpenSettings('lua')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium border border-zinc-700 text-zinc-200 hover:border-orange-500 hover:text-orange-300 cursor-pointer"
                        >
                          <Settings className="w-3 h-3" />
                          {en ? 'Check Lua Setup' : 'Cek Setelan Lua'}
                        </button>
                      )}
                    </div>
                    <ol className="list-decimal list-inside space-y-1 text-[11px] text-zinc-400">
                      {ogPkts === 0 && (
                        <li>
                          {en ? (
                            <>
                              In BeamNG: open <strong className="text-zinc-200">Options → Other → Protocols</strong>, enable <strong className="text-zinc-200">OutGauge</strong> (<code className="font-mono text-zinc-300">127.0.0.1</code>, port <code className="font-mono text-zinc-300">4444</code>).
                            </>
                          ) : (
                            <>
                              Di BeamNG: buka <strong className="text-zinc-200">Options → Other → Protocols</strong>, nyalakan <strong className="text-zinc-200">OutGauge</strong> (<code className="font-mono text-zinc-300">127.0.0.1</code>, port <code className="font-mono text-zinc-300">4444</code>).
                            </>
                          )}
                        </li>
                      )}
                      {luaPkts === 0 && (
                        <>
                          <li>
                            {en ? (
                              <>
                                Verify the mod is inside your <strong className="text-zinc-200">User Folder</strong> (not Steam root): <code className="font-mono text-zinc-300">...\current\mods\unpacked\rls_telemetry\lua\vehicle\extensions\auto\</code>.
                              </>
                            ) : (
                              <>
                                Pastikan mod ada di <strong className="text-zinc-200">User Folder</strong> (bukan root Steam): <code className="font-mono text-zinc-300">...\current\mods\unpacked\rls_telemetry\lua\vehicle\extensions\auto\</code>.
                              </>
                            )}
                          </li>
                          <li>
                            {en ? (
                              <>
                                If <code className="font-mono text-zinc-200">UDP 4444</code> works but <code className="font-mono text-amber-300">4446</code> stays 0, BeamNG&apos;s network sandbox blocks custom Lua sockets. Add <code className="font-mono text-orange-300">-nosandbox</code> to BeamNG&apos;s Steam Launch Options, then restart the game (or press <code className="font-mono text-zinc-200">Ctrl+R</code> / <code className="font-mono text-zinc-200">Ctrl+L</code>).
                              </>
                            ) : (
                              <>
                                Kalau <code className="font-mono text-zinc-200">UDP 4444</code> sudah jalan tapi <code className="font-mono text-amber-300">4446</code> tetap 0, sandbox jaringan BeamNG memblokir socket Lua. Tambahkan <code className="font-mono text-orange-300">-nosandbox</code> di Launch Options Steam BeamNG lalu restart game (atau tekan <code className="font-mono text-zinc-200">Ctrl+R</code> / <code className="font-mono text-zinc-200">Ctrl+L</code>).
                              </>
                            )}
                          </li>
                        </>
                      )}
                    </ol>
                  </div>
                );
              })()
            ) : (
              <div className="space-y-1.5 text-center text-zinc-400">
                <p className="text-zinc-200 font-medium">
                  {en
                    ? 'Waiting for 4-wheel data (FL / FR / RL / RR) from BeamNG.'
                    : 'Menunggu data 4 roda (FL / FR / RL / RR) dari BeamNG.'}
                </p>
                <p className="text-[11px]">
                  {en ? (
                    <>
                      This card fills automatically when <code className="font-mono text-orange-300">rls_telemetry_sender.lua</code> streams UDP port <code className="font-mono text-zinc-300">4446</code> (requires the Windows desktop app or the optional Python bridge in Settings).
                    </>
                  ) : (
                    <>
                      Kartu ini terisi otomatis saat <code className="font-mono text-orange-300">rls_telemetry_sender.lua</code> mengirim UDP port <code className="font-mono text-zinc-300">4446</code> (butuh aplikasi Windows .exe atau bridge Python opsional di Setelan).
                    </>
                  )}
                </p>
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={() => onOpenSettings('lua')}
                    className="inline-flex items-center gap-1 mt-1 px-2.5 py-1 rounded text-[11px] font-medium border border-zinc-700 text-zinc-200 hover:border-orange-500 hover:text-orange-300 cursor-pointer"
                  >
                    <Settings className="w-3 h-3" />
                    {en ? 'Open Lua & UDP Setup' : 'Buka Setelan Lua & UDP'}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
