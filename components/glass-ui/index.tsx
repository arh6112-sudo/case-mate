'use client';
/**
 * Liquid-glass UI primitives. Small, accessible, theme-aware building blocks used everywhere.
 */
import { forwardRef, useId, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { motion } from 'motion/react';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

export const spring = { type: 'spring' as const, stiffness: 420, damping: 34, mass: 0.8 };

export function Glass({ className, children, strong, as: As = 'div' }: { className?: string; children: ReactNode; strong?: boolean; as?: 'div' | 'aside' | 'section' | 'header' | 'footer' | 'nav' }) {
  return <As className={cx(strong ? 'glass-strong' : 'glass', 'rounded-[var(--radius-glass)]', className)}>{children}</As>;
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'soft'; size?: 'sm' | 'md' | 'lg' };
export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button({ variant = 'soft', size = 'md', className, ...p }, ref) {
  return (
    <button
      ref={ref}
      {...p}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-full font-medium transition-all active:scale-[0.97] disabled:opacity-40 disabled:pointer-events-none select-none',
        size === 'sm' && 'h-8 px-3 text-[13px]',
        size === 'md' && 'h-9 px-4 text-sm',
        size === 'lg' && 'h-12 px-7 text-[15px]',
        variant === 'primary' && 'bg-[var(--ink)] text-[var(--bg-1)] shadow-lg hover:opacity-90',
        variant === 'soft' && 'field text-[var(--ink)]',
        variant === 'ghost' && 'text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--field)]',
        className,
      )}
    />
  );
});

