import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileJson,
  Gauge,
  Radio,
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
  DrivetrainType,
  ParsedPcResult,
  VehicleSetup,
} from '../types/tuning';
import { APP_VERSION } from '../utils/appUpdate';
import { parseBeamNgPcJson } from '../utils/pcParser';

interface OnboardingWizardProps {
  initialSetup: VehicleSetup;
  initialDragBaseline?: DragTimeMetrics & { notes: string };
  cancelLabel?: string;
  finishLabel?: string;
  onComplete: (
    setup: VehicleSetup,
    pcImport?: ParsedPcResult,
    dragBaseline?: DragTimeMetrics & { notes: string }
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
  cancelLabel = 'Kembali ke Garasi',
  finishLabel = 'Simpan & Buka Proyek',
  onComplete,
  onCancel,
}: OnboardingWizardProps) {
  const [step, setStep] = useState(0);
  const [carName, setCarName] = useState(initialSetup.carName || 'Hirochi Sunburst');
  const [aspiration, setAspiration] = useState<AspirationType>(initialSetup.aspiration);
  const [dieselHasTurbo, setDieselHasTurbo] = useState<boolean>(
    initialSetup.dieselHasTurbo ?? true
  );
  const [drivetrain, setDrivetrain] = useState<DrivetrainType>(initialSetup.drivetrain);
  const [goal, setGoal] = useState<BuildGoalType>(initialSetup.goal);
  const [dataSource, setDataSource] = useState<DataSourceType>(initialSetup.dataSource);
  const [dragBaseline, setDragBaseline] = useState<DragTimeMetrics & { notes: string }>(
    initialDragBaseline ?? {
      quarterMileSec: 10.65,
      trapSpeedKmh: 214,
      zeroToHundredSec: 3.18,
      sixtyFtSec: 1.76,
      notes: 'Baseline awal sebelum tuning',
    }
  );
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

  const handleFinish = () => {
    onComplete(
      {
        carName: carName.trim() || 'Setup BeamNG',
        aspiration,
        drivetrain,
        goal,
        dataSource,
        dieselHasTurbo: aspiration === 'diesel' ? dieselHasTurbo : undefined,
      },
      dataSource === 'import_pc' && parsedPc?.success ? parsedPc : undefined,
      goal === 'drag' ? dragBaseline : undefined
    );
  };

  return (
    <div className="min-h-screen bg-[#18181b] text-zinc-100 flex flex-col justify-between">
      <header className="border-b border-zinc-800 px-6 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded bg-orange-500 flex items-center justify-center text-[#18181b] shrink-0">
            <Gauge className="w-5 h-5" />
          </div>
          <span className="font-display font-bold text-lg tracking-wide text-zinc-100 whitespace-nowrap">
            BeamNG RLS Mechanic Companion
          </span>
          <span className="hidden md:inline-block font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-zinc-400 whitespace-nowrap">
            v{APP_VERSION}
          </span>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="text-sm text-zinc-300 hover:text-white px-3 py-1.5 rounded border border-zinc-700 hover:border-zinc-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {cancelLabel}
          </button>
        )}
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-6 py-10 flex flex-col justify-center">
        {/* Progress header */}
        <div className="mb-8">
          <div className="flex items-center justify-between text-xs text-zinc-400 mb-3">
            <span className="font-mono tabular-nums">
              Langkah {step + 1} dari 4 · {STEP_TITLES[step]}
            </span>
            <span>Mode 100% Offline</span>
          </div>
          <div className="grid grid-cols-4 gap-2" role="tablist" aria-label="Tahap setup mobil">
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
                        : 'text-zinc-500'
                  }`}
                >
                  {idx + 1}. {title}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Panel content */}
        <section className="bg-[#27272a] border border-zinc-700 rounded-lg p-6 md:p-8">
          {step === 0 && (
            <div>
              <h1 className="font-display text-2xl md:text-3xl font-bold text-zinc-100 text-balance">
                Mesin apa yang lagi kamu racik?
              </h1>
              <p className="text-sm text-zinc-300 mt-1.5 max-w-2xl">
                Pilih jenis mesin & aspirasi supaya Teman Mekanik bisa menghitung target AFR, boost, ignition, dan rasio gigi yang pas.
              </p>

              <div className="mt-5 mb-6 max-w-md">
                <label htmlFor="car-name-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Nama Mobil / Proyek (opsional)
                </label>
                <input
                  id="car-name-input"
                  type="text"
                  value={carName}
                  onChange={(e) => setCarName(e.target.value)}
                  placeholder="Contoh: Sunburst Rally, Gavril T-Series"
                  className="w-full h-10 px-3 rounded bg-[#121215] border border-zinc-700 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-orange-500 outline-none"
                />
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {ASPIRATION_OPTIONS.map((opt) => {
                  const active = aspiration === opt.id;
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
                          {opt.label}
                        </span>
                        {active && <Check className="w-4 h-4 text-orange-400 shrink-0" />}
                      </div>
                      <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                        {opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>

              {aspiration === 'diesel' && (
                <div className="mt-5 pt-4 border-t border-zinc-700 flex flex-wrap items-center gap-3">
                  <span className="text-sm text-zinc-300">Konfigurasi Diesel:</span>
                  <button
                    type="button"
                    onClick={() => setDieselHasTurbo(true)}
                    className={`px-3 py-1.5 text-xs font-medium rounded border cursor-pointer ${
                      dieselHasTurbo
                        ? 'bg-orange-500/15 border-orange-500 text-orange-200'
                        : 'bg-[#18181b] border-zinc-700 text-zinc-300 hover:border-zinc-500'
                    }`}
                  >
                    Turbo Diesel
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
                    Non-Turbo (Naturally Aspirated)
                  </button>
                </div>
              )}
            </div>
          )}

          {step === 1 && (
            <div>
              <h1 className="font-display text-2xl md:text-3xl font-bold text-zinc-100">
                Penggerak rodanya apa?
              </h1>
              <p className="text-sm text-zinc-300 mt-1.5">
                Drivetrain menentukan aturan keseimbangan tekanan ban, distribusi spring, serta saran traksi saat launch.
              </p>

              <div className="grid md:grid-cols-2 gap-4 mt-6">
                {DRIVETRAIN_OPTIONS.map((opt) => {
                  const active = drivetrain === opt.id;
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
                          {opt.short}
                        </span>
                        {active && <Check className="w-4 h-4 text-orange-400" />}
                      </div>
                      <span className="block text-xs text-zinc-300 mt-0.5">{opt.label}</span>
                      <p className="text-xs text-zinc-400 mt-3 leading-relaxed">
                        {opt.desc}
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
                Mobil ini mau dipakai buat apa?
              </h1>
              <p className="text-sm text-zinc-300 mt-1.5">
                Setiap tujuan punya target spring rate, camber, tekanan ban, dan evaluasi rasio gigi yang berbeda jauh.
              </p>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-6">
                {GOAL_OPTIONS.map((opt) => {
                  const active = goal === opt.id;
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
                          {opt.label}
                        </span>
                        {active && <Check className="w-4 h-4 text-orange-400 shrink-0" />}
                      </div>
                      <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                        {opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>

              {goal === 'drag' && (
                <div className="mt-5 p-4 rounded-md bg-[#18181b] border border-orange-500/40 space-y-3">
                  <div>
                    <h2 className="font-display font-semibold text-sm text-orange-300">
                      Data Awal Drag Race (Opsional · untuk perbandingan Before / After)
                    </h2>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Isi best time mobilmu sekarang biar nanti langsung bisa dibandingkan &amp; dibalapkan di tab Drag Lab.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label htmlFor="wiz-et" className="block text-[11px] text-zinc-300 mb-1">
                        1/4 Mile ET (s)
                      </label>
                      <input
                        id="wiz-et"
                        type="number"
                        step={0.01}
                        min={3}
                        max={30}
                        value={dragBaseline.quarterMileSec}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v) && v > 0) {
                            setDragBaseline((prev) => ({ ...prev, quarterMileSec: v }));
                          }
                        }}
                        className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="wiz-trap" className="block text-[11px] text-zinc-300 mb-1">
                        Trap (km/h)
                      </label>
                      <input
                        id="wiz-trap"
                        type="number"
                        step={1}
                        min={60}
                        max={550}
                        value={dragBaseline.trapSpeedKmh}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v) && v > 0) {
                            setDragBaseline((prev) => ({ ...prev, trapSpeedKmh: v }));
                          }
                        }}
                        className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="wiz-60ft" className="block text-[11px] text-zinc-300 mb-1">
                        60ft (s)
                      </label>
                      <input
                        id="wiz-60ft"
                        type="number"
                        step={0.01}
                        min={0.7}
                        max={5}
                        value={dragBaseline.sixtyFtSec}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v) && v > 0) {
                            setDragBaseline((prev) => ({ ...prev, sixtyFtSec: v }));
                          }
                        }}
                        className="w-full h-9 px-2.5 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-zinc-100 focus:border-orange-500 outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="wiz-0100" className="block text-[11px] text-zinc-300 mb-1">
                        0–100 km/h (s)
                      </label>
                      <input
                        id="wiz-0100"
                        type="number"
                        step={0.01}
                        min={0.5}
                        max={18}
                        value={dragBaseline.zeroToHundredSec}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v) && v > 0) {
                            setDragBaseline((prev) => ({ ...prev, zeroToHundredSec: v }));
                          }
                        }}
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
                Mau mulai dari sumber data mana?
              </h1>
              <p className="text-sm text-zinc-300 mt-1.5">
                Kamu bisa langsung geser slider dengan preset default, upload file konfigurasi .pc BeamNG, atau pantau Live UDP Telemetry.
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
                    Input Manual
                  </span>
                  <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                    Mulai pakai angka preset optimal sesuai build yang baru kamu pilih.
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
                    Import File .pc BeamNG
                  </span>
                  <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                    Drag-and-drop JSON .pc untuk langsung isi spring, camber, tekanan ban, dan gigi.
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
                    Live UDP Telemetry
                  </span>
                  <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                    Langsung buka tab monitor OBD Scanner & Auto-Tune Live via UDP BeamNG.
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
                    Tarik & lepas file <span className="font-mono text-orange-400">.pc</span> di sini, atau
                  </p>
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3.5 py-2 text-xs font-medium rounded bg-orange-500 text-[#18181b] hover:bg-orange-400 transition-colors cursor-pointer"
                    >
                      Pilih File .pc / JSON
                    </button>
                    <button
                      type="button"
                      onClick={handleUseSamplePc}
                      className="px-3.5 py-2 text-xs font-medium rounded border border-zinc-600 text-zinc-200 hover:border-zinc-400 transition-colors cursor-pointer"
                    >
                      Coba File Contoh (.pc)
                    </button>
                  </div>

                  {parsedPc && (
                    <div className="mt-4 text-left text-xs bg-[#121215] border border-zinc-700 rounded p-3">
                      {parsedPc.success ? (
                        <p className="text-emerald-400">
                          Berhasil membaca {parsedPc.fileName}: {parsedPc.matchedFields.length} parameter tuning siap diisi otomatis.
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
              Sebelumnya
            </button>

            <div className="text-xs text-zinc-400 hidden sm:block font-mono">
              {aspiration.toUpperCase()} · {drivetrain.toUpperCase()} ·{' '}
              {GOAL_OPTIONS.find((g) => g.id === goal)?.short}
            </div>

            {step < 3 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(3, s + 1))}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded bg-orange-500 text-[#18181b] hover:bg-orange-400 transition-colors cursor-pointer"
              >
                Lanjut
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinish}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded bg-orange-500 text-[#18181b] hover:bg-orange-400 transition-colors cursor-pointer"
              >
                {finishLabel}
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
