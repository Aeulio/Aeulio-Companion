import { useId } from 'react';
import { Minus, Plus } from 'lucide-react';

interface SliderControlProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  decimals?: number;
  defaultValue?: number;
  idealMin?: number;
  idealMax?: number;
  hint?: string;
  onChange: (value: number) => void;
}

export function SliderControl({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  decimals = 0,
  defaultValue,
  idealMin,
  idealMax,
  hint,
  onChange,
}: SliderControlProps) {
  const id = useId();
  const clamped = Math.min(max, Math.max(min, value));
  const span = Math.max(0.0001, max - min);

  const hasIdeal = idealMin !== undefined && idealMax !== undefined;
  const inIdeal =
    hasIdeal && value >= idealMin && value <= idealMax;

  const idealLeftPct = hasIdeal
    ? Math.max(0, Math.min(100, ((idealMin - min) / span) * 100))
    : 0;
  const idealWidthPct = hasIdeal
    ? Math.max(
        2,
        Math.min(100 - idealLeftPct, ((idealMax - idealMin) / span) * 100)
      )
    : 0;
  const defaultLeftPct =
    defaultValue !== undefined
      ? Math.max(0, Math.min(100, ((defaultValue - min) / span) * 100))
      : null;

  const nudge = (dir: -1 | 1) => {
    const raw = value + dir * step;
    const rounded = Number(Math.min(max, Math.max(min, raw)).toFixed(decimals));
    onChange(rounded);
  };

  return (
    <div className="space-y-2 py-2.5 border-b border-zinc-700/60 last:border-b-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1 basis-40">
          <label
            htmlFor={id}
            className="text-sm font-medium text-zinc-100 block leading-snug"
          >
            {label}
          </label>
          {hint && (
            <p className="text-xs text-zinc-400 leading-snug mt-0.5">{hint}</p>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0 ml-auto">
          <button
            type="button"
            onClick={() => nudge(-1)}
            aria-label={`Kurangi ${label}`}
            className="w-7 h-7 flex items-center justify-center rounded bg-[#121215] border border-zinc-700 text-zinc-300 hover:border-orange-500 hover:text-white transition-colors cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <div className="relative flex items-center bg-[#121215] border border-zinc-700 rounded px-2 h-7 focus-within:border-orange-500">
            <input
              type="number"
              aria-label={`Nilai angka ${label}`}
              value={Number.isFinite(value) ? value : 0}
              min={min}
              max={max}
              step={step}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (Number.isFinite(parsed)) {
                  onChange(parsed);
                }
              }}
              className="w-16 bg-transparent text-right font-mono tabular-nums text-xs font-semibold text-zinc-100 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            />
            {unit && (
              <span className="ml-1.5 font-mono text-[11px] text-zinc-400 whitespace-nowrap">
                {unit}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => nudge(1)}
            aria-label={`Tambah ${label}`}
            className="w-7 h-7 flex items-center justify-center rounded bg-[#121215] border border-zinc-700 text-zinc-300 hover:border-orange-500 hover:text-white transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="relative flex items-center h-6">
        {hasIdeal && (
          <div
            aria-hidden="true"
            className="absolute top-1/2 -translate-y-1/2 h-2 rounded-sm bg-emerald-500/35 pointer-events-none z-0"
            style={{ left: `${idealLeftPct}%`, width: `${idealWidthPct}%` }}
          />
        )}
        {defaultLeftPct !== null && (
          <div
            aria-hidden="true"
            title={`Default: ${defaultValue} ${unit}`}
            className="absolute top-1/2 -translate-y-1/2 w-0.5 h-4 bg-zinc-300/75 pointer-events-none z-0"
            style={{ left: `${defaultLeftPct}%` }}
          />
        )}
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={clamped}
          onChange={(e) => onChange(Number(e.target.value))}
          className="telemetry-slider relative z-10"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums text-zinc-400">
        <span>
          {min.toLocaleString('id-ID')} {unit}
        </span>
        {hasIdeal ? (
          <span className={inIdeal ? 'text-emerald-400 font-medium' : 'text-amber-400'}>
            {inIdeal ? 'Optimal' : 'Target'}: {idealMin.toLocaleString('id-ID')}–{idealMax.toLocaleString('id-ID')} {unit}
          </span>
        ) : (
          <span />
        )}
        <span>
          {max.toLocaleString('id-ID')} {unit}
        </span>
      </div>
    </div>
  );
}
