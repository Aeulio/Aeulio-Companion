import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  Code2,
  Cog,
  Copy,
  Download,
  FileCode,
  FolderOpen,
  Gauge,
  HardDriveDownload,
  Play,
  Radio,
  SlidersHorizontal,
  Square,
  Unplug,
  Zap,
} from 'lucide-react';
import {
  BEAMNG_LUA_TELEMETRY_SCRIPT,
  PYTHON_DUAL_UDP_BRIDGE_SCRIPT,
} from '../data/telemetryScripts';
import {
  AutoTuneEvent,
  TelemetryPacket,
  TuningState,
  VehicleSetup,
  WheelTelemetry,
} from '../types/tuning';
import { buildObdSnapshot, evaluateLiveAutoTune } from '../utils/obdAutoTuner';
import {
  InstallLuaResult,
  NativeUdpStatus,
  fetchNativeUdpStatus,
  installBeamngLuaExtension,
  isTauriRuntime,
  listenNativeTelemetry,
  openBeamngLuaFolder,
} from '../utils/tauriBridge';
import {
  createIdleTelemetryPacket,
  evaluateLiveTelemetryAlerts,
  generateDemoTelemetryPacket,
  normalizeTelemetryPacket,
} from '../utils/telemetryAnalyzer';

interface TelemetryTabProps {
  setup: VehicleSetup;
  tune: TuningState;
  autoTuneEnabled: boolean;
  onToggleAutoTune: (enabled: boolean) => void;
  onAutoTuneEvent: (event: AutoTuneEvent) => void;
}

type ObdSubTab = 'overview' | 'engine' | 'suspension' | 'drivetrain';
type GuideScriptTab = 'python' | 'lua';

function TachometerSvg({
  rpm,
  maxRpm,
  speedKmh,
  gearLabel,
}: {
  rpm: number;
  maxRpm: number;
  speedKmh: number;
  gearLabel: string;
}) {
  const pct = Math.max(0, Math.min(1, rpm / Math.max(1000, maxRpm)));
  const r = 88;
  const cx = 124;
  const cy = 112;
  const circumference = Math.PI * r;
  const dashOffset = circumference * (1 - pct);
  const strokeColor = pct > 0.88 ? '#ef4444' : pct > 0.72 ? '#f97316' : '#22c55e';

  return (
    <svg viewBox="0 0 248 144" className="w-full max-w-[270px]" aria-label="Tachometer RPM real-time">
      <path
        d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
        fill="none"
        stroke="#3f3f46"
        strokeWidth="14"
        strokeLinecap="round"
      />
      <path
        d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
        fill="none"
        stroke={strokeColor}
        strokeWidth="14"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={dashOffset}
      />
      <text x={cx} y={cy - 30} textAnchor="middle" fill="#f4f4f5" fontSize="34" fontWeight="700" fontFamily="JetBrains Mono">
        {Math.round(rpm)}
      </text>
      <text x={cx} y={cy - 12} textAnchor="middle" fill="#a1a1aa" fontSize="11" fontFamily="IBM Plex Sans">
        RPM (max {maxRpm})
      </text>
      <text x={cx - 46} y={cy + 22} textAnchor="middle" fill="#e4e4e7" fontSize="16" fontWeight="700" fontFamily="JetBrains Mono">
        {Math.round(speedKmh)} <tspan fontSize="10" fill="#a1a1aa">km/h</tspan>
      </text>
      <text x={cx + 52} y={cy + 22} textAnchor="middle" fill="#f97316" fontSize="16" fontWeight="700" fontFamily="Chakra Petch">
        Gigi {gearLabel}
      </text>
    </svg>
  );
}

