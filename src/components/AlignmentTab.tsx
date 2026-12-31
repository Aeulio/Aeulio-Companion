import { MessageCircle, RotateCcw } from 'lucide-react';
import { getGoalTargetBands } from '../data/presets';
import { applyVehicleLimitsToBands, getVehicleLimits } from '../data/vehicleLimits';
import {
  AlignmentTune,
  GoalTargetBands,
  OptimizationState,
  VehicleSetup,
} from '../types/tuning';
import { useI18n } from '../i18n/I18nContext';
import { SliderControl } from './SliderControl';

interface AlignmentTabProps {
  setup: VehicleSetup;
  values: AlignmentTune;
  defaults: AlignmentTune;
  optimization?: OptimizationState;
  onAskMechanic?: () => void;
  onChange: (patch: Partial<AlignmentTune>) => void;
  onReset: () => void;
}

export function AlignmentTab({
  setup,
  values,
  defaults,
  optimization,
  onAskMechanic,
  onChange,
  onReset,
}: AlignmentTabProps) {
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
  const fToeDeg = Math.max(-18, Math.min(18, values.toeAdjustFront * 12));
  const rToeDeg = Math.max(-18, Math.min(18, values.toeAdjustRear * 12));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-800">
        <div>
          <h2 className="font-display text-xl font-bold text-zinc-50">
            {en ? 'Wheel Alignment & Brakes' : 'Wheel Alignment & Rem'}
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            {optActive
              ? en
                ? `Showing tailored alignment and brake recommendations${optimization?.targetSummary ? ` for ${optimization.targetSummary}` : ''}.`
                : `Menampilkan rentang rekomendasi alignment & rem${optimization?.targetSummary ? ` untuk ${optimization.targetSummary}` : ''}.`
              : en
                ? 'Fill in your current alignment and brake values first. Ask Mechanic Buddy when you want target recommendations.'
                : 'Masukkan angka alignment & rem mobil kamu sekarang. Minta Teman Mekanik kalau sudah siap cari rekomendasi target.'}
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
            {en ? 'Reset Alignment' : 'Reset Alignment & Rem'}
          </button>
        </div>
      </div>

      {/* Live schematic SVG */}
      <div className="cockpit-well grid md:grid-cols-2 gap-4 p-4">
        <div className="flex flex-col items-center">
          <span className="text-xs text-zinc-400 mb-2">
            {en ? 'Top View — Toe Angle (Front ↑)' : 'Tampak Atas — Toe Angle (Depan ↑)'}
          </span>
          <svg
            viewBox="0 0 260 150"
            className="w-full max-w-[260px] h-[130px]"
            aria-label={en ? 'Top-down wheel toe angle diagram' : 'Diagram sudut toe roda tampak atas'}
          >
            <rect
              x="76"
              y="22"
              width="108"
              height="106"
              rx="14"
              fill="#18181b"
              stroke="#3f3f46"
              strokeWidth="1.5"
            />
            <line x1="130" y1="10" x2="130" y2="140" stroke="#3f3f46" strokeDasharray="4 4" />
            {/* Front Left */}
            <g style={{ transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)' }} transform={`translate(62 46) rotate(${fToeDeg})`}>
              <rect x="-8" y="-20" width="16" height="40" rx="3" fill="#f97316" fillOpacity="0.85" />
            </g>
            {/* Front Right */}
            <g style={{ transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)' }} transform={`translate(198 46) rotate(${-fToeDeg})`}>
              <rect x="-8" y="-20" width="16" height="40" rx="3" fill="#f97316" fillOpacity="0.85" />
            </g>
            {/* Rear Left */}
            <g style={{ transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)' }} transform={`translate(62 104) rotate(${rToeDeg})`}>
              <rect x="-8" y="-20" width="16" height="40" rx="3" fill="#a1a1aa" />
            </g>
            {/* Rear Right */}
            <g style={{ transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)' }} transform={`translate(198 104) rotate(${-rToeDeg})`}>
              <rect x="-8" y="-20" width="16" height="40" rx="3" fill="#a1a1aa" />
            </g>
            <text x="130" y="70" textAnchor="middle" fill="#a1a1aa" fontSize="10" fontFamily="JetBrains Mono">
              F {values.toeAdjustFront.toFixed(2)}%
            </text>
            <text x="130" y="88" textAnchor="middle" fill="#71717a" fontSize="10" fontFamily="JetBrains Mono">
              R {values.toeAdjustRear.toFixed(2)}%
            </text>
          </svg>
        </div>

        <div className="flex flex-col items-center">
          <span className="text-xs text-zinc-400 mb-2">
            {en ? 'Front View — Camber Angle (exaggerated)' : 'Tampak Depan — Camber Angle (diperbesar agar jelas)'}
          </span>
          <svg
            viewBox="0 0 260 150"
            className="w-full max-w-[260px] h-[130px]"
            aria-label={en ? 'Front-view wheel camber angle diagram' : 'Diagram sudut camber roda tampak depan'}
          >
            <line x1="20" y1="122" x2="240" y2="122" stroke="#52525b" strokeWidth="2" />
            {/* Front axle camber visual */}
            <g style={{ transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)' }} transform={`translate(75 88) rotate(${-values.camberFront * 3.5})`}>
              <rect x="-12" y="-32" width="24" height="64" rx="4" fill="#f97316" fillOpacity="0.85" />
            </g>
            <g style={{ transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)' }} transform={`translate(185 88) rotate(${values.camberFront * 3.5})`}>
              <rect x="-12" y="-32" width="24" height="64" rx="4" fill="#f97316" fillOpacity="0.85" />
            </g>
            <line x1="82" y1="88" x2="178" y2="88" stroke="#3f3f46" strokeWidth="3" />
            <text x="130" y="34" textAnchor="middle" fill="#f4f4f5" fontSize="11" fontFamily="JetBrains Mono">
              {en ? 'Front' : 'Depan'} {values.camberFront.toFixed(2)}% · {en ? 'Rear' : 'Belakang'} {values.camberRear.toFixed(2)}%
            </text>
            <text x="130" y="140" textAnchor="middle" fill="#a1a1aa" fontSize="10" fontFamily="JetBrains Mono">
              {en ? 'Front Caster' : 'Caster Depan'} {values.upperCasterFront.toFixed(2)}%
            </text>
          </svg>
        </div>
      </div>

      <div className="grid xl:grid-cols-2 gap-6">
        <section className="cockpit-card p-5">
          <h3 className="font-display font-semibold text-base text-zinc-50 pb-2 border-b border-zinc-800 mb-2">
            {en ? 'Front Alignment' : 'Poros Depan (Front Alignment)'}
          </h3>
          <SliderControl
            label={en ? 'Front Camber Adjust' : 'Camber Adjust Depan'}
            value={values.camberFront}
            min={bands.camberFront.min}
            max={bands.camberFront.max}
            step={0.05}
            decimals={2}
            unit="%"
            defaultValue={optActive ? defaults.camberFront : undefined}
            idealMin={recBand('camberFront').idealMin}
            idealMax={recBand('camberFront').idealMax}
            onChange={(v) => onChange({ camberFront: v })}
          />
          <SliderControl
            label={en ? 'Front Upper Camber' : 'Upper Camber Depan'}
            value={values.upperCamberFront}
            min={-5}
            max={5}
            step={0.05}
            decimals={2}
            unit="%"
            defaultValue={optActive ? defaults.upperCamberFront : undefined}
            onChange={(v) => onChange({ upperCamberFront: v })}
          />
          <SliderControl
            label={en ? 'Front Upper Caster' : 'Upper Caster Depan'}
            value={values.upperCasterFront}
            min={bands.casterFront.min}
            max={bands.casterFront.max}
            step={0.05}
            decimals={2}
            unit="%"
            defaultValue={optActive ? defaults.upperCasterFront : undefined}
            idealMin={recBand('casterFront').idealMin}
            idealMax={recBand('casterFront').idealMax}
            onChange={(v) => onChange({ upperCasterFront: v })}
          />
          <SliderControl
            label={en ? 'Front Toe Trim' : 'Toe Trim Depan'}
            value={values.toeTrimFront}
            min={-2}
            max={2}
            step={0.05}
            decimals={2}
            unit="%"
            defaultValue={optActive ? defaults.toeTrimFront : undefined}
            onChange={(v) => onChange({ toeTrimFront: v })}
          />
          <SliderControl
            label={en ? 'Front Toe Adjust' : 'Toe Adjust Depan'}
            value={values.toeAdjustFront}
            min={bands.toeAdjustFront.min}
            max={bands.toeAdjustFront.max}
            step={0.05}
            decimals={2}
            unit="%"
            defaultValue={optActive ? defaults.toeAdjustFront : undefined}
            idealMin={recBand('toeAdjustFront').idealMin}
            idealMax={recBand('toeAdjustFront').idealMax}
            onChange={(v) => onChange({ toeAdjustFront: v })}
          />
        </section>

        <section className="cockpit-card p-5">
          <h3 className="font-display font-semibold text-base text-zinc-50 pb-2 border-b border-zinc-800 mb-2">
            {en ? 'Rear Alignment' : 'Poros Belakang (Rear Alignment)'}
          </h3>
          <SliderControl
            label={en ? 'Rear Camber Adjust' : 'Camber Adjust Belakang'}
            value={values.camberRear}
            min={bands.camberRear.min}
            max={bands.camberRear.max}
            step={0.05}
            decimals={2}
            unit="%"
            defaultValue={optActive ? defaults.camberRear : undefined}
            idealMin={recBand('camberRear').idealMin}
            idealMax={recBand('camberRear').idealMax}
            onChange={(v) => onChange({ camberRear: v })}
          />
          <SliderControl
            label={en ? 'Rear Upper Camber' : 'Upper Camber Belakang'}
            value={values.upperCamberRear}
            min={-5}
            max={5}
            step={0.05}
            decimals={2}
            unit="%"
            defaultValue={optActive ? defaults.upperCamberRear : undefined}
            onChange={(v) => onChange({ upperCamberRear: v })}
          />
          <SliderControl
            label={en ? 'Rear Toe Trim' : 'Toe Trim Belakang'}
            value={values.toeTrimRear}
            min={-2}
            max={2}
            step={0.05}
            decimals={2}
            unit="%"
            defaultValue={optActive ? defaults.toeTrimRear : undefined}
            onChange={(v) => onChange({ toeTrimRear: v })}
          />
          <SliderControl
            label={en ? 'Rear Toe Adjust' : 'Toe Adjust Belakang'}
            value={values.toeAdjustRear}
            min={bands.toeAdjustRear.min}
            max={bands.toeAdjustRear.max}
            step={0.05}
            decimals={2}
            unit="%"
            defaultValue={optActive ? defaults.toeAdjustRear : undefined}
            idealMin={recBand('toeAdjustRear').idealMin}
            idealMax={recBand('toeAdjustRear').idealMax}
            onChange={(v) => onChange({ toeAdjustRear: v })}
          />
        </section>
      </div>

      {/* Brakes & Chassis section matching BeamNG Tuning menu */}
      <div className="grid xl:grid-cols-2 gap-6">
        <section className="cockpit-card p-5">
          <h3 className="font-display font-semibold text-base text-zinc-50 pb-2 border-b border-zinc-800 mb-2">
            {en ? 'Brakes' : 'Brakes (Rem)'}
          </h3>
          <SliderControl
            label="Front/Rear Bias"
            value={values.brakeBiasFrontPct}
            min={bands.brakeBiasFrontPct.min}
            max={bands.brakeBiasFrontPct.max}
            step={1}
            unit="%"
            defaultValue={optActive ? defaults.brakeBiasFrontPct : undefined}
            idealMin={recBand('brakeBiasFrontPct').idealMin}
            idealMax={recBand('brakeBiasFrontPct').idealMax}
            hint={en ? 'Brake balance sent forward (70% = 70 front / 30 rear).' : 'Porsi gaya rem ke depan (70% = 70 depan / 30 belakang).'}
            onChange={(v) => onChange({ brakeBiasFrontPct: v })}
          />
          <SliderControl
            label="Brake Force Multiplier"
            value={values.brakeForcePct}
            min={bands.brakeForcePct.min}
            max={bands.brakeForcePct.max}
            step={1}
            unit="%"
            defaultValue={optActive ? defaults.brakeForcePct : undefined}
            idealMin={recBand('brakeForcePct').idealMin}
            idealMax={recBand('brakeForcePct').idealMax}
            hint={en ? 'Above 118% locks up easily without ABS.' : 'Di atas 118% rawan lock-up kalau tanpa ABS.'}
            onChange={(v) => onChange({ brakeForcePct: v })}
          />
        </section>

        <section className="cockpit-card p-5">
          <h3 className="font-display font-semibold text-base text-zinc-50 pb-2 border-b border-zinc-800 mb-2">
            {en ? 'Chassis (Force Feedback)' : 'Chassis (Force Feedback)'}
          </h3>
          <SliderControl
            label="Setup-Specific Force Feedback Multiplier"
            value={values.ffbMultiplierPct}
            min={vehicleLimits?.ffbMultiplierPct.min ?? 20}
            max={vehicleLimits?.ffbMultiplierPct.max ?? 200}
            step={5}
            unit="%"
            defaultValue={optActive ? defaults.ffbMultiplierPct : undefined}
            hint={en ? 'Steering force multiplier just for this setup (default 100%).' : 'Atur berat umpan balik setir khusus konfigurasi mobil ini (default 100%).'}
            onChange={(v) => onChange({ ffbMultiplierPct: v })}
          />
        </section>
      </div>
    </div>
  );
}
