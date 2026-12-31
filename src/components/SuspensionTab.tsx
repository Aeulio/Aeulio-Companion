import { useEffect, useRef, useState } from 'react';
import { Activity, MessageCircle, RotateCcw } from 'lucide-react';
import { getGoalTargetBands } from '../data/presets';
import { applyVehicleLimitsToBands, getVehicleLimits } from '../data/vehicleLimits';
import {
  GoalTargetBands,
  OptimizationState,
  SuspensionTune,
  VehicleSetup,
} from '../types/tuning';
import { sampleCoiloverBounce } from '../utils/dragBenchmark';
import { useI18n } from '../i18n/I18nContext';
import { SliderControl } from './SliderControl';

interface SuspensionTabProps {
  setup: VehicleSetup;
  values: SuspensionTune;
  defaults: SuspensionTune;
  optimization?: OptimizationState;
  onAskMechanic?: () => void;
  onChange: (patch: Partial<SuspensionTune>) => void;
  onReset: () => void;
}

function CoiloverSvg({
  label,
  offsetMm,
  heightM,
  pressurePsi,
}: {
  label: string;
  offsetMm: number;
  heightM: number;
  pressurePsi: number;
}) {
  // Base spring travel height adjusted by ride height + dynamic bounce
  const rideShift = Math.max(-14, Math.min(14, heightM * 140));
  const topY = 18;
  const wheelY = Math.max(58, Math.min(96, 80 + rideShift * 0.45 - offsetMm * 0.45));
  const coilTop = topY + 6;
  const coilBottom = wheelY - 12;
  const span = Math.max(18, coilBottom - coilTop);
  const seg = span / 6;
  const springPath = [
    `M 50 ${topY}`,
    `L 50 ${coilTop}`,
    `L 38 ${coilTop + seg * 0.5}`,
    `L 62 ${coilTop + seg * 1.5}`,
    `L 38 ${coilTop + seg * 2.5}`,
    `L 62 ${coilTop + seg * 3.5}`,
    `L 38 ${coilTop + seg * 4.5}`,
    `L 62 ${coilTop + seg * 5.5}`,
    `L 50 ${coilBottom}`,
    `L 50 ${wheelY}`,
  ].join(' ');
  const tireSquish = Math.max(0.86, Math.min(1.04, 0.88 + pressurePsi / 240));

  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 100 116" className="w-24 h-28" aria-label={`Visualisasi coilover ${label}`}>
        {/* Top strut mount */}
        <rect x="28" y="10" width="44" height="8" rx="2" fill="#3f3f46" />
        {/* Damper shaft */}
        <line x1="50" y1={topY} x2="50" y2={wheelY} stroke="#a1a1aa" strokeWidth="4" />
        {/* Spring coils */}
        <path d={springPath} fill="none" stroke="#f97316" strokeWidth="2.8" strokeLinejoin="round" />
        {/* Tire + rim */}
        <g transform={`translate(50 ${wheelY + 12}) scale(${1 / tireSquish} ${tireSquish})`}>
          <ellipse cx="0" cy="0" rx="18" ry="18" fill="#18181b" stroke="#52525b" strokeWidth="3.5" />
          <circle cx="0" cy="0" r="8" fill="#27272a" stroke="#a1a1aa" strokeWidth="1.5" />
        </g>
        {/* Ground line */}
        <line x1="12" y1="110" x2="88" y2="110" stroke="#52525b" strokeWidth="2" />
      </svg>
      <span className="text-[11px] font-mono tabular-nums text-zinc-300">{label}</span>
    </div>
  );
}

