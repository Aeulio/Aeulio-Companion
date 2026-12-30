import { useMemo, useState } from 'react';
import { Flag, Gauge, MessageCircle, Mountain, Navigation, Truck } from 'lucide-react';
import {
  DragLabState,
  GoalBaselineData,
  MainTabId,
  MechanicAdvice,
  OptimizationState,
  TuningState,
  VehicleSetup,
} from '../types/tuning';
import { evaluateGoalBuild, GoalBuildEvaluation } from '../utils/goalBenchmark';
import { useI18n } from '../i18n/I18nContext';
import { DragCompareTab } from './DragCompareTab';
import { NumericDraftInput } from './NumericDraftInput';

interface BuildLabTabProps {
  setup: VehicleSetup;
  tune: TuningState;
  adviceList: MechanicAdvice[];
  dragLab: DragLabState;
  goalBaseline?: GoalBaselineData;
  optimization?: OptimizationState;
  onAskMechanic?: () => void;
  onChangeDragLab: (next: DragLabState) => void;
  onChangeGoalBaseline?: (next: GoalBaselineData) => void;
  onJumpToTab: (tab: MainTabId) => void;
}

function GoalHeroVisual({ evaluation, lang }: { evaluation: GoalBuildEvaluation; lang: 'en' | 'id' }) {
  const en = lang === 'en';
  const { goal, visualValue, visualUnit, visualLabel } = evaluation;

  if (goal === 'track') {
    return (
      <div className="cockpit-well p-4 flex flex-col sm:flex-row items-center gap-5">
        <svg viewBox="0 0 260 120" className="w-full max-w-[260px] shrink-0" aria-label={en ? 'Corner racing line visual' : 'Visualisasi racing line tikungan'}>
          <path d="M 16 100 Q 120 12 244 26" fill="none" stroke="#3f3f46" strokeWidth="26" strokeLinecap="round" />
          <path d="M 16 100 Q 120 12 244 26" fill="none" stroke="#f97316" strokeWidth="2.5" strokeDasharray="6 6" />
          <path d="M 110 46 Q 134 36 160 36" fill="none" stroke="#ef4444" strokeWidth="4" strokeDasharray="8 6" />
          <circle cx="132" cy="40" r="7" fill="#22c55e" stroke="#f4f4f5" strokeWidth="2" />
          <text x="132" y="64" textAnchor="middle" fill="#a1a1aa" fontSize="9" fontFamily="JetBrains Mono">
            APEX GRIP
          </text>
        </svg>
        <div className="space-y-1 text-center sm:text-left">
          <span className="text-xs text-zinc-400">{visualLabel}</span>
          <div className="font-mono tabular-nums text-3xl font-bold text-emerald-400">
            {visualValue.toFixed(2)} <span className="text-sm text-zinc-400">{visualUnit}</span>
          </div>
          <p className="text-xs text-zinc-400">
            {en
              ? 'A lower center of gravity and balanced negative camber raise exit speed off the apex.'
              : 'Semakin rendah center of gravity & pas camber negatif, semakin tinggi kecepatan keluar apex.'}
          </p>
        </div>
      </div>
    );
  }

  if (goal === 'drift') {
    const angle = Math.max(15, Math.min(58, visualValue));
    return (
      <div className="cockpit-well p-4 flex flex-col sm:flex-row items-center gap-5">
        <svg viewBox="0 0 260 120" className="w-full max-w-[260px] shrink-0" aria-label={en ? 'Drift slip angle visual' : 'Visualisasi sudut drift'}>
          <path d="M 24 98 Q 115 24 236 72" fill="none" stroke="#27272a" strokeWidth="28" strokeLinecap="round" />
          <path d="M 24 98 Q 115 24 236 72" fill="none" stroke="#52525b" strokeWidth="2" strokeDasharray="5 5" />
          <g transform={`translate(132 54) rotate(${-angle * 0.65})`}>
            <rect x="-26" y="-12" width="52" height="24" rx="6" fill="#f97316" />
            <rect x="8" y="-8" width="12" height="16" rx="2" fill="#18181b" opacity="0.65" />
            <line x1="-26" y1="-9" x2="-58" y2="-4" stroke="#a1a1aa" strokeWidth="3" strokeDasharray="4 4" opacity="0.55" />
            <line x1="-26" y1="9" x2="-58" y2="14" stroke="#a1a1aa" strokeWidth="3" strokeDasharray="4 4" opacity="0.55" />
          </g>
        </svg>
        <div className="space-y-1 text-center sm:text-left">
          <span className="text-xs text-zinc-400">{visualLabel}</span>
          <div className="font-mono tabular-nums text-3xl font-bold text-orange-400">
            {visualValue}
            <span className="text-lg text-zinc-400">{visualUnit}</span>
          </div>
          <p className="text-xs text-zinc-400">
            {en
              ? 'Driven by front caster (self-steer), front camber, and rear tire pressure.'
              : 'Dipengaruhi caster depan (self-steer), camber depan, dan tekanan ban belakang.'}
          </p>
        </div>
      </div>
    );
  }

  if (goal === 'rally') {
    return (
      <div className="cockpit-well p-4 flex flex-col sm:flex-row items-center gap-5">
        <svg viewBox="0 0 260 120" className="w-full max-w-[260px] shrink-0" aria-label={en ? 'Rally suspension travel visual' : 'Visualisasi travel suspensi rally'}>
          <path d="M 8 92 Q 52 74 92 88 T 174 86 T 252 90" fill="none" stroke="#a16207" strokeWidth="4" />
          <path d="M 8 92 Q 52 74 92 88 T 174 86 T 252 90 L 252 118 L 8 118 Z" fill="#292524" opacity="0.6" />
          <g transform="translate(130 56)">
            <rect x="-44" y="-14" width="88" height="18" rx="6" fill="#f97316" />
            <path d="M -22 -14 L -8 -28 L 20 -28 L 32 -14 Z" fill="#27272a" stroke="#f97316" strokeWidth="1.5" />
            <circle cx="-28" cy="18" r="12" fill="#18181b" stroke="#22c55e" strokeWidth="3" />
            <circle cx="28" cy="18" r="12" fill="#18181b" stroke="#22c55e" strokeWidth="3" />
            <line x1="-28" y1="4" x2="-28" y2="18" stroke="#f4f4f5" strokeWidth="2" strokeDasharray="3 2" />
            <line x1="28" y1="4" x2="28" y2="18" stroke="#f4f4f5" strokeWidth="2" strokeDasharray="3 2" />
          </g>
        </svg>
        <div className="space-y-1 text-center sm:text-left">
          <span className="text-xs text-zinc-400">{visualLabel}</span>
          <div className="font-mono tabular-nums text-3xl font-bold text-emerald-400">
            ~{visualValue} <span className="text-sm text-zinc-400">{visualUnit}</span>
          </div>
          <p className="text-xs text-zinc-400">
            {en
              ? 'Prioritizes long travel and supple springs so the tires stay planted after jumps.'
              : 'Fokus travel panjang & spring lentur supaya ban selalu menapak saat mendarat dari loncatan.'}
          </p>
        </div>
      </div>
    );
  }

  const grade = Math.max(5, Math.min(24, visualValue));
  return (
    <div className="cockpit-well p-4 flex flex-col sm:flex-row items-center gap-5">
      <svg viewBox="0 0 260 120" className="w-full max-w-[260px] shrink-0" aria-label={en ? 'Cargo hauling grade visual' : 'Visualisasi tanjakan hauling kargo'}>
        <line x1="16" y1="100" x2="244" y2={100 - grade * 2.5} stroke="#52525b" strokeWidth="4" />
        <g transform={`translate(128 ${80 - grade * 1.25}) rotate(${-grade * 0.72})`}>
          <rect x="-54" y="-26" width="60" height="28" rx="3" fill="#3f3f46" stroke="#a1a1aa" strokeWidth="1" />
          <rect x="10" y="-20" width="30" height="22" rx="3" fill="#f97316" />
          <circle cx="-38" cy="4" r="7" fill="#18181b" stroke="#22c55e" strokeWidth="2.5" />
          <circle cx="-10" cy="4" r="7" fill="#18181b" stroke="#22c55e" strokeWidth="2.5" />
          <circle cx="28" cy="4" r="7" fill="#18181b" stroke="#22c55e" strokeWidth="2.5" />
        </g>
      </svg>
      <div className="space-y-1 text-center sm:text-left">
        <span className="text-xs text-zinc-400">{visualLabel}</span>
        <div className="font-mono tabular-nums text-3xl font-bold text-emerald-400">
          {visualValue}
          <span className="text-lg text-zinc-400">{visualUnit}</span>
        </div>
        <p className="text-xs text-zinc-400">
          {en
            ? 'Tracks 1st-gear launch strength under load and calm highway cruise RPM.'
            : 'Mengukur kekuatan gigi 1 start bawa beban dan kenyamanan RPM saat melaju di jalan tol.'}
        </p>
      </div>
    </div>
  );
}

