'use client';
/** A measured value in millimetres. Committed with Enter or when the field is left; a refused value shows the reason and keeps the last valid one. */
import { useEffect, useState } from 'react';
import { parseNumber } from '@/engine/drawing/edit';
import { cx } from '@/components/glass-ui';

const show = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? '' : String(+v.toFixed(2)));

export function Mm({ label, value, onCommit, placeholder, unit = 'mm', testId, onFocus, hint }: {
  label: string; value: number | undefined; onCommit: (v: number | undefined) => string | null;
  /** shown for an empty (automatic) value; an empty entry then resets to automatic */
  placeholder?: string; unit?: string; testId?: string; onFocus?: () => void; hint?: string;
}) {
  const [text, setText] = useState(show(value));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setText(show(value)); setError(null); }, [value]);
  const commit = () => {
    if (text.trim() === show(value)) { setError(null); return; }
    if (!text.trim() && placeholder !== undefined) { setError(onCommit(undefined)); return; }
    const v = parseNumber(text);
    const e = v === null ? 'Enter a number in millimetres.' : onCommit(v);
    setError(e);
  };
  return (
    <label className="flex min-w-0 flex-col gap-1 text-[11.5px] ink-3" title={hint}>
      <span className="leading-tight">{label}</span>
      <span className={cx('field flex h-8 items-center gap-1 rounded-lg px-2', error && 'ring-1 ring-[var(--color-bad)]')}>
        <input inputMode="decimal" value={text} placeholder={placeholder} data-testid={testId} aria-invalid={!!error} aria-label={label}
          onChange={(e) => { setText(e.target.value); setError(null); }} onBlur={commit} onFocus={onFocus}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } if (e.key === 'Escape') { setText(show(value)); setError(null); } }}
          className="w-full min-w-0 bg-transparent text-[13px] tabular-nums text-[var(--ink)] outline-none" />
        <span className="shrink-0">{unit}</span>
      </span>
      {error && <span role="alert" className="text-[11px] leading-snug text-[var(--color-bad)]">{error}</span>}
    </label>
  );
}

export function Pick<T extends string>({ label, value, options, onChange, testId }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; testId?: string }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-[11.5px] ink-3">{label}
      <select value={value} data-testid={testId} onChange={(e) => onChange(e.target.value as T)} className="field h-8 w-full min-w-0 rounded-lg px-1.5 text-[12.5px] text-[var(--ink)] outline-none">
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}
