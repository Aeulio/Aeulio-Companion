import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileJson,
  Gauge,
  Radio,
  RotateCcw,
  Sliders,
  Upload,
} from 'lucide-react';
import {
  ASPIRATION_OPTIONS,
  DRIVETRAIN_OPTIONS,
  GOAL_OPTIONS,
  SAMPLE_PC_CONFIG,
} from '../data/presets';
import {
  AspirationType,
  BuildGoalType,
  DataSourceType,
  DragTimeMetrics,
  DriftBaselineMetrics,
  DrivetrainType,
  GoalBaselineData,
  ParsedPcResult,
  RallyBaselineMetrics,
  TrackBaselineMetrics,
  VehicleSetup,
} from '../types/tuning';
import { parseBeamNgPcJson } from '../utils/pcParser';
import { useI18n } from '../i18n/I18nContext';
import { NumericDraftInput } from './NumericDraftInput';

interface OnboardingWizardProps {
  initialSetup: VehicleSetup;
  initialDragBaseline?: DragTimeMetrics & { notes: string };
  initialGoalBaseline?: GoalBaselineData;
  cancelLabel?: string;
  finishLabel?: string;
  onComplete: (
    setup: VehicleSetup,
    pcImport?: ParsedPcResult,
    dragBaseline?: DragTimeMetrics & { notes: string },
    goalBaseline?: GoalBaselineData
  ) => void;
  onCancel?: () => void;
}

const STEP_TITLES = [
  'Mesin & Aspirasi',
  'Drivetrain',
  'Tujuan Build',
  'Sumber Data',
];