export function BuildLabTab({
  setup,
  tune,
  adviceList,
  dragLab,
  goalBaseline,
  optimization,
  onAskMechanic,
  onChangeDragLab,
  onChangeGoalBaseline,
  onJumpToTab,
}: BuildLabTabProps) {
  const { lang } = useI18n();
  const en = lang === 'en';
  const optActive = Boolean(optimization?.requested);
  const [forceDragPreview, setForceDragPreview] = useState(false);

  const evaluation = useMemo(() => evaluateGoalBuild(setup, tune, lang), [setup, tune, lang]);

  if (setup.goal === 'drag' || forceDragPreview) {
    return (
      <div className="space-y-3">
        {setup.goal !== 'drag' && (
          <div className="cockpit-well flex items-center justify-between gap-2 text-xs px-3 py-2">
            <span className="text-zinc-400">
              {en ? 'Showing optional 402m sim. Active build:' : 'Menampilkan simulasi 402m (opsional). Build aktif kamu saat ini:'}{' '}
              <strong className="text-orange-400">{evaluation.labTitle}</strong>.
            </span>
            <button
              type="button"
              onClick={() => setForceDragPreview(false)}
              className="text-orange-400 hover:text-orange-300 font-medium whitespace-nowrap cursor-pointer"
            >
              {en ? `Back to ${evaluation.tabLabel}` : `Kembali ke ${evaluation.tabLabel}`}
            </button>
          </div>
        )}
        <DragCompareTab
          setup={setup}
          tune={tune}
          adviceList={adviceList}
          dragLab={dragLab}
          onChangeDragLab={onChangeDragLab}
        />
      </div>
    );
  }

  const Icon =
    evaluation.goal === 'track'
      ? Navigation
      : evaluation.goal === 'drift'
        ? Gauge
        : evaluation.goal === 'rally'
          ? Mountain
          : Truck;

  const scoreColor =
    evaluation.overallScore >= 85
      ? 'text-emerald-400'
      : evaluation.overallScore >= 65
        ? 'text-orange-400'
        : 'text-amber-400';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-800">
        <div>
          <div className="flex items-center gap-2">
            <Icon className="w-5 h-5 text-orange-400" />
            <h2 className="font-display text-xl font-bold text-zinc-50">
              {evaluation.labTitle}
            </h2>
          </div>
          <p className="text-xs text-zinc-400 mt-0.5">{evaluation.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={() => setForceDragPreview(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-zinc-700 bg-[#1a1a20] text-zinc-200 hover:border-orange-500 cursor-pointer"
        >
          <Flag className="w-3.5 h-3.5 text-orange-400" />
          {en ? 'Test 1/4 Mile (Optional)' : 'Uji 402m (Opsional)'}
        </button>
      </div>

      {/* Overall Score & Goal Hero Visual */}
      <section className="cockpit-card p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-xs text-zinc-400 block">
              {optActive
                ? (en ? `Target Fit Score (${setup.drivetrain.toUpperCase()})` : `Kecocokan Target (${setup.drivetrain.toUpperCase()})`)
                : (en ? `Initial Estimate (${setup.drivetrain.toUpperCase()} · Not Yet Optimized)` : `Estimasi Awal (${setup.drivetrain.toUpperCase()} · Belum Dioptimasi)`)}
            </span>
            <span className={`font-mono tabular-nums text-3xl font-bold ${optActive ? scoreColor : 'text-zinc-200'}`}>
              {evaluation.overallScore}%
            </span>
          </div>
          <div className="w-full sm:w-64 flex flex-col items-end gap-2">
            <div className="w-full h-3 bg-[#0c0c0f] rounded overflow-hidden border border-zinc-800">
              <div
                className={`h-full transition-all duration-300 ${
                  !optActive
                    ? 'bg-zinc-500'
                    : evaluation.overallScore >= 85
                      ? 'bg-emerald-500'
                      : evaluation.overallScore >= 65
                        ? 'bg-orange-500'
                        : 'bg-amber-500'
                }`}
                style={{ width: `${evaluation.overallScore}%` }}
              />
            </div>
            {!optActive && onAskMechanic ? (
              <button
                type="button"
                onClick={onAskMechanic}
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300 hover:text-emerald-200 cursor-pointer"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                {en ? 'Ask Mechanic Buddy to optimize for your goal' : 'Chat Teman Mekanik untuk racik target kamu'}
              </button>
            ) : (
              <span className="block text-[11px] text-zinc-400 text-right">
                {en ? 'Updates live with sliders & build mode' : 'Otomatis berubah sesuai slider & mode build'}
              </span>
            )}
          </div>
        </div>

        <GoalHeroVisual evaluation={evaluation} lang={lang} />
      </section>

      {/* 4 Goal-Specific Metric Cards */}
      <section className="grid sm:grid-cols-2 gap-4">
        {evaluation.metrics.map((m) => {
          const barColor =
            m.score >= 85 ? 'bg-emerald-500' : m.score >= 65 ? 'bg-orange-500' : 'bg-amber-500';
          return (
            <div
              key={m.id}
              className="cockpit-card p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-zinc-200">{m.label}</span>
                <span className="font-mono tabular-nums text-sm font-bold text-zinc-50">
                  {m.score}%
                </span>
              </div>
              <div className="h-2 bg-[#0c0c0f] rounded overflow-hidden">
                <div className={`h-full ${barColor}`} style={{ width: `${m.score}%` }} />
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                <span className="text-zinc-300">{en ? 'Current' : 'Saat ini'}: {m.valueText}</span>
                <span className="text-zinc-500">Target: {m.targetText}</span>
              </div>
            </div>
          );
        })}
      </section>

      {/* Optional Saved Benchmark Card for Track, Drift, or Rally */}
      {onChangeGoalBaseline && (evaluation.goal === 'track' || evaluation.goal === 'drift' || evaluation.goal === 'rally') && (
        <section className="cockpit-card p-5 space-y-3">
          <div>
            <h3 className="font-display font-semibold text-sm text-zinc-50">
              {evaluation.goal === 'track'
                ? en
                  ? 'Baseline Track Benchmark (Optional)'
                  : 'Patokan Track Awal (Opsional)'
                : evaluation.goal === 'drift'
                  ? en
                    ? 'Baseline Drift Benchmark (Optional)'
                    : 'Patokan Drift Awal (Opsional)'
                  : en
                    ? 'Baseline Rally Stage Benchmark (Optional)'
                    : 'Patokan Stage Rally Awal (Opsional)'}
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              {en
                ? 'Reference figures from your runs in BeamNG. Leave at 0 if unused.'
                : 'Angka patokan dari tes kamu di BeamNG. Biarkan 0 kalau belum ada.'}
            </p>
          </div>

          {evaluation.goal === 'track' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="lab-track-lap" className="block text-[11px] text-zinc-300 mb-1">
                  {en ? 'Best Lap (s)' : 'Best Lap (detik)'}
                </label>
                <NumericDraftInput
                  id="lab-track-lap"
                  min={0}
                  max={900}
                  value={goalBaseline?.track?.bestLapSec ?? 0}
                  onChangeValue={(v) =>
                    onChangeGoalBaseline({
                      ...goalBaseline,
                      track: {
                        bestLapSec: v,
                        topSpeedKmh: goalBaseline?.track?.topSpeedKmh ?? 0,
                        peakLateralG: goalBaseline?.track?.peakLateralG ?? 0,
                        notes: goalBaseline?.track?.notes ?? '',
                      },
                    })
                  }
                  className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                />
              </div>
              <div>
                <label htmlFor="lab-track-spd" className="block text-[11px] text-zinc-300 mb-1">
                  {en ? 'Top Straight Speed (km/h)' : 'Top Speed Trek Lurus (km/h)'}
                </label>
                <NumericDraftInput
                  id="lab-track-spd"
                  min={0}
                  max={600}
                  value={goalBaseline?.track?.topSpeedKmh ?? 0}
                  onChangeValue={(v) =>
                    onChangeGoalBaseline({
                      ...goalBaseline,
                      track: {
                        bestLapSec: goalBaseline?.track?.bestLapSec ?? 0,
                        topSpeedKmh: v,
                        peakLateralG: goalBaseline?.track?.peakLateralG ?? 0,
                        notes: goalBaseline?.track?.notes ?? '',
                      },
                    })
                  }
                  className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                />
              </div>
              <div>
                <label htmlFor="lab-track-g" className="block text-[11px] text-zinc-300 mb-1">
                  {en ? 'Peak Cornering G' : 'Grip Tikungan Maks (G)'}
                </label>
                <NumericDraftInput
                  id="lab-track-g"
                  min={0}
                  max={5}
                  value={goalBaseline?.track?.peakLateralG ?? 0}
                  onChangeValue={(v) =>
                    onChangeGoalBaseline({
                      ...goalBaseline,
                      track: {
                        bestLapSec: goalBaseline?.track?.bestLapSec ?? 0,
                        topSpeedKmh: goalBaseline?.track?.topSpeedKmh ?? 0,
                        peakLateralG: v,
                        notes: goalBaseline?.track?.notes ?? '',
                      },
                    })
                  }
                  className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                />
              </div>
            </div>
          )}

          {evaluation.goal === 'drift' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="lab-drift-score" className="block text-[11px] text-zinc-300 mb-1">
                  {en ? 'Best Drift Score (pts)' : 'Skor Drift Terbaik (poin)'}
                </label>
                <NumericDraftInput
                  id="lab-drift-score"
                  min={0}
                  max={500000}
                  value={goalBaseline?.drift?.bestScorePts ?? 0}
                  onChangeValue={(v) =>
                    onChangeGoalBaseline({
                      ...goalBaseline,
                      drift: {
                        bestScorePts: v,
                        peakAngleDeg: goalBaseline?.drift?.peakAngleDeg ?? 0,
                        entrySpeedKmh: goalBaseline?.drift?.entrySpeedKmh ?? 0,
                        notes: goalBaseline?.drift?.notes ?? '',
                      },
                    })
                  }
                  className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                />
              </div>
              <div>
                <label htmlFor="lab-drift-angle" className="block text-[11px] text-zinc-300 mb-1">
                  {en ? 'Peak Slip Angle (°)' : 'Sudut Drift Maks (°)'}
                </label>
                <NumericDraftInput
                  id="lab-drift-angle"
                  min={0}
                  max={90}
                  value={goalBaseline?.drift?.peakAngleDeg ?? 0}
                  onChangeValue={(v) =>
                    onChangeGoalBaseline({
                      ...goalBaseline,
                      drift: {
                        bestScorePts: goalBaseline?.drift?.bestScorePts ?? 0,
                        peakAngleDeg: v,
                        entrySpeedKmh: goalBaseline?.drift?.entrySpeedKmh ?? 0,
                        notes: goalBaseline?.drift?.notes ?? '',
                      },
                    })
                  }
                  className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                />
              </div>
              <div>
                <label htmlFor="lab-drift-entry" className="block text-[11px] text-zinc-300 mb-1">
                  {en ? 'Entry Speed (km/h)' : 'Kecepatan Masuk (km/h)'}
                </label>
                <NumericDraftInput
                  id="lab-drift-entry"
                  min={0}
                  max={400}
                  value={goalBaseline?.drift?.entrySpeedKmh ?? 0}
                  onChangeValue={(v) =>
                    onChangeGoalBaseline({
                      ...goalBaseline,
                      drift: {
                        bestScorePts: goalBaseline?.drift?.bestScorePts ?? 0,
                        peakAngleDeg: goalBaseline?.drift?.peakAngleDeg ?? 0,
                        entrySpeedKmh: v,
                        notes: goalBaseline?.drift?.notes ?? '',
                      },
                    })
                  }
                  className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                />
              </div>
            </div>
          )}

          {evaluation.goal === 'rally' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="lab-rally-stage" className="block text-[11px] text-zinc-300 mb-1">
                  {en ? 'Stage Time (s)' : 'Waktu Stage (detik)'}
                </label>
                <NumericDraftInput
                  id="lab-rally-stage"
                  min={0}
                  max={1800}
                  value={goalBaseline?.rally?.stageTimeSec ?? 0}
                  onChangeValue={(v) =>
                    onChangeGoalBaseline({
                      ...goalBaseline,
                      rally: {
                        stageTimeSec: v,
                        avgSpeedKmh: goalBaseline?.rally?.avgSpeedKmh ?? 0,
                        topJumpSpeedKmh: goalBaseline?.rally?.topJumpSpeedKmh ?? 0,
                        notes: goalBaseline?.rally?.notes ?? '',
                      },
                    })
                  }
                  className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                />
              </div>
              <div>
                <label htmlFor="lab-rally-avg" className="block text-[11px] text-zinc-300 mb-1">
                  {en ? 'Avg Stage Speed (km/h)' : 'Rata-rata Kecepatan (km/h)'}
                </label>
                <NumericDraftInput
                  id="lab-rally-avg"
                  min={0}
                  max={350}
                  value={goalBaseline?.rally?.avgSpeedKmh ?? 0}
                  onChangeValue={(v) =>
                    onChangeGoalBaseline({
                      ...goalBaseline,
                      rally: {
                        stageTimeSec: goalBaseline?.rally?.stageTimeSec ?? 0,
                        avgSpeedKmh: v,
                        topJumpSpeedKmh: goalBaseline?.rally?.topJumpSpeedKmh ?? 0,
                        notes: goalBaseline?.rally?.notes ?? '',
                      },
                    })
                  }
                  className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                />
              </div>
              <div>
                <label htmlFor="lab-rally-top" className="block text-[11px] text-zinc-300 mb-1">
                  {en ? 'Max Gravel Speed (km/h)' : 'Top Speed Gravel (km/h)'}
                </label>
                <NumericDraftInput
                  id="lab-rally-top"
                  min={0}
                  max={400}
                  value={goalBaseline?.rally?.topJumpSpeedKmh ?? 0}
                  onChangeValue={(v) =>
                    onChangeGoalBaseline({
                      ...goalBaseline,
                      rally: {
                        stageTimeSec: goalBaseline?.rally?.stageTimeSec ?? 0,
                        avgSpeedKmh: goalBaseline?.rally?.avgSpeedKmh ?? 0,
                        topJumpSpeedKmh: v,
                        notes: goalBaseline?.rally?.notes ?? '',
                      },
                    })
                  }
                  className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                />
              </div>
            </div>
          )}
        </section>
      )}

      {/* Highlights & Quick Jump */}
      <section className="cockpit-card p-5 space-y-3">
        <h3 className="font-display font-semibold text-sm text-zinc-50">
          {en ? `${evaluation.labTitle} Breakdown` : `Evaluasi Khusus ${evaluation.labTitle}`}
        </h3>
        <ul className="space-y-2 text-xs text-zinc-300 leading-relaxed">
          {evaluation.highlights.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span className="text-orange-400 font-bold">·</span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2 pt-2">
          <button
            type="button"
            onClick={() => onJumpToTab('suspension')}
            className="px-3 py-1.5 text-xs font-medium rounded border border-zinc-700 bg-[#141418] text-zinc-200 hover:border-orange-500 cursor-pointer"
          >
            {en ? 'Tune Suspension & Tires' : 'Atur Suspensi & Ban'}
          </button>
          <button
            type="button"
            onClick={() => onJumpToTab('alignment')}
            className="px-3 py-1.5 text-xs font-medium rounded border border-zinc-700 bg-[#141418] text-zinc-200 hover:border-orange-500 cursor-pointer"
          >
            {en ? 'Tune Alignment & Brakes' : 'Atur Alignment & Rem'}
          </button>
          <button
            type="button"
            onClick={() => onJumpToTab('transmission')}
            className="px-3 py-1.5 text-xs font-medium rounded border border-zinc-700 bg-[#141418] text-zinc-200 hover:border-orange-500 cursor-pointer"
          >
            {en ? 'Tune Gear Ratios' : 'Atur Rasio Gigi'}
          </button>
        </div>
      </section>
    </div>
  );
}
