import { useEffect, useState } from 'react';
import { Flame, MessageCircle, RotateCcw, SlidersHorizontal, Table2, Volume2, Zap } from 'lucide-react';
import { FUEL_GRADE_OPTIONS } from '../data/presets';
import { getVehicleLimits } from '../data/vehicleLimits';
import { DecelMode, EngineTune, OptimizationState, VehicleSetup } from '../types/tuning';
import { useI18n } from '../i18n/I18nContext';
import { FuelIgnitionMaps } from './FuelIgnitionMaps';
import { SliderControl } from './SliderControl';

interface EngineTabProps {
  setup: VehicleSetup;
  values: EngineTune;
  defaults: EngineTune;
  gearCount: number;
  optimization?: OptimizationState;
  onAskMechanic?: () => void;
  onChange: (patch: Partial<EngineTune>) => void;
  onReset: () => void;
}

export function EngineTab({
  setup,
  values,
  defaults,
  gearCount,
  optimization,
  onAskMechanic,
  onChange,
  onReset,
}: EngineTabProps) {
  const { lang } = useI18n();
  const en = lang === 'en';
  const optActive = Boolean(optimization?.requested);
  const vehicleLimits = getVehicleLimits(setup.carName);
  const isEv = setup.aspiration === 'ev';
  const isDiesel = setup.aspiration === 'diesel';
  const isBoosted =
    setup.aspiration === 'turbo' ||
    setup.aspiration === 'supercharged' ||
    (isDiesel && setup.dieselHasTurbo !== false);

  const afrIdealMin = optActive
    ? (optimization?.customBands?.targetAfr?.idealMin ?? (isDiesel ? 16.0 : isBoosted ? 11.2 : 12.5))
    : undefined;
  const afrIdealMax = optActive
    ? (optimization?.customBands?.targetAfr?.idealMax ?? (isDiesel ? 19.5 : isBoosted ? 12.1 : 13.2))
    : undefined;
  const timingIdealMin = optActive
    ? (optimization?.customBands?.ignitionTimingDeg?.idealMin ?? (isDiesel ? 10 : isBoosted ? 13 : 22))
    : undefined;
  const timingIdealMax = optActive
    ? (optimization?.customBands?.ignitionTimingDeg?.idealMax ?? (isDiesel ? 18 : isBoosted ? 19 : 30))
    : undefined;

  const [ecuMode, setEcuMode] = useState<'simple' | 'advanced'>('simple');
  const [popPulse, setPopPulse] = useState(0);
  useEffect(() => {
    if (popPulse <= 0) return;
    const t = window.setTimeout(() => setPopPulse(0), 650);
    return () => window.clearTimeout(t);
  }, [popPulse]);

  const activeBoostGears = Array.from({ length: gearCount }, (_, i) => {
    return values.boostByGear[i] ?? values.boostByGear[values.boostByGear.length - 1] ?? 1.0;
  });

  const updateGearBoost = (idx: number, bar: number) => {
    const next = [...activeBoostGears];
    next[idx] = Number(bar.toFixed(2));
    onChange({ boostByGear: next });
  };

  if (isEv) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-800">
          <div>
            <h2 className="font-display text-xl font-bold text-zinc-50">
              {en ? 'Engine & RLS Management (Electric / EV)' : 'Manajemen Mesin & RLS (Electric / EV)'}
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              {en
                ? 'Electric vehicles do not use AFR, ignition timing, wastegate, or afterfire.'
                : 'Mobil listrik tidak memakai AFR, timing pengapian, wastegate, ataupun afterfire.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-zinc-700 bg-[#1a1a20] text-zinc-200 hover:border-orange-500 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>

        <div className="cockpit-card p-6 space-y-4">
          <div className="flex items-start gap-3">
            <Zap className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-display text-lg font-semibold text-zinc-50">
                {en ? 'EV Setup Detected' : 'Setup EV Terdeteksi'}
              </h3>
              <p className="text-sm text-zinc-300 mt-1 leading-relaxed">
                {en
                  ? 'Fuel and ignition controls are disabled for electric motors in BeamNG so you can focus on motor RPM limit, suspension, tire pressure, alignment, and reduction gearing.'
                  : 'Untuk motor listrik di BeamNG, parameter bensin dan pengapian otomatis dinonaktifkan biar fokus ke batas RPM motor, suspensi, tekanan ban, alignment, dan rasio reduksi.'}
              </p>
            </div>
          </div>

          <div className="pt-2 max-w-xl">
            <SliderControl
              label={en ? 'Electric Motor RPM Limit' : 'Batas RPM Motor Listrik'}
              value={values.rpmLimit}
              min={6000}
              max={20000}
              step={250}
              unit="RPM"
              defaultValue={defaults.rpmLimit}
              onChange={(v) => onChange({ rpmLimit: v })}
            />
          </div>
        </div>
      </div>
    );
  }

  const timingDeltaFromStock = values.ignitionTimingDeg - defaults.ignitionTimingDeg;
  const antiLagModSec = Math.round(values.maxAntiLagPower * 5000);
  const activeFuel =
    FUEL_GRADE_OPTIONS.find((f) => f.id === values.fuelGrade) ?? FUEL_GRADE_OPTIONS[0];
  const fuelLabel = isDiesel ? 'Diesel' : `${activeFuel.code} · ${activeFuel.label}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-800">
        <div>
          <h2 className="font-display text-xl font-bold text-zinc-50">
            {en ? 'Engine Management & RLS' : 'Engine Management (Fuel & Ignition, Exhaust, RLS)'}
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            {optActive
              ? en
                ? `Showing tailored engine and boost recommendations${optimization?.targetSummary ? ` for ${optimization.targetSummary}` : ''}.`
                : `Menampilkan rentang rekomendasi mesin & boost${optimization?.targetSummary ? ` untuk ${optimization.targetSummary}` : ''}.`
              : en
                ? 'Enter your current ECU, boost, and exhaust values first. Ask Mechanic Buddy when you want tailored target recommendations.'
                : 'Masukkan angka ECU, boost, dan knalpot kamu sekarang. Chat Teman Mekanik kalau sudah siap cari target racikan.'}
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
            {en ? 'Reset Engine' : 'Reset Mesin & RLS'}
          </button>
        </div>
      </div>

      {/* Fuel & Ignition header strip + Simple/Advanced toggle */}
      <section className="cockpit-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-800">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
            <div>
              <span className="text-[10px] uppercase tracking-wider text-zinc-500 block">Fuel</span>
              <span className="font-mono font-semibold text-zinc-100">{fuelLabel}</span>
            </div>
            <div>
              <span className="text-[10px] uppercase tracking-wider text-zinc-500 block">System</span>
              <span className="font-semibold text-zinc-200">{isDiesel ? 'Diesel' : 'Gasoline'}</span>
            </div>
            <div>
              <span className="text-[10px] uppercase tracking-wider text-zinc-500 block">Timing vs Stock</span>
              <span className={`font-mono font-semibold ${timingDeltaFromStock > 0 ? 'text-orange-400' : 'text-zinc-200'}`}>
                {timingDeltaFromStock >= 0 ? '+' : ''}
                {timingDeltaFromStock.toFixed(1)}°
              </span>
            </div>
            <div>
              <span className="text-[10px] uppercase tracking-wider text-zinc-500 block">Boost Target Max</span>
              <span className="font-mono font-semibold text-emerald-400">
                {isBoosted || values.boostOverride ? `${Math.max(...activeBoostGears).toFixed(2)} Bar` : '0.00 Bar'}
              </span>
            </div>
          </div>

          <div
            role="tablist"
            aria-label={en ? 'Fuel & Ignition Mode' : 'Mode Fuel & Ignition'}
            className="inline-flex items-center gap-1 p-1 rounded bg-[#0c0c0f] border border-zinc-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={ecuMode === 'simple'}
              onClick={() => setEcuMode('simple')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                ecuMode === 'simple'
                  ? 'bg-orange-500 text-[#18181b]'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Simple
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={ecuMode === 'advanced'}
              onClick={() => setEcuMode('advanced')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                ecuMode === 'advanced'
                  ? 'bg-orange-500 text-[#18181b]'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              Advanced
            </button>
          </div>
        </div>

        {/* BeamNG Fuel Type Selector */}
        {!isDiesel && (
          <div className="rounded bg-[#0c0c0f] border border-zinc-800 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-zinc-200">
                {en ? 'Fuel Type (BeamNG Tank)' : 'Tipe Bahan Bakar (Tangki BeamNG)'}
              </span>
              <span className="font-mono text-[11px] text-zinc-400">
                {activeFuel.subtitle} · Stoich {activeFuel.stoichAfr.toFixed(1)}:1
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {FUEL_GRADE_OPTIONS.map((opt) => {
                const selected = values.fuelGrade === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChange({ fuelGrade: opt.id })}
                    className={`relative flex flex-col items-center justify-center rounded border px-2.5 py-2.5 transition-colors cursor-pointer ${
                      selected
                        ? 'border-orange-500 bg-orange-500/15 text-zinc-50'
                        : 'border-zinc-700/90 bg-[#141418] text-zinc-300 hover:border-zinc-500 hover:text-zinc-100'
                    }`}
                  >
                    <span className="text-[10px] font-bold tracking-wider text-zinc-400">
                      {opt.label}
                    </span>
                    <span className={`mt-0.5 font-mono text-base font-extrabold italic leading-none ${selected ? 'text-orange-400' : 'text-zinc-100'}`}>
                      {opt.code}
                    </span>
                    {opt.requiresUpgrade && (
                      <span
                        title={en ? 'Requires upgraded fuel system' : 'Butuh upgrade fuel system'}
                        className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-rose-400"
                      />
                    )}
                    <span
                      className={`mt-1.5 h-0.5 w-6 rounded-full ${
                        selected ? 'bg-orange-500' : 'bg-zinc-700'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-zinc-400">
              {en ? activeFuel.noteEn : activeFuel.noteId}
              {activeFuel.requiresUpgrade
                ? en
                  ? ' (Dot indicates upgraded/flex-compatible fuel hardware.)'
                  : ' (Titik merah menandakan butuh part fuel system kompatibel.)'
                : ''}
            </p>
          </div>
        )}

        {ecuMode === 'advanced' ? (
          <FuelIgnitionMaps
            setup={setup}
            values={values}
            defaults={defaults}
            gearCount={gearCount}
            onChange={onChange}
          />
        ) : (
          <div className="grid xl:grid-cols-2 gap-6">
            {/* Fuel & Ignition Simple */}
            <div>
              <h3 className="font-display font-semibold text-base text-zinc-100 pb-2 border-b border-zinc-700 mb-1">
                Mixture, Timing & Rev Limiter
              </h3>
              <SliderControl
                label="Target AFR / Mixture"
                value={values.targetAfr}
                min={isDiesel ? 13 : 9.5}
                max={isDiesel ? 24 : 15.5}
                step={0.05}
                decimals={2}
                unit="AFR"
                defaultValue={optActive ? defaults.targetAfr : undefined}
                idealMin={afrIdealMin}
                idealMax={afrIdealMax}
                hint={
                  !optActive
                    ? (en ? 'Lower number = richer fuel mix; higher = leaner.' : 'Makin kecil = campuran lebih kaya (rich), makin besar = lebih kering (lean).')
                    : isBoosted
                      ? (en ? 'Lower number = richer mixture and safer under high boost.' : 'Makin kecil = makin kaya (rich) & aman buat boost tinggi.')
                      : (en ? 'Recommended NA power band around 12.5–13.1 AFR.' : 'Rekomendasi tenaga NA biasanya 12.5–13.1 AFR.')
                }
                onChange={(v) => onChange({ targetAfr: v })}
              />
              <SliderControl
                label="Ignition Timing"
                value={values.ignitionTimingDeg}
                min={-5}
                max={40}
                step={0.5}
                decimals={1}
                unit="°"
                defaultValue={optActive ? defaults.ignitionTimingDeg : undefined}
                idealMin={timingIdealMin}
                idealMax={timingIdealMax}
                hint={
                  en
                    ? `Current timing vs baseline: ${timingDeltaFromStock >= 0 ? '+' : ''}${timingDeltaFromStock.toFixed(1)}°.`
                    : `Selisih timing dari angka awal: ${timingDeltaFromStock >= 0 ? '+' : ''}${timingDeltaFromStock.toFixed(1)}°.`
                }
                onChange={(v) => onChange({ ignitionTimingDeg: v })}
              />
              <SliderControl
                label="RPM Limit"
                value={values.rpmLimit}
                min={vehicleLimits?.rpmLimit.min ?? 1800}
                max={vehicleLimits?.rpmLimit.max ?? 12000}
                step={100}
                unit="rpm"
                defaultValue={optActive ? defaults.rpmLimit : undefined}
                onChange={(v) => onChange({ rpmLimit: v })}
              />
              <SliderControl
                label="RPM Limit Cut Time"
                value={values.rpmCutTime}
                min={vehicleLimits?.rpmCutTime.min ?? 0.01}
                max={vehicleLimits?.rpmCutTime.max ?? 0.5}
                step={0.01}
                decimals={2}
                unit="s"
                defaultValue={optActive ? defaults.rpmCutTime : undefined}
                hint={en ? 'Shorter time = faster limiter bounce.' : 'Makin pendek = pantulan limiter makin rapat & cepat.'}
                onChange={(v) => onChange({ rpmCutTime: v })}
              />
            </div>

            {/* Boost, Wastegate & Turbo Target RPM */}
            <div>
              <div className="flex items-center justify-between gap-3 pb-2 border-b border-zinc-800 mb-1">
                <h3 className="font-display font-semibold text-base text-zinc-50">
                  Boost, Wastegate & Anti-lag
                </h3>
                <label className="inline-flex items-center gap-2 text-xs text-zinc-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={values.boostOverride}
                    onChange={(e) => onChange({ boostOverride: e.target.checked })}
                    className="accent-orange-500 w-4 h-4 cursor-pointer"
                  />
                  Overhaul boost override
                </label>
              </div>

              {!isBoosted && !values.boostOverride ? (
                <p className="text-xs text-zinc-400 py-4 leading-relaxed">
                  {en ? (
                    <>This build is set as <strong className="text-zinc-200">NA (no turbo)</strong>. Turn on <span className="text-orange-400">Overhaul boost override</span> above to tune boost, wastegate, and anti-lag.</>
                  ) : (
                    <>Build kamu disetel sebagai <strong className="text-zinc-200">NA (tanpa turbo)</strong>. Aktifkan toggle <span className="text-orange-400">Overhaul boost override</span> di kanan atas kalau mau menyetel boost, wastegate, dan anti-lag.</>
                  )}
                </p>
              ) : (
                <>
                  <SliderControl
                    label="Boost Cut"
                    value={values.boostCutBar}
                    min={0.3}
                    max={4.5}
                    step={0.01}
                    decimals={2}
                    unit="Bar"
                    defaultValue={optActive ? defaults.boostCutBar : undefined}
                    hint={en ? 'Set at least 0.30 Bar above your highest boost-by-gear value.' : 'Set minimal 0.30 Bar di atas puncak boost-by-gear.'}
                    onChange={(v) => onChange({ boostCutBar: v })}
                  />
                  <SliderControl
                    label="Wastegate Pressure"
                    value={values.wastegatePsi}
                    min={vehicleLimits?.wastegatePsi.min ?? 0}
                    max={vehicleLimits?.wastegatePsi.max ?? 80}
                    step={0.5}
                    decimals={1}
                    unit="psi"
                    defaultValue={optActive ? defaults.wastegatePsi : undefined}
                    onChange={(v) => onChange({ wastegatePsi: v })}
                  />
                  <SliderControl
                    label="Turbo Target RPM"
                    value={values.turboTargetRpm}
                    min={vehicleLimits?.turboTargetRpm.min ?? 0}
                    max={vehicleLimits?.turboTargetRpm.max ?? 200000}
                    step={1000}
                    unit="rpm"
                    defaultValue={optActive ? defaults.turboTargetRpm : undefined}
                    hint={en ? 'Match the spool target in your BeamNG turbo mod (e.g. 20000 rpm).' : 'Sesuaikan spool target pada mod Turbo BeamNG (contoh: 20000 rpm).'}
                    onChange={(v) => onChange({ turboTargetRpm: v })}
                  />
                  <SliderControl
                    label="Max Anti-lag Power"
                    value={values.maxAntiLagPower}
                    min={0}
                    max={1}
                    step={0.01}
                    decimals={2}
                    unit=""
                    defaultValue={optActive ? defaults.maxAntiLagPower : undefined}
                    hint={en ? `App scale 0.00–1.00 (≈ ${antiLagModSec} s on RLS sliders using seconds).` : `Skala app 0.00–1.00 (≈ ${antiLagModSec} s pada slider RLS yang memakai satuan s).`}
                    onChange={(v) => onChange({ maxAntiLagPower: v })}
                  />
                </>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Boost by Gear panel (visible in Simple mode) */}
      {ecuMode === 'simple' && (isBoosted || values.boostOverride) && (
        <section className="cockpit-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-800 mb-4">
            <div>
              <h3 className="font-display font-semibold text-base text-zinc-50">
                {en ? `Boost-by-Gear (${gearCount} Active Gears)` : `Boost-by-Gear (${gearCount} Gigi Aktif)`}
              </h3>
              <p className="text-xs text-zinc-400">
                {en ? (
                  <>Dial back boost in low gears to stop wheelspin off the line. Open <strong className="text-zinc-200">Advanced</strong> for the RPM map.</>
                ) : (
                  <>Kurangi boost di gigi awal biar ban nggak selip pas launch. Untuk edit RPM map, buka mode <strong className="text-zinc-200">Advanced</strong>.</>
                )}
              </p>
            </div>
            <span className="font-mono tabular-nums text-xs text-zinc-300">
              {en ? 'Peak' : 'Puncak'}: {Math.max(...activeBoostGears).toFixed(2)} Bar · Cut: {values.boostCutBar.toFixed(2)} Bar
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {activeBoostGears.map((bar, idx) => {
              const overCut = bar >= values.boostCutBar - 0.1;
              return (
                <div
                  key={idx}
                  className={`cockpit-well p-3 space-y-2 ${
                    overCut ? '!border-red-500/80' : ''
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-display font-semibold text-zinc-200">
                      G{idx + 1}
                    </span>
                    <span
                      className={`font-mono tabular-nums font-semibold ${
                        overCut ? 'text-red-400' : 'text-orange-400'
                      }`}
                    >
                      {bar.toFixed(2)} Bar
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label={en ? `Gear ${idx + 1} Boost` : `Boost Gigi ${idx + 1}`}
                    min={0}
                    max={4.0}
                    step={0.05}
                    value={bar}
                    onChange={(e) => updateGearBoost(idx, Number(e.target.value))}
                    className="telemetry-slider"
                  />
                  <div className="h-1 bg-zinc-800 rounded overflow-hidden">
                    <div
                      className={`h-full ${overCut ? 'bg-red-500' : 'bg-orange-500'}`}
                      style={{ width: `${Math.min(100, (bar / 4.0) * 100)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Nitrous Oxide (N2O) */}
      <section className="cockpit-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-800">
          <div className="flex items-start gap-2.5">
            <Zap className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-display font-semibold text-base text-zinc-50">
                Nitrous Oxide (N2O)
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                {en
                  ? 'Turn on only if you installed a Nitrous Oxide bottle/kit in BeamNG.'
                  : 'Aktifkan jika mobil sudah dipasang part Nitrous Oxide (NOS/N2O) di BeamNG.'}
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded bg-[#0c0c0f] border border-zinc-700 text-xs font-medium text-zinc-100 cursor-pointer select-none shrink-0">
            <input
              type="checkbox"
              checked={values.n2oEnabled}
              onChange={(e) => onChange({ n2oEnabled: e.target.checked })}
              className="accent-orange-500 w-4 h-4 cursor-pointer"
            />
            {en ? 'Use Nitrous Oxide (N2O)' : 'Pakai Nitrous Oxide (N2O)'}
          </label>
        </div>

        {!values.n2oEnabled ? (
          <p className="text-xs text-zinc-400">
            {en
              ? 'Nitrous Oxide controls are hidden. Toggle the option above if your car carries an N2O bottle.'
              : 'Slider Nitrous Oxide disembunyikan. Nyalakan toggle di atas kalau mobil kamu sudah pasang tabung N2O.'}
          </p>
        ) : (
          <div className="grid md:grid-cols-3 gap-5">
            <div className="cockpit-well px-4 py-2">
              <SliderControl
                label="Minimum Gear"
                value={values.n2oMinGear}
                min={vehicleLimits?.n2oMinGear.min ?? 1}
                max={vehicleLimits?.n2oMinGear.max ?? Math.max(6, gearCount)}
                step={1}
                unit="Gear"
                defaultValue={optActive ? defaults.n2oMinGear : undefined}
                hint={en ? 'Usually 2nd gear or higher to prevent launch wheelspin.' : 'Biasanya minimal gigi 2 biar nggak langsung wheelspin pas launch.'}
                onChange={(v) => onChange({ n2oMinGear: v })}
              />
            </div>
            <div className="cockpit-well px-4 py-2">
              <SliderControl
                label={en ? 'Bottle Capacity' : 'Kapasitas Tabung'}
                value={values.n2oBottleLiters}
                min={vehicleLimits?.n2oBottleLiters.min ?? 5}
                max={vehicleLimits?.n2oBottleLiters.max ?? 200}
                step={1}
                unit="Liters"
                defaultValue={optActive ? defaults.n2oBottleLiters : undefined}
                hint={
                  en
                    ? 'Matches the Liters slider (some BeamNG builds mislabel it as "Minimum RPM").'
                    : 'Sesuai slider satuan Liters di BeamNG (sebagian mod salah kasih label "Minimum RPM").'
                }
                onChange={(v) => onChange({ n2oBottleLiters: v })}
              />
            </div>
            <div className="cockpit-well px-4 py-2">
              <SliderControl
                label="Minimum RPM"
                value={values.n2oMinRpm}
                min={vehicleLimits?.n2oMinRpm.min ?? 1000}
                max={vehicleLimits?.n2oMinRpm.max ?? 8000}
                step={100}
                unit="RPM"
                defaultValue={optActive ? defaults.n2oMinRpm : undefined}
                hint={en ? '2800–3500 RPM is safer against low-RPM knock.' : 'Kisaran 2800–3500 RPM lebih aman dari knock di RPM rendah.'}
                onChange={(v) => onChange({ n2oMinRpm: v })}
              />
            </div>
          </div>
        )}
      </section>

      {/* Decel / Overrun + Afterfire + Exhaust EQ */}
      <div className="grid xl:grid-cols-2 gap-6">
        <div className="space-y-6">
          <section className="cockpit-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-zinc-800">
              <h3 className="font-display font-semibold text-base text-zinc-50">
                DECEL (Off-Throttle)
              </h3>
              <div className="inline-flex items-center gap-1 p-0.5 rounded bg-[#0c0c0f] border border-zinc-800 text-xs">
                {(['stock', 'off', 'custom'] as DecelMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onChange({ decelMode: mode })}
                    className={`px-2.5 py-1 rounded font-medium capitalize cursor-pointer transition-colors ${
                      values.decelMode === mode
                        ? 'bg-zinc-700 text-zinc-100'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            {values.decelMode === 'stock' && (
              <p className="text-xs text-zinc-400 py-2">
                {en ? (
                  <>Lift-off behavior uses the engine&apos;s stock tune. Select <strong className="text-zinc-200">Custom</strong> to adjust Extra Fuel, Cut Delay, and Spark Retard.</>
                ) : (
                  <>Perilaku lepas gas mengikuti setelan bawaan mesin (Stock). Pilih <strong className="text-zinc-200">Custom</strong> untuk atur Extra Fuel, Cut Delay, dan Spark Retard.</>
                )}
              </p>
            )}
            {values.decelMode === 'off' && (
              <p className="text-xs text-zinc-400 py-2">
                {en
                  ? 'Aggressive fuel cut on lift-off (better fuel economy, minimal overrun pops).'
                  : 'Fuel cut agresif saat lepas gas (hemat BBM, minim letupan overrun).'}
              </p>
            )}
            {values.decelMode === 'custom' && (
              <div>
                <SliderControl
                  label="Extra fuel"
                  value={values.decelExtraFuelPct}
                  min={0}
                  max={200}
                  step={5}
                  unit="%"
                  defaultValue={defaults.decelExtraFuelPct}
                  hint="0% NONE · 100% normal · 200% DOUBLE."
                  onChange={(v) => onChange({ decelExtraFuelPct: v })}
                />
                <SliderControl
                  label="Cut delay"
                  value={values.decelCutDelay}
                  min={0}
                  max={2.0}
                  step={0.05}
                  decimals={2}
                  unit="s"
                  defaultValue={defaults.decelCutDelay}
                  onChange={(v) => onChange({ decelCutDelay: v })}
                />
                <label className="flex items-center gap-2 py-2.5 border-b border-zinc-800/70 text-xs font-medium text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={values.decelKeepFueling}
                    onChange={(e) => onChange({ decelKeepFueling: e.target.checked })}
                    className="accent-orange-500 w-4 h-4 cursor-pointer"
                  />
                  Keep fueling through all decel
                </label>
                <SliderControl
                  label="Spark retard"
                  value={values.decelSparkRetard}
                  min={-40}
                  max={20}
                  step={1}
                  unit="°"
                  defaultValue={defaults.decelSparkRetard}
                  hint={en ? 'Shown as 0°–20° retard in Fuel & Ignition; negative values retard spark further.' : 'Di mod Fuel & Ignition tertulis 0°–20° retard; nilai negatif = retard makin kuat.'}
                  onChange={(v) => onChange({ decelSparkRetard: v })}
                />
              </div>
            )}
          </section>

          <section className="cockpit-card p-5">
            <div className="flex items-center gap-2 pb-2 border-b border-zinc-800 mb-2">
              <Volume2 className="w-4 h-4 text-orange-400" />
              <h3 className="font-display font-semibold text-base text-zinc-50">
                Exhaust Sound EQ
              </h3>
            </div>
            <SliderControl
              label="Metallic"
              value={values.exhaustMetallicDb}
              min={-12}
              max={12}
              step={1}
              unit="dB"
              defaultValue={defaults.exhaustMetallicDb}
              onChange={(v) => onChange({ exhaustMetallicDb: v })}
            />
            <SliderControl
              label="Resonance"
              value={values.exhaustResonanceDb}
              min={-12}
              max={12}
              step={1}
              unit="dB"
              defaultValue={defaults.exhaustResonanceDb}
              onChange={(v) => onChange({ exhaustResonanceDb: v })}
            />
            <SliderControl
              label="Timbre"
              value={values.exhaustTimbreDb}
              min={-12}
              max={12}
              step={1}
              unit="dB"
              defaultValue={defaults.exhaustTimbreDb}
              onChange={(v) => onChange({ exhaustTimbreDb: v })}
            />
          </section>
        </div>

        <section className="cockpit-card p-5">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-800 mb-2">
            <div className="flex items-center gap-2">
              <Flame className="w-4 h-4 text-orange-400" />
              <h3 className="font-display font-semibold text-base text-zinc-50">
                Afterfire (Amount, Time & Volume)
              </h3>
            </div>
            <div className="relative flex items-center gap-2">
              {popPulse > 0 && (
                <span
                  key={popPulse}
                  aria-hidden="true"
                  className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-orange-500/80 animate-pop-flash"
                >
                  <span className="w-2.5 h-2.5 rounded-full bg-yellow-200" />
                </span>
              )}
              <button
                type="button"
                onClick={() => setPopPulse((n) => n + 1)}
                className="px-2.5 py-1 text-[11px] font-semibold rounded bg-orange-500/15 border border-orange-500/60 text-orange-300 hover:bg-orange-500 hover:text-[#101013] transition-colors cursor-pointer"
              >
                {en ? 'Test Pop' : 'Tes Letupan'}
              </button>
            </div>
          </div>
          <SliderControl
            label="Instant Afterfire Amount"
            value={values.afterfireInstantAmt}
            min={0}
            max={20}
            step={0.1}
            decimals={1}
            unit="%"
            defaultValue={defaults.afterfireInstantAmt}
            onChange={(v) => onChange({ afterfireInstantAmt: v })}
          />
          <SliderControl
            label="Sustained Afterfire Amount"
            value={values.afterfireSustainedAmt}
            min={0}
            max={20}
            step={0.1}
            decimals={1}
            unit="%"
            defaultValue={defaults.afterfireSustainedAmt}
            onChange={(v) => onChange({ afterfireSustainedAmt: v })}
          />
          <SliderControl
            label="Sustained Afterfire Time"
            value={values.afterfireTime}
            min={0}
            max={5}
            step={0.1}
            decimals={1}
            unit="%"
            defaultValue={defaults.afterfireTime}
            hint={en ? 'Matches BeamNG UI percentage display (e.g. 1.8%).' : 'Sesuai tampilan UI BeamNG yang memakai satuan % (contoh: 1.8%).'}
            onChange={(v) => onChange({ afterfireTime: v })}
          />
          <SliderControl
            label="Instant Afterfire Volume"
            value={values.afterfireVolume}
            min={0}
            max={5}
            step={0.1}
            decimals={1}
            unit="%"
            defaultValue={defaults.afterfireVolume}
            onChange={(v) => onChange({ afterfireVolume: v })}
          />
          <SliderControl
            label="Shift Afterfire Volume"
            value={values.afterfireShiftVolume}
            min={0}
            max={5}
            step={0.1}
            decimals={1}
            unit="%"
            defaultValue={defaults.afterfireShiftVolume}
            onChange={(v) => onChange({ afterfireShiftVolume: v })}
          />
          <SliderControl
            label="Sustained Afterfire Volume"
            value={values.afterfireSustainedVolume}
            min={0}
            max={5}
            step={0.1}
            decimals={1}
            unit="%"
            defaultValue={defaults.afterfireSustainedVolume}
            onChange={(v) => onChange({ afterfireSustainedVolume: v })}
          />
        </section>
      </div>
    </div>
  );
}
