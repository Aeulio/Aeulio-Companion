import { useMemo, useState } from 'react';
import { Flame, Gauge, RotateCcw, Zap } from 'lucide-react';
import { EngineTune, VehicleSetup } from '../types/tuning';
import { useI18n } from '../i18n/I18nContext';

interface FuelIgnitionMapsProps {
  setup: VehicleSetup;
  values: EngineTune;
  defaults: EngineTune;
  gearCount: number;
  onChange: (patch: Partial<EngineTune>) => void;
}

const LOAD_ROWS = [0, 15, 30, 45, 60, 75, 90, 100];
const COL_COUNT = 12;

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function round1(n: number): number {
  return Number(n.toFixed(1));
}

function buildStockAfr(loadPct: number, rpmRatio: number, isDiesel: boolean): number {
  if (isDiesel) {
    return round2(24 - (loadPct / 100) * 6.5 - rpmRatio * 0.4);
  }
  if (loadPct <= 45) return 14.7;
  const loadFactor = (loadPct - 45) / 55;
  const wotStock = 12.64;
  return round2(14.7 - loadFactor * (14.7 - wotStock));
}

function buildTargetAfrDelta(loadPct: number, rpmRatio: number, targetAfr: number, stockWot: number): number {
  if (loadPct <= 45 || rpmRatio < 0.2) return 0;
  const loadWeight = (loadPct - 45) / 55;
  const rpmWeight = Math.min(1, (rpmRatio - 0.18) / 0.28);
  return round2((targetAfr - stockWot) * loadWeight * rpmWeight);
}

function buildTimingDelta(loadPct: number, rpmRatio: number, timingOffset: number): number {
  if (loadPct <= 45 || rpmRatio < 0.2) return 0;
  const loadWeight = loadPct >= 75 ? 1 : (loadPct - 45) / 30;
  const rpmWeight = Math.min(1, (rpmRatio - 0.18) / 0.26);
  return round1(timingOffset * loadWeight * rpmWeight);
}

