import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Flag,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  DragLabState,
  DragRunRecord,
  DragTimeMetrics,
  MechanicAdvice,
  TuningState,
  VehicleSetup,
} from '../types/tuning';
import {
  QUARTER_MILE_M,
  buildAccelerationCurve,
  estimateDragAfterMetrics,
  sampleDragRunAtTime,
} from '../utils/dragBenchmark';
import { useI18n } from '../i18n/I18nContext';
import { NumericDraftInput } from './NumericDraftInput';

interface DragCompareTabProps {
  setup: VehicleSetup;
  tune: TuningState;
  adviceList: MechanicAdvice[];
  dragLab: DragLabState;
  onChangeDragLab: (next: DragLabState) => void;
}

type RacePhase = 'idle' | 'staging' | 'racing' | 'finished';

function formatDeltaSec(val: number, decimals = 3): string {
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(decimals)} s`;
}

function formatDeltaSpd(val: number): string {
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(1)} km/h`;
}

function DragCarSvg({
  color,
  flameActive,
  smokeActive,
}: {
  color: string;
  flameActive: boolean;
  smokeActive: boolean;
}) {
  return (
    <div className="relative flex items-center">
      {smokeActive && (
        <div
          aria-hidden="true"
          className="absolute -left-5 bottom-0 w-5 h-5 rounded-full bg-zinc-300/45 blur-[2px] animate-smoke-drift pointer-events-none"
        />
      )}
      {flameActive && (
        <svg
          aria-hidden="true"
          viewBox="0 0 28 14"
          className="absolute -left-6 top-1/2 -translate-y-1/2 w-6 h-3.5 animate-exhaust-flame pointer-events-none"
        >
          <path
            d="M 28 7 Q 16 1 0 7 Q 16 13 28 7 Z"
            fill="#f97316"
          />
          <path
            d="M 28 7 Q 20 3.5 9 7 Q 20 10.5 28 7 Z"
            fill="#fef08a"
          />
        </svg>
      )}
      <svg viewBox="0 0 92 34" className="w-20 sm:w-24 h-8 shrink-0" aria-hidden="true">
        {/* Shadow */}
        <ellipse cx="46" cy="30" rx="38" ry="2.5" fill="rgba(0,0,0,0.5)" />
        {/* Body silhouette */}
        <path
          d="M 6 24 L 8 16 L 18 14 L 30 6 L 56 6 L 74 14 L 87 18 L 87 24 Z"
          fill={color}
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="1"
        />
        {/* Wing */}
        <path d="M 6 14 L 11 10 L 14 10 L 12 15 Z" fill={color} />
        {/* Glass */}
        <path d="M 32 8 L 53 8 L 66 14 L 27 14 Z" fill="#18181b" />
        {/* Wheels */}
        <circle cx="23" cy="24" r="6.5" fill="#121215" stroke="#52525b" strokeWidth="2" />
        <circle cx="69" cy="24" r="6.5" fill="#121215" stroke="#52525b" strokeWidth="2" />
        <circle cx="23" cy="24" r="2.2" fill="#a1a1aa" />
        <circle cx="69" cy="24" r="2.2" fill="#a1a1aa" />
        {/* Headlight */}
        <rect x="83" y="18" width="4" height="2.5" rx="1" fill="#fef3c7" />
      </svg>
    </div>
  );
}