export function IconButton({ label, active, className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button
      aria-label={label}
      title={label}
      aria-pressed={active}
      {...p}
      className={cx(
        'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-all active:scale-95 disabled:opacity-35',
        active ? 'bg-[var(--ink)] text-[var(--bg-1)]' : 'text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--field)]',
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Section({ title, children, aside, className, collapsible, defaultOpen = true }: { title?: string; children: ReactNode; aside?: ReactNode; className?: string; collapsible?: boolean; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  if (collapsible && title) {
    return (
      <section className={cx('space-y-3', className)}>
        <div className="flex items-center justify-between">
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.08em] ink-3 hover:text-[var(--ink-2)]">
            <span className={cx('inline-block transition-transform', open ? 'rotate-90' : '')}>›</span>{title}
          </button>
          {aside}
        </div>
        {open && children}
      </section>
    );
  }
  return (
    <section className={cx('space-y-3', className)}>
      {title && (
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] ink-3">{title}</h3>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

export function Slider({ label, value, min, max, step = 0.1, unit = 'mm', onChange, hint, disabled, reset }: {
  label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void; hint?: string; disabled?: boolean;
  /** recommended / default value: shows a reset button when the value differs */
  reset?: number;
}) {
  const id = useId();
  const pct = ((value - min) / (max - min)) * 100;
  const decimals = step < 0.1 ? 2 : step < 1 ? 1 : 0;
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (raw: string) => {
    setDraft(null);
    const v = parseFloat(raw.replace(',', '.'));
    if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, Math.round(v / step) * step)));
  };
  return (
    <div className={cx('space-y-1.5', disabled && 'opacity-40 pointer-events-none')}>
      <div className="flex items-center justify-between gap-2 text-[13px]">
        <label htmlFor={id} className="ink-2">{label}</label>
        <span className="flex items-center gap-1">
          {reset !== undefined && Math.abs(value - reset) > step / 2 && (
            <button type="button" onClick={() => onChange(reset)} title={`Reset to ${reset.toFixed(decimals)}${unit}`} aria-label={`Reset ${label}`}
              className="rounded-full px-1.5 text-[10.5px] font-medium text-[var(--color-accent)] hover:bg-[var(--field)]">reset</button>
          )}
          <input aria-label={`${label} value`} inputMode="decimal" className="num text-[12.5px] font-medium"
            value={draft ?? value.toFixed(decimals)}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={(e) => commit(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') commit((e.target as HTMLInputElement).value); if (e.key === 'Escape') setDraft(null); }} />
          {unit && <span className="ink-3 text-[12px]">{unit}</span>}
        </span>
      </div>
      <input id={id} type="range" className="slider w-full" min={min} max={max} step={step} value={value}
        style={{ ['--pct' as string]: `${Math.max(0, Math.min(100, pct))}%` }}
        onChange={(e) => onChange(parseFloat(e.target.value))} />
      {hint && <p className="text-[11px] ink-3 leading-snug">{hint}</p>}
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label, hideLabel }: { value: T; options: { value: T; label: ReactNode; disabled?: boolean; title?: string }[]; onChange: (v: T) => void; label?: string; /** for screen readers only */ hideLabel?: boolean }) {
  const name = useId();
  return (
    <div className="space-y-1.5">
      {label && !hideLabel && <div className="text-[13px] ink-2">{label}</div>}
      <div role="radiogroup" aria-label={label} className="field relative flex rounded-full p-0.5">
        {options.map((o) => (
          <button key={o.value} role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)} disabled={o.disabled} aria-disabled={o.disabled || undefined} title={o.title}
            className={cx('relative z-10 flex-1 rounded-full px-2 py-1.5 text-[12.5px] font-medium transition-colors', value === o.value ? 'text-[var(--ink)]' : 'ink-3 hover:text-[var(--ink-2)]', o.disabled && 'cursor-not-allowed opacity-40')}>
            {value === o.value && <motion.span layoutId={name} transition={spring} className="absolute inset-0 -z-10 rounded-full bg-[var(--glass-strong)] shadow-sm" />}
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Toggle({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3">
      <span>
        <span className="block text-[13px]">{label}</span>
        {hint && <span className="block text-[11px] ink-3">{hint}</span>}
      </span>
      <button role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
        className={cx('relative mt-0.5 h-[22px] w-[38px] shrink-0 rounded-full transition-colors', checked ? 'bg-[var(--color-accent)]' : 'bg-[var(--field-hover)]')}>
        <motion.span layout transition={spring} className={cx('absolute top-[2px] h-[18px] w-[18px] rounded-full bg-white shadow', checked ? 'right-[2px]' : 'left-[2px]')} />
      </button>
    </label>
  );
}

export function Select<T extends string>({ label, value, options, onChange }: { label?: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      {label && <label htmlFor={id} className="block text-[13px] ink-2">{label}</label>}
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)}
        className="field h-9 w-full rounded-xl border-none px-3 text-[13px] text-[var(--ink)] outline-none">
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

export function ColorField({ label, value, onChange, swatches }: { label: string; value: string; onChange: (v: string) => void; swatches?: string[] }) {
  const id = useId();
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="text-[13px] ink-2">{label}</label>
        <div className="flex items-center gap-2">
          <span className="text-[12px] uppercase tabular-nums ink-3">{value}</span>
          <input id={id} type="color" value={value} onChange={(e) => onChange(e.target.value)}
            className="h-7 w-7 cursor-pointer appearance-none rounded-full border border-[var(--glass-border)] bg-transparent p-0 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-none" />
        </div>
      </div>
      {swatches && (
        <div className="flex flex-wrap gap-1.5">
          {swatches.map((s) => (
            <button key={s} aria-label={`Colour ${s}`} onClick={() => onChange(s)} style={{ background: s }}
              className={cx('h-6 w-6 rounded-full border border-black/10 transition-transform hover:scale-110', s.toLowerCase() === value.toLowerCase() && 'ring-2 ring-[var(--color-accent)] ring-offset-2 ring-offset-transparent')} />
          ))}
        </div>
      )}
    </div>
  );
}

export function StatusDot({ status }: { status: 'pass' | 'review' | 'fail' | 'info' }) {
  const c = { pass: 'bg-[var(--color-ok)]', review: 'bg-[var(--color-warn)]', fail: 'bg-[var(--color-bad)]', info: 'bg-[var(--ink-3)]' }[status];
  return <span className={cx('inline-block h-2 w-2 shrink-0 rounded-full', c)} aria-label={status} />;
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'accent' | 'ok' | 'warn' | 'bad' }) {
  const t = {
    neutral: 'field ink-2',
    accent: 'bg-[var(--color-accent)]/15 text-[var(--color-accent)]',
    ok: 'bg-[var(--color-ok)]/15 text-[var(--color-ok)]',
    warn: 'bg-[var(--color-warn)]/15 text-[var(--color-warn)]',
    bad: 'bg-[var(--color-bad)]/15 text-[var(--color-bad)]',
  }[tone];
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium', t)}>{children}</span>;
}

export function Card({ selected, onClick, children, className }: { selected?: boolean; onClick?: () => void; children: ReactNode; className?: string }) {
  return (
    <button onClick={onClick} aria-pressed={selected}
      className={cx('field w-full rounded-2xl p-3 text-left transition-all active:scale-[0.98]', selected && 'ring-2 ring-inset ring-[var(--color-accent)] !bg-[var(--glass-strong)]', className)}>
      {children}
    </button>
  );
}

export const FILAMENT_SWATCHES = ['#1b1d22', '#f4f1ea', '#2b2f36', '#c9ccd3', '#ff7a1a', '#e5484d', '#d4af37', '#2fb36b', '#3b4a3f', '#3a6df0', '#7c5cff', '#f2b134', '#ff9ec7', '#101820'];

/** Phone/printer/material profile verification level (never upgraded automatically). */
export function VerificationBadge({ level, short }: { level: 'demonstration' | 'dimension-verified' | 'print-tested'; short?: boolean }) {
  if (level === 'print-tested') return <Badge tone="ok">{short ? 'Print-tested' : 'Print-tested profile'}</Badge>;
  if (level === 'dimension-verified') return <Badge tone="ok">{short ? 'Dimensions verified' : 'Dimension-verified profile'}</Badge>;
  return <Badge tone="warn">{short ? 'Estimated' : 'Estimated dimensions'}</Badge>;
}
