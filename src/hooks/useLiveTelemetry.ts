import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AutoTuneEvent,
  TelemetryPacket,
  TelemetrySessionSummary,
  TelemetryWatchMode,
  TuningState,
  VehicleSetup,
} from '../types/tuning';
import { buildObdSnapshot, evaluateLiveAutoTune, ObdSnapshot } from '../utils/obdAutoTuner';
import {
  fetchNativeUdpStatus,
  isTauriRuntime,
  listenNativeTelemetry,
  NativeUdpStatus,
} from '../utils/tauriBridge';
import {
  createIdleTelemetryPacket,
  evaluateLiveTelemetryAlerts,
  LiveTelemetryAlert,
  normalizeTelemetryPacket,
} from '../utils/telemetryAnalyzer';
import {
  createEmptyTelemetrySession,
  updateTelemetrySession,
} from '../utils/telemetrySession';

export interface LiveTelemetryController {
  inDesktopApp: boolean;
  packet: TelemetryPacket;
  obd: ObdSnapshot;
  liveAlerts: LiveTelemetryAlert[];
  isLiveConnected: boolean;
  wsConnected: boolean;
  wsUrl: string;
  setWsUrl: (url: string) => void;
  wsError: string | null;
  connectWs: () => void;
  disconnectWs: () => void;
  nativeActive: boolean;
  nativeStatus: NativeUdpStatus | null;
  session: TelemetrySessionSummary;
  watchMode: TelemetryWatchMode;
  completedRunEvent: { seq: number; summary: TelemetrySessionSummary } | null;
  armTelemetryWatch: () => void;
  cancelTelemetryWatch: () => void;
  completeTelemetryWatchNow: () => TelemetrySessionSummary;
  resetTelemetrySession: () => void;
}

