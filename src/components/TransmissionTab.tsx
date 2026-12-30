import { useMemo, useState } from 'react';
import { MessageCircle, RotateCcw, Sliders, Truck } from 'lucide-react';
import {
  GEAR_COUNT_OPTIONS,
  TRANSMISSION_TYPE_OPTIONS,
} from '../data/presets';
import {
  DifferentialTune,
  GearCount,
  OptimizationState,
  TransmissionTune,
  TransmissionType,
  VehicleSetup,
} from '../types/tuning';
import {
  buildGearTable,
  calcRpmAtSpeed,
  calcTireCircumferenceFromSpec,
  resizeGearRatios,
} from '../utils/physics';
import { useI18n } from '../i18n/I18nContext';
import { SliderControl } from './SliderControl';

interface TransmissionTabProps {
  setup: VehicleSetup;
  values: TransmissionTune;
  defaults: TransmissionTune;
  differentials: DifferentialTune;
  defaultDifferentials: DifferentialTune;
  optimization?: OptimizationState;
  onAskMechanic?: () => void;
  onChange: (patch: Partial<TransmissionTune>) => void;
  onChangeDifferentials: (patch: Partial<DifferentialTune>) => void;
  onReset: () => void;
}

export function TransmissionTab({
  setup,
  values,
  differentials,
  defaultDifferentials,
  optimization,
  onAskMechanic,
  onChange,
  onChangeDifferentials,
  onReset,
}: TransmissionTabProps) {
  const { lang } = useI18n();
  const en = lang === 'en';
  const optActive = Boolean(optimization?.requested);
  const diffBand = (key: 'centerTorqueSplitPct' | 'centerPowerLockPct' | 'rearPowerLockPct') => {
    if (!optActive) return { idealMin: undefined, idealMax: undefined };
    return optimization?.customBands?.[key] ?? { idealMin: undefined, idealMax: undefined };
  };
  const locale = en ? 'en-US' : 'id-ID';
  const [tireWidth, setTireWidth] = useState(245);
  const [tireAspect, setTireAspect] = useState(40);
  const [tireRim, setTireRim] = useState(18);
  const [linkAxleFd, setLinkAxleFd] = useState(true);

  const isAllWheel = setup.drivetrain === 'awd' || setup.drivetrain === '4wd';
  const fdMismatch =
    differentials.hasRaceDiff &&
    isAllWheel &&
    Math.abs(differentials.frontFinalDrive - differentials.rearFinalDrive) > 0.01;

  const handleFrontFinalDriveChange = (val: number) => {
    const fd = Number(val.toFixed(2));
    if (isAllWheel && linkAxleFd) {
      onChangeDifferentials({ frontFinalDrive: fd, rearFinalDrive: fd });
      onChange({ finalDrive: fd });
    } else {
      onChangeDifferentials({ frontFinalDrive: fd });
      onChange({ finalDrive: fd });
    }
  };

  const handleRearFinalDriveChange = (val: number) => {
    const fd = Number(val.toFixed(2));
    if (isAllWheel && linkAxleFd) {
      onChangeDifferentials({ frontFinalDrive: fd, rearFinalDrive: fd });
      onChange({ finalDrive: fd });
    } else {
      onChangeDifferentials({ rearFinalDrive: fd });
      if (setup.drivetrain === 'rwd') {
        onChange({ finalDrive: fd });
      }
    }
  };

  const handleMatchAxleFinalDrive = () => {
    const fd = Number(differentials.frontFinalDrive.toFixed(2));
    onChangeDifferentials({ frontFinalDrive: fd, rearFinalDrive: fd });
    onChange({ finalDrive: fd });
    setLinkAxleFd(true);
  };

  const gearTable = useMemo(() => buildGearTable(values), [values]);
  const topRow = gearTable[gearTable.length - 1];
  const firstForward = gearTable.find((r) => !r.isCrawler) ?? gearTable[0];
  const cruiseRpm = Math.round(
    calcRpmAtSpeed(
      values.cruiseSpeedKmh,
      values.tireCircumferenceM,
      topRow?.effectiveRatio ?? 0.8,
      values.finalDrive
    )
  );
  const isHeavyMode = values.type === 'heavy_truck' || values.gearCount >= 10;

  const handleTypeChange = (type: TransmissionType) => {
    let nextCount: GearCount = values.gearCount;
    if (type === 'heavy_truck' && values.gearCount < 10) {
      nextCount = 12;
    }
    const nextRatios = resizeGearRatios(
      values.gearRatios,
      nextCount,
      type === 'heavy_truck'
    );
    onChange({
      type,
      gearCount: nextCount,
      gearRatios: nextRatios,
      heavyTruck: {
        ...values.heavyTruck,
        useCrawler: type === 'heavy_truck',
      },
    });
  };

  const handleGearCountChange = (gearCount: GearCount) => {
    const nextRatios = resizeGearRatios(
      values.gearRatios,
      gearCount,
      values.type === 'heavy_truck'
    );
    onChange({
      gearCount,
      gearRatios: nextRatios,
    });
  };

  const handleRatioChange = (idx: number, ratio: number) => {
    if (!Number.isFinite(ratio) || ratio <= 0) return;
    const next = [...values.gearRatios];
    next[idx] = Number(ratio.toFixed(2));
    onChange({ gearRatios: next });
  };

  const applyTireCalc = () => {
    const circ = calcTireCircumferenceFromSpec(tireWidth, tireAspect, tireRim);
    onChange({ tireCircumferenceM: circ });
  };

  // SVG chart dimensions (RPM vs Speed sawtooth)
  const maxChartSpeed = Math.max(
    120,
    ...gearTable.map((g) => g.maxSpeedKmh)
  );
  const maxChartRpm = Math.max(values.redlineRpm * 1.05, 1000);
  const chartW = 720;
  const chartH = 220;
  const padL = 52;
  const padR = 36;
  const padT = 18;
  const padB = 34;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const xPos = (spd: number) => padL + (Math.min(spd, maxChartSpeed) / maxChartSpeed) * plotW;
  const yPos = (rpm: number) => padT + plotH - (Math.min(rpm, maxChartRpm) / maxChartRpm) * plotH;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-800">
        <div>
          <h2 className="font-display text-xl font-bold text-zinc-50">
            {en ? 'Transmission & Gear Ratio Calculator' : 'Transmisi & Kalkulator Rasio Gigi Dinamis'}
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            {optActive
              ? en
                ? `Gear ratios and differentials tailored${optimization?.targetSummary ? ` for ${optimization.targetSummary}` : ''}.`
                : `Rasio gigi & differential disesuaikan${optimization?.targetSummary ? ` untuk ${optimization.targetSummary}` : ''}.`
              : en
                ? 'Input your current gear ratios, final drive, and differential sliders. Ask Mechanic Buddy when you want target optimization.'
                : 'Isi rasio gigi, final drive, dan differential mobil kamu sekarang. Minta Teman Mekanik kalau mau diracik sesuai target.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!optActive && onAskMechanic && (
            <button
              type="button"
              onClick={onAskMechanic}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-emerald-500/15 border border-emerald-500/60 text-emerald-300 hover:bg-emerald-500 hover:text-[#101013] transition-colors cursor-pointer"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              {en ? 'Ask Mechanic for Target' : 'Minta Racikan Mekanik'}
            </button>
          )}
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-zinc-700 bg-[#1a1a20] text-zinc-200 hover:border-orange-500 hover:text-orange-300 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {en ? 'Reset Transmission' : 'Reset Transmisi'}
          </button>
        </div>
      </div>

      {/* Selector panel */}
      <section className="cockpit-card p-5 space-y-5">
        <div className="grid md:grid-cols-2 lg:grid-cols-5 gap-4">
          <div>
            <label htmlFor="trans-type-select" className="block text-xs font-medium text-zinc-300 mb-1.5">
              {en ? 'Transmission Type' : 'Jenis Transmisi'}
            </label>
            <select
              id="trans-type-select"
              value={values.type}
              onChange={(e) => handleTypeChange(e.target.value as TransmissionType)}
              className="w-full h-9 px-2.5 rounded bg-[#0c0c0f] border border-zinc-700 text-xs text-zinc-100 focus:border-orange-500 outline-none cursor-pointer"
            >
              {TRANSMISSION_TYPE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="gear-count-select" className="block text-xs font-medium text-zinc-300 mb-1.5">
              {en ? 'Gear Count' : 'Jumlah Gigi'}
            </label>
            <select
              id="gear-count-select"
              value={values.gearCount}
              onChange={(e) => handleGearCountChange(Number(e.target.value) as GearCount)}
              className="w-full h-9 px-3 rounded bg-[#0c0c0f] border border-zinc-700 text-sm font-mono text-zinc-100 focus:border-orange-500 outline-none cursor-pointer"
            >
              {GEAR_COUNT_OPTIONS.map((g) => (
                <option key={g} value={g}>
                  {g} Speed
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="final-drive-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Final Drive Ratio
            </label>
            <input
              id="final-drive-input"
              type="number"
              step={0.05}
              min={1.5}
              max={7.5}
              value={values.finalDrive}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v > 0) {
                  const fd = Number(v.toFixed(2));
                  onChange({ finalDrive: fd });
                  if (differentials.hasRaceDiff && (linkAxleFd || !isAllWheel)) {
                    onChangeDifferentials({ frontFinalDrive: fd, rearFinalDrive: fd });
                  }
                }
              }}
              className="w-full h-9 px-3 rounded bg-[#121215] border border-zinc-700 text-sm font-mono tabular-nums text-zinc-100 focus:border-orange-500 outline-none"
            />
          </div>

          <div>
            <label htmlFor="reverse-ratio-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Reverse Gear Ratio
            </label>
            <input
              id="reverse-ratio-input"
              type="number"
              step={0.05}
              min={1.0}
              max={8.0}
              value={values.reverseRatio}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v > 0) onChange({ reverseRatio: Number(v.toFixed(2)) });
              }}
              className="w-full h-9 px-3 rounded bg-[#121215] border border-zinc-700 text-sm font-mono tabular-nums text-zinc-100 focus:border-orange-500 outline-none"
            />
          </div>

          <div>
            <label htmlFor="tire-circ-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
              {en ? 'Tire Circumference (m)' : 'Keliling Ban (meter)'}
            </label>
            <input
              id="tire-circ-input"
              type="number"
              step={0.01}
              min={1.2}
              max={4.5}
              value={values.tireCircumferenceM}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v > 0) onChange({ tireCircumferenceM: v });
              }}
              className="w-full h-9 px-3 rounded bg-[#121215] border border-zinc-700 text-sm font-mono tabular-nums text-zinc-100 focus:border-orange-500 outline-none"
            />
          </div>
        </div>

        {/* RPM & Hauling settings */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-zinc-700">
          <div>
            <label htmlFor="redline-rpm-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Redline RPM
            </label>
            <input
              id="redline-rpm-input"
              type="number"
              step={100}
              min={1500}
              max={18000}
              value={values.redlineRpm}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 1000) onChange({ redlineRpm: v });
              }}
              className="w-full h-9 px-3 rounded bg-[#121215] border border-zinc-700 text-sm font-mono tabular-nums text-zinc-100 focus:border-orange-500 outline-none"
            />
          </div>

          <div>
            <label htmlFor="shift-rpm-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Upshift RPM
            </label>
            <input
              id="shift-rpm-input"
              type="number"
              step={100}
              min={1000}
              max={18000}
              value={values.shiftRpm}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 1000) onChange({ shiftRpm: v });
              }}
              className="w-full h-9 px-3 rounded bg-[#121215] border border-zinc-700 text-sm font-mono tabular-nums text-zinc-100 focus:border-orange-500 outline-none"
            />
          </div>

          <div>
            <label htmlFor="cruise-speed-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
              {en ? 'Cruise Speed (km/h)' : 'Kecepatan Cruise (km/h)'}
            </label>
            <input
              id="cruise-speed-input"
              type="number"
              step={5}
              min={40}
              max={200}
              value={values.cruiseSpeedKmh}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v > 0) onChange({ cruiseSpeedKmh: v });
              }}
              className="w-full h-9 px-3 rounded bg-[#0c0c0f] border border-zinc-700 text-sm font-mono tabular-nums text-zinc-100 focus:border-orange-500 outline-none"
            />
          </div>

          <div>
            <label htmlFor="cargo-weight-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
              {en ? 'Cargo Weight (tons)' : 'Bobot Kargo (ton)'} {setup.goal === 'daily_cargo' ? (en ? '· Active' : '· Dievaluasi') : ''}
            </label>
            <input
              id="cargo-weight-input"
              type="number"
              step={0.5}
              min={0}
              max={60}
              value={values.cargoWeightTons}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 0) onChange({ cargoWeightTons: v });
              }}
              className="w-full h-9 px-3 rounded bg-[#121215] border border-zinc-700 text-sm font-mono tabular-nums text-zinc-100 focus:border-orange-500 outline-none"
            />
          </div>
        </div>

        {/* Tire circumference helper */}
        <div className="pt-4 border-t border-zinc-800 flex flex-wrap items-end gap-3">
          <span className="text-xs text-zinc-400 mr-1 pb-2">
            {en ? 'Calc circumference:' : 'Hitung keliling ban:'}
          </span>
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              aria-label={en ? 'Tire width mm' : 'Lebar ban mm'}
              value={tireWidth}
              onChange={(e) => setTireWidth(Number(e.target.value))}
              className="w-16 h-8 px-2 rounded bg-[#0c0c0f] border border-zinc-700 text-xs font-mono text-zinc-100"
            />
            <span className="text-zinc-500 text-xs">/</span>
            <input
              type="number"
              aria-label={en ? 'Tire aspect ratio percent' : 'Aspek rasio ban persen'}
              value={tireAspect}
              onChange={(e) => setTireAspect(Number(e.target.value))}
              className="w-14 h-8 px-2 rounded bg-[#0c0c0f] border border-zinc-700 text-xs font-mono text-zinc-100"
            />
            <span className="text-zinc-500 text-xs">R</span>
            <input
              type="number"
              aria-label={en ? 'Rim diameter inches' : 'Diameter velg inci'}
              value={tireRim}
              onChange={(e) => setTireRim(Number(e.target.value))}
              className="w-14 h-8 px-2 rounded bg-[#0c0c0f] border border-zinc-700 text-xs font-mono text-zinc-100"
            />
          </div>
          <button
            type="button"
            onClick={applyTireCalc}
            className="h-8 px-3 rounded text-xs font-medium bg-zinc-800 border border-zinc-700 hover:border-orange-500 text-zinc-100 transition-colors cursor-pointer"
          >
            {en ? 'Apply Tire Size' : 'Pakai Ukuran Ban'}
          </button>
          <span className="text-xs text-zinc-400 font-mono pb-1.5 ml-auto">
            Speed = (RPM × {values.tireCircumferenceM} × 60) / ({en ? 'Gear' : 'Gigi'} × {values.finalDrive} × 1000)
          </span>
        </div>

        {/* Heavy Truck Range / Splitter Box */}
        {isHeavyMode && (
          <div className="pt-4 border-t border-zinc-700 space-y-3">
            <div className="flex items-center gap-2">
              <Truck className="w-4 h-4 text-orange-400" />
              <h3 className="font-display font-semibold text-sm text-zinc-100">
                Heavy Truck Range / Splitter Box & Crawler Gear
              </h3>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
              <div>
                <span className="block text-xs text-zinc-400 mb-1.5">Range Box</span>
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#121215] border border-zinc-700 rounded">
                  <button
                    type="button"
                    onClick={() =>
                      onChange({ heavyTruck: { ...values.heavyTruck, rangeMode: 'low' } })
                    }
                    className={`py-1.5 text-xs font-medium rounded cursor-pointer ${
                      values.heavyTruck.rangeMode === 'low'
                        ? 'bg-orange-500 text-[#18181b]'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    Low
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({ heavyTruck: { ...values.heavyTruck, rangeMode: 'high' } })
                    }
                    className={`py-1.5 text-xs font-medium rounded cursor-pointer ${
                      values.heavyTruck.rangeMode === 'high'
                        ? 'bg-orange-500 text-[#18181b]'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    High
                  </button>
                </div>
              </div>

              <div>
                <span className="block text-xs text-zinc-400 mb-1.5">Splitter</span>
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#121215] border border-zinc-700 rounded">
                  <button
                    type="button"
                    onClick={() =>
                      onChange({ heavyTruck: { ...values.heavyTruck, splitterMode: 'low' } })
                    }
                    className={`py-1.5 text-xs font-medium rounded cursor-pointer ${
                      values.heavyTruck.splitterMode === 'low'
                        ? 'bg-orange-500 text-[#18181b]'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    Low (Direct)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({ heavyTruck: { ...values.heavyTruck, splitterMode: 'high' } })
                    }
                    className={`py-1.5 text-xs font-medium rounded cursor-pointer ${
                      values.heavyTruck.splitterMode === 'high'
                        ? 'bg-orange-500 text-[#18181b]'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    High (Split)
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="crawler-ratio-input" className="block text-xs text-zinc-400 mb-1.5">
                  {en ? 'Crawler Gear Ratio (C)' : 'Rasio Crawler Gear (C)'}
                </label>
                <input
                  id="crawler-ratio-input"
                  type="number"
                  step={0.1}
                  min={5}
                  max={30}
                  value={values.heavyTruck.crawlerRatio}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 1) {
                      onChange({
                        heavyTruck: { ...values.heavyTruck, crawlerRatio: v },
                      });
                    }
                  }}
                  className="w-full h-9 px-3 rounded bg-[#0c0c0f] border border-zinc-700 text-sm font-mono text-zinc-100"
                />
              </div>

              <label className="flex items-center gap-2 h-9 px-3 rounded bg-[#0c0c0f] border border-zinc-700 text-xs text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={values.heavyTruck.useCrawler}
                  onChange={(e) =>
                    onChange({
                      heavyTruck: { ...values.heavyTruck, useCrawler: e.target.checked },
                    })
                  }
                  className="accent-orange-500 w-4 h-4 cursor-pointer"
                />
                {en ? 'Enable Crawler Gear (C)' : 'Aktifkan Crawler Gear (C)'}
              </label>
            </div>
          </div>
        )}
      </section>

      {/* Summary KPI strip */}
      <div className="cockpit-well grid sm:grid-cols-3 gap-3 p-4">
        <div>
          <span className="text-xs text-zinc-400 block">
            {en ? '1st-Gear Total Reduction' : 'Total Reduksi Gigi 1'}
          </span>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-zinc-50">
            {((firstForward?.effectiveRatio ?? 1) * values.finalDrive).toFixed(2)}:1
          </div>
          <span className="text-[11px] text-zinc-400">
            Max G1: {firstForward?.maxSpeedKmh ?? 0} km/h
          </span>
        </div>

        <div>
          <span className="text-xs text-zinc-400 block">
            {en ? `Cruise RPM (${values.cruiseSpeedKmh} km/h)` : `RPM Cruise (${values.cruiseSpeedKmh} km/h)`}
          </span>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-emerald-400">
            {cruiseRpm.toLocaleString(locale)} RPM
          </div>
          <span className="text-[11px] text-zinc-400">
            {en ? 'Gear' : 'Gigi'} {topRow?.gearLabel} ({topRow?.effectiveRatio.toFixed(2)})
          </span>
        </div>

        <div>
          <span className="text-xs text-zinc-400 block">
            {en ? 'Theoretical Top Speed' : 'Top Speed Teoritis'}
          </span>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-orange-400">
            {topRow?.maxSpeedKmh ?? 0} km/h
          </div>
          <span className="text-[11px] text-zinc-400">
            {topRow?.maxSpeedMph ?? 0} mph @ {values.redlineRpm.toLocaleString(locale)} RPM
          </span>
        </div>
      </div>

      {/* SVG Sawtooth RPM vs Speed Chart */}
      <section className="cockpit-card p-5">
        <h3 className="font-display font-semibold text-sm text-zinc-50 mb-3">
          {en ? 'Speed vs RPM per Gear' : 'Grafik Kecepatan vs RPM per Gigi'}
        </h3>
        <div className="overflow-x-auto">
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="w-full min-w-[520px] h-auto"
            aria-label={en ? 'RPM vs speed sawtooth chart per gear' : 'Grafik sawtooth RPM terhadap kecepatan untuk tiap gigi'}
          >
            {/* Grid lines */}
            {[0.25, 0.5, 0.75, 1].map((t) => {
              const rpmVal = Math.round(values.redlineRpm * t);
              const y = yPos(rpmVal);
              return (
                <g key={t}>
                  <line x1={padL} y1={y} x2={chartW - padR} y2={y} stroke="#3f3f46" strokeDasharray="3 4" />
                  <text x={padL - 8} y={y + 3} textAnchor="end" fill="#a1a1aa" fontSize="10" fontFamily="JetBrains Mono">
                    {rpmVal}
                  </text>
                </g>
              );
            })}
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const spd = Math.round(maxChartSpeed * t);
              const x = xPos(spd);
              return (
                <text key={t} x={x} y={chartH - 12} textAnchor="middle" fill="#a1a1aa" fontSize="10" fontFamily="JetBrains Mono">
                  {spd} km/h
                </text>
              );
            })}

            {/* Shift RPM line */}
            <line
              x1={padL}
              y1={yPos(values.shiftRpm)}
              x2={chartW - padR}
              y2={yPos(values.shiftRpm)}
              stroke="#22c55e"
              strokeWidth="1"
              strokeDasharray="6 3"
              opacity="0.7"
            />

            {/* Gear diagonal curves */}
            {gearTable.map((row, idx) => {
              const prevRow = idx > 0 ? gearTable[idx - 1] : null;
              const startRpm = prevRow?.upshiftDropRpm ?? 800;
              const startSpd =
                idx === 0
                  ? 0
                  : (startRpm * values.tireCircumferenceM * 60) /
                    (row.effectiveRatio * values.finalDrive * 1000);
              const x1 = xPos(startSpd);
              const y1 = yPos(startRpm);
              const x2 = xPos(row.maxSpeedKmh);
              const y2 = yPos(values.redlineRpm);
              return (
                <g key={row.gearLabel}>
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={row.isCrawler ? '#38bdf8' : idx === gearTable.length - 1 ? '#22c55e' : '#f97316'}
                    strokeWidth="2.2"
                  />
                  {gearTable.length <= 12 || row.isCrawler || (idx >= 3 && idx % 2 === 1) || idx === gearTable.length - 1 ? (
                    <text
                      x={x2}
                      y={y2 - 5}
                      textAnchor="middle"
                      fill="#e4e4e7"
                      fontSize="9"
                      fontFamily="JetBrains Mono"
                    >
                      {row.gearLabel}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </svg>
        </div>
      </section>

      {/* Dynamic Ratio Table */}
      <section className="cockpit-card overflow-hidden">
        <div className="px-5 py-3 border-b border-zinc-800 flex items-center justify-between">
          <h3 className="font-display font-semibold text-sm text-zinc-50">
            {en ? 'Gear Ratio Table' : 'Tabel Rasio Gigi'} ({values.gearCount} Speed{values.type === 'heavy_truck' && values.heavyTruck.useCrawler ? ' + Crawler' : ''})
          </h3>
          <span className="text-xs text-zinc-400">
            {en ? 'Edit ratios directly for live recalculation' : 'Ubah angka rasio langsung untuk recalc real-time'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#141418] text-xs text-zinc-400 border-b border-zinc-800">
              <tr>
                <th className="py-2.5 px-4 text-left font-medium">{en ? 'Gear' : 'Gigi'}</th>
                <th className="py-2.5 px-4 text-left font-medium">{en ? 'Ratio' : 'Rasio Input'}</th>
                <th className="py-2.5 px-4 text-right font-medium">{en ? 'Effective' : 'Rasio Efektif'}</th>
                <th className="py-2.5 px-4 text-right font-medium">Max km/h</th>
                <th className="py-2.5 px-4 text-right font-medium">Max mph</th>
                <th className="py-2.5 px-4 text-right font-medium">
                  {en ? `Upshift Drop (from ${values.shiftRpm})` : `Upshift Drop (dari ${values.shiftRpm})`}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 font-mono tabular-nums text-xs">
              {gearTable.map((row) => (
                <tr key={row.gearLabel} className="hover:bg-zinc-800/35">
                  <td className="py-2 px-4 font-display font-semibold text-zinc-100">
                    {row.isCrawler ? 'C (Crawler)' : `${en ? 'Gear' : 'Gigi'} ${row.gearLabel}`}
                  </td>
                  <td className="py-2 px-4">
                    {row.isCrawler ? (
                      <span className="text-sky-400">{row.ratio.toFixed(2)}</span>
                    ) : (
                      <input
                        type="number"
                        aria-label={en ? `Gear ${row.gearLabel} Ratio` : `Rasio Gigi ${row.gearLabel}`}
                        step={0.01}
                        min={0.3}
                        max={25}
                        value={row.ratio}
                        onChange={(e) =>
                          handleRatioChange(row.gearNumber - 1, Number(e.target.value))
                        }
                        className="w-20 h-7 px-2 rounded bg-[#0c0c0f] border border-zinc-700 text-zinc-100 focus:border-orange-500 outline-none"
                      />
                    )}
                  </td>
                  <td className="py-2 px-4 text-right text-zinc-300">
                    {row.effectiveRatio.toFixed(2)}
                  </td>
                  <td className="py-2 px-4 text-right text-orange-400 font-semibold">
                    {row.maxSpeedKmh.toFixed(1)} km/h
                  </td>
                  <td className="py-2 px-4 text-right text-zinc-300">
                    {row.maxSpeedMph.toFixed(1)} mph
                  </td>
                  <td className="py-2 px-4 text-right text-zinc-300">
                    {row.upshiftDropRpm !== null && row.rpmDelta !== null ? (
                      <span>
                        {row.upshiftDropRpm.toLocaleString(locale)} RPM{' '}
                        <span className="text-zinc-500">(-{row.rpmDelta.toLocaleString(locale)})</span>
                      </span>
                    ) : (
                      <span className="text-zinc-500">{en ? 'Top gear' : 'Gigi tertinggi'}</span>
                    )}
                  </td>
                </tr>
              ))}
              <tr className="hover:bg-zinc-800/35 bg-[#141418]/60">
                <td className="py-2 px-4 font-display font-semibold text-zinc-300">
                  R (Reverse)
                </td>
                <td className="py-2 px-4">
                  <input
                    type="number"
                    aria-label={en ? 'Reverse Gear Ratio' : 'Rasio Gigi Reverse'}
                    step={0.05}
                    min={1.0}
                    max={8.0}
                    value={values.reverseRatio}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v > 0) onChange({ reverseRatio: Number(v.toFixed(2)) });
                    }}
                    className="w-20 h-7 px-2 rounded bg-[#0c0c0f] border border-zinc-700 text-zinc-100 focus:border-orange-500 outline-none"
                  />
                </td>
                <td className="py-2 px-4 text-right text-zinc-400">
                  {values.reverseRatio.toFixed(2)}
                </td>
                <td className="py-2 px-4 text-right text-zinc-500">—</td>
                <td className="py-2 px-4 text-right text-zinc-500">—</td>
                <td className="py-2 px-4 text-right text-zinc-500">{en ? 'Reverse' : 'Gigi mundur'}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Race / Adjustable Differentials */}
      <section className="cockpit-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-800">
          <div className="flex items-start gap-2.5">
            <Sliders className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-display font-semibold text-base text-zinc-50">
                Differentials (Race / Adjustable LSD) — {setup.drivetrain.toUpperCase()}
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                {setup.drivetrain === 'awd' || setup.drivetrain === '4wd'
                  ? (en
                      ? 'Enable only if you installed a Race / Adjustable Differential in BeamNG. Stock diffs do not expose custom sliders.'
                      : 'Aktifkan jika mobil sudah dipasang Race / Adjustable Differential di BeamNG. Diff standar (non-race) tidak punya slider custom.')
                  : (en
                      ? 'Optional for FWD/RWD — turn on only if the car runs an adjustable Race LSD.'
                      : 'Opsional untuk FWD/RWD — nyalakan hanya jika mobil sudah pakai Race LSD yang bisa disetel manual.')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {differentials.hasRaceDiff && isAllWheel && (
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded bg-[#0c0c0f] border border-zinc-700 text-xs font-medium text-zinc-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={linkAxleFd}
                  onChange={(e) => setLinkAxleFd(e.target.checked)}
                  className="accent-orange-500 w-3.5 h-3.5 cursor-pointer"
                />
                {en ? 'Link F/R Final Drive' : 'Samakan Final Drive F/R'}
              </label>
            )}
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded bg-[#0c0c0f] border border-zinc-700 text-xs font-medium text-zinc-100 cursor-pointer select-none shrink-0">
              <input
                type="checkbox"
                checked={differentials.hasRaceDiff}
                onChange={(e) => onChangeDifferentials({ hasRaceDiff: e.target.checked })}
                className="accent-orange-500 w-4 h-4 cursor-pointer"
              />
              {en ? 'Use Race Differential' : 'Pakai Race Differential'}
            </label>
          </div>
        </div>

        {fdMismatch && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-red-500/60 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
            <span>
              <strong className="text-red-300">
                {en ? 'AWD/4WD Final Drive mismatch:' : 'Final Drive depan & belakang tidak sama:'}
              </strong>{' '}
              {en
                ? `Front ${differentials.frontFinalDrive.toFixed(2)}:1 vs Rear ${differentials.rearFinalDrive.toFixed(2)}:1 can bind or damage the center diff/transfer case.`
                : `Depan ${differentials.frontFinalDrive.toFixed(2)}:1 vs Belakang ${differentials.rearFinalDrive.toFixed(2)}:1 bisa bikin drivetrain mengunci (binding) & panas.`}
            </span>
            <button
              type="button"
              onClick={handleMatchAxleFinalDrive}
              className="px-2.5 py-1 rounded bg-red-500/20 border border-red-400/60 font-semibold text-red-100 hover:bg-red-500 hover:text-[#101013] transition-colors cursor-pointer shrink-0"
            >
              {en
                ? `Match F/R (${differentials.frontFinalDrive.toFixed(2)}:1)`
                : `Samakan F/R (${differentials.frontFinalDrive.toFixed(2)}:1)`}
            </button>
          </div>
        )}

        {!differentials.hasRaceDiff ? (
          <div className="cockpit-well p-4 text-xs text-zinc-300 leading-relaxed">
            <strong className="text-zinc-100">
              {en ? 'Differential sliders are hidden' : 'Slider differential disembunyikan'}
            </strong>{' '}
            {en ? 'because Race Differential is off.' : 'karena opsi Race Differential belum aktif.'}
            {setup.drivetrain === 'awd' || setup.drivetrain === '4wd'
              ? (en
                  ? ` Standard ${setup.drivetrain.toUpperCase()} cars in BeamNG do not offer custom diff sliders (Base Torque Split, Power/Coast Lock, Pre-load). Install a Race Differential part first, then toggle it on above.`
                  : ` Pada mobil ${setup.drivetrain.toUpperCase()} standar tanpa Race Differential, BeamNG memang tidak menyediakan pengaturan custom tuning differential (Base Torque Split, Power/Coast Lock, Pre-load). Pasang part Race Differential dulu lalu aktifkan toggle di atas.`)
              : (en
                  ? ` Stock ${setup.drivetrain.toUpperCase()} cars often lack an adjustable LSD. Toggle this on if you swapped in a Race LSD in BeamNG.`
                  : ` Mobil ${setup.drivetrain.toUpperCase()} bawaan pabrik sering kali belum memakai LSD adjustable. Kalau di BeamNG sudah kamu ganti ke Race LSD, nyalakan toggle di atas.`)}
          </div>
        ) : (
          <div className="grid md:grid-cols-2 2xl:grid-cols-3 gap-5">
            {(setup.drivetrain === 'awd' || setup.drivetrain === '4wd') && (
              <div className="cockpit-well p-4">
                <h4 className="font-display font-semibold text-sm text-orange-400 pb-2 border-b border-zinc-800 mb-1">
                  {setup.drivetrain === '4wd' ? 'Center / Transfer Case Diff' : 'Center Differential'}
                </h4>
                <SliderControl
                  label="Base Torque Split"
                  value={differentials.centerTorqueSplitPct}
                  min={0}
                  max={100}
                  step={1}
                  unit="%"
                  defaultValue={optActive ? defaultDifferentials.centerTorqueSplitPct : undefined}
                  idealMin={diffBand('centerTorqueSplitPct').idealMin}
                  idealMax={diffBand('centerTorqueSplitPct').idealMax}
                  hint={en ? 'Higher sends more torque to the rear (e.g. 65%).' : 'Makin tinggi = torsi lebih condong ke belakang (contoh: 65%).'}
                  onChange={(v) => onChangeDifferentials({ centerTorqueSplitPct: v })}
                />
                <SliderControl
                  label="Power Lock Rate"
                  value={differentials.centerPowerLockPct}
                  min={0}
                  max={100}
                  step={1}
                  unit="%"
                  defaultValue={optActive ? defaultDifferentials.centerPowerLockPct : undefined}
                  idealMin={diffBand('centerPowerLockPct').idealMin}
                  idealMax={diffBand('centerPowerLockPct').idealMax}
                  onChange={(v) => onChangeDifferentials({ centerPowerLockPct: v })}
                />
                <SliderControl
                  label="Coast Lock Rate"
                  value={differentials.centerCoastLockPct}
                  min={0}
                  max={100}
                  step={1}
                  unit="%"
                  defaultValue={optActive ? defaultDifferentials.centerCoastLockPct : undefined}
                  onChange={(v) => onChangeDifferentials({ centerCoastLockPct: v })}
                />
                <SliderControl
                  label="Pre-load Torque"
                  value={differentials.centerPreloadNm}
                  min={0}
                  max={400}
                  step={5}
                  unit="N/m"
                  defaultValue={optActive ? defaultDifferentials.centerPreloadNm : undefined}
                  onChange={(v) => onChangeDifferentials({ centerPreloadNm: v })}
                />
              </div>
            )}

            {(setup.drivetrain === 'awd' || setup.drivetrain === '4wd' || setup.drivetrain === 'fwd') && (
              <div className="cockpit-well p-4">
                <h4 className="font-display font-semibold text-sm text-zinc-100 pb-2 border-b border-zinc-800 mb-1">
                  Front Differential
                </h4>
                <SliderControl
                  label="Final Drive Gear Ratio"
                  value={differentials.frontFinalDrive}
                  min={1.5}
                  max={7.5}
                  step={0.01}
                  unit=":1"
                  defaultValue={optActive ? defaultDifferentials.frontFinalDrive : undefined}
                  hint={en ? 'Synced with the gear ratio table. Keep equal to Rear on AWD/4WD.' : 'Tersinkron dengan tabel rasio gigi. Di AWD/4WD wajib sama dengan Rear.'}
                  onChange={handleFrontFinalDriveChange}
                />
                <SliderControl
                  label="Power Lock Rate"
                  value={differentials.frontPowerLockPct}
                  min={0}
                  max={100}
                  step={1}
                  unit="%"
                  defaultValue={optActive ? defaultDifferentials.frontPowerLockPct : undefined}
                  onChange={(v) => onChangeDifferentials({ frontPowerLockPct: v })}
                />
                <SliderControl
                  label="Coast Lock Rate"
                  value={differentials.frontCoastLockPct}
                  min={0}
                  max={100}
                  step={1}
                  unit="%"
                  defaultValue={optActive ? defaultDifferentials.frontCoastLockPct : undefined}
                  onChange={(v) => onChangeDifferentials({ frontCoastLockPct: v })}
                />
                <SliderControl
                  label="Pre-load Torque"
                  value={differentials.frontPreloadNm}
                  min={0}
                  max={400}
                  step={5}
                  unit="N/m"
                  defaultValue={optActive ? defaultDifferentials.frontPreloadNm : undefined}
                  onChange={(v) => onChangeDifferentials({ frontPreloadNm: v })}
                />
              </div>
            )}

            {(setup.drivetrain === 'awd' || setup.drivetrain === '4wd' || setup.drivetrain === 'rwd') && (
              <div className="cockpit-well p-4">
                <h4 className="font-display font-semibold text-sm text-zinc-100 pb-2 border-b border-zinc-800 mb-1">
                  Rear Differential
                </h4>
                <SliderControl
                  label="Final Drive Gear Ratio"
                  value={differentials.rearFinalDrive}
                  min={1.5}
                  max={7.5}
                  step={0.01}
                  unit=":1"
                  defaultValue={optActive ? defaultDifferentials.rearFinalDrive : undefined}
                  hint={en ? 'Keep equal to Front on AWD/4WD to prevent drivetrain binding.' : 'Wajib sama dengan Front di AWD/4WD biar drivetrain nggak binding.'}
                  onChange={handleRearFinalDriveChange}
                />
                <SliderControl
                  label="Power Lock Rate"
                  value={differentials.rearPowerLockPct}
                  min={0}
                  max={100}
                  step={1}
                  unit="%"
                  defaultValue={optActive ? defaultDifferentials.rearPowerLockPct : undefined}
                  idealMin={diffBand('rearPowerLockPct').idealMin}
                  idealMax={diffBand('rearPowerLockPct').idealMax}
                  onChange={(v) => onChangeDifferentials({ rearPowerLockPct: v })}
                />
                <SliderControl
                  label="Coast Lock Rate"
                  value={differentials.rearCoastLockPct}
                  min={0}
                  max={100}
                  step={1}
                  unit="%"
                  defaultValue={optActive ? defaultDifferentials.rearCoastLockPct : undefined}
                  onChange={(v) => onChangeDifferentials({ rearCoastLockPct: v })}
                />
                <SliderControl
                  label="Pre-load Torque"
                  value={differentials.rearPreloadNm}
                  min={0}
                  max={400}
                  step={5}
                  unit="N/m"
                  defaultValue={optActive ? defaultDifferentials.rearPreloadNm : undefined}
                  onChange={(v) => onChangeDifferentials({ rearPreloadNm: v })}
                />
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