function WheelCornerCard({
  label,
  title,
  wheel,
}: {
  label: 'FL' | 'FR' | 'RL' | 'RR';
  title: string;
  wheel: WheelTelemetry;
}) {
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
      : 'border-zinc-700';

  return (
    <div className={`bg-[#121215] border ${borderClass} rounded p-3 space-y-2`}>
      <div className="flex items-center justify-between gap-2 whitespace-nowrap">
        <div className="min-w-0">
          <span className="font-mono text-xs font-bold text-orange-400">{label}</span>
          <span className="text-[11px] text-zinc-400 ml-1.5">{title}</span>
        </div>
        {wheel.bottomedOut ? (
          <span className="text-[10px] font-mono font-semibold text-red-400 shrink-0">MENTOK</span>
        ) : wheel.slipRatio >= 0.25 ? (
          <span className="text-[10px] font-mono font-semibold text-amber-400 shrink-0">SLIP</span>
        ) : (
          <span className="text-[10px] font-mono tabular-nums text-zinc-400 shrink-0">
            {wheel.tireTempC.toFixed(0)}°C
          </span>
        )}
      </div>

      <div className="flex items-stretch gap-3">
        <div
          className="relative w-4 h-[74px] bg-zinc-800 rounded overflow-hidden shrink-0"
          aria-label={`Kompresi suspensi ${label}`}
        >
          <div className="absolute left-0 right-0 top-1/2 h-px bg-zinc-500/80 z-10" />
          <div
            className={`absolute left-0 right-0 bottom-0 ${barColor}`}
            style={{ height: `${Math.max(4, Math.min(100, wheel.suspensionPct))}%` }}
          />
        </div>
        <div className="flex-1 min-w-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums items-center">
          <span className="text-zinc-500 whitespace-nowrap">Travel</span>
          <span className="text-right text-zinc-100 whitespace-nowrap">
            {wheel.suspensionPosMm >= 0 ? '+' : ''}
            {wheel.suspensionPosMm.toFixed(0)} mm
          </span>
          <span className="text-zinc-500 whitespace-nowrap">Shock</span>
          <span className="text-right text-zinc-200 whitespace-nowrap">
            {wheel.suspensionVelMs >= 0 ? '+' : ''}
            {wheel.suspensionVelMs.toFixed(2)} m/s
          </span>
          <span className="text-zinc-500 whitespace-nowrap">Slip</span>
          <span
            className={`text-right whitespace-nowrap ${
              slipPct >= 25 ? 'text-amber-400' : slipPct >= 14 ? 'text-orange-300' : 'text-emerald-400'
            }`}
          >
            {slipPct}%
          </span>
          <span className="text-zinc-500 whitespace-nowrap">Roda</span>
          <span className="text-right text-zinc-300 whitespace-nowrap">{wheel.wheelSpeedKmh.toFixed(0)} km/h</span>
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
}: {
  fl: WheelTelemetry;
  fr: WheelTelemetry;
  rl: WheelTelemetry;
  rr: WheelTelemetry;
  steering: number;
}) {
  const wheelFill = (w: WheelTelemetry) =>
    w.bottomedOut ? '#ef4444' : w.slipRatio >= 0.25 ? '#f59e0b' : w.slipRatio >= 0.14 ? '#f97316' : '#22c55e';
  const steerDeg = Math.max(-32, Math.min(32, steering * 30));

  return (
    <svg viewBox="0 0 110 176" className="w-24 h-40 shrink-0" aria-label="Diagram sasis atas 4 roda">
      <rect x="26" y="18" width="58" height="140" rx="18" fill="#18181b" stroke="#52525b" strokeWidth="1.5" />
      <path d="M 35 54 Q 55 44 75 54 L 72 78 L 38 78 Z" fill="#27272a" />
      <path d="M 38 118 L 72 118 L 74 134 Q 55 140 36 134 Z" fill="#27272a" />
      <line x1="48" y1="26" x2="62" y2="26" stroke="#f97316" strokeWidth="2.5" strokeLinecap="round" />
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

function GForceCircleSvg({ gLat, gLong }: { gLat: number; gLong: number }) {
  const maxG = 1.6;
  const cx = 76;
  const cy = 76;
  const radius = 60;
  const dotX = cx + (Math.max(-maxG, Math.min(maxG, gLat)) / maxG) * radius;
  const dotY = cy + (Math.max(-maxG, Math.min(maxG, gLong)) / maxG) * radius;
  const totalG = Math.hypot(gLat, gLong);

  return (
    <svg viewBox="0 0 152 152" className="w-36 h-36 shrink-0" aria-label="Diagram lingkaran G-Force">
      <circle cx={cx} cy={cy} r={radius} fill="#121215" stroke="#3f3f46" strokeWidth="1" />
      <circle cx={cx} cy={cy} r={radius * 0.66} fill="none" stroke="#27272a" strokeWidth="1" strokeDasharray="3 3" />
      <circle cx={cx} cy={cy} r={radius * 0.33} fill="none" stroke="#27272a" strokeWidth="1" strokeDasharray="3 3" />
      <line x1={cx - radius} y1={cy} x2={cx + radius} y2={cy} stroke="#27272a" strokeWidth="1" />
      <line x1={cx} y1={cy - radius} x2={cx} y2={cy + radius} stroke="#27272a" strokeWidth="1" />
      <text x={cx} y={11} textAnchor="middle" fill="#71717a" fontSize="9" fontFamily="JetBrains Mono">REM</text>
      <text x={cx} y={147} textAnchor="middle" fill="#71717a" fontSize="9" fontFamily="JetBrains Mono">GAS</text>
      <text x={10} y={cy + 3} textAnchor="middle" fill="#71717a" fontSize="8" fontFamily="JetBrains Mono">L</text>
      <text x={142} y={cy + 3} textAnchor="middle" fill="#71717a" fontSize="8" fontFamily="JetBrains Mono">R</text>
      <line x1={cx} y1={cy} x2={dotX} y2={dotY} stroke="#f97316" strokeWidth="2" opacity="0.55" />
      <circle
        cx={dotX}
        cy={dotY}
        r={6}
        fill={totalG >= 1.1 ? '#ef4444' : '#f97316'}
        stroke="#fef3c7"
        strokeWidth="1.5"
      />
    </svg>
  );
}

function ObdKpiTile({
  label,
  value,
  unit,
  pct,
  barColor,
}: {
  label: string;
  value: string;
  unit: string;
  pct: number;
  barColor: string;
}) {
  return (
    <div className="bg-[#121215] border border-zinc-700/90 rounded-lg p-4 space-y-3">
      <span className="text-xs text-zinc-400 block">{label}</span>
      <div className="flex items-baseline gap-1.5">
        <span className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-zinc-100">
          {value}
        </span>
        <span className="text-xs font-mono text-zinc-400">{unit}</span>
      </div>
      <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full ${barColor}`}
          style={{ width: `${Math.max(4, Math.min(100, pct))}%` }}
        />
      </div>
    </div>
  );
}

export function TelemetryTab({
  setup,
  tune,
  autoTuneEnabled,
  onToggleAutoTune,
  onAutoTuneEvent,
}: TelemetryTabProps) {
  const inDesktopApp = useMemo(() => isTauriRuntime(), []);
  const [obdTab, setObdTab] = useState<ObdSubTab>('overview');
  const [simulating, setSimulating] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [nativeActive, setNativeActive] = useState(false);
  const [nativeStatus, setNativeStatus] = useState<NativeUdpStatus | null>(null);
  const [luaInstallResult, setLuaInstallResult] = useState<InstallLuaResult | null>(null);
  const [luaInstalling, setLuaInstalling] = useState(false);
  const [wsUrl, setWsUrl] = useState('ws://127.0.0.1:8765');
  const [wsError, setWsError] = useState<string | null>(null);
  const [copiedScript, setCopiedScript] = useState<GuideScriptTab | null>(null);
  const [guideTab, setGuideTab] = useState<GuideScriptTab>(() => (isTauriRuntime() ? 'lua' : 'python'));
  const [packet, setPacket] = useState<TelemetryPacket>(() =>
    createIdleTelemetryPacket(tune.transmission.redlineRpm)
  );

  const wsRef = useRef<WebSocket | null>(null);
  const simTickRef = useRef(0);
  const autoTuneCooldownRef = useRef<Record<string, number>>({});
  const tuneRef = useRef(tune);
  const setupRef = useRef(setup);
  const autoTuneEnabledRef = useRef(autoTuneEnabled);
  const onAutoTuneEventRef = useRef(onAutoTuneEvent);

  useEffect(() => {
    tuneRef.current = tune;
  }, [tune]);
  useEffect(() => {
    setupRef.current = setup;
  }, [setup]);
  useEffect(() => {
    autoTuneEnabledRef.current = autoTuneEnabled;
  }, [autoTuneEnabled]);
  useEffect(() => {
    onAutoTuneEventRef.current = onAutoTuneEvent;
  }, [onAutoTuneEvent]);

  const runAutoTuneCheck = (nextPacket: TelemetryPacket) => {
    if (!autoTuneEnabledRef.current) return;
    const now = Date.now();
    const ev = evaluateLiveAutoTune(
      nextPacket,
      setupRef.current,
      tuneRef.current,
      autoTuneCooldownRef.current,
      now,
      7000
    );
    if (ev) {
      autoTuneCooldownRef.current[ev.ruleKey] = now;
      onAutoTuneEventRef.current(ev);
    }
  };

  // Demo simulation loop
  useEffect(() => {
    if (!simulating) return;
    const id = window.setInterval(() => {
      simTickRef.current += 0.1;
      const next = generateDemoTelemetryPacket(
        simTickRef.current,
        tuneRef.current.transmission.redlineRpm,
        tuneRef.current.engine.targetAfr
      );
      setPacket(next);
      runAutoTuneCheck(next);
    }, 100);

    return () => window.clearInterval(id);
  }, [simulating]);

  // Native Rust Dual-UDP Telemetry listener when running inside the Windows Tauri .exe
  useEffect(() => {
    if (!inDesktopApp) return;
    let disposed = false;
    let unlistenFn: (() => void) | null = null;

    listenNativeTelemetry((payload) => {
      if (disposed || simulating) return;
      setNativeActive(true);
      setPacket((prev) => {
        const next = normalizeTelemetryPacket(
          payload,
          prev,
          tuneRef.current.transmission.redlineRpm
        );
        runAutoTuneCheck(next);
        return next;
      });
    }).then((fn) => {
      if (disposed) {
        fn?.();
      } else {
        unlistenFn = fn;
      }
    });

    const pollId = window.setInterval(async () => {
      const status = await fetchNativeUdpStatus();
      if (!disposed && status) {
        setNativeStatus(status);
        const now = Date.now();
        const recentlyAlive =
          (status.lastOutgaugeMs > 0 && now - status.lastOutgaugeMs < 2500) ||
          (status.lastExtendedMs > 0 && now - status.lastExtendedMs < 2500);
        setNativeActive(recentlyAlive);
      }
    }, 1000);

    fetchNativeUdpStatus().then((status) => {
      if (!disposed && status) setNativeStatus(status);
    });

    return () => {
      disposed = true;
      window.clearInterval(pollId);
      unlistenFn?.();
    };
  }, [inDesktopApp, simulating]);

  const handleInstallLua = async () => {
    setLuaInstalling(true);
    const res = await installBeamngLuaExtension(BEAMNG_LUA_TELEMETRY_SCRIPT);
    setLuaInstallResult(res);
    setLuaInstalling(false);
  };

  useEffect(() => {
    return () => {
      wsRef.current?.close();
    };
  }, []);

  const connectWs = () => {
    setSimulating(false);
    setWsError(null);
    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;
      ws.onopen = () => {
        setWsConnected(true);
        setWsError(null);
      };
      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(String(event.data));
          setPacket((prev) => {
            const next = normalizeTelemetryPacket(
              data,
              prev,
              tuneRef.current.transmission.redlineRpm
            );
            runAutoTuneCheck(next);
            return next;
          });
        } catch {
          // Abaikan paket rusak
        }
      };
      ws.onerror = () => {
        setWsError(
          'Gagal terhubung ke bridge lokal. Pastikan python beamng_udp_bridge.py sedang berjalan di komputer kamu.'
        );
      };
      ws.onclose = () => {
        setWsConnected(false);
      };
    } catch {
      setWsError('URL WebSocket tidak valid.');
    }
  };

  const disconnectWs = () => {
    wsRef.current?.close();
    wsRef.current = null;
    setWsConnected(false);
  };

  const activeScript =
    guideTab === 'python' ? PYTHON_DUAL_UDP_BRIDGE_SCRIPT : BEAMNG_LUA_TELEMETRY_SCRIPT;
  const activeFileName =
    guideTab === 'python' ? 'beamng_udp_bridge.py' : 'rls_telemetry_sender.lua';

  const copyScript = async (which: GuideScriptTab) => {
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

  const downloadScript = (which: GuideScriptTab) => {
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

  const obd = useMemo(() => buildObdSnapshot(packet, setup, tune), [packet, setup, tune]);
  const liveAlerts = useMemo(
    () => (simulating || wsConnected || nativeActive ? evaluateLiveTelemetryAlerts(packet, tune.engine.targetAfr) : []),
    [packet, simulating, wsConnected, nativeActive, tune.engine.targetAfr]
  );

  const shiftLightsPct = packet.rpm / Math.max(1000, packet.maxRpm);
  const streamActive = simulating || wsConnected || nativeActive;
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

  const subTabs: { id: ObdSubTab; label: string; Icon: typeof Gauge }[] = [
    { id: 'overview', label: 'Overview', Icon: Activity },
    { id: 'engine', label: 'Engine & ECU', Icon: Gauge },
    { id: 'suspension', label: 'Suspensi & Ban', Icon: SlidersHorizontal },
    { id: 'drivetrain', label: 'Drivetrain', Icon: Cog },
  ];

  return (
    <div className="space-y-5">
      {/* OBD Scanner Top Vehicle Banner */}
      <div className="bg-[#121215] border border-zinc-700 rounded-lg p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span
              className={`text-[10px] font-mono font-semibold tracking-wider uppercase block ${
                wsConnected ? 'text-emerald-400' : simulating ? 'text-orange-400' : 'text-zinc-500'
              }`}
            >
              {obd.isConnected ? 'CONNECTED VEHICLE' : 'OBD SCANNER · STANDBY'}
            </span>
            <h2 className="font-display text-2xl font-bold text-zinc-100 leading-tight mt-0.5">
              {obd.vehicleName}
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              {obd.connectionLabel} · {setup.goal.replace('_', ' ').toUpperCase()} ({setup.drivetrain.toUpperCase()})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Auto-Tune Live Toggle */}
            <button
              type="button"
              aria-pressed={autoTuneEnabled}
              onClick={() => onToggleAutoTune(!autoTuneEnabled)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border cursor-pointer ${
                autoTuneEnabled
                  ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-300'
                  : 'bg-[#18181b] border-zinc-700 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              Auto-Tune: {autoTuneEnabled ? 'ON' : 'OFF'}
            </button>

            <button
              type="button"
              onClick={() => {
                if (wsConnected) disconnectWs();
                setSimulating((s) => !s);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border cursor-pointer ${
                simulating
                  ? 'bg-orange-500/15 border-orange-500/60 text-orange-300'
                  : 'bg-[#18181b] border-zinc-700 text-zinc-300 hover:border-zinc-500 hover:text-zinc-100'
              }`}
            >
              {simulating ? (
                <>
                  <Square className="w-3.5 h-3.5" />
                  Stop Uji
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  Uji Simulasi
                </>
              )}
            </button>
          </div>
        </div>

        {/* Native Desktop UDP Listener bar (Windows .exe) OR Browser WebSocket Bridge bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-zinc-800">
          {inDesktopApp ? (
            <div className="flex items-center gap-3 flex-wrap text-xs font-mono">
              <span
                className={`inline-flex items-center gap-1.5 ${
                  nativeStatus?.listening4444 ? 'text-emerald-400' : 'text-zinc-400'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    nativeStatus?.listening4444 ? 'bg-emerald-400' : 'bg-zinc-600'
                  }`}
                />
                UDP 4444 OutGauge ({nativeStatus?.outgaugePackets ?? 0})
              </span>
              <span
                className={`inline-flex items-center gap-1.5 ${
                  nativeStatus?.listening4446 ? 'text-emerald-400' : 'text-zinc-400'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    nativeStatus?.listening4446 ? 'bg-emerald-400' : 'bg-zinc-600'
                  }`}
                />
                UDP 4446 Lua ({nativeStatus?.extendedPackets ?? 0})
              </span>
              {(nativeStatus?.error4444 || nativeStatus?.error4446) && (
                <span className="text-red-400 font-sans">
                  {nativeStatus?.error4444 || nativeStatus?.error4446}
                </span>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2 flex-wrap">
              <input
                type="text"
                aria-label="URL WebSocket bridge lokal"
                value={wsUrl}
                onChange={(e) => setWsUrl(e.target.value)}
                className="w-48 h-8 px-2.5 rounded bg-[#18181b] border border-zinc-700 text-xs font-mono text-zinc-100 focus:border-orange-500 outline-none"
              />
              {wsConnected ? (
                <button
                  type="button"
                  onClick={disconnectWs}
                  className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded border border-red-500/70 text-red-300 hover:bg-red-500/15 cursor-pointer"
                >
                  <Unplug className="w-3.5 h-3.5" />
                  Putuskan
                </button>
              ) : (
                <button
                  type="button"
                  onClick={connectWs}
                  className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold rounded bg-orange-500 text-[#18181b] hover:bg-orange-400 cursor-pointer"
                >
                  <Radio className="w-3.5 h-3.5" />
                  Hubungkan Bridge
                </button>
              )}
            </div>
          )}

          <span
            className={`text-[11px] font-mono font-semibold px-2.5 py-1 rounded-full border ${
              wsConnected || nativeActive
                ? 'border-emerald-500/60 text-emerald-300 bg-emerald-500/10'
                : simulating
                  ? 'border-orange-500/60 text-orange-300 bg-orange-500/10'
                  : inDesktopApp
                    ? 'border-sky-500/50 text-sky-300 bg-sky-500/10'
                    : 'border-zinc-700 text-zinc-400'
            }`}
          >
            {wsConnected || nativeActive
              ? 'LIVE'
              : simulating
                ? 'SIMULASI'
                : inDesktopApp
                  ? 'LISTENING'
                  : 'STANDBY'}
          </span>
        </div>

        {/* OBD Sub-Tab Switcher (Overview / Engine & ECU / Suspensi & Ban / Drivetrain) */}
        <div
          className="grid grid-cols-2 sm:grid-cols-4 gap-1 bg-[#18181b] border border-zinc-800 rounded-md p-1"
          role="tablist"
          aria-label="Halaman OBD Scanner"
        >
          {subTabs.map(({ id, label, Icon }) => {
            const active = obdTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setObdTab(id)}
                className={`inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded text-xs font-medium cursor-pointer ${
                  active
                    ? 'bg-[#27272a] text-zinc-100 border border-zinc-600'
                    : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-orange-400' : 'text-zinc-500'}`} />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {wsError && (
        <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/40 rounded-md p-3">
          {wsError}
        </div>
      )}

      {liveAlerts.length > 0 && (
        <div className="space-y-2" aria-label="Peringatan telemetry live">
          {liveAlerts.slice(0, 2).map((alert) => (
            <div
              key={alert.id}
              className={`flex items-start gap-2 text-xs rounded-md px-3.5 py-2.5 border ${
                alert.severity === 'critical'
                  ? 'bg-red-500/10 border-red-500/50 text-red-200'
                  : 'bg-amber-500/10 border-amber-500/50 text-amber-200'
              }`}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{alert.message}</span>
            </div>
          ))}
        </div>
      )}

      {/* SUB-TAB 1: OVERVIEW (matching reference OBD Overview + Tachometer) */}
      {obdTab === 'overview' && (
        <div className="space-y-5">
          {/* 4 OBD Hero KPI Tiles */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <ObdKpiTile
              label="Engine speed"
              value={String(Math.round(packet.rpm))}
              unit="rpm"
              pct={(packet.rpm / Math.max(1000, packet.maxRpm)) * 100}
              barColor={shiftLightsPct > 0.88 ? 'bg-red-500' : shiftLightsPct > 0.72 ? 'bg-orange-500' : 'bg-emerald-400'}
            />
            <ObdKpiTile
              label="Coolant temp"
              value={packet.engineTempC.toFixed(0)}
              unit="°C"
              pct={(packet.engineTempC / 120) * 100}
              barColor={packet.engineTempC > 103 ? 'bg-red-500' : 'bg-sky-400'}
            />
            <ObdKpiTile
              label="Oil temp"
              value={packet.oilTempC.toFixed(0)}
              unit="°C"
              pct={(packet.oilTempC / 140) * 100}
              barColor={packet.oilTempC > 125 ? 'bg-orange-500' : 'bg-sky-400'}
            />
            <ObdKpiTile
              label="Fuel level"
              value={packet.fuelPct.toFixed(0)}
              unit="%"
              pct={packet.fuelPct}
              barColor={packet.fuelPct < 15 ? 'bg-amber-400' : 'bg-emerald-400'}
            />
          </div>

          {/* 2-Column OBD Summary Table */}
          <section className="bg-[#121215] border border-zinc-700 rounded-lg overflow-hidden">
            <div className="grid grid-cols-2 divide-x divide-zinc-800 border-b border-zinc-800">
              <div className="p-3.5">
                <span className="text-[11px] text-zinc-400 block">Ignition</span>
                <span className="text-sm font-semibold text-zinc-100 mt-0.5 block">
                  {obd.ignitionLabel}
                </span>
              </div>
              <div className="p-3.5">
                <span className="text-[11px] text-zinc-400 block">Engine load</span>
                <span className="font-mono tabular-nums text-sm font-semibold text-zinc-100 mt-0.5 block">
                  {obd.engineLoadPct}%
                </span>
              </div>
            </div>
            <div className="grid grid-cols-2 divide-x divide-zinc-800 border-b border-zinc-800">
              <div className="p-3.5">
                <span className="text-[11px] text-zinc-400 block">Boost pressure</span>
                <span className="font-mono tabular-nums text-sm font-semibold text-orange-400 mt-0.5 block">
                  {packet.boostBar >= 0 ? '+' : ''}
                  {packet.boostBar.toFixed(2)} Bar
                </span>
              </div>
              <div className="p-3.5">
                <span className="text-[11px] text-zinc-400 block">Diagnostic status</span>
                <span
                  className={`text-sm font-semibold mt-0.5 block ${
                    obd.diagnosticHealthy ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {obd.diagnosticSummary}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-2 divide-x divide-zinc-800">
              <div className="p-3.5">
                <span className="text-[11px] text-zinc-400 block">Live AFR</span>
                <span className="font-mono tabular-nums text-sm font-semibold text-zinc-100 mt-0.5 block">
                  {afrVal !== null && afrVal !== undefined ? `${afrVal.toFixed(2)} AFR` : '—'}
                </span>
              </div>
              <div className="p-3.5">
                <span className="text-[11px] text-zinc-400 block">Oil pressure</span>
                <span className="font-mono tabular-nums text-sm font-semibold text-zinc-100 mt-0.5 block">
                  {packet.oilPressureBar !== null && packet.oilPressureBar !== undefined
                    ? `${packet.oilPressureBar.toFixed(2)} Bar`
                    : '—'}
                </span>
              </div>
            </div>
          </section>

          {/* Compact Tachometer + Pedals */}
          <section className="bg-[#27272a] border border-zinc-700 rounded-md p-5 space-y-4">
            <div className="grid grid-cols-10 gap-1.5" aria-label="Shift light RPM">
              {Array.from({ length: 10 }, (_, idx) => {
                const lit = shiftLightsPct >= (idx + 1) * 0.095;
                const color = idx >= 8 ? 'bg-red-500' : idx >= 6 ? 'bg-orange-500' : 'bg-emerald-500';
                return <div key={idx} className={`h-2 rounded-sm ${lit ? color : 'bg-[#121215]'}`} />;
              })}
            </div>
            <div className="grid md:grid-cols-12 gap-5 items-center">
              <div className="md:col-span-5 flex justify-center">
                <TachometerSvg
                  rpm={packet.rpm}
                  maxRpm={packet.maxRpm}
                  speedKmh={packet.speedKmh}
                  gearLabel={packet.gearLabel}
                />
              </div>
              <div className="md:col-span-7 space-y-2.5 bg-[#121215] border border-zinc-700 rounded p-4">
                <div>
                  <div className="flex justify-between text-xs font-mono tabular-nums mb-1">
                    <span className="text-zinc-300">Throttle</span>
                    <span className="text-emerald-400">{Math.round(packet.throttle * 100)}%</span>
                  </div>
                  <div className="h-2.5 bg-zinc-800 rounded overflow-hidden">
                    <div className="h-full bg-emerald-500" style={{ width: `${Math.round(packet.throttle * 100)}%` }} />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-xs font-mono tabular-nums mb-1">
                    <span className="text-zinc-300">Brake</span>
                    <span className="text-red-400">{Math.round(packet.brake * 100)}%</span>
                  </div>
                  <div className="h-2.5 bg-zinc-800 rounded overflow-hidden">
                    <div className="h-full bg-red-500" style={{ width: `${Math.round(packet.brake * 100)}%` }} />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-xs font-mono tabular-nums mb-1">
                    <span className="text-zinc-300">Clutch</span>
                    <span className="text-sky-400">{Math.round(packet.clutch * 100)}%</span>
                  </div>
                  <div className="h-2.5 bg-zinc-800 rounded overflow-hidden">
                    <div className="h-full bg-sky-400" style={{ width: `${Math.round(packet.clutch * 100)}%` }} />
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* SUB-TAB 2: ENGINE & ECU + DIAGNOSTICS + LIVE FUEL/BOOST */}
      {obdTab === 'engine' && (
        <div className="space-y-5">
          {/* Live AFR & Boost vs Cut */}
          <section className="bg-[#27272a] border border-zinc-700 rounded-md p-5 space-y-4">
            <h3 className="font-display font-semibold text-base text-zinc-100">
              Fuel, AFR & Boost Live
            </h3>
            <div className="grid md:grid-cols-2 gap-4">
              <div className="bg-[#121215] border border-zinc-700 rounded p-4 space-y-2.5">
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-400">Live AFR</span>
                  <span className="font-mono tabular-nums text-zinc-400">
                    Target: <strong className="text-zinc-100">{targetAfr.toFixed(1)}</strong>
                  </span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="font-mono tabular-nums text-2xl font-bold text-zinc-100">
                    {afrVal !== null && afrVal !== undefined ? afrVal.toFixed(2) : '—'}
                  </span>
                  {afrDelta !== null && (
                    <span className="font-mono tabular-nums text-xs text-zinc-400">
                      ({afrDelta >= 0 ? '+' : ''}
                      {afrDelta.toFixed(2)})
                    </span>
                  )}
                </div>
                <div className="relative h-3 rounded bg-zinc-800 overflow-hidden">
                  <div
                    className="absolute inset-0 opacity-65"
                    style={{
                      background: 'linear-gradient(90deg, #38bdf8 0%, #22c55e 40%, #eab308 68%, #ef4444 100%)',
                    }}
                  />
                  <div className="absolute top-0 bottom-0 w-0.5 bg-white z-10" style={{ left: `${targetAfrPct}%` }} />
                  {afrVal !== null && afrVal !== undefined && (
                    <div
                      className="absolute top-0 bottom-0 w-1.5 -ml-[3px] bg-white border border-zinc-900 rounded-sm z-20"
                      style={{ left: `${afrPct}%` }}
                    />
                  )}
                </div>
              </div>

              <div className="bg-[#121215] border border-zinc-700 rounded p-4 space-y-2.5">
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-400">Boost Pressure</span>
                  <span className="font-mono tabular-nums text-zinc-400">
                    Boost Cut: <strong className="text-zinc-100">{boostCutBar.toFixed(2)} Bar</strong>
                  </span>
                </div>
                <div className="font-mono tabular-nums text-2xl font-bold text-orange-400">
                  {packet.boostBar >= 0 ? '+' : ''}
                  {packet.boostBar.toFixed(2)} <span className="text-sm text-zinc-400">Bar</span>
                </div>
                <div className="h-3 rounded bg-zinc-800 overflow-hidden">
                  <div
                    className={`h-full ${boostPct >= 90 ? 'bg-red-500' : 'bg-orange-500'}`}
                    style={{ width: `${boostPct}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
              <div className="bg-[#121215] border border-zinc-700 rounded p-3">
                <span className="text-zinc-400 font-sans block text-[11px]">Ignition Timing</span>
                <span className="text-lg font-bold text-zinc-100">
                  {packet.ignitionTimingDeg !== null && packet.ignitionTimingDeg !== undefined
                    ? `${packet.ignitionTimingDeg.toFixed(1)}°`
                    : '—'}
                </span>
              </div>
              <div className="bg-[#121215] border border-zinc-700 rounded p-3">
                <span className="text-zinc-400 font-sans block text-[11px]">Fuel Flow</span>
                <span className="text-lg font-bold text-emerald-400">
                  {packet.fuelFlowLph !== null && packet.fuelFlowLph !== undefined
                    ? `${packet.fuelFlowLph.toFixed(1)} L/h`
                    : '—'}
                </span>
              </div>
              <div className="bg-[#121215] border border-zinc-700 rounded p-3">
                <span className="text-zinc-400 font-sans block text-[11px]">Intake (IAT)</span>
                <span className="text-lg font-bold text-sky-300">
                  {packet.intakeTempC !== null && packet.intakeTempC !== undefined
                    ? `${packet.intakeTempC.toFixed(0)}°C`
                    : '—'}
                </span>
              </div>
              <div className="bg-[#121215] border border-zinc-700 rounded p-3">
                <span className="text-zinc-400 font-sans block text-[11px]">Exhaust (EGT)</span>
                <span className={`text-lg font-bold ${(packet.exhaustTempC ?? 0) > 880 ? 'text-red-400' : 'text-orange-400'}`}>
                  {packet.exhaustTempC !== null && packet.exhaustTempC !== undefined
                    ? `${packet.exhaustTempC.toFixed(0)}°C`
                    : '—'}
                </span>
              </div>
            </div>
          </section>

          <div className="grid md:grid-cols-2 gap-5">
            {/* Engine & ECU Spec Card (matches screenshot 2) */}
            <section className="bg-[#121215] border border-zinc-700 rounded-lg p-5 space-y-3">
              <h3 className="font-display font-bold text-base text-zinc-100">Engine & ECU</h3>
              <div className="divide-y divide-zinc-800 text-xs">
                {obd.engineSpecRows.map((row) => (
                  <div key={row.label} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="text-zinc-400">{row.label}</span>
                    <span className="font-medium text-zinc-100 text-right font-mono tabular-nums">
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            {/* Diagnostics Health Card (matches screenshot 3) */}
            <section className="bg-[#121215] border border-zinc-700 rounded-lg p-5 space-y-3">
              <h3 className="font-display font-bold text-base text-zinc-100">Diagnostics</h3>
              <div className="divide-y divide-zinc-800 text-xs">
                {obd.diagnosticsRows.map((row) => {
                  const color =
                    row.status === 'critical'
                      ? 'text-red-400'
                      : row.status === 'warning'
                        ? 'text-amber-400'
                        : row.status === 'neutral'
                          ? 'text-zinc-400'
                          : 'text-emerald-400';
                  return (
                    <div key={row.label} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="text-zinc-400">{row.label}</span>
                      <span className={`font-semibold text-right ${color}`}>{row.value}</span>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: SUSPENSI & BAN + G-FORCE */}
      {obdTab === 'suspension' && (
        <div className="space-y-5">
          <section className="bg-[#27272a] border border-zinc-700 rounded-md p-5 space-y-4">
            <div>
              <h3 className="font-display font-semibold text-base text-zinc-100">
                Suspensi & Ban 4 Roda (FL / FR / RL / RR)
              </h3>
              <p className="text-xs text-zinc-400">
                Auto-Tune Live otomatis menyesuaikan spring/bump/PSI di app bila mendeteksi mentok, kurang lembut, atau slip.
              </p>
            </div>

            {packet.wheels ? (
              <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4">
                <div className="space-y-3 min-w-0">
                  <WheelCornerCard label="FL" title="Depan Kiri" wheel={packet.wheels.fl} />
                  <WheelCornerCard label="RL" title="Belakang Kiri" wheel={packet.wheels.rl} />
                </div>
                <div className="hidden md:flex flex-col items-center justify-center gap-2 bg-[#121215] border border-zinc-700 rounded px-4 py-3">
                  <ChassisTopDownSvg
                    fl={packet.wheels.fl}
                    fr={packet.wheels.fr}
                    rl={packet.wheels.rl}
                    rr={packet.wheels.rr}
                    steering={packet.steering ?? 0}
                  />
                  <span className="text-[10px] font-mono text-zinc-500 whitespace-nowrap">
                    Hijau aman · Oranye slip
                  </span>
                </div>
                <div className="space-y-3 min-w-0">
                  <WheelCornerCard label="FR" title="Depan Kanan" wheel={packet.wheels.fr} />
                  <WheelCornerCard label="RR" title="Belakang Kanan" wheel={packet.wheels.rr} />
                </div>
              </div>
            ) : (
              <div className="bg-[#121215] border border-dashed border-zinc-700 rounded p-6 text-center text-xs text-zinc-400">
                Data suspensi belum diterima dari BeamNG. Pasang ekstensi <code className="font-mono text-orange-300">rls_telemetry_sender.lua</code> di bawah (1-klik di aplikasi Windows) atau tekan <strong className="text-zinc-200">Uji Simulasi</strong> untuk mengecek tampilan.
              </div>
            )}
          </section>

          <section className="bg-[#27272a] border border-zinc-700 rounded-md p-5 space-y-4">
            <div>
              <h3 className="font-display font-semibold text-base text-zinc-100">
                G-Force & Sudut Bodi
              </h3>
              <p className="text-xs text-zinc-400">
                Pantau limbung (roll) & squat/dive (pitch) secara real-time.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center gap-6 bg-[#121215] border border-zinc-700 rounded p-4">
              <GForceCircleSvg gLat={packet.gLat ?? 0} gLong={packet.gLong ?? 0} />
              <div className="flex-1 w-full space-y-4 text-xs font-mono tabular-nums">
                <div className="grid grid-cols-2 gap-x-6 gap-y-3">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-800">
                    <span className="text-zinc-400">Lat. G</span>
                    <span className="text-zinc-100 text-sm font-semibold whitespace-nowrap">
                      {(packet.gLat ?? 0) >= 0 ? '+' : ''}
                      {(packet.gLat ?? 0).toFixed(2)} G
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-800">
                    <span className="text-zinc-400">Long. G</span>
                    <span className="text-zinc-100 text-sm font-semibold whitespace-nowrap">
                      {(packet.gLong ?? 0) >= 0 ? '+' : ''}
                      {(packet.gLong ?? 0).toFixed(2)} G
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-400">Roll (Limbung)</span>
                    <span className={`text-sm font-semibold whitespace-nowrap ${Math.abs(packet.rollDeg ?? 0) >= 3.0 ? 'text-amber-400' : 'text-emerald-400'}`}>
                      {(packet.rollDeg ?? 0) >= 0 ? '+' : ''}
                      {(packet.rollDeg ?? 0).toFixed(1)}°
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-400">Pitch (Squat/Dive)</span>
                    <span className="text-zinc-200 text-sm font-semibold whitespace-nowrap">
                      {(packet.pitchDeg ?? 0) >= 0 ? '+' : ''}
                      {(packet.pitchDeg ?? 0).toFixed(1)}°
                    </span>
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] text-zinc-500">
                    <span>Kemiringan Bodi (Horizon)</span>
                    <span className="whitespace-nowrap">Batas nyaman ±3.0°</span>
                  </div>
                  <div className="flex items-center justify-center h-9 bg-zinc-900 rounded overflow-hidden">
                    <div
                      className="w-36 h-1.5 rounded bg-orange-500"
                      style={{ transform: `rotate(${Math.max(-16, Math.min(16, (packet.rollDeg ?? 0) * 3))}deg)` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* SUB-TAB 4: DRIVETRAIN (matching reference screenshots 4 & 5) */}
      {obdTab === 'drivetrain' && (
        <div className="space-y-4">
          <div className="grid md:grid-cols-2 gap-4">
            <section className="bg-[#121215] border border-zinc-700 rounded-lg p-5 space-y-3">
              <h3 className="font-display font-bold text-base text-zinc-100">Transmission</h3>
              <div className="flex items-center justify-between text-xs py-2 border-b border-zinc-800">
                <span className="text-zinc-400">Forward gears</span>
                <span className="font-mono font-semibold text-zinc-100">{obd.drivetrainInfo.forwardGears}</span>
              </div>
              <h3 className="font-display font-bold text-base text-zinc-100 pt-2">Transfer case</h3>
              <div className="flex items-center justify-between gap-2 text-xs py-1">
                <span className="text-zinc-400">Transfer case</span>
                <span className="font-medium text-zinc-100 text-right">{obd.drivetrainInfo.transferCase}</span>
              </div>
            </section>

            <section className="bg-[#121215] border border-zinc-700 rounded-lg overflow-hidden">
              <div className="grid grid-cols-2 divide-x divide-zinc-800 border-b border-zinc-800">
                <div className="p-3.5">
                  <span className="text-[11px] text-zinc-400 block">Shift response</span>
                  <span className="text-sm font-semibold text-zinc-100">{obd.drivetrainInfo.shiftResponse}</span>
                </div>
                <div className="p-3.5">
                  <span className="text-[11px] text-zinc-400 block">Clutch condition</span>
                  <span className="text-sm font-semibold text-zinc-100">{obd.drivetrainInfo.clutchCondition}</span>
                </div>
              </div>
              <div className="grid grid-cols-2 divide-x divide-zinc-800 border-b border-zinc-800">
                <div className="p-3.5">
                  <span className="text-[11px] text-zinc-400 block">Clutch temperature</span>
                  <span className="font-mono tabular-nums text-sm font-semibold text-zinc-100">
                    {obd.drivetrainInfo.clutchTempC} °C
                  </span>
                </div>
                <div className="p-3.5">
                  <span className="text-[11px] text-zinc-400 block">Fluid quality</span>
                  <span className="font-mono tabular-nums text-sm font-semibold text-emerald-400">
                    {obd.drivetrainInfo.fluidQualityPct}%
                  </span>
                </div>
              </div>
              <div className="p-3.5">
                <span className="text-[11px] text-zinc-400 block">Fluid level</span>
                <span className="font-mono tabular-nums text-sm font-semibold text-emerald-400">
                  {obd.drivetrainInfo.fluidLevelPct}%
                </span>
              </div>
            </section>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <section className="bg-[#121215] border border-zinc-700 rounded-lg p-5 space-y-3">
              <h3 className="font-display font-bold text-base text-zinc-100">Differentials</h3>
              <div className="space-y-3 divide-y divide-zinc-800 text-xs">
                <div className="pb-2.5 space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <span className="text-zinc-400">Front differential</span>
                    <span className="font-medium text-zinc-100 text-right">{obd.drivetrainInfo.frontDiff}</span>
                  </div>
                  <span className="inline-block font-mono text-[11px] px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                    Final drive {obd.drivetrainInfo.frontFinalDrive.toFixed(2)}:1
                  </span>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <span className="text-zinc-400">Center coupling</span>
                  <span className="font-medium text-zinc-100 text-right">{obd.drivetrainInfo.transferCase}</span>
                </div>
                <div className="pt-2.5 space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <span className="text-zinc-400">Rear differential</span>
                    <span className="font-medium text-zinc-100 text-right">{obd.drivetrainInfo.rearDiff}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                      Final drive {obd.drivetrainInfo.rearFinalDrive.toFixed(2)}:1
                    </span>
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                      Preload {obd.drivetrainInfo.rearPreloadNm} Nm
                    </span>
                  </div>
                </div>
              </div>
            </section>

            <section className="bg-[#121215] border border-zinc-700 rounded-lg p-5 space-y-3">
              <h3 className="font-display font-bold text-base text-zinc-100">Drivetrain status</h3>
              <div className="divide-y divide-zinc-800 text-xs">
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-zinc-400">Clutch</span>
                  <span className="font-semibold text-emerald-400">{obd.drivetrainInfo.clutchCondition}</span>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-zinc-400">Transmission condition</span>
                  <span className="font-semibold text-emerald-400">{obd.drivetrainInfo.transmissionCondition}</span>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* Dual-UDP Setup Guide & 1-Click Lua Installer */}
      <section className="bg-[#27272a] border border-zinc-700 rounded-md p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-semibold text-base text-zinc-100">
              {inDesktopApp
                ? 'Koneksi BeamNG Langsung (Tanpa Python)'
                : 'Panduan Dual-UDP (OutGauge + Ekstensi Lua BeamNG)'}
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5 max-w-2xl">
              {inDesktopApp
                ? 'Aplikasi Windows v1.0 ini sudah punya penerima UDP bawaan di port 4444 (OutGauge) & 4446 (Lua Extended). Cukup aktifkan OutGauge di BeamNG dan klik pasang ekstensi Lua di bawah.'
                : 'Aktifkan OutGauge (port 4444) dan taruh ekstensi Lua ringan (port 4446) agar OBD Scanner & Auto-Tune Live bisa membaca data langsung dari BeamNG. Di versi Windows (.exe) v1.0, penerima UDP sudah tertanam tanpa perlu Python.'}
            </p>
          </div>

          <div className="inline-flex rounded bg-[#121215] border border-zinc-700 p-0.5">
            <button
              type="button"
              aria-pressed={guideTab === 'lua'}
              onClick={() => setGuideTab('lua')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded cursor-pointer ${
                guideTab === 'lua'
                  ? 'bg-orange-500 text-[#18181b] font-semibold'
                  : 'text-zinc-300 hover:text-zinc-100'
              }`}
            >
              <FileCode className="w-3.5 h-3.5" />
              Ekstensi Lua
            </button>
            <button
              type="button"
              aria-pressed={guideTab === 'python'}
              onClick={() => setGuideTab('python')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded cursor-pointer ${
                guideTab === 'python'
                  ? 'bg-orange-500 text-[#18181b] font-semibold'
                  : 'text-zinc-300 hover:text-zinc-100'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              {inDesktopApp ? 'Bridge Cadangan (Web)' : 'Bridge Python'}
            </button>
          </div>
        </div>

        {inDesktopApp && (
          <div className="rounded-md bg-[#121215] border border-emerald-500/40 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-emerald-300">
                Pasang otomatis ke folder user BeamNG.drive
              </div>
              <p className="text-[11px] text-zinc-400">
                Menaruh <code className="font-mono text-zinc-200">rls_telemetry_sender.lua</code> ke <code className="font-mono text-zinc-300">lua\vehicle\extensions\auto\</code> secara otomatis.
              </p>
              {luaInstallResult && (
                <p
                  className={`text-[11px] font-medium pt-1 ${
                    luaInstallResult.ok ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {luaInstallResult.message}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={openBeamngLuaFolder}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-zinc-600 text-zinc-200 hover:border-zinc-400 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                Buka Folder
              </button>
              <button
                type="button"
                disabled={luaInstalling}
                onClick={handleInstallLua}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded bg-emerald-500 text-[#18181b] hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
              >
                <HardDriveDownload className="w-3.5 h-3.5" />
                {luaInstalling ? 'Memasang...' : 'Pasang Ekstensi Lua (1-Klik)'}
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => copyScript(guideTab)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-zinc-600 text-zinc-200 hover:border-orange-500 cursor-pointer"
          >
            {copiedScript === guideTab ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                Tersalin
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Salin {activeFileName}
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => downloadScript(guideTab)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-orange-500 text-[#18181b] hover:bg-orange-400 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download {activeFileName}
          </button>
        </div>

        <pre className="bg-[#121215] border border-zinc-700 rounded p-4 text-[11px] font-mono text-zinc-300 overflow-x-auto max-h-56">
          {activeScript}
        </pre>
      </section>
    </div>
  );
}