export function FuelIgnitionMaps({
  setup,
  values,
  defaults,
  gearCount,
  onChange,
}: FuelIgnitionMapsProps) {
  const { lang } = useI18n();
  const en = lang === 'en';
  const locale = en ? 'en-US' : 'id-ID';
  const isDiesel = setup.aspiration === 'diesel';
  const isBoosted =
    setup.aspiration === 'turbo' ||
    setup.aspiration === 'supercharged' ||
    (isDiesel && setup.dieselHasTurbo !== false);

  const [subTab, setSubTab] = useState<'afr' | 'timing' | 'boost'>('afr');
  const [viewMode, setViewMode] = useState<'delta' | 'absolute'>('delta');
  const [cellOffsets, setCellOffsets] = useState<Record<string, number>>({});
  const [selectedCell, setSelectedCell] = useState<{ row: number; col: number }>({ row: 7, col: 11 });

  const rpmCols = useMemo(() => {
    const maxRpm = Math.max(3000, values.rpmLimit);
    return Array.from({ length: COL_COUNT }, (_, i) =>
      Math.round((maxRpm * i) / (COL_COUNT - 1))
    );
  }, [values.rpmLimit]);

  const stockWotAfr = isDiesel ? 17.5 : 12.64;
  const timingOffset = round1(values.ignitionTimingDeg - defaults.ignitionTimingDeg);

  const activeBoostGears = Array.from({ length: gearCount }, (_, i) => {
    return values.boostByGear[i] ?? values.boostByGear[values.boostByGear.length - 1] ?? 1.0;
  });

  const rpmBoostPoints = useMemo(() => {
    const maxRpm = Math.max(3000, values.rpmLimit);
    const arr =
      values.boostByRpm && values.boostByRpm.length === 6
        ? values.boostByRpm
        : defaults.boostByRpm;
    return arr.map((bar, i) => ({
      rpm: Math.round((maxRpm * (i + 1)) / 6),
      bar,
    }));
  }, [values.boostByRpm, values.rpmLimit, defaults.boostByRpm]);

  const cellKey = (tab: 'afr' | 'timing', row: number, col: number) => `${tab}:${row}:${col}`;

  const nudgeCell = (tab: 'afr' | 'timing', delta: number) => {
    const key = cellKey(tab, selectedCell.row, selectedCell.col);
    setCellOffsets((prev) => ({
      ...prev,
      [key]: Number(((prev[key] ?? 0) + delta).toFixed(2)),
    }));
  };

  return (
    <div className="space-y-4">
      {/* Sub-tab switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded bg-[#121215] border border-zinc-700">
          <button
            type="button"
            onClick={() => setSubTab('afr')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
              subTab === 'afr'
                ? 'bg-[#27272a] text-orange-400 border border-orange-500/50'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            AFR
          </button>
          <button
            type="button"
            onClick={() => setSubTab('timing')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
              subTab === 'timing'
                ? 'bg-[#27272a] text-orange-400 border border-orange-500/50'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            Timing
          </button>
          <button
            type="button"
            onClick={() => setSubTab('boost')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
              subTab === 'boost'
                ? 'bg-[#27272a] text-orange-400 border border-orange-500/50'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Gauge className="w-3.5 h-3.5" />
            Boost by gear
          </button>
        </div>

        {(subTab === 'afr' || subTab === 'timing') && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-0.5 rounded bg-[#121215] border border-zinc-700 text-[11px]">
              <button
                type="button"
                onClick={() => setViewMode('delta')}
                className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
                  viewMode === 'delta' ? 'bg-zinc-700 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                vs stock
              </button>
              <button
                type="button"
                onClick={() => setViewMode('absolute')}
                className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
                  viewMode === 'absolute' ? 'bg-zinc-700 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Absolute
              </button>
            </div>
            <button
              type="button"
              onClick={() => nudgeCell(subTab, subTab === 'afr' ? -0.1 : -0.5)}
              className="px-2 py-1 text-xs font-mono rounded bg-[#121215] border border-zinc-700 text-zinc-200 hover:border-orange-500 cursor-pointer"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => nudgeCell(subTab, subTab === 'afr' ? 0.1 : 0.5)}
              className="px-2 py-1 text-xs font-mono rounded bg-[#121215] border border-zinc-700 text-zinc-200 hover:border-orange-500 cursor-pointer"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => setCellOffsets({})}
              title={en ? 'Reset manual cell edits' : 'Reset koreksi sel manual'}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded border border-zinc-700 text-zinc-300 hover:border-orange-500 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>
        )}
      </div>

      {/* AFR / Timing 2D grid */}
      {(subTab === 'afr' || subTab === 'timing') && (
        <div className="space-y-2.5">
          <div className="text-[11px] text-zinc-400 flex flex-wrap items-center justify-between gap-2">
            <span>
              {en ? 'Selected cell:' : 'Sel terpilih:'}{' '}
              <strong className="font-mono text-orange-300">
                {rpmCols[selectedCell.col].toLocaleString(locale)} RPM · {LOAD_ROWS[selectedCell.row]}% load
              </strong>
              {' '}
              {en
                ? '(click a cell, then press − / + to fine-tune)'
                : '(klik sel lalu tekan − / + untuk koreksi manual)'}
            </span>
            <span className="font-mono text-zinc-500">
              {subTab === 'afr'
                ? `Target WOT: ${values.targetAfr.toFixed(2)} AFR (stock ${stockWotAfr.toFixed(2)})`
                : (en
                    ? `Timing offset: ${timingOffset >= 0 ? '+' : ''}${timingOffset.toFixed(1)}° vs stock`
                    : `Offset Timing: ${timingOffset >= 0 ? '+' : ''}${timingOffset.toFixed(1)}° dari stock`)}
            </span>
          </div>

          <div className="overflow-x-auto border border-zinc-800 rounded-md bg-[#0c0c0f]">
            <table className="w-full text-[11px] font-mono tabular-nums border-collapse">
              <thead>
                <tr className="bg-[#141418] text-zinc-400 border-b border-zinc-800">
                  <th className="py-2 px-2 text-left whitespace-nowrap sticky left-0 bg-[#141418] border-r border-zinc-800">
                    Load / rpm
                  </th>
                  {rpmCols.map((rpm) => (
                    <th key={rpm} className="py-2 px-1.5 text-center whitespace-nowrap min-w-[54px]">
                      {rpm.toLocaleString(locale)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {LOAD_ROWS.map((loadPct, rIdx) => (
                  <tr key={loadPct} className="border-b border-zinc-800/70 last:border-b-0">
                    <td className="py-1.5 px-2 font-semibold text-zinc-300 bg-[#18181b] sticky left-0 border-r border-zinc-700 whitespace-nowrap">
                      {loadPct}%
                    </td>
                    {rpmCols.map((_, cIdx) => {
                      const rpmRatio = cIdx / (COL_COUNT - 1);
                      const isSelected = selectedCell.row === rIdx && selectedCell.col === cIdx;
                      const manualOffset = cellOffsets[cellKey(subTab, rIdx, cIdx)] ?? 0;

                      if (subTab === 'afr') {
                        const stockVal = buildStockAfr(loadPct, rpmRatio, isDiesel);
                        const baseDelta = buildTargetAfrDelta(loadPct, rpmRatio, values.targetAfr, stockWotAfr);
                        const totalDelta = round2(baseDelta + manualOffset);
                        const absVal = round2(stockVal + totalDelta);
                        const displayVal = viewMode === 'delta' ? absVal.toFixed(2) : absVal.toFixed(2);
                        const bgClass =
                          totalDelta < -0.04
                            ? 'bg-sky-900/45 text-sky-100'
                            : totalDelta > 0.04
                              ? 'bg-orange-900/45 text-orange-100'
                              : 'bg-[#1a1a1f] text-zinc-300';
                        return (
                          <td key={cIdx} className="p-0.5">
                            <button
                              type="button"
                              onClick={() => setSelectedCell({ row: rIdx, col: cIdx })}
                              className={`w-full py-1.5 px-1 rounded-sm text-center transition-colors cursor-pointer ${bgClass} ${
                                isSelected ? 'ring-1 ring-amber-400 font-bold' : 'hover:brightness-125'
                              }`}
                            >
                              {viewMode === 'delta' && totalDelta !== 0
                                ? `${displayVal}`
                                : displayVal}
                            </button>
                          </td>
                        );
                      }

                      const baseStockTiming = round1(defaults.ignitionTimingDeg * (0.55 + (loadPct / 100) * 0.45));
                      const baseDelta = buildTimingDelta(loadPct, rpmRatio, timingOffset);
                      const totalDelta = round1(baseDelta + manualOffset);
                      const absTiming = round1(baseStockTiming + totalDelta);
                      const bgClass =
                        totalDelta > 0.1
                          ? 'bg-orange-900/50 text-orange-100'
                          : totalDelta < -0.1
                            ? 'bg-sky-900/45 text-sky-100'
                            : 'bg-[#1a1a1f] text-zinc-300';
                      return (
                        <td key={cIdx} className="p-0.5">
                          <button
                            type="button"
                            onClick={() => setSelectedCell({ row: rIdx, col: cIdx })}
                            className={`w-full py-1.5 px-1 rounded-sm text-center transition-colors cursor-pointer ${bgClass} ${
                              isSelected ? 'ring-1 ring-amber-400 font-bold' : 'hover:brightness-125'
                            }`}
                          >
                            {viewMode === 'delta'
                              ? `${totalDelta >= 0 && totalDelta !== 0 ? '+' : ''}${totalDelta.toFixed(1)}`
                              : `${absTiming.toFixed(1)}°`}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Color legend matching BeamNG Fuel & Ignition */}
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-zinc-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-sky-700/80" />
              {subTab === 'afr'
                ? (en ? 'Richer than stock' : 'Lebih kaya (rich) dari stock')
                : (en ? 'Less advance (retarded)' : 'Less advance (mundur)')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-zinc-700" />
              Stock
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-orange-700/80" />
              {subTab === 'afr'
                ? (en ? 'Leaner than stock' : 'Lebih kering (lean) dari stock')
                : (en ? 'More advance' : 'More advance (maju)')}
            </span>
          </div>
        </div>
      )}

      {/* Boost by gear / RPM map sub-tab */}
      {subTab === 'boost' && (
        <div className="bg-[#121215] border border-zinc-700 rounded-md p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={values.boostOverride}
                onChange={(e) => onChange({ boostOverride: e.target.checked })}
                className="accent-orange-500 w-4 h-4 cursor-pointer"
              />
              Overhaul boost override
            </label>

            <div className="inline-flex items-center gap-1 p-0.5 rounded bg-[#18181b] border border-zinc-700 text-xs">
              <button
                type="button"
                onClick={() => onChange({ boostControlMode: 'per_gear' })}
                className={`px-3 py-1 rounded font-medium cursor-pointer ${
                  values.boostControlMode !== 'rpm_map'
                    ? 'bg-zinc-700 text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Per gear
              </button>
              <button
                type="button"
                onClick={() => onChange({ boostControlMode: 'rpm_map' })}
                className={`px-3 py-1 rounded font-medium cursor-pointer ${
                  values.boostControlMode === 'rpm_map'
                    ? 'bg-zinc-700 text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                RPM map
              </button>
            </div>
          </div>

          {!isBoosted && !values.boostOverride ? (
            <p className="text-xs text-zinc-400">
              {en ? (
                <>This car is set as NA. Enable <span className="text-orange-400">Overhaul boost override</span> to edit boost-by-gear or RPM curves.</>
              ) : (
                <>Mobil disetel sebagai NA. Aktifkan <span className="text-orange-400">Overhaul boost override</span> kalau mau mengatur kurva boost per gigi / RPM.</>
              )}
            </p>
          ) : values.boostControlMode === 'rpm_map' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
              {rpmBoostPoints.map((pt, idx) => (
                <div key={pt.rpm} className="bg-[#18181b] border border-zinc-700 rounded p-2.5 space-y-1.5">
                  <span className="text-[11px] font-mono text-zinc-400 block">
                    {pt.rpm.toLocaleString(locale)} RPM
                  </span>
                  <input
                    type="number"
                    aria-label={`Boost ${pt.rpm} RPM`}
                    step={0.05}
                    min={0}
                    max={4.5}
                    value={pt.bar}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (!Number.isFinite(v)) return;
                      const next = rpmBoostPoints.map((p, i) => (i === idx ? Number(v.toFixed(2)) : p.bar));
                      onChange({ boostByRpm: next });
                    }}
                    className="w-full h-7 px-2 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-orange-300 outline-none focus:border-orange-500"
                  />
                  <span className="text-[10px] text-zinc-500 block">Bar</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
              {activeBoostGears.map((bar, idx) => (
                <div key={idx} className="bg-[#18181b] border border-zinc-700 rounded p-2.5 space-y-1.5">
                  <span className="text-[11px] font-mono text-zinc-400 block">G{idx + 1}</span>
                  <input
                    type="number"
                    aria-label={`Target Boost G${idx + 1}`}
                    step={0.05}
                    min={0}
                    max={4.5}
                    value={bar}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (!Number.isFinite(v)) return;
                      const next = [...activeBoostGears];
                      next[idx] = Number(v.toFixed(2));
                      onChange({ boostByGear: next });
                    }}
                    className="w-full h-7 px-2 rounded bg-[#121215] border border-zinc-700 font-mono tabular-nums text-xs text-orange-300 outline-none focus:border-orange-500"
                  />
                  <span className="text-[10px] text-zinc-500 block">Bar</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