export function OnboardingWizard({
  initialSetup,
  initialDragBaseline,
  initialGoalBaseline,
  cancelLabel,
  finishLabel,
  onComplete,
  onCancel,
}: OnboardingWizardProps) {
  const { lang, t } = useI18n();
  const effectiveCancelLabel = cancelLabel ?? t.backToGarage;
  const effectiveFinishLabel = finishLabel ?? t.wizard.saveOpen;
  const [step, setStep] = useState(0);
  const [carName, setCarName] = useState(initialSetup.carName || 'Hirochi Sunburst');
  const [aspiration, setAspiration] = useState<AspirationType>(initialSetup.aspiration);
  const [dieselHasTurbo, setDieselHasTurbo] = useState<boolean>(
    initialSetup.dieselHasTurbo ?? true
  );
  const [drivetrain, setDrivetrain] = useState<DrivetrainType>(initialSetup.drivetrain);
  const [goal, setGoal] = useState<BuildGoalType>(initialSetup.goal);
  const [dataSource, setDataSource] = useState<DataSourceType>(initialSetup.dataSource);

  const [dragBaseline, setDragBaseline] = useState<DragTimeMetrics & { notes: string }>(() => ({
    quarterMileSec: initialDragBaseline?.quarterMileSec ?? 10.65,
    trapSpeedKmh: initialDragBaseline?.trapSpeedKmh ?? 214,
    sixtyFtSec: initialDragBaseline?.sixtyFtSec ?? 1.76,
    eighthMileSec: initialDragBaseline?.eighthMileSec ?? 6.82,
    eighthSpeedKmh: initialDragBaseline?.eighthSpeedKmh ?? 168,
    threeThirtyFtSec: initialDragBaseline?.threeThirtyFtSec ?? 4.45,
    thousandFtSec: initialDragBaseline?.thousandFtSec ?? 8.89,
    reactionTimeSec: initialDragBaseline?.reactionTimeSec ?? 0.35,
    zeroToHundredSec: initialDragBaseline?.zeroToHundredSec ?? 0,
    notes:
      initialDragBaseline?.notes ??
      (lang === 'en' ? 'Initial baseline before tuning' : 'Baseline awal sebelum tuning'),
  }));

  const [trackBaseline, setTrackBaseline] = useState<TrackBaselineMetrics>(() => ({
    bestLapSec: initialGoalBaseline?.track?.bestLapSec ?? 0,
    topSpeedKmh: initialGoalBaseline?.track?.topSpeedKmh ?? 0,
    peakLateralG: initialGoalBaseline?.track?.peakLateralG ?? 0,
    notes: initialGoalBaseline?.track?.notes ?? '',
  }));

  const [driftBaseline, setDriftBaseline] = useState<DriftBaselineMetrics>(() => ({
    bestScorePts: initialGoalBaseline?.drift?.bestScorePts ?? 0,
    peakAngleDeg: initialGoalBaseline?.drift?.peakAngleDeg ?? 0,
    entrySpeedKmh: initialGoalBaseline?.drift?.entrySpeedKmh ?? 0,
    notes: initialGoalBaseline?.drift?.notes ?? '',
  }));

  const [rallyBaseline, setRallyBaseline] = useState<RallyBaselineMetrics>(() => ({
    stageTimeSec: initialGoalBaseline?.rally?.stageTimeSec ?? 0,
    avgSpeedKmh: initialGoalBaseline?.rally?.avgSpeedKmh ?? 0,
    topJumpSpeedKmh: initialGoalBaseline?.rally?.topJumpSpeedKmh ?? 0,
    notes: initialGoalBaseline?.rally?.notes ?? '',
  }));

  const [parsedPc, setParsedPc] = useState<ParsedPcResult | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handlePcFile = async (file: File) => {
    const text = await file.text();
    const res = parseBeamNgPcJson(text, file.name);
    setParsedPc(res);
    setDataSource('import_pc');
    if (res.success && res.modelName) {
      setCarName(res.modelName.toUpperCase());
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handlePcFile(file);
    }
  };

  const handleUseSamplePc = () => {
    const res = parseBeamNgPcJson(
      JSON.stringify(SAMPLE_PC_CONFIG, null, 2),
      'sunburst_rls_sample.pc'
    );
    setParsedPc(res);
    setDataSource('import_pc');
    setCarName('Sunburst RLS Sample');
  };

  const handleClearDragZero = () => {
    setDragBaseline((prev) => ({
      ...prev,
      quarterMileSec: 0,
      trapSpeedKmh: 0,
      sixtyFtSec: 0,
      eighthMileSec: 0,
      eighthSpeedKmh: 0,
      threeThirtyFtSec: 0,
      thousandFtSec: 0,
      reactionTimeSec: 0,
      zeroToHundredSec: 0,
    }));
  };

  const handleFinish = () => {
    const goalBaselinePayload: GoalBaselineData = {
      ...initialGoalBaseline,
      track: goal === 'track' ? trackBaseline : initialGoalBaseline?.track,
      drift: goal === 'drift' ? driftBaseline : initialGoalBaseline?.drift,
      rally: goal === 'rally' ? rallyBaseline : initialGoalBaseline?.rally,
    };
    const hasGoalBaseline =
      Boolean(goalBaselinePayload.track) ||
      Boolean(goalBaselinePayload.drift) ||
      Boolean(goalBaselinePayload.rally);

    onComplete(
      {
        carName: carName.trim() || (lang === 'en' ? 'BeamNG Setup' : 'Setup BeamNG'),
        aspiration,
        drivetrain,
        goal,
        dataSource,
        dieselHasTurbo: aspiration === 'diesel' ? dieselHasTurbo : undefined,
      },
      dataSource === 'import_pc' && parsedPc?.success ? parsedPc : undefined,
      goal === 'drag' ? dragBaseline : undefined,
      hasGoalBaseline ? goalBaselinePayload : undefined
    );
  };

  return (
    <div className="min-h-screen pitwall-grid text-zinc-100 flex flex-col justify-between">
      <header className="bg-[#141418]/90 backdrop-blur-md border-b border-zinc-800/90 px-6 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded bg-orange-500 flex items-center justify-center text-[#101013] shrink-0 shadow-[0_0_16px_rgba(249,115,22,0.28)]">
            <Gauge className="w-5 h-5" />
          </div>
          <span className="font-display font-bold text-lg tracking-wide text-zinc-100 whitespace-nowrap">
            {t.setupWizard}
          </span>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="text-sm text-zinc-300 hover:text-white px-3 py-1.5 rounded border border-zinc-700 hover:border-zinc-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {effectiveCancelLabel}
          </button>
        )}
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-6 py-10 flex flex-col justify-center">
        {/* Progress header */}
        <div className="mb-8">
          <div className="flex items-center justify-between text-xs text-zinc-400 mb-3">
            <span className="font-mono tabular-nums">
              {t.wizard.stepOf(step + 1, 4, t.wizard.stepTitles[step])}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2" role="tablist" aria-label={t.setupWizard}>
            {STEP_TITLES.map((title, idx) => (
              <button
                key={title}
                type="button"
                role="tab"
                aria-selected={idx === step}
                onClick={() => setStep(idx)}
                className="text-left group cursor-pointer focus-visible:outline-none"
              >
                <div
                  className={`h-1.5 rounded-sm transition-colors ${
                    idx < step
                      ? 'bg-emerald-500'
                      : idx === step
                        ? 'bg-orange-500'
                        : 'bg-zinc-800 group-hover:bg-zinc-700'
                  }`}
                />
                <span
                  className={`block mt-2 text-xs truncate ${
                    idx === step
                      ? 'text-zinc-100 font-medium'
                      : idx < step
                        ? 'text-emerald-400'
                        : 'text-zinc-400'
                  }`}
                >
                  {idx + 1}. {t.wizard.stepTitles[idx]}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Panel content */}
        <section key={step} className="cockpit-card p-6 md:p-8 animate-tab-enter">
          {step === 0 && (
            <div>
              <h1 className="font-display text-2xl md:text-3xl font-bold text-zinc-100 text-balance">
                {t.wizard.step0Title}
              </h1>
              <p className="text-sm text-zinc-300 mt-1.5 max-w-2xl">
                {t.wizard.step0Desc}
              </p>

              <div className="mt-5 mb-6 max-w-md">
                <label htmlFor="car-name-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
                  {t.wizard.carNameLabel}
                </label>
                <input
                  id="car-name-input"
                  type="text"
                  value={carName}
                  onChange={(e) => setCarName(e.target.value)}
                  placeholder={t.wizard.carNamePlaceholder}
                  className="w-full h-10 px-3 rounded bg-[#121215] border border-zinc-700 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-orange-500 outline-none"
                />
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {ASPIRATION_OPTIONS.map((opt) => {
                  const active = aspiration === opt.id;
                  const loc = t.aspiration[opt.id];
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAspiration(opt.id)}
                      className={`text-left p-4 rounded-md border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${
                        active
                          ? 'bg-orange-500/12 border-orange-500 text-zinc-100'
                          : 'bg-[#18181b] border-zinc-700 hover:border-zinc-500 text-zinc-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display font-semibold text-base">
                          {loc?.label ?? opt.label}
                        </span>
                        {active && <Check className="w-4 h-4 text-orange-400 shrink-0" />}
                      </div>
                      <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                        {loc?.desc ?? opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>

              {aspiration === 'diesel' && (
                <div className="mt-5 pt-4 border-t border-zinc-700 flex flex-wrap items-center gap-3">
                  <span className="text-sm text-zinc-300">{t.wizard.dieselConfigLabel}</span>
                  <button
                    type="button"
                    onClick={() => setDieselHasTurbo(true)}
                    className={`px-3 py-1.5 text-xs font-medium rounded border cursor-pointer ${
                      dieselHasTurbo
                        ? 'bg-orange-500/15 border-orange-500 text-orange-200'
                        : 'bg-[#18181b] border-zinc-700 text-zinc-300 hover:border-zinc-500'
                    }`}
                  >
                    {t.wizard.turboDiesel}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDieselHasTurbo(false)}
                    className={`px-3 py-1.5 text-xs font-medium rounded border cursor-pointer ${
                      !dieselHasTurbo
                        ? 'bg-orange-500/15 border-orange-500 text-orange-200'
                        : 'bg-[#18181b] border-zinc-700 text-zinc-300 hover:border-zinc-500'
                    }`}
                  >
                    {t.wizard.naDiesel}
                  </button>
                </div>
              )}
            </div>
          )}

          {step === 1 && (
            <div>
              <h1 className="font-display text-2xl md:text-3xl font-bold text-zinc-100">
                {t.wizard.step1Title}
              </h1>
              <p className="text-sm text-zinc-300 mt-1.5">
                {t.wizard.step1Desc}
              </p>

              <div className="grid md:grid-cols-2 gap-4 mt-6">
                {DRIVETRAIN_OPTIONS.map((opt) => {
                  const active = drivetrain === opt.id;
                  const loc = t.drivetrain[opt.id];
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDrivetrain(opt.id)}
                      className={`text-left p-5 rounded-md border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${
                        active
                          ? 'bg-orange-500/12 border-orange-500 text-zinc-100'
                          : 'bg-[#18181b] border-zinc-700 hover:border-zinc-500 text-zinc-200'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display font-bold text-xl tracking-wide">
                          {loc?.short ?? opt.short}
                        </span>
                        {active && <Check className="w-4 h-4 text-orange-400" />}
                      </div>
                      <span className="block text-xs text-zinc-300 mt-0.5">{loc?.label ?? opt.label}</span>
                      <p className="text-xs text-zinc-400 mt-3 leading-relaxed">
                        {loc?.desc ?? opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 2 && (
            <div>
              <h1 className="font-display text-2xl md:text-3xl font-bold text-zinc-100">
                {t.wizard.step2Title}
              </h1>
              <p className="text-sm text-zinc-300 mt-1.5">
                {t.wizard.step2Desc}
              </p>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-6">
                {GOAL_OPTIONS.map((opt) => {
                  const active = goal === opt.id;
                  const loc = t.goal[opt.id];
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setGoal(opt.id)}
                      className={`text-left p-4 rounded-md border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${
                        active
                          ? 'bg-orange-500/12 border-orange-500 text-zinc-100'
                          : 'bg-[#18181b] border-zinc-700 hover:border-zinc-500 text-zinc-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display font-semibold text-base">
                          {loc?.label ?? opt.label}
                        </span>
                        {active && <Check className="w-4 h-4 text-orange-400 shrink-0" />}
                      </div>
                      <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                        {loc?.desc ?? opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>

              {goal === 'drag' && (
                <div className="mt-5 p-4 rounded-md bg-[#18181b] border border-orange-500/40 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="font-display font-semibold text-sm text-orange-300">
                        {t.wizard.dragBaselineTitle}
                      </h2>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        {t.wizard.dragBaselineDesc}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleClearDragZero}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-zinc-700 text-zinc-300 hover:border-orange-500 hover:text-orange-300 transition-colors cursor-pointer shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      {lang === 'en' ? 'Set all to 0' : 'Isi 0 semua'}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label htmlFor="wiz-et" className="block text-[11px] text-zinc-300 mb-1">
                        1/4 Mile (s)
                      </label>
                      <NumericDraftInput
                        id="wiz-et"
                        min={0}
                        max={60}
                        value={dragBaseline.quarterMileSec}
                        onChangeValue={(v) =>
                          setDragBaseline((prev) => ({ ...prev, quarterMileSec: v }))
                        }
                        className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="wiz-trap" className="block text-[11px] text-zinc-300 mb-1">
                        1/4 KM/H (Trap)
                      </label>
                      <NumericDraftInput
                        id="wiz-trap"
                        min={0}
                        max={700}
                        value={dragBaseline.trapSpeedKmh}
                        onChangeValue={(v) =>
                          setDragBaseline((prev) => ({ ...prev, trapSpeedKmh: v }))
                        }
                        className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="wiz-8th" className="block text-[11px] text-zinc-300 mb-1">
                        1/8 Mile (s)
                      </label>
                      <NumericDraftInput
                        id="wiz-8th"
                        min={0}
                        max={40}
                        value={dragBaseline.eighthMileSec ?? 0}
                        onChangeValue={(v) =>
                          setDragBaseline((prev) => ({ ...prev, eighthMileSec: v }))
                        }
                        className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="wiz-8th-spd" className="block text-[11px] text-zinc-300 mb-1">
                        1/8 KM/H
                      </label>
                      <NumericDraftInput
                        id="wiz-8th-spd"
                        min={0}
                        max={600}
                        value={dragBaseline.eighthSpeedKmh ?? 0}
                        onChangeValue={(v) =>
                          setDragBaseline((prev) => ({ ...prev, eighthSpeedKmh: v }))
                        }
                        className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                      />
                    </div>

                    <div>
                      <label htmlFor="wiz-60ft" className="block text-[11px] text-zinc-300 mb-1">
                        60 ft (s)
                      </label>
                      <NumericDraftInput
                        id="wiz-60ft"
                        min={0}
                        max={15}
                        value={dragBaseline.sixtyFtSec}
                        onChangeValue={(v) =>
                          setDragBaseline((prev) => ({ ...prev, sixtyFtSec: v }))
                        }
                        className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="wiz-330ft" className="block text-[11px] text-zinc-300 mb-1">
                        330 ft (s)
                      </label>
                      <NumericDraftInput
                        id="wiz-330ft"
                        min={0}
                        max={25}
                        value={dragBaseline.threeThirtyFtSec ?? 0}
                        onChangeValue={(v) =>
                          setDragBaseline((prev) => ({ ...prev, threeThirtyFtSec: v }))
                        }
                        className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="wiz-1000ft" className="block text-[11px] text-zinc-300 mb-1">
                        1000 ft (s)
                      </label>
                      <NumericDraftInput
                        id="wiz-1000ft"
                        min={0}
                        max={45}
                        value={dragBaseline.thousandFtSec ?? 0}
                        onChangeValue={(v) =>
                          setDragBaseline((prev) => ({ ...prev, thousandFtSec: v }))
                        }
                        className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="wiz-rt" className="block text-[11px] text-zinc-300 mb-1">
                        R/T (s)
                      </label>
                      <NumericDraftInput
                        id="wiz-rt"
                        min={0}
                        max={10}
                        value={dragBaseline.reactionTimeSec ?? 0}
                        onChangeValue={(v) =>
                          setDragBaseline((prev) => ({ ...prev, reactionTimeSec: v }))
                        }
                        className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {goal === 'track' && (
                <div className="mt-5 p-4 rounded-md bg-[#18181b] border border-orange-500/40 space-y-3">
                  <div>
                    <h2 className="font-display font-semibold text-sm text-orange-300">
                      {t.wizard.trackBaselineTitle}
                    </h2>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      {t.wizard.trackBaselineDesc}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="wiz-track-lap" className="block text-[11px] text-zinc-300 mb-1">
                        {lang === 'en' ? 'Best Lap (s)' : 'Best Lap (detik)'}
                      </label>
                      <NumericDraftInput
                        id="wiz-track-lap"
                        min={0}
                        max={900}
                        value={trackBaseline.bestLapSec}
                        onChangeValue={(v) =>
                          setTrackBaseline((prev) => ({ ...prev, bestLapSec: v }))
                        }
                        className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="wiz-track-spd" className="block text-[11px] text-zinc-300 mb-1">
                        {lang === 'en' ? 'Top Straight Speed (km/h)' : 'Top Speed Trek Lurus (km/h)'}
                      </label>
                      <NumericDraftInput
                        id="wiz-track-spd"
                        min={0}
                        max={600}
                        value={trackBaseline.topSpeedKmh}
                        onChangeValue={(v) =>
                          setTrackBaseline((prev) => ({ ...prev, topSpeedKmh: v }))
                        }
                        className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="wiz-track-g" className="block text-[11px] text-zinc-300 mb-1">
                        {lang === 'en' ? 'Peak Cornering G' : 'Grip Tikungan Maks (G)'}
                      </label>
                      <NumericDraftInput
                        id="wiz-track-g"
                        min={0}
                        max={5}
                        value={trackBaseline.peakLateralG}
                        onChangeValue={(v) =>
                          setTrackBaseline((prev) => ({ ...prev, peakLateralG: v }))
                        }
                        className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {goal === 'drift' && (
                <div className="mt-5 p-4 rounded-md bg-[#18181b] border border-orange-500/40 space-y-3">
                  <div>
                    <h2 className="font-display font-semibold text-sm text-orange-300">
                      {t.wizard.driftBaselineTitle}
                    </h2>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      {t.wizard.driftBaselineDesc}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="wiz-drift-score" className="block text-[11px] text-zinc-300 mb-1">
                        {lang === 'en' ? 'Best Drift Score (pts)' : 'Skor Drift Terbaik (poin)'}
                      </label>
                      <NumericDraftInput
                        id="wiz-drift-score"
                        min={0}
                        max={500000}
                        value={driftBaseline.bestScorePts}
                        onChangeValue={(v) =>
                          setDriftBaseline((prev) => ({ ...prev, bestScorePts: v }))
                        }
                        className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="wiz-drift-angle" className="block text-[11px] text-zinc-300 mb-1">
                        {lang === 'en' ? 'Peak Slip Angle (°)' : 'Sudut Drift Maks (°)'}
                      </label>
                      <NumericDraftInput
                        id="wiz-drift-angle"
                        min={0}
                        max={90}
                        value={driftBaseline.peakAngleDeg}
                        onChangeValue={(v) =>
                          setDriftBaseline((prev) => ({ ...prev, peakAngleDeg: v }))
                        }
                        className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="wiz-drift-entry" className="block text-[11px] text-zinc-300 mb-1">
                        {lang === 'en' ? 'Corner Entry Speed (km/h)' : 'Kecepatan Masuk Tikungan (km/h)'}
                      </label>
                      <NumericDraftInput
                        id="wiz-drift-entry"
                        min={0}
                        max={400}
                        value={driftBaseline.entrySpeedKmh}
                        onChangeValue={(v) =>
                          setDriftBaseline((prev) => ({ ...prev, entrySpeedKmh: v }))
                        }
                        className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {goal === 'rally' && (
                <div className="mt-5 p-4 rounded-md bg-[#18181b] border border-orange-500/40 space-y-3">
                  <div>
                    <h2 className="font-display font-semibold text-sm text-orange-300">
                      {t.wizard.rallyBaselineTitle}
                    </h2>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      {t.wizard.rallyBaselineDesc}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="wiz-rally-stage" className="block text-[11px] text-zinc-300 mb-1">
                        {lang === 'en' ? 'Stage Time (s)' : 'Waktu Stage (detik)'}
                      </label>
                      <NumericDraftInput
                        id="wiz-rally-stage"
                        min={0}
                        max={1800}
                        value={rallyBaseline.stageTimeSec}
                        onChangeValue={(v) =>
                          setRallyBaseline((prev) => ({ ...prev, stageTimeSec: v }))
                        }
                        className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="wiz-rally-avg" className="block text-[11px] text-zinc-300 mb-1">
                        {lang === 'en' ? 'Avg Stage Speed (km/h)' : 'Rata-rata Kecepatan (km/h)'}
                      </label>
                      <NumericDraftInput
                        id="wiz-rally-avg"
                        min={0}
                        max={350}
                        value={rallyBaseline.avgSpeedKmh}
                        onChangeValue={(v) =>
                          setRallyBaseline((prev) => ({ ...prev, avgSpeedKmh: v }))
                        }
                        className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="wiz-rally-top" className="block text-[11px] text-zinc-300 mb-1">
                        {lang === 'en' ? 'Max Gravel Speed (km/h)' : 'Top Speed Gravel (km/h)'}
                      </label>
                      <NumericDraftInput
                        id="wiz-rally-top"
                        min={0}
                        max={400}
                        value={rallyBaseline.topJumpSpeedKmh}
                        onChangeValue={(v) =>
                          setRallyBaseline((prev) => ({ ...prev, topJumpSpeedKmh: v }))
                        }
                        className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div>
              <h1 className="font-display text-2xl md:text-3xl font-bold text-zinc-100">
                {t.wizard.step3Title}
              </h1>
              <p className="text-sm text-zinc-300 mt-1.5">
                {t.wizard.step3Desc}
              </p>

              <div className="grid md:grid-cols-3 gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => setDataSource('manual')}
                  className={`text-left p-4 rounded-md border transition-colors cursor-pointer ${
                    dataSource === 'manual'
                      ? 'bg-orange-500/12 border-orange-500 text-zinc-100'
                      : 'bg-[#18181b] border-zinc-700 hover:border-zinc-500 text-zinc-200'
                  }`}
                >
                  <Sliders className="w-5 h-5 text-orange-400 mb-2" />
                  <span className="block font-display font-semibold text-base">
                    {t.wizard.manualTitle}
                  </span>
                  <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                    {t.wizard.manualDesc}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setDataSource('import_pc')}
                  className={`text-left p-4 rounded-md border transition-colors cursor-pointer ${
                    dataSource === 'import_pc'
                      ? 'bg-orange-500/12 border-orange-500 text-zinc-100'
                      : 'bg-[#18181b] border-zinc-700 hover:border-zinc-500 text-zinc-200'
                  }`}
                >
                  <FileJson className="w-5 h-5 text-orange-400 mb-2" />
                  <span className="block font-display font-semibold text-base">
                    {t.wizard.importTitle}
                  </span>
                  <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                    {t.wizard.importDesc}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setDataSource('udp')}
                  className={`text-left p-4 rounded-md border transition-colors cursor-pointer ${
                    dataSource === 'udp'
                      ? 'bg-orange-500/12 border-orange-500 text-zinc-100'
                      : 'bg-[#18181b] border-zinc-700 hover:border-zinc-500 text-zinc-200'
                  }`}
                >
                  <Radio className="w-5 h-5 text-emerald-400 mb-2" />
                  <span className="block font-display font-semibold text-base">
                    {t.wizard.udpTitle}
                  </span>
                  <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                    {t.wizard.udpDesc}
                  </p>
                </button>
              </div>

              {dataSource === 'import_pc' && (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={handleDrop}
                  className={`mt-5 border border-dashed rounded-md p-5 text-center transition-colors ${
                    dragOver
                      ? 'border-orange-500 bg-orange-500/10'
                      : 'border-zinc-600 bg-[#18181b]'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pc,.json,application/json"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handlePcFile(file);
                    }}
                  />
                  <Upload className="w-6 h-6 text-zinc-400 mx-auto mb-2" />
                  <p className="text-sm text-zinc-200">
                    {t.wizard.dropPrefix}
                    <span className="font-mono text-orange-400">.pc</span>
                    {t.wizard.dropSuffix}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3.5 py-2 text-xs font-medium rounded bg-orange-500 text-[#18181b] hover:bg-orange-400 transition-colors cursor-pointer"
                    >
                      {t.wizard.pickFileBtn}
                    </button>
                    <button
                      type="button"
                      onClick={handleUseSamplePc}
                      className="px-3.5 py-2 text-xs font-medium rounded border border-zinc-600 text-zinc-200 hover:border-zinc-400 transition-colors cursor-pointer"
                    >
                      {t.wizard.trySampleBtn}
                    </button>
                  </div>

                  {parsedPc && (
                    <div className="mt-4 text-left text-xs bg-[#121215] border border-zinc-700 rounded p-3">
                      {parsedPc.success ? (
                        <p className="text-emerald-400">
                          {t.wizard.parsedOk(parsedPc.fileName, parsedPc.matchedFields.length)}
                        </p>
                      ) : (
                        <p className="text-red-400">{parsedPc.error}</p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Wizard footer controls */}
          <div className="mt-8 pt-5 border-t border-zinc-700 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              disabled={step === 0}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded border border-zinc-600 text-zinc-200 hover:border-zinc-400 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              {t.wizard.previous}
            </button>

            <div className="text-xs text-zinc-400 hidden sm:block font-mono">
              {aspiration.toUpperCase()} · {drivetrain.toUpperCase()} ·{' '}
              {t.goal[goal]?.short ?? GOAL_OPTIONS.find((g) => g.id === goal)?.short}
            </div>

            {step < 3 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(3, s + 1))}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded bg-orange-500 text-[#18181b] hover:bg-orange-400 transition-colors cursor-pointer"
              >
                {t.wizard.next}
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinish}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded bg-orange-500 text-[#18181b] hover:bg-orange-400 transition-colors cursor-pointer"
              >
                {effectiveFinishLabel}
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
