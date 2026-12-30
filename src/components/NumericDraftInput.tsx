import { useEffect, useRef, useState } from 'react';

interface NumericDraftInputProps {
  id?: string;
  value: number;
  min?: number;
  max?: number;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  onChangeValue: (next: number) => void;
}

/**
 * Decimal-friendly numeric input that cleanly supports highlighting all text
 * and deleting to empty, typing `0` or decimals like `0.331`, and values below
 * any arbitrary threshold without snapping back.
 */
export function NumericDraftInput({
  id,
  value,
  min = 0,
  max,
  placeholder = '0',
  ariaLabel,
  className = '',
  onChangeValue,
}: NumericDraftInputProps) {
  const focusedRef = useRef(false);
  const [draft, setDraft] = useState<string>(() =>
    Number.isFinite(value) ? String(value) : '0'
  );

  useEffect(() => {
    if (!focusedRef.current) {
      setDraft(Number.isFinite(value) ? String(value) : '0');
    }
  }, [value]);

  const handleChange = (rawInput: string) => {
    const normalized = rawInput.replace(/,/g, '.');
    // Allow empty string so highlight + Delete/Backspace works cleanly
    if (normalized === '') {
      setDraft('');
      onChangeValue(Math.max(min, 0));
      return;
    }

    // Strip disallowed characters (allow optional leading '-' only when min < 0)
    const allowNegative = min < 0;
    const validPattern = allowNegative ? /^-?\d*\.?\d*$/ : /^\d*\.?\d*$/;
    if (!validPattern.test(normalized)) {
      return;
    }

    setDraft(normalized);

    // Intermediate typing states ("0.", ".", "-") shouldn't jump cursor or value yet
    if (normalized === '.' || normalized === '-' || normalized === '-.') {
      return;
    }

    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) {
      return;
    }

    let next = parsed;
    if (next < min) next = min;
    if (max !== undefined && next > max) next = max;
    onChangeValue(next);
  };

  const handleFocus = () => {
    focusedRef.current = true;
  };

  const handleBlur = () => {
    focusedRef.current = false;
    const cleaned = draft.replace(/,/g, '.').trim();
    if (cleaned === '' || cleaned === '.' || cleaned === '-' || cleaned === '-.') {
      const fallback = Math.max(min, 0);
      setDraft(String(fallback));
      onChangeValue(fallback);
      return;
    }
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed)) {
      const fallback = Math.max(min, 0);
      setDraft(String(fallback));
      onChangeValue(fallback);
      return;
    }
    let next = parsed;
    if (next < min) next = min;
    if (max !== undefined && next > max) next = max;
    setDraft(String(next));
    onChangeValue(next);
  };

  return (
    <input
      id={id}
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={draft}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onChange={(e) => handleChange(e.target.value)}
      className={className}
    />
  );
}