export function SuspensionTab({
  setup,
  values,
  defaults,
  optimization,
  onAskMechanic,
  onChange,
  onReset,
}: SuspensionTabProps) {
  const { lang } = useI18n();
  const en = lang === 'en';
  const optActive = Boolean(optimization?.requested);
  const vehicleLimits = getVehicleLimits(setup.carName);
  const bands = applyVehicleLimitsToBands(
    getGoalTargetBands(setup.goal, setup.drivetrain),
    vehicleLimits
  );
  const recBand = (key: keyof GoalTargetBands) => {
    if (!optActive) return { idealMin: undefined, idealMax: undefined };
    const custom = optimization?.customBands?.[key];
    return custom ?? { idealMin: bands[key].idealMin, idealMax: bands[key].idealMax };
  };
  const totalSpring = Math.max(1, values.springFront + values.springRear);
  const frontBiasPct = Math.round((values.springFront / totalSpring) * 100);
  const rearBiasPct = 100 - frontBiasPct;
  const pressureDiff = values.tirePressureFront - values.tirePressureRear;

  const [bouncing, setBouncing] = useState(false);
  const [frontOffset, setFrontOffset] = useState(0);
  const [rearOffset, setRearOffset] = useState(0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const triggerBounce = () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    setBouncing(true);
    const start = performance.now();
    const tick = (now: number) => {
      const t = (now - start) / 1000;
      if (t >= 1.8) {
        setFrontOffset(0);
        setRearOffset(0);
        setBouncing(false);
        rafRef.current = null;
        return;
      }
      setFrontOffset(
        sampleCoiloverBounce(t, values.springFront, values.bumpFront, values.reboundFront)
      );
      setRearOffset(
        sampleCoiloverBounce(t, values.springRear, values.bumpRear, values.reboundRear)
      );
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  return (
    <div className="space-y-6">
      {/* Header strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-800">
        <div>
          <h2 className="font-display text-xl font-bold text-zinc-50">
            {en ? 'Suspension & Tire Pressure' : 'Suspensi & Tekanan Ban'}
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            {optActive
              ? en
                ? `Showing tailored slider zones${optimization?.targetSummary ? ` for ${optimization.targetSummary}` : ''}.`
                : `Menampilkan zona rekomendasi${optimization?.targetSummary ? ` untuk ${optimization.targetSummary}` : ''}.`
              : en
                ? 'Input your current BeamNG settings first. Ask Mechanic Buddy when you want tailored recommendations for a target.'
                : 'Isi dulu setelan mobil kamu dari BeamNG. Kalau mau rekomendasi yang pas, chat Teman Mekanik dengan target kamu.'}
            {vehicleLimits && (
              <span className="ml-2 text-emerald-400/90 font-mono text-[11px]">
                [{en ? 'Limits' : 'Batas'}: {vehicleLimits.label}]
              </span>
            )}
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
            onClick={triggerBounce}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-orange-500/15 border border-orange-500/70 text-orange-300 hover:bg-orange-500 hover:text-[#101013] transition-colors cursor-pointer"
          >
            <Activity className="w-3.5 h-3.5" />
            {bouncing
              ? (en ? 'Testing Damping...' : 'Menguji Redaman...')
              : (en ? 'Test Bump Response' : 'Test Bump Suspensi')}
          </button>
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-zinc-700 bg-[#1a1a20] text-zinc-200 hover:border-orange-500 hover:text-orange-300 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {en ? 'Reset Suspension' : 'Reset Suspensi & Ban'}
          </button>
        </div>
      </div>

      {/* Live Coilover & Balance Visualizer */}
      <div className="cockpit-well grid md:grid-cols-12 gap-4 p-4 items-center">
        <div className="md:col-span-5 flex items-center justify-around border-b md:border-b-0 md:border-r border-zinc-800 pb-3 md:pb-0 md:pr-4">
          <CoiloverSvg
            label={`${en ? 'Front' : 'Depan'} · ${values.tirePressureFront.toFixed(1)} PSI`}
            offsetMm={frontOffset}
            heightM={values.heightFront}
            pressurePsi={values.tirePressureFront}
          />
          <CoiloverSvg
            label={`${en ? 'Rear' : 'Belakang'} · ${values.tirePressureRear.toFixed(1)} PSI`}
            offsetMm={rearOffset}
            heightM={values.heightRear}
            pressurePsi={values.tirePressureRear}
          />
        </div>

        <div className="md:col-span-7 grid sm:grid-cols-3 gap-4">
          <div>
            <span className="text-xs text-zinc-400 block">
              {en ? 'Spring Bias' : 'Distribusi Spring'}
            </span>
            <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
              <span className="text-lg font-bold text-zinc-50">
                {frontBiasPct}% / {rearBiasPct}%
              </span>
            </div>
            <div className="mt-2 h-2 bg-zinc-800 rounded overflow-hidden flex">
              <div className="bg-orange-500 h-full transition-all duration-200" style={{ width: `${frontBiasPct}%` }} />
              <div className="bg-zinc-600 h-full flex-1" />
            </div>
            <span className="text-[11px] text-zinc-500 block mt-1">
              {en ? 'Front / Rear' : 'Depan / Belakang'}
            </span>
          </div>

          <div>
            <span className="text-xs text-zinc-400 block">
              {en ? 'Rebound / Bump F' : 'Rebound / Bump D'}
            </span>
            <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
              <span className="text-lg font-bold text-zinc-50">
                {values.bumpFront > 0 ? (values.reboundFront / values.bumpFront).toFixed(2) : '0.00'}×
              </span>
            </div>
            <span className="text-[11px] text-zinc-400 block">
              {optActive
                ? (en ? 'Rec 1.3–1.8×' : 'Rekomendasi 1.3–1.8×')
                : (en ? 'Current ratio' : 'Rasio saat ini')}
            </span>
            <span className="text-[11px] text-zinc-500">
              {en ? 'Rear' : 'Belakang'}: {values.bumpRear > 0 ? (values.reboundRear / values.bumpRear).toFixed(2) : '0.00'}×
            </span>
          </div>

          <div>
            <span className="text-xs text-zinc-400 block">
              {en ? 'PSI Split (F - R)' : 'Selisih Ban (D - B)'}
            </span>
            <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
              <span
                className={`text-lg font-bold ${
                  !optActive
                    ? 'text-zinc-100'
                    : (setup.drivetrain === 'awd' || setup.drivetrain === '4wd') && Math.abs(pressureDiff) >= 6
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                }`}
              >
                {pressureDiff >= 0 ? '+' : ''}
                {pressureDiff.toFixed(1)} PSI
              </span>
            </div>
            <span className="text-[11px] text-zinc-400 block">
              {values.tirePressureFront.toFixed(1)} / {values.tirePressureRear.toFixed(1)}
            </span>
            <span className="text-[11px] text-zinc-500">
              {setup.drivetrain === 'awd' || setup.drivetrain === '4wd'
                ? (en ? `${setup.drivetrain.toUpperCase()} is sensitive to split` : `${setup.drivetrain.toUpperCase()} peka selisih`)
                : (en ? `${setup.drivetrain.toUpperCase()} mode` : `Mode ${setup.drivetrain.toUpperCase()}`)}
            </span>
          </div>
        </div>
      </div>

      {/* Front & Rear columns */}
      <div className="grid xl:grid-cols-2 gap-6">
        {/* FRONT */}
        <section className="cockpit-card p-5">
          <h3 className="font-display font-semibold text-base text-zinc-50 pb-2 border-b border-zinc-800 mb-2">
            {en ? 'Front Axle' : 'Poros Depan (Front)'}
          </h3>
          <SliderControl
            label={en ? 'Front Anti-Roll Spring Rate' : 'Anti-Roll Spring Rate Depan'}
            value={values.arbFront}
            min={vehicleLimits?.arbFront.min ?? 0}
            max={vehicleLimits?.arbFront.max ?? 120000}
            step={1000}
            unit="N/m"
            defaultValue={optActive ? defaults.arbFront : undefined}
            hint={en ? 'Controls front sway bar roll stiffness.' : 'Mengatur kekakuan sway bar depan saat menikung.'}
            onChange={(v) => onChange({ arbFront: v })}
          />
          <SliderControl
            label={en ? 'Front Spring Rate' : 'Spring Rate Depan'}
            value={values.springFront}
            min={bands.springFront.min}
            max={bands.springFront.max}
            step={1000}
            unit="N/m"
            defaultValue={optActive ? defaults.springFront : undefined}
            idealMin={recBand('springFront').idealMin}
            idealMax={recBand('springFront').idealMax}
            onChange={(v) => onChange({ springFront: v })}
          />
          <SliderControl
            label={en ? 'Front Bump Damping' : 'Bump Damping Depan'}
            value={values.bumpFront}
            min={bands.bumpFront.min}
            max={bands.bumpFront.max}
            step={100}
            unit="N/m/s"
            defaultValue={optActive ? defaults.bumpFront : undefined}
            idealMin={recBand('bumpFront').idealMin}
            idealMax={recBand('bumpFront').idealMax}
            onChange={(v) => onChange({ bumpFront: v })}
          />
          <SliderControl
            label={en ? 'Front Rebound Damping' : 'Rebound Damping Depan'}
            value={values.reboundFront}
            min={bands.reboundFront.min}
            max={bands.reboundFront.max}
            step={100}
            unit="N/m/s"
            defaultValue={optActive ? defaults.reboundFront : undefined}
            idealMin={recBand('reboundFront').idealMin}
            idealMax={recBand('reboundFront').idealMax}
            onChange={(v) => onChange({ reboundFront: v })}
          />
          <SliderControl
            label={en ? 'Front Spring Height' : 'Spring Height Depan'}
            value={values.heightFront}
            min={bands.heightFront.min}
            max={bands.heightFront.max}
            step={0.005}
            decimals={3}
            unit="m"
            defaultValue={optActive ? defaults.heightFront : undefined}
            idealMin={recBand('heightFront').idealMin}
            idealMax={recBand('heightFront').idealMax}
            onChange={(v) => onChange({ heightFront: v })}
          />
          <SliderControl
            label={en ? 'Front Tire Pressure' : 'Tekanan Ban Depan'}
            value={values.tirePressureFront}
            min={bands.tirePressureFront.min}
            max={bands.tirePressureFront.max}
            step={0.1}
            decimals={1}
            unit="PSI"
            defaultValue={optActive ? defaults.tirePressureFront : undefined}
            idealMin={recBand('tirePressureFront').idealMin}
            idealMax={recBand('tirePressureFront').idealMax}
            onChange={(v) => onChange({ tirePressureFront: v })}
          />
          <SliderControl
            label={en ? 'Front Wheel Offset' : 'Wheel Offset Depan'}
            value={values.wheelOffsetFront}
            min={vehicleLimits?.wheelOffsetFront.min ?? -0.08}
            max={vehicleLimits?.wheelOffsetFront.max ?? 0.1}
            step={0.005}
            decimals={3}
            unit="+m"
            defaultValue={optActive ? defaults.wheelOffsetFront : undefined}
            hint={en ? 'Front track width (+ pushes wheels out toward fender).' : 'Lebar jejak roda depan (+ = lebih keluar fender).'}
            onChange={(v) => onChange({ wheelOffsetFront: v })}
          />
        </section>

        {/* REAR */}
        <section className="cockpit-card p-5">
          <h3 className="font-display font-semibold text-base text-zinc-50 pb-2 border-b border-zinc-800 mb-2">
            {en ? 'Rear Axle' : 'Poros Belakang (Rear)'}
          </h3>
          <SliderControl
            label={en ? 'Rear Anti-Roll Spring Rate' : 'Anti-Roll Spring Rate Belakang'}
            value={values.arbRear}
            min={vehicleLimits?.arbRear.min ?? 0}
            max={vehicleLimits?.arbRear.max ?? 120000}
            step={1000}
            unit="N/m"
            defaultValue={optActive ? defaults.arbRear : undefined}
            hint={en ? 'Controls rear sway bar roll stiffness.' : 'Mengatur kekakuan sway bar belakang saat menikung.'}
            onChange={(v) => onChange({ arbRear: v })}
          />
          <SliderControl
            label={en ? 'Rear Spring Rate' : 'Spring Rate Belakang'}
            value={values.springRear}
            min={bands.springRear.min}
            max={bands.springRear.max}
            step={1000}
            unit="N/m"
            defaultValue={optActive ? defaults.springRear : undefined}
            idealMin={recBand('springRear').idealMin}
            idealMax={recBand('springRear').idealMax}
            onChange={(v) => onChange({ springRear: v })}
          />
          <SliderControl
            label={en ? 'Rear Bump Damping' : 'Bump Damping Belakang'}
            value={values.bumpRear}
            min={bands.bumpRear.min}
            max={bands.bumpRear.max}
            step={100}
            unit="N/m/s"
            defaultValue={optActive ? defaults.bumpRear : undefined}
            idealMin={recBand('bumpRear').idealMin}
            idealMax={recBand('bumpRear').idealMax}
            onChange={(v) => onChange({ bumpRear: v })}
          />
          <SliderControl
            label={en ? 'Rear Rebound Damping' : 'Rebound Damping Belakang'}
            value={values.reboundRear}
            min={bands.reboundRear.min}
            max={bands.reboundRear.max}
            step={100}
            unit="N/m/s"
            defaultValue={optActive ? defaults.reboundRear : undefined}
            idealMin={recBand('reboundRear').idealMin}
            idealMax={recBand('reboundRear').idealMax}
            onChange={(v) => onChange({ reboundRear: v })}
          />
          <SliderControl
            label={en ? 'Rear Spring Height' : 'Spring Height Belakang'}
            value={values.heightRear}
            min={bands.heightRear.min}
            max={bands.heightRear.max}
            step={0.005}
            decimals={3}
            unit="m"
            defaultValue={optActive ? defaults.heightRear : undefined}
            idealMin={recBand('heightRear').idealMin}
            idealMax={recBand('heightRear').idealMax}
            onChange={(v) => onChange({ heightRear: v })}
          />
          <SliderControl
            label={en ? 'Rear Tire Pressure' : 'Tekanan Ban Belakang'}
            value={values.tirePressureRear}
            min={bands.tirePressureRear.min}
            max={bands.tirePressureRear.max}
            step={0.1}
            decimals={1}
            unit="PSI"
            defaultValue={optActive ? defaults.tirePressureRear : undefined}
            idealMin={recBand('tirePressureRear').idealMin}
            idealMax={recBand('tirePressureRear').idealMax}
            onChange={(v) => onChange({ tirePressureRear: v })}
          />
          <SliderControl
            label={en ? 'Rear Wheel Offset' : 'Wheel Offset Belakang'}
            value={values.wheelOffsetRear}
            min={vehicleLimits?.wheelOffsetRear.min ?? -0.08}
            max={vehicleLimits?.wheelOffsetRear.max ?? 0.1}
            step={0.005}
            decimals={3}
            unit="+m"
            defaultValue={optActive ? defaults.wheelOffsetRear : undefined}
            hint={en ? 'Rear track width (+ pushes wheels out toward fender).' : 'Lebar jejak roda belakang (+ = lebih keluar fender).'}
            onChange={(v) => onChange({ wheelOffsetRear: v })}
          />
        </section>
      </div>
    </div>
  );
}