export function useLiveTelemetry({
  setup,
  tune,
  lang,
  autoTuneEnabled,
  onAutoTuneEvent,
}: {
  setup: VehicleSetup;
  tune: TuningState;
  lang: 'en' | 'id';
  autoTuneEnabled: boolean;
  onAutoTuneEvent: (event: AutoTuneEvent) => void;
}): LiveTelemetryController {
  const en = lang === 'en';
  const inDesktopApp = useMemo(() => isTauriRuntime(), []);
  const [wsConnected, setWsConnected] = useState(false);
  const [nativeActive, setNativeActive] = useState(false);
  const [nativeStatus, setNativeStatus] = useState<NativeUdpStatus | null>(null);
  const [wsUrl, setWsUrl] = useState('ws://127.0.0.1:8765');
  const [wsError, setWsError] = useState<string | null>(null);
  const [packet, setPacket] = useState<TelemetryPacket>(() =>
    createIdleTelemetryPacket(tune.transmission.redlineRpm)
  );
  const [session, setSession] = useState<TelemetrySessionSummary>(() =>
    createEmptyTelemetrySession()
  );
  const [watchMode, setWatchMode] = useState<TelemetryWatchMode>('idle');
  const [completedRunEvent, setCompletedRunEvent] = useState<{
    seq: number;
    summary: TelemetrySessionSummary;
  } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const autoTuneCooldownRef = useRef<Record<string, number>>({});
  const prevTimestampRef = useRef<number | null>(null);
  const sessionRef = useRef<TelemetrySessionSummary>(session);
  const watchModeRef = useRef<TelemetryWatchMode>(watchMode);
  const tuneRef = useRef(tune);
  const setupRef = useRef(setup);
  const langRef = useRef(lang);
  const autoTuneEnabledRef = useRef(autoTuneEnabled);
  const onAutoTuneEventRef = useRef(onAutoTuneEvent);
  const seqRef = useRef(0);

  useEffect(() => {
    tuneRef.current = tune;
  }, [tune]);
  useEffect(() => {
    setupRef.current = setup;
  }, [setup]);
  useEffect(() => {
    langRef.current = lang;
  }, [lang]);
  useEffect(() => {
    autoTuneEnabledRef.current = autoTuneEnabled;
  }, [autoTuneEnabled]);
  useEffect(() => {
    onAutoTuneEventRef.current = onAutoTuneEvent;
  }, [onAutoTuneEvent]);
  useEffect(() => {
    watchModeRef.current = watchMode;
  }, [watchMode]);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const handleIncomingPayload = useCallback((rawPayload: Record<string, unknown>) => {
    setPacket((prev) => {
      const next = normalizeTelemetryPacket(
        rawPayload,
        prev,
        tuneRef.current.transmission.redlineRpm
      );

      // Update continuous run session buffer
      const prevTs = prevTimestampRef.current;
      prevTimestampRef.current = next.timestamp > 0 ? next.timestamp : Date.now();
      const { next: nextSession, justCompletedRun } = updateTelemetrySession(
        sessionRef.current,
        next,
        prevTs,
        tuneRef.current,
        setupRef.current.goal
      );
      sessionRef.current = nextSession;
      setSession(nextSession);

      if (justCompletedRun && watchModeRef.current === 'watching') {
        watchModeRef.current = 'completed';
        setWatchMode('completed');
        seqRef.current += 1;
        setCompletedRunEvent({ seq: seqRef.current, summary: nextSession });
      }

      if (autoTuneEnabledRef.current) {
        const now = Date.now();
        const ev = evaluateLiveAutoTune(
          next,
          setupRef.current,
          tuneRef.current,
          autoTuneCooldownRef.current,
          now,
          7000,
          langRef.current
        );
        if (ev) {
          autoTuneCooldownRef.current[ev.ruleKey] = now;
          onAutoTuneEventRef.current(ev);
        }
      }
      return next;
    });
  }, []);

  // Native Rust Dual-UDP Telemetry listener across the entire workspace
  useEffect(() => {
    if (!inDesktopApp) return;
    let disposed = false;
    let unlistenFn: (() => void) | null = null;

    listenNativeTelemetry((payload) => {
      if (disposed) return;
      setNativeActive(true);
      handleIncomingPayload(payload);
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
  }, [inDesktopApp, handleIncomingPayload]);

  useEffect(() => {
    return () => {
      wsRef.current?.close();
    };
  }, []);

  const connectWs = useCallback(() => {
    setWsError(null);
    try {
      wsRef.current?.close();
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;
      ws.onopen = () => {
        setWsConnected(true);
        setWsError(null);
      };
      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(String(event.data));
          if (data && typeof data === 'object') {
            handleIncomingPayload(data as Record<string, unknown>);
          }
        } catch {
          // Ignore malformed packet
        }
      };
      ws.onerror = () => {
        setWsError(
          en
            ? 'Could not connect to the local bridge. Open Settings -> BeamNG Lua & UDP to set up the bridge.'
            : 'Gagal terhubung ke bridge lokal. Buka Setelan -> Ekstensi Lua BeamNG untuk panduan koneksi.'
        );
      };
      ws.onclose = () => {
        setWsConnected(false);
      };
    } catch {
      setWsError(en ? 'Invalid WebSocket URL.' : 'URL WebSocket tidak valid.');
    }
  }, [wsUrl, en, handleIncomingPayload]);

  const disconnectWs = useCallback(() => {
    wsRef.current?.close();
    wsRef.current = null;
    setWsConnected(false);
  }, []);

  const armTelemetryWatch = useCallback(() => {
    const fresh = createEmptyTelemetrySession();
    sessionRef.current = fresh;
    prevTimestampRef.current = null;
    setSession(fresh);
    watchModeRef.current = 'watching';
    setWatchMode('watching');
  }, []);

  const cancelTelemetryWatch = useCallback(() => {
    watchModeRef.current = 'idle';
    setWatchMode('idle');
  }, []);

  const completeTelemetryWatchNow = useCallback((): TelemetrySessionSummary => {
    const snap = { ...sessionRef.current };
    watchModeRef.current = 'completed';
    setWatchMode('completed');
    return snap;
  }, []);

  const resetTelemetrySession = useCallback(() => {
    const fresh = createEmptyTelemetrySession();
    sessionRef.current = fresh;
    prevTimestampRef.current = null;
    setSession(fresh);
    if (watchModeRef.current === 'completed') {
      watchModeRef.current = 'idle';
      setWatchMode('idle');
    }
  }, []);

  const isLiveConnected = wsConnected || nativeActive;

  const obd = useMemo(
    () => buildObdSnapshot(packet, setup, tune, lang),
    [packet, setup, tune, lang]
  );

  const liveAlerts = useMemo(
    () =>
      isLiveConnected
        ? evaluateLiveTelemetryAlerts(packet, tune.engine.targetAfr, lang)
        : [],
    [packet, isLiveConnected, tune.engine.targetAfr, lang]
  );

  return {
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
    nativeActive,
    nativeStatus,
    session,
    watchMode,
    completedRunEvent,
    armTelemetryWatch,
    cancelTelemetryWatch,
    completeTelemetryWatchNow,
    resetTelemetrySession,
  };
}
