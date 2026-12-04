'use client';
/**
 * Keyboard / assistive-technology alternative to clicking annotations: every dimension as a labelled row.
 * Driving dimensions have a numeric input (Enter commits through the same edit path as the drawing).
 */
import { useState } from 'react';
import type { DimensionDef } from '@/types/drawing';
import { DIM_CATEGORIES } from '@/engine/drawing/dimensions';
import { cx } from '@/components/glass-ui';

export function DimensionList({ dims, onCommit, selectedFeature, onSelect, disabled }: {
  dims: DimensionDef[]; onCommit: (d: DimensionDef, text: string) => string | null; selectedFeature: string | null; onSelect: (featureId: string | null) => void; disabled: boolean;
}) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <div className="scroll-thin h-full overflow-y-auto px-3 pb-3 text-[12px]" aria-label="Dimensions">
      {DIM_CATEGORIES.map((c) => {
        const ds = dims.filter((d) => d.category === c.id);
        if (!ds.length) return null;
        return (
          <section key={c.id} className="mt-2">
            <h3 className="px-1 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] ink-3">{c.label}</h3>
            <ul className="space-y-0.5">
              {ds.map((d) => (
                <li key={d.id} data-testid={`dimlist-${d.id}`} className={cx('rounded-lg px-1.5 py-1', d.featureId && d.featureId === selectedFeature && 'bg-[var(--color-accent)]/10')}>
                  <div className="flex items-center justify-between gap-2">
                    <button className="min-w-0 truncate text-left ink-2 hover:text-[var(--ink)]" title={d.role === 'driving' ? d.binding?.changes : d.readOnlyReason} onClick={() => onSelect(d.featureId ?? null)}>{d.label}</button>
                    {d.role === 'driving' && d.binding ? (
                      <input key={`${d.id}:${d.value}`} aria-label={`${d.label} (mm, ${d.binding.range.min.toFixed(d.precision)}–${d.binding.range.max.toFixed(d.precision)})`} data-testid={`dimlist-input-${d.id}`}
                        type="text" inputMode="decimal" defaultValue={d.value.toFixed(d.precision)} disabled={disabled}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') { const err = onCommit(d, (e.target as HTMLInputElement).value); setErrors((x) => ({ ...x, [d.id]: err ?? '' })); }
                          if (e.key === 'Escape') { (e.target as HTMLInputElement).value = d.value.toFixed(d.precision); setErrors((x) => ({ ...x, [d.id]: '' })); }
                        }}
                        className="w-[74px] shrink-0 rounded-md bg-[var(--field)] px-1.5 py-0.5 text-right font-medium tabular-nums text-[#0a66d6] outline-none focus:ring-2 focus:ring-[var(--color-accent)] dark:text-[#6cb2ff]" />
                    ) : (
                      <span className="shrink-0 tabular-nums ink-3" title={d.readOnlyReason}>({d.value.toFixed(d.precision)})</span>
                    )}
                  </div>
                  {errors[d.id] && <p role="alert" className="mt-0.5 text-[11px] text-[var(--color-bad)]">{errors[d.id]}</p>}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
