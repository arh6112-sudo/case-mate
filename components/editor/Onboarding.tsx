'use client';
/** Skippable first-run guide. Each step opens the relevant panel; reopen any time via /studio?tour or Help. */
import { useEffect, useMemo, useState } from 'react';
import { X, ChevronRight, ChevronLeft } from 'lucide-react';
import { useEditor, type Category } from '@/store/editor';
import { can, useRelease } from '@/store/release';
import { Button, IconButton } from '@/components/glass-ui';

const KEY = 'casestudio.onboarded';

interface Step { title: string; body: string; category: Category; advanced?: boolean; feature?: string }
const ALL_STEPS: Step[] = [
  { title: 'Pick your phone', body: 'The phone sets the dimensions of your case.', category: 'phone' },
  { title: 'Choose a style', body: 'Slim, rugged, bumper, lattice or designer. Style changes the look; it never removes the parts that hold the phone.', category: 'style' },
  { title: 'Choose the material', body: 'TPU flexes over the phone. PLA cannot, so the case automatically gets open button slots, a partial lip and a removal notch.', category: 'material' },
  { title: 'Make it yours', body: 'Pick your colours, then add a back pattern or a surface texture.', category: 'appearance' },
  { title: 'Precision fit and calibration', body: 'In Engineering mode, tune per-side clearances and print small calibration coupons before the full case.', category: 'fit', advanced: true, feature: 'engineering.precision-fit' },
  { title: 'Check, then export', body: 'Checks run on every change. Then download the ZIP with every printing file, or a single 3MF or STL, and open it in Bambu Studio, OrcaSlicer, PrusaSlicer or Cura. Only a test print confirms the fit.', category: 'check', feature: 'export.stl' },
];
const PREVIEW_END: Step = { title: 'Keep designing', body: 'Your design saves as you work. Downloads are closed at the moment.', category: 'check' };
const currentSteps = () => [...ALL_STEPS.filter((s) => !s.feature || can(s.feature)), ...(can('export.stl') ? [] : [PREVIEW_END])];

export function Onboarding() {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  const review = useEditor((s) => !!s.releaseReview);
  const release = useRelease((s) => s.state);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const STEPS = useMemo(currentSteps, [release]);
  const setCategory = useEditor((s) => s.setCategory);
  const setWorkspace = useEditor((s) => s.setWorkspace);
  useEffect(() => {
    let seen = true;
    try { seen = !!localStorage.getItem(KEY); } catch { /* storage unavailable: don't nag */ }
    const forced = new URLSearchParams(location.search).has('tour');
    if (forced || (!seen && !new URLSearchParams(location.search).has('debug'))) setOpen(true);
  }, []);
  const close = () => { setOpen(false); try { localStorage.setItem(KEY, '1'); } catch { /* ignore */ } };
  const go = (n: number) => {
    setI(n);
    const s = STEPS[n];
    if (s.advanced) setWorkspace('advanced');
    setCategory(s.category);
  };
  useEffect(() => { if (open) go(0); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [open]);
  if (!open || review) return null;
  const s = STEPS[Math.min(i, STEPS.length - 1)];
  return (
    <div role="dialog" aria-label="Getting started" className="glass-strong absolute left-1/2 top-20 z-40 w-[min(420px,calc(100vw-24px))] -translate-x-1/2 rounded-[var(--radius-glass)] p-4 lg:left-auto lg:right-[340px] lg:translate-x-0">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.08em] ink-3">Getting started · {i + 1} / {STEPS.length}</div>
          <h2 className="mt-1 text-[15px] font-semibold">{s.title}</h2>
        </div>
        <IconButton label="Skip the guide" onClick={close}><X size={16} /></IconButton>
      </div>
      <p className="mt-1.5 text-[12.5px] leading-relaxed ink-2">{s.body}</p>
      <div className="mt-3 flex items-center justify-between">
        <Button size="sm" variant="ghost" disabled={i === 0} onClick={() => go(i - 1)}><ChevronLeft size={14} />Back</Button>
        {i < STEPS.length - 1
          ? <Button size="sm" variant="primary" onClick={() => go(i + 1)}>Next<ChevronRight size={14} /></Button>
          : <Button size="sm" variant="primary" onClick={close}>Start designing</Button>}
      </div>
    </div>
  );
}