export function DragCompareTab({
  setup,
  tune,
  adviceList,
  dragLab,
  onChangeDragLab,
}: DragCompareTabProps) {
  const { lang } = useI18n();
  const en = lang === 'en';
  const estimate = useMemo(
    () => estimateDragAfterMetrics(dragLab.baseline, setup, tune, adviceList, lang),
    [dragLab.baseline, setup, tune, adviceList, lang]
  );

  const selectedRun = useMemo(
    () => dragLab.runs.find((r) => r.id === dragLab.activeRunId) ?? dragLab.runs[0] ?? null,
    [dragLab.runs, dragLab.activeRunId]
  );

  const activeCompareMode =
    dragLab.compareMode === 'manual_run' && selectedRun ? 'manual_run' : 'estimated';

  const afterMetrics: DragTimeMetrics =
    activeCompareMode === 'manual_run' && selectedRun ? selectedRun : estimate.metrics;

  const afterLabel =
    activeCompareMode === 'manual_run' && selectedRun
      ? selectedRun.label
      : (en ? 'Current Setup Estimate' : 'Prediksi Setup Saat Ini');

  const hasEtCompare = dragLab.baseline.quarterMileSec > 0 && afterMetrics.quarterMileSec > 0;
  const hasTrapCompare = dragLab.baseline.trapSpeedKmh > 0 && afterMetrics.trapSpeedKmh > 0;
  const hasSixtyCompare = dragLab.baseline.sixtyFtSec > 0 && afterMetrics.sixtyFtSec > 0;
  const baseEighthEt = dragLab.baseline.eighthMileSec ?? 0;
  const afterEighthEt = afterMetrics.eighthMileSec ?? 0;
  const hasEighthCompare = baseEighthEt > 0 && afterEighthEt > 0;

  const deltaEt = hasEtCompare
    ? Number((afterMetrics.quarterMileSec - dragLab.baseline.quarterMileSec).toFixed(3))
    : 0;
  const deltaSixty = hasSixtyCompare
    ? Number((afterMetrics.sixtyFtSec - dragLab.baseline.sixtyFtSec).toFixed(3))
    : 0;
  const deltaEighthEt = hasEighthCompare
    ? Number((afterEighthEt - baseEighthEt).toFixed(3))
    : 0;
  const deltaTrap = hasTrapCompare
    ? Number((afterMetrics.trapSpeedKmh - dragLab.baseline.trapSpeedKmh).toFixed(1))
    : 0;

  // Race replay animation state
  const [phase, setPhase] = useState<RacePhase>('idle');
  const [stageLight, setStageLight] = useState(0); // 0=off, 1=amber1, 2=amber2, 3=amber3, 4=green
  const [elapsedSec, setElapsedSec] = useState(0);
  const rafRef = useRef<number | null>(null);
  const stageTimersRef = useRef<number[]>([]);

  // Form state for adding a real run
  const [newLabel, setNewLabel] = useState(`Run #${dragLab.runs.length + 1}`);
  const [newEt, setNewEt] = useState(estimate.metrics.quarterMileSec);
  const [newTrap, setNewTrap] = useState(estimate.metrics.trapSpeedKmh);
  const [newEighthEt, setNewEighthEt] = useState(estimate.metrics.eighthMileSec ?? 0);
  const [newEighthTrap, setNewEighthTrap] = useState(estimate.metrics.eighthSpeedKmh ?? 0);
  const [newSixty, setNewSixty] = useState(estimate.metrics.sixtyFtSec);
  const [newThreeThirty, setNewThreeThirty] = useState(estimate.metrics.threeThirtyFtSec ?? 0);
  const [newThousand, setNewThousand] = useState(estimate.metrics.thousandFtSec ?? 0);
  const [newRt, setNewRt] = useState(estimate.metrics.reactionTimeSec ?? 0);
  const [newNotes, setNewNotes] = useState('');

  useEffect(() => {
    setNewLabel(`Run #${dragLab.runs.length + 1}`);
  }, [dragLab.runs.length]);

  const stopReplay = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    for (const id of stageTimersRef.current) window.clearTimeout(id);
    stageTimersRef.current = [];
  };

  useEffect(() => stopReplay, []);

  const maxRaceTime = Math.max(dragLab.baseline.quarterMileSec, afterMetrics.quarterMileSec);
  const canLaunchReplay = maxRaceTime > 0;

  const startRace = () => {
    if (!canLaunchReplay) return;
    stopReplay();
    setElapsedSec(0);
    setPhase('staging');
    setStageLight(1);

    const t1 = window.setTimeout(() => setStageLight(2), 380);
    const t2 = window.setTimeout(() => setStageLight(3), 760);
    const t3 = window.setTimeout(() => {
      setStageLight(4);
      setPhase('racing');
      const startTs = performance.now();
      // Speed up visual replay slightly (1.9x real-time) so a 10s run feels snappy & fun!
      const timeScale = 1.9;
      const tick = (now: number) => {
        const simSec = ((now - startTs) / 1000) * timeScale;
        if (simSec >= maxRaceTime) {
          setElapsedSec(maxRaceTime);
          setPhase('finished');
          rafRef.current = null;
          return;
        }
        setElapsedSec(simSec);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    }, 1160);

    stageTimersRef.current = [t1, t2, t3];
  };

  const resetRace = () => {
    stopReplay();
    setPhase('idle');
    setStageLight(0);
    setElapsedSec(0);
  };

  const beforeSample = sampleDragRunAtTime(dragLab.baseline, elapsedSec);
  const afterSample = sampleDragRunAtTime(afterMetrics, elapsedSec);

  const beforeTrackPct = (beforeSample.distanceM / QUARTER_MILE_M) * 100;
  const afterTrackPct = (afterSample.distanceM / QUARTER_MILE_M) * 100;

  const afterWon = hasEtCompare && afterMetrics.quarterMileSec < dragLab.baseline.quarterMileSec;
  const tied = !hasEtCompare || Math.abs(deltaEt) < 0.005;

  // Acceleration curve SVG points
  const beforeCurve = useMemo(
    () => buildAccelerationCurve(dragLab.baseline, 30),
    [dragLab.baseline]
  );
  const afterCurve = useMemo(
    () => buildAccelerationCurve(afterMetrics, 30),
    [afterMetrics]
  );

  const chartW = 680;
  const chartH = 200;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const chartMaxT = Math.max(8, Math.ceil(maxRaceTime + 0.5));
  const chartMaxSpd = Math.max(
    100,
    Math.ceil(Math.max(dragLab.baseline.trapSpeedKmh, afterMetrics.trapSpeedKmh) / 20) * 20
  );
  const cx = (t: number) => padL + (Math.min(t, chartMaxT) / chartMaxT) * plotW;
  const cy = (spd: number) => padT + plotH - (Math.min(spd, chartMaxSpd) / chartMaxSpd) * plotH;
  const toPath = (pts: { t: number; speedKmh: number }[]) =>
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${cx(p.t).toFixed(1)} ${cy(p.speedKmh).toFixed(1)}`).join(' ');

  const handleAddRun = (e: React.FormEvent) => {
    e.preventDefault();
    const record: DragRunRecord = {
      id: `run-${Date.now()}`,
      label: newLabel.trim() || `Run #${dragLab.runs.length + 1}`,
      quarterMileSec: Math.max(0, Number(newEt) || 0),
      trapSpeedKmh: Math.max(0, Number(newTrap) || 0),
      sixtyFtSec: Math.max(0, Number(newSixty) || 0),
      eighthMileSec: Math.max(0, Number(newEighthEt) || 0),
      eighthSpeedKmh: Math.max(0, Number(newEighthTrap) || 0),
      threeThirtyFtSec: Math.max(0, Number(newThreeThirty) || 0),
      thousandFtSec: Math.max(0, Number(newThousand) || 0),
      reactionTimeSec: Math.max(0, Number(newRt) || 0),
      zeroToHundredSec: 0,
      notes: newNotes.trim(),
      createdAt: Date.now(),
    };
    onChangeDragLab({
      ...dragLab,
      runs: [record, ...dragLab.runs],
      activeRunId: record.id,
      compareMode: 'manual_run',
    });
    setNewNotes('');
  };

  const handleDeleteRun = (id: string) => {
    const remaining = dragLab.runs.filter((r) => r.id !== id);
    onChangeDragLab({
      ...dragLab,
      runs: remaining,
      activeRunId: remaining[0]?.id ?? null,
      compareMode: remaining.length === 0 ? 'estimated' : dragLab.compareMode,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-800">
        <div>
          <h2 className="font-display text-xl font-bold text-zinc-50">
            {en ? 'Drag Lab · Before vs After' : 'Drag Lab & Perbandingan Before / After'}
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            {en
              ? 'Enter your baseline 1/4-mile time, then run a side-by-side launch against the current setup estimate or your logged BeamNG runs.'
              : 'Masukkan best time 1/4 mile awal, lalu bandingkan langsung lewat animasi balap lintasan dengan prediksi setup atau hasil run aslimu di BeamNG.'}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#0c0c0f] border border-zinc-800 rounded">
          <button
            type="button"
            onClick={() => onChangeDragLab({ ...dragLab, compareMode: 'estimated' })}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
              activeCompareMode === 'estimated'
                ? 'bg-orange-500 text-[#101013] font-semibold'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            {en ? 'Setup Estimate' : 'Prediksi Setup'}
          </button>
          <button
            type="button"
            disabled={dragLab.runs.length === 0}
            onClick={() => onChangeDragLab({ ...dragLab, compareMode: 'manual_run' })}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
              activeCompareMode === 'manual_run'
                ? 'bg-orange-500 text-[#101013] font-semibold'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            {en ? `Logged Runs (${dragLab.runs.length})` : `Run Real (${dragLab.runs.length})`}
          </button>
        </div>
      </div>

      {/* Animated Drag Strip Replay */}
      <section className="cockpit-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Christmas Tree Lights */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 bg-[#0c0c0f] border border-zinc-800 rounded px-2.5 py-1.5" aria-label={en ? 'Christmas Tree start lights' : 'Lampu start Christmas Tree'}>
              <span className={`w-2.5 h-2.5 rounded-full transition-colors ${stageLight >= 1 ? 'bg-amber-400 shadow-[0_0_8px_#fbbf24]' : 'bg-zinc-700'}`} />
              <span className={`w-2.5 h-2.5 rounded-full transition-colors ${stageLight >= 2 ? 'bg-amber-400 shadow-[0_0_8px_#fbbf24]' : 'bg-zinc-700'}`} />
              <span className={`w-2.5 h-2.5 rounded-full transition-colors ${stageLight >= 3 ? 'bg-amber-400 shadow-[0_0_8px_#fbbf24]' : 'bg-zinc-700'}`} />
              <span className={`w-3 h-3 rounded-full transition-colors ${stageLight === 4 ? 'bg-emerald-400 shadow-[0_0_10px_#4ade80]' : 'bg-zinc-700'}`} />
            </div>
            <div className="font-mono tabular-nums text-xs">
              <span className="text-zinc-400 block">
                {phase === 'staging'
                  ? 'Staging...'
                  : phase === 'racing'
                    ? (en ? 'Run in progress' : 'Balap berlangsung')
                    : phase === 'finished'
                      ? (en ? 'Finished' : 'Selesai (Finish)')
                      : (en ? 'Ready to launch' : 'Siap Start')}
              </span>
              <span className="text-zinc-50 font-bold text-sm">
                ET {elapsedSec.toFixed(3)} s
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetRace}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded border border-zinc-700 bg-[#141418] text-zinc-200 hover:border-zinc-500 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {en ? 'Reset' : 'Ulangi'}
            </button>
            <button
              type="button"
              disabled={!canLaunchReplay}
              onClick={startRace}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded bg-orange-500 text-[#101013] hover:bg-orange-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {en ? 'Launch Before vs After' : 'Start Balap Before vs After'}
            </button>
          </div>
        </div>

        {/* Asphalt Drag Strip */}
        <div className="cockpit-well relative p-4 overflow-hidden space-y-5">
          {/* Distance markers */}
          <div className="relative h-4 text-[10px] font-mono text-zinc-500 border-b border-zinc-800">
            <span className="absolute left-0">START</span>
            <span className="absolute left-[10%]">60ft</span>
            <span className="absolute left-[26%]">330ft</span>
            <span className="absolute left-[50%] -translate-x-1/2">1/8 mi</span>
            <span className="absolute right-0 text-orange-400 font-semibold">1/4 mi · 402m</span>
          </div>

          {/* Lane 1: BEFORE */}
          <div className="relative pb-2">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-display font-semibold text-zinc-300">
                Lane 1 · BEFORE (Baseline)
              </span>
              <span className="font-mono tabular-nums text-zinc-400">
                {Math.round(beforeSample.speedKmh)} km/h · Target {dragLab.baseline.quarterMileSec.toFixed(3)} s
              </span>
            </div>
            <div className="relative h-11 bg-zinc-900/90 rounded border border-zinc-800 overflow-hidden flex items-center">
              {/* Finish line */}
              <div aria-hidden="true" className="absolute right-0 top-0 bottom-0 w-2 bg-zinc-600/60" />
              <div
                style={{
                  left: `calc(${beforeTrackPct}% - ${(beforeTrackPct / 100) * 96}px)`,
                }}
                className="absolute top-1/2 -translate-y-1/2 flex items-center"
              >
                <DragCarSvg
                  color="#71717a"
                  flameActive={phase === 'racing' && !beforeSample.finished}
                  smokeActive={phase === 'racing' && elapsedSec < 0.7}
                />
              </div>
              <div
                aria-hidden="true"
                className="absolute bottom-0 left-0 h-0.5 bg-zinc-500/70"
                style={{ width: `${beforeTrackPct}%` }}
              />
            </div>
          </div>

          {/* Lane 2: AFTER */}
          <div className="relative pb-1">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-display font-semibold text-orange-400">
                Lane 2 · AFTER ({afterLabel})
              </span>
              <span className="font-mono tabular-nums text-emerald-400">
                {Math.round(afterSample.speedKmh)} km/h · Target {afterMetrics.quarterMileSec.toFixed(3)} s
              </span>
            </div>
            <div className="relative h-11 bg-zinc-900/90 rounded border border-zinc-800 overflow-hidden flex items-center">
              <div aria-hidden="true" className="absolute right-0 top-0 bottom-0 w-2 bg-orange-500/70" />
              <div
                style={{
                  left: `calc(${afterTrackPct}% - ${(afterTrackPct / 100) * 96}px)`,
                }}
                className="absolute top-1/2 -translate-y-1/2 flex items-center"
              >
                <DragCarSvg
                  color="#f97316"
                  flameActive={phase === 'racing' && !afterSample.finished}
                  smokeActive={phase === 'racing' && elapsedSec < 0.65}
                />
              </div>
              <div
                aria-hidden="true"
                className="absolute bottom-0 left-0 h-0.5 bg-orange-500"
                style={{ width: `${afterTrackPct}%` }}
              />
            </div>
          </div>

          {/* Result banner */}
          {phase === 'finished' && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 p-3 rounded border text-xs ${
                tied
                  ? 'bg-zinc-800 border-zinc-600 text-zinc-200'
                  : afterWon
                    ? 'bg-emerald-500/12 border-emerald-500/60 text-emerald-300'
                    : 'bg-amber-500/12 border-amber-500/60 text-amber-300'
              }`}
            >
              <span className="inline-flex items-center gap-2 font-semibold">
                <Flag className="w-4 h-4" />
                {tied
                  ? (en ? 'Dead heat! Before and After times are nearly identical.' : 'Seri! Waktu Before dan After nyaris sama.')
                  : afterWon
                    ? (en
                        ? `AFTER wins! Faster by ${Math.abs(deltaEt).toFixed(3)} s (${formatDeltaSpd(deltaTrap)} trap speed).`
                        : `AFTER Menang! Lebih cepat ${Math.abs(deltaEt).toFixed(3)} detik (${formatDeltaSpd(deltaTrap)} trap speed).`)
                    : (en
                        ? `BEFORE still leads by ${Math.abs(deltaEt).toFixed(3)} s. Review Mechanic Buddy tips!`
                        : `BEFORE masih unggul ${Math.abs(deltaEt).toFixed(3)} detik. Cek lagi saran Teman Mekanik!`)}
              </span>
              <span className="font-mono tabular-nums">
                {dragLab.baseline.quarterMileSec.toFixed(3)} s → {afterMetrics.quarterMileSec.toFixed(3)} s
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Before vs After KPI Delta Strip */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            title: '1/4 Mile (402m)',
            before: `${dragLab.baseline.quarterMileSec.toFixed(3)} s`,
            after: `${afterMetrics.quarterMileSec.toFixed(3)} s`,
            delta: hasEtCompare ? formatDeltaSec(deltaEt, 3) : '—',
            better: hasEtCompare ? deltaEt < 0 : true,
            pctAfter: hasEtCompare
              ? Math.min(100, (dragLab.baseline.quarterMileSec / Math.max(0.5, afterMetrics.quarterMileSec)) * 85)
              : 0,
          },
          {
            title: '1/4 KM/H (Trap)',
            before: `${dragLab.baseline.trapSpeedKmh.toFixed(1)} km/h`,
            after: `${afterMetrics.trapSpeedKmh.toFixed(1)} km/h`,
            delta: hasTrapCompare ? formatDeltaSpd(deltaTrap) : '—',
            better: hasTrapCompare ? deltaTrap > 0 : true,
            pctAfter: hasTrapCompare
              ? Math.min(100, (afterMetrics.trapSpeedKmh / Math.max(10, dragLab.baseline.trapSpeedKmh)) * 85)
              : 0,
          },
          {
            title: '1/8 Mile (201m)',
            before: `${baseEighthEt.toFixed(3)} s`,
            after: `${afterEighthEt.toFixed(3)} s`,
            delta: hasEighthCompare ? formatDeltaSec(deltaEighthEt, 3) : '—',
            better: hasEighthCompare ? deltaEighthEt < 0 : true,
            pctAfter: hasEighthCompare
              ? Math.min(100, (baseEighthEt / Math.max(0.2, afterEighthEt)) * 85)
              : 0,
          },
          {
            title: '60 ft Launch',
            before: `${dragLab.baseline.sixtyFtSec.toFixed(3)} s`,
            after: `${afterMetrics.sixtyFtSec.toFixed(3)} s`,
            delta: hasSixtyCompare ? formatDeltaSec(deltaSixty, 3) : '—',
            better: hasSixtyCompare ? deltaSixty < 0 : true,
            pctAfter: hasSixtyCompare
              ? Math.min(100, (dragLab.baseline.sixtyFtSec / Math.max(0.2, afterMetrics.sixtyFtSec)) * 85)
              : 0,
          },
        ].map((card) => {
          const isPositiveDelta = card.delta.startsWith('+');
          const hasDelta = card.delta !== '—';
          return (
            <div
              key={card.title}
              className="cockpit-well p-4 flex flex-col justify-between gap-2"
            >
              <span className="text-[11px] font-mono uppercase tracking-[0.05em] text-zinc-400 block">
                {card.title}
              </span>
              <div className="space-y-0.5 font-mono tabular-nums">
                <span className="text-xl font-bold text-zinc-50 whitespace-nowrap block">
                  {card.after}
                </span>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-zinc-500 whitespace-nowrap">
                    {en ? 'Before' : 'Awal'}: {card.before}
                  </span>
                  <span
                    className={`inline-flex items-center gap-0.5 text-[11px] font-semibold whitespace-nowrap ${
                      !hasDelta ? 'text-zinc-500' : card.better ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {hasDelta && (isPositiveDelta ? (
                      <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <TrendingDown className="w-3.5 h-3.5 shrink-0" />
                    ))}
                    {card.delta}
                  </span>
                </div>
              </div>
              <div className="h-1.5 bg-[#0a0a0d] border border-zinc-800/80 rounded overflow-hidden">
                <div
                  className={`h-full origin-left transition-transform duration-300 ${
                    !hasDelta ? 'bg-zinc-700' : card.better ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                  style={{ transform: `scaleX(${hasDelta ? Math.max(0.04, card.pctAfter / 100) : 0})` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Acceleration Curve SVG + Score Breakdown */}
      <div className="grid xl:grid-cols-12 gap-5">
        <section className="xl:col-span-8 cockpit-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="font-display font-semibold text-sm text-zinc-50">
              {en ? 'Acceleration Curve (Speed vs Time)' : 'Kurva Akselerasi (Kecepatan vs Waktu)'}
            </h3>
            <div className="flex items-center gap-4 text-[11px] text-zinc-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-zinc-400 inline-block" /> Before
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-orange-500 inline-block" /> After
              </span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full min-w-[460px] h-auto" aria-label={en ? 'Before vs After acceleration comparison chart' : 'Grafik perbandingan akselerasi before vs after'}>
              {[0.25, 0.5, 0.75, 1].map((t) => {
                const spd = Math.round(chartMaxSpd * t);
                return (
                  <g key={t}>
                    <line x1={padL} y1={cy(spd)} x2={chartW - padR} y2={cy(spd)} stroke="#3f3f46" strokeDasharray="3 4" />
                    <text x={padL - 8} y={cy(spd) + 3} textAnchor="end" fill="#a1a1aa" fontSize="10" fontFamily="JetBrains Mono">
                      {spd}
                    </text>
                  </g>
                );
              })}
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const sec = Number((chartMaxT * t).toFixed(1));
                return (
                  <text key={t} x={cx(sec)} y={chartH - 10} textAnchor="middle" fill="#a1a1aa" fontSize="10" fontFamily="JetBrains Mono">
                    {sec}s
                  </text>
                );
              })}

              <path d={toPath(beforeCurve)} fill="none" stroke="#a1a1aa" strokeWidth="2" strokeDasharray="5 4" />
              <path d={toPath(afterCurve)} fill="none" stroke="#f97316" strokeWidth="2.5" />

              {phase !== 'idle' && (
                <>
                  <circle cx={cx(elapsedSec)} cy={cy(beforeSample.speedKmh)} r="4.5" fill="#d4d4d8" />
                  <circle cx={cx(elapsedSec)} cy={cy(afterSample.speedKmh)} r="5.5" fill="#f97316" stroke="#fff7ed" strokeWidth="1.5" />
                </>
              )}
            </svg>
          </div>
        </section>

        <section className="xl:col-span-4 cockpit-card p-5 space-y-4">
          <h3 className="font-display font-semibold text-sm text-zinc-50">
            {en ? 'Setup Package Breakdown' : 'Analisa Paket Setup'}
          </h3>
          {[
            { label: en ? 'Tire Grip & Camber' : 'Traksi Ban & Camber', val: estimate.tractionScore },
            { label: en ? 'Launch Weight Transfer' : 'Transfer Bobot Launch', val: estimate.launchScore },
            { label: en ? 'Ratio & Shift Efficiency' : 'Efisiensi Rasio & Shift', val: estimate.shiftScore },
          ].map((s) => (
            <div key={s.label} className="space-y-1">
              <div className="flex justify-between text-xs font-mono tabular-nums">
                <span className="text-zinc-300 font-sans">{s.label}</span>
                <span className={s.val >= 80 ? 'text-emerald-400' : s.val >= 60 ? 'text-orange-400' : 'text-red-400'}>
                  {s.val}%
                </span>
              </div>
              <div className="h-2 bg-[#0c0c0f] rounded overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    s.val >= 80 ? 'bg-emerald-500' : s.val >= 60 ? 'bg-orange-500' : 'bg-red-500'
                  }`}
                  style={{ width: `${s.val}%` }}
                />
              </div>
            </div>
          ))}
          {estimate.reasons.length > 0 && (
            <ul className="pt-2 border-t border-zinc-700 space-y-1.5 text-[11px] text-zinc-300 leading-relaxed">
              {estimate.reasons.map((r) => (
                <li key={r}>· {r}</li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Input Forms: Baseline & Log New After Run */}
      <div className="grid xl:grid-cols-2 gap-6">
        {/* Baseline Before */}
        <section className="cockpit-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-800">
            <h3 className="font-display font-semibold text-base text-zinc-50">
              {en ? 'Baseline Timeslip (BEFORE)' : 'Timeslip Awal (BEFORE)'}
            </h3>
            <button
              type="button"
              onClick={() =>
                onChangeDragLab({
                  ...dragLab,
                  baseline: {
                    ...dragLab.baseline,
                    quarterMileSec: 0,
                    trapSpeedKmh: 0,
                    sixtyFtSec: 0,
                    eighthMileSec: 0,
                    eighthSpeedKmh: 0,
                    threeThirtyFtSec: 0,
                    thousandFtSec: 0,
                    reactionTimeSec: 0,
                    zeroToHundredSec: 0,
                  },
                })
              }
              className="text-[11px] font-medium px-2.5 py-1 rounded border border-zinc-700 text-zinc-300 hover:border-orange-500 hover:text-orange-300 cursor-pointer"
            >
              {en ? 'Set all to 0' : 'Isi 0 semua'}
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label htmlFor="base-et" className="block text-xs text-zinc-300 mb-1">
                1/4 Mile (s)
              </label>
              <NumericDraftInput
                id="base-et"
                min={0}
                max={60}
                value={dragLab.baseline.quarterMileSec}
                onChangeValue={(v) =>
                  onChangeDragLab({
                    ...dragLab,
                    baseline: { ...dragLab.baseline, quarterMileSec: v },
                  })
                }
                className="w-full h-9 px-3 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-sm text-zinc-100 focus:border-orange-500 outline-none"
              />
            </div>

            <div>
              <label htmlFor="base-trap" className="block text-xs text-zinc-300 mb-1">
                1/4 KM/H
              </label>
              <NumericDraftInput
                id="base-trap"
                min={0}
                max={700}
                value={dragLab.baseline.trapSpeedKmh}
                onChangeValue={(v) =>
                  onChangeDragLab({
                    ...dragLab,
                    baseline: { ...dragLab.baseline, trapSpeedKmh: v },
                  })
                }
                className="w-full h-9 px-3 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-sm text-zinc-100 focus:border-orange-500 outline-none"
              />
            </div>

            <div>
              <label htmlFor="base-8th" className="block text-xs text-zinc-300 mb-1">
                1/8 Mile (s)
              </label>
              <NumericDraftInput
                id="base-8th"
                min={0}
                max={40}
                value={dragLab.baseline.eighthMileSec ?? 0}
                onChangeValue={(v) =>
                  onChangeDragLab({
                    ...dragLab,
                    baseline: { ...dragLab.baseline, eighthMileSec: v },
                  })
                }
                className="w-full h-9 px-3 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-sm text-zinc-100 focus:border-orange-500 outline-none"
              />
            </div>

            <div>
              <label htmlFor="base-8th-spd" className="block text-xs text-zinc-300 mb-1">
                1/8 KM/H
              </label>
              <NumericDraftInput
                id="base-8th-spd"
                min={0}
                max={600}
                value={dragLab.baseline.eighthSpeedKmh ?? 0}
                onChangeValue={(v) =>
                  onChangeDragLab({
                    ...dragLab,
                    baseline: { ...dragLab.baseline, eighthSpeedKmh: v },
                  })
                }
                className="w-full h-9 px-3 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-sm text-zinc-100 focus:border-orange-500 outline-none"
              />
            </div>

            <div>
              <label htmlFor="base-60ft" className="block text-xs text-zinc-300 mb-1">
                60 ft (s)
              </label>
              <NumericDraftInput
                id="base-60ft"
                min={0}
                max={15}
                value={dragLab.baseline.sixtyFtSec}
                onChangeValue={(v) =>
                  onChangeDragLab({
                    ...dragLab,
                    baseline: { ...dragLab.baseline, sixtyFtSec: v },
                  })
                }
                className="w-full h-9 px-3 rounded bg-[#0c0c0f] border border-zinc-700 font-mono tabular-nums text-sm text-zinc-100 focus:border-orange-500 outline-none"
              />
            </div>

            <div>
              <label htmlFor="base-330ft" className="block text-xs text-zinc-300 mb-1">
                330 ft (s)
              </label>
              <NumericDraftInput
                id="base-330ft"
                min={0}
                max={25}
                value={dragLab.baseline.threeThirtyFtSec ?? 0}
                onChangeValue={(v) =>
                  onChangeDragLab({
                    ...dragLab,
                    baseline: { ...dragLab.baseline, threeThirtyFtSec: v },
                  })
                }
                className="w-full h-9 px-3 rounded bg-[#0c0c0f] border border-zinc-700 font-mono tabular-nums text-sm text-zinc-100 focus:border-orange-500 outline-none"
              />
            </div>

            <div>
              <label htmlFor="base-1000ft" className="block text-xs text-zinc-300 mb-1">
                1000 ft (s)
              </label>
              <NumericDraftInput
                id="base-1000ft"
                min={0}
                max={45}
                value={dragLab.baseline.thousandFtSec ?? 0}
                onChangeValue={(v) =>
                  onChangeDragLab({
                    ...dragLab,
                    baseline: { ...dragLab.baseline, thousandFtSec: v },
                  })
                }
                className="w-full h-9 px-3 rounded bg-[#0c0c0f] border border-zinc-700 font-mono tabular-nums text-sm text-zinc-100 focus:border-orange-500 outline-none"
              />
            </div>

            <div>
              <label htmlFor="base-rt" className="block text-xs text-zinc-300 mb-1">
                R/T (s)
              </label>
              <NumericDraftInput
                id="base-rt"
                min={0}
                max={10}
                value={dragLab.baseline.reactionTimeSec ?? 0}
                onChangeValue={(v) =>
                  onChangeDragLab({
                    ...dragLab,
                    baseline: { ...dragLab.baseline, reactionTimeSec: v },
                  })
                }
                className="w-full h-9 px-3 rounded bg-[#0c0c0f] border border-zinc-700 font-mono tabular-nums text-sm text-zinc-100 focus:border-orange-500 outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="base-notes" className="block text-xs text-zinc-300 mb-1">
              {en ? 'Baseline Notes' : 'Catatan Kondisi Awal'}
            </label>
            <input
              id="base-notes"
              type="text"
              value={dragLab.baseline.notes}
              onChange={(e) =>
                onChangeDragLab({
                  ...dragLab,
                  baseline: { ...dragLab.baseline, notes: e.target.value },
                })
              }
              placeholder={en ? 'Example: Stock tires 32 PSI, 1.2 Bar boost' : 'Contoh: Ban standar 32 PSI, boost 1.2 Bar'}
              className="w-full h-9 px-3 rounded bg-[#0c0c0f] border border-zinc-700 text-xs text-zinc-100 focus:border-orange-500 outline-none"
            />
          </div>
        </section>

        {/* Log Real After Run */}
        <form
          onSubmit={handleAddRun}
          className="cockpit-card p-5 space-y-4"
        >
          <h3 className="font-display font-semibold text-base text-zinc-50 pb-2 border-b border-zinc-800">
            {en ? 'Log Actual Timeslip (AFTER Setup)' : 'Catat Timeslip Real (AFTER Setup)'}
          </h3>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="col-span-2 sm:col-span-4">
              <label htmlFor="new-run-label" className="block text-xs text-zinc-300 mb-1">
                {en ? 'Run Name' : 'Nama Percobaan'}
              </label>
              <input
                id="new-run-label"
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                className="w-full h-9 px-3 rounded bg-[#121215] border border-zinc-700 text-xs text-zinc-100 focus:border-orange-500 outline-none"
              />
            </div>
            <div>
              <label htmlFor="new-et" className="block text-xs text-zinc-300 mb-1">
                1/4 Mile (s)
              </label>
              <NumericDraftInput
                id="new-et"
                min={0}
                max={60}
                value={newEt}
                onChangeValue={setNewEt}
                className="w-full h-9 px-3 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-sm text-zinc-100 focus:border-orange-500 outline-none"
              />
            </div>
            <div>
              <label htmlFor="new-trap" className="block text-xs text-zinc-300 mb-1">
                1/4 KM/H
              </label>
              <NumericDraftInput
                id="new-trap"
                min={0}
                max={700}
                value={newTrap}
                onChangeValue={setNewTrap}
                className="w-full h-9 px-3 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-sm text-zinc-100 focus:border-orange-500 outline-none"
              />
            </div>
            <div>
              <label htmlFor="new-8th" className="block text-xs text-zinc-300 mb-1">
                1/8 Mile (s)
              </label>
              <NumericDraftInput
                id="new-8th"
                min={0}
                max={40}
                value={newEighthEt}
                onChangeValue={setNewEighthEt}
                className="w-full h-9 px-3 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-sm text-zinc-100 focus:border-orange-500 outline-none"
              />
            </div>
            <div>
              <label htmlFor="new-8th-spd" className="block text-xs text-zinc-300 mb-1">
                1/8 KM/H
              </label>
              <NumericDraftInput
                id="new-8th-spd"
                min={0}
                max={600}
                value={newEighthTrap}
                onChangeValue={setNewEighthTrap}
                className="w-full h-9 px-3 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-sm text-zinc-100 focus:border-orange-500 outline-none"
              />
            </div>
            <div>
              <label htmlFor="new-60ft" className="block text-xs text-zinc-300 mb-1">
                60 ft (s)
              </label>
              <NumericDraftInput
                id="new-60ft"
                min={0}
                max={15}
                value={newSixty}
                onChangeValue={setNewSixty}
                className="w-full h-9 px-3 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-sm text-zinc-100 focus:border-orange-500 outline-none"
              />
            </div>
            <div>
              <label htmlFor="new-330ft" className="block text-xs text-zinc-300 mb-1">
                330 ft (s)
              </label>
              <NumericDraftInput
                id="new-330ft"
                min={0}
                max={25}
                value={newThreeThirty}
                onChangeValue={setNewThreeThirty}
                className="w-full h-9 px-3 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-sm text-zinc-100 focus:border-orange-500 outline-none"
              />
            </div>
            <div>
              <label htmlFor="new-1000ft" className="block text-xs text-zinc-300 mb-1">
                1000 ft (s)
              </label>
              <NumericDraftInput
                id="new-1000ft"
                min={0}
                max={45}
                value={newThousand}
                onChangeValue={setNewThousand}
                className="w-full h-9 px-3 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-sm text-zinc-100 focus:border-orange-500 outline-none"
              />
            </div>
            <div>
              <label htmlFor="new-rt" className="block text-xs text-zinc-300 mb-1">
                R/T (s)
              </label>
              <NumericDraftInput
                id="new-rt"
                min={0}
                max={10}
                value={newRt}
                onChangeValue={setNewRt}
                className="w-full h-9 px-3 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-sm text-zinc-100 focus:border-orange-500 outline-none"
              />
            </div>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              aria-label={en ? 'Run notes' : 'Catatan run'}
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder={en ? 'Setup change notes (optional)' : 'Catatan perubahan (opsional)'}
              className="flex-1 h-9 px-3 rounded bg-[#0c0c0f] border border-zinc-700 text-xs text-zinc-100 focus:border-orange-500 outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 h-9 text-xs font-semibold rounded bg-orange-500 text-[#101013] hover:bg-orange-400 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {en ? 'Save Run' : 'Simpan Run'}
            </button>
          </div>
        </form>
      </div>

      {/* History Table */}
      {dragLab.runs.length > 0 && (
        <section className="cockpit-card overflow-hidden">
          <div className="px-5 py-3 border-b border-zinc-800 flex items-center justify-between">
            <h3 className="font-display font-semibold text-sm text-zinc-50">
              {en ? `Drag Run History (${dragLab.runs.length})` : `Riwayat Run Drag (${dragLab.runs.length})`}
            </h3>
            <span className="text-xs text-zinc-400">
              {en ? 'Click "Compare" to race it on the strip' : 'Klik "Bandingkan" untuk mengadu di animasi lintasan'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#141418] text-zinc-400 border-b border-zinc-800">
                <tr>
                  <th className="py-2.5 px-4 text-left font-medium">{en ? 'Run' : 'Percobaan'}</th>
                  <th className="py-2.5 px-4 text-right font-medium">1/4 Mile</th>
                  <th className="py-2.5 px-4 text-right font-medium">Delta ET</th>
                  <th className="py-2.5 px-4 text-right font-medium">1/8 Mile</th>
                  <th className="py-2.5 px-4 text-right font-medium">60 ft</th>
                  <th className="py-2.5 px-4 text-right font-medium">1/4 KM/H</th>
                  <th className="py-2.5 px-4 text-right font-medium">{en ? 'Action' : 'Aksi'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70 font-mono tabular-nums">
                {dragLab.runs.map((r) => {
                  const hasBaseline = dragLab.baseline.quarterMileSec > 0 && r.quarterMileSec > 0;
                  const d = r.quarterMileSec - dragLab.baseline.quarterMileSec;
                  const active = activeCompareMode === 'manual_run' && selectedRun?.id === r.id;
                  return (
                    <tr key={r.id} className={active ? 'bg-orange-500/10' : 'hover:bg-zinc-800/35'}>
                      <td className="py-2.5 px-4 font-sans text-zinc-100">
                        <span className="font-medium block">{r.label}</span>
                        {r.notes && <span className="text-[11px] text-zinc-400">{r.notes}</span>}
                      </td>
                      <td className="py-2.5 px-4 text-right text-zinc-100 font-semibold">
                        {r.quarterMileSec.toFixed(3)} s
                      </td>
                      <td className={`py-2.5 px-4 text-right font-semibold ${!hasBaseline ? 'text-zinc-500' : d < 0 ? 'text-emerald-400' : 'text-amber-400'}`}>
                        {hasBaseline ? formatDeltaSec(d, 3) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right text-zinc-300">
                        {(r.eighthMileSec ?? 0) > 0 ? `${(r.eighthMileSec ?? 0).toFixed(3)} s` : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right text-zinc-300">{r.sixtyFtSec.toFixed(3)} s</td>
                      <td className="py-2.5 px-4 text-right text-zinc-300">{r.trapSpeedKmh.toFixed(1)} km/h</td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            onChangeDragLab({
                              ...dragLab,
                              activeRunId: r.id,
                              compareMode: 'manual_run',
                            })
                          }
                          className={`px-2.5 py-1 rounded text-[11px] font-sans font-medium mr-2 cursor-pointer ${
                            active
                              ? 'bg-orange-500 text-[#101013]'
                              : 'border border-zinc-700 text-zinc-200 hover:border-orange-500'
                          }`}
                        >
                          {active ? (en ? 'Active' : 'Aktif') : (en ? 'Compare' : 'Bandingkan')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRun(r.id)}
                          aria-label={`${en ? 'Delete' : 'Hapus'} ${r.label}`}
                          className="p-1 text-zinc-400 hover:text-red-400 cursor-pointer align-middle"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
