import { useEffect, useState } from 'react';
import { Flame, RotateCcw, Zap } from 'lucide-react';
import { EngineTune, VehicleSetup } from '../types/tuning';
import { SliderControl } from './SliderControl';

interface EngineTabProps {
  setup: VehicleSetup;
  values: EngineTune;
  defaults: EngineTune;
  gearCount: number;
  onChange: (patch: Partial<EngineTune>) => void;
  onReset: () => void;
}

export function EngineTab({
  setup,
  values,
  defaults,
  gearCount,
  onChange,
  onReset,
}: EngineTabProps) {
  const isEv = setup.aspiration === 'ev';
  const isDiesel = setup.aspiration === 'diesel';
  const isBoosted =
    setup.aspiration === 'turbo' ||
    setup.aspiration === 'supercharged' ||
    (isDiesel && setup.dieselHasTurbo !== false);

  const afrIdealMin = isDiesel ? 16.0 : isBoosted ? 11.2 : 12.5;
  const afrIdealMax = isDiesel ? 19.5 : isBoosted ? 12.1 : 13.2;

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
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-700">
          <div>
            <h2 className="font-display text-xl font-bold text-zinc-100">
              Manajemen Mesin & RLS (Electric / EV)
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Mobil listrik tidak memakai AFR, timing pengapian, wastegate, ataupun afterfire.
            </p>
          </div>
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-zinc-600 text-zinc-200 hover:border-orange-500 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>

        <div className="bg-[#27272a] border border-zinc-700 rounded-md p-6 space-y-4">
          <div className="flex items-start gap-3">
            <Zap className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-display text-lg font-semibold text-zinc-100">
                Setup EV Terdeteksi
              </h3>
              <p className="text-sm text-zinc-300 mt-1 leading-relaxed">
                Untuk motor listrik di BeamNG, parameter bensin dan pengapian otomatis dinonaktifkan biar fokus ke batas RPM motor, suspensi, tekanan ban, alignment, dan rasio reduksi.
              </p>
            </div>
          </div>

          <div className="pt-2 max-w-xl">
            <SliderControl
              label="Batas RPM Motor Listrik"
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-700">
        <div>
          <h2 className="font-display text-xl font-bold text-zinc-100">
            Engine Management (RLS & Fuel/Ignition)
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Atur Target AFR, Timing, Boost-by-Gear, Decel/Overrun, Afterfire, Anti-lag, dan Rev Limiter.
          </p>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-zinc-600 text-zinc-200 hover:border-orange-500 hover:text-orange-300 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Mesin & RLS
        </button>
      </div>

      <div className="grid xl:grid-cols-2 gap-6">
        {/* Fuel & Ignition */}
        <section className="bg-[#27272a] border border-zinc-700 rounded-md p-5">
          <h3 className="font-display font-semibold text-base text-zinc-100 pb-2 border-b border-zinc-700 mb-2">
            Fuel, Ignition & Limiter
          </h3>
          <SliderControl
            label="Target AFR (Simple Mode)"
            value={values.targetAfr}
            min={isDiesel ? 13 : 9.5}
            max={isDiesel ? 24 : 15.5}
            step={0.1}
            decimals={1}
            unit="AFR"
            defaultValue={defaults.targetAfr}
            idealMin={afrIdealMin}
            idealMax={afrIdealMax}
            hint={isBoosted ? 'Makin kecil = makin basah & aman buat boost tinggi.' : 'Optimal tenaga NA biasanya 12.6–13.1.'}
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
            defaultValue={defaults.ignitionTimingDeg}
            idealMin={isDiesel ? 10 : isBoosted ? 13 : 22}
            idealMax={isDiesel ? 18 : isBoosted ? 19 : 30}
            onChange={(v) => onChange({ ignitionTimingDeg: v })}
          />
          <SliderControl
            label="RPM Limit (Rev Limiter)"
            value={values.rpmLimit}
            min={1800}
            max={12000}
            step={100}
            unit="RPM"
            defaultValue={defaults.rpmLimit}
            onChange={(v) => onChange({ rpmLimit: v })}
          />
          <SliderControl
            label="RPM Cut Time"
            value={values.rpmCutTime}
            min={0.01}
            max={0.35}
            step={0.01}
            decimals={2}
            unit="s"
            defaultValue={defaults.rpmCutTime}
            hint="Pendek (0.03–0.05 s) buat limiter rapat & cepat."
            onChange={(v) => onChange({ rpmCutTime: v })}
          />
        </section>

        {/* Boost & Wastegate */}
        <section className="bg-[#27272a] border border-zinc-700 rounded-md p-5">
          <div className="flex items-center justify-between gap-3 pb-2 border-b border-zinc-700 mb-2">
            <h3 className="font-display font-semibold text-base text-zinc-100">
              Boost, Wastegate & Anti-lag
            </h3>
            <label className="inline-flex items-center gap-2 text-xs text-zinc-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={values.boostOverride}
                onChange={(e) => onChange({ boostOverride: e.target.checked })}
                className="accent-orange-500 w-4 h-4 cursor-pointer"
              />
              Boost Override
            </label>
          </div>

          {!isBoosted && !values.boostOverride ? (
            <p className="text-xs text-zinc-400 py-4 leading-relaxed">
              Build kamu disetel sebagai <strong className="text-zinc-200">NA (tanpa turbo)</strong>. Aktifkan toggle <span className="text-orange-400">Boost Override</span> di kanan atas kalau mau menyetel kurva boost dan wastegate secara manual.
            </p>
          ) : (
            <>
              <SliderControl
                label="Boost Cut Limit"
                value={values.boostCutBar}
                min={0.3}
                max={4.5}
                step={0.05}
                decimals={2}
                unit="Bar"
                defaultValue={defaults.boostCutBar}
                hint="Set minimal 0.30 Bar di atas puncak boost-by-gear."
                onChange={(v) => onChange({ boostCutBar: v })}
              />
              <SliderControl
                label="Wastegate Spring Pressure"
                value={values.wastegatePsi}
                min={0}
                max={60}
                step={0.5}
                decimals={1}
                unit="PSI"
                defaultValue={defaults.wastegatePsi}
                onChange={(v) => onChange({ wastegatePsi: v })}
              />
              <SliderControl
                label="Max Anti-lag Power"
                value={values.maxAntiLagPower}
                min={0}
                max={1}
                step={0.01}
                decimals={2}
                unit=""
                defaultValue={defaults.maxAntiLagPower}
                hint="0.00 mati · 0.50–0.75 mantap buat drag/rally turbo."
                onChange={(v) => onChange({ maxAntiLagPower: v })}
              />
            </>
          )}
        </section>
      </div>

      {/* Boost by Gear panel */}
      {(isBoosted || values.boostOverride) && (
        <section className="bg-[#27272a] border border-zinc-700 rounded-md p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-700 mb-4">
            <div>
              <h3 className="font-display font-semibold text-base text-zinc-100">
                Boost-by-Gear ({gearCount} Gigi Aktif)
              </h3>
              <p className="text-xs text-zinc-400">
                Kurangi boost di gigi awal biar ban nggak selip pas launch atau keluar tikungan sempit.
              </p>
            </div>
            <span className="font-mono tabular-nums text-xs text-zinc-300">
              Puncak: {Math.max(...activeBoostGears).toFixed(2)} Bar · Cut: {values.boostCutBar.toFixed(2)} Bar
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {activeBoostGears.map((bar, idx) => {
              const overCut = bar >= values.boostCutBar - 0.1;
              return (
                <div
                  key={idx}
                  className={`bg-[#18181b] border rounded p-3 space-y-2 ${
                    overCut ? 'border-red-500/80' : 'border-zinc-700'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-display font-semibold text-zinc-200">
                      Gigi {idx + 1}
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
                    aria-label={`Boost Gigi ${idx + 1}`}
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

      {/* Decel / Overrun & Afterfire */}
      <div className="grid xl:grid-cols-2 gap-6">
        <section className="bg-[#27272a] border border-zinc-700 rounded-md p-5">
          <h3 className="font-display font-semibold text-base text-zinc-100 pb-2 border-b border-zinc-700 mb-2">
            Decel / Overrun
          </h3>
          <SliderControl
            label="Extra Fuel saat Lepas Gas"
            value={values.decelExtraFuelPct}
            min={0}
            max={60}
            step={1}
            unit="%"
            defaultValue={defaults.decelExtraFuelPct}
            onChange={(v) => onChange({ decelExtraFuelPct: v })}
          />
          <SliderControl
            label="Cut Delay"
            value={values.decelCutDelay}
            min={0}
            max={1.5}
            step={0.05}
            decimals={2}
            unit="s"
            defaultValue={defaults.decelCutDelay}
            onChange={(v) => onChange({ decelCutDelay: v })}
          />
          <SliderControl
            label="Spark Retard"
            value={values.decelSparkRetard}
            min={-40}
            max={5}
            step={1}
            unit="°"
            defaultValue={defaults.decelSparkRetard}
            hint="Makin negatif = letupan overrun makin kerasa di knalpot."
            onChange={(v) => onChange({ decelSparkRetard: v })}
          />
        </section>

        <section className="bg-[#27272a] border border-zinc-700 rounded-md p-5">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-700 mb-2">
            <div className="flex items-center gap-2">
              <Flame className="w-4 h-4 text-orange-400" />
              <h3 className="font-display font-semibold text-base text-zinc-100">
                Afterfire (Pops & Bangs)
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
                className="px-2.5 py-1 text-[11px] font-semibold rounded bg-orange-500/15 border border-orange-500/60 text-orange-300 hover:bg-orange-500 hover:text-[#18181b] transition-colors cursor-pointer"
              >
                Tes Letupan
              </button>
            </div>
          </div>
          <SliderControl
            label="Instant Afterfire Amount"
            value={values.afterfireInstantAmt}
            min={0}
            max={100}
            step={1}
            unit="%"
            defaultValue={defaults.afterfireInstantAmt}
            onChange={(v) => onChange({ afterfireInstantAmt: v })}
          />
          <SliderControl
            label="Sustained Afterfire Amount"
            value={values.afterfireSustainedAmt}
            min={0}
            max={100}
            step={1}
            unit="%"
            defaultValue={defaults.afterfireSustainedAmt}
            onChange={(v) => onChange({ afterfireSustainedAmt: v })}
          />
          <SliderControl
            label="Afterfire Time"
            value={values.afterfireTime}
            min={0}
            max={2.0}
            step={0.05}
            decimals={2}
            unit="s"
            defaultValue={defaults.afterfireTime}
            onChange={(v) => onChange({ afterfireTime: v })}
          />
          <SliderControl
            label="Afterfire Volume"
            value={values.afterfireVolume}
            min={0}
            max={2.0}
            step={0.05}
            decimals={2}
            unit="×"
            defaultValue={defaults.afterfireVolume}
            onChange={(v) => onChange({ afterfireVolume: v })}
          />
        </section>
      </div>
    </div>
  );
}
