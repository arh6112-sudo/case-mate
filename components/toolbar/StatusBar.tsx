'use client';
/**
 * Manufacturing status bar. Items collapse by priority as the bar narrows (container queries, no
 * horizontal overflow); the chevron opens the full details.
 */
import { useState } from 'react';
import { Ruler, Weight, ShieldCheck, Cpu, ChevronUp, Loader2, AlertTriangle, MonitorOff } from 'lucide-react';
import { useEditor } from '@/store/editor';
import { useFeature } from '@/store/release';
import { useViewer, type ViewerStatus } from '@/store/viewer';
import {  findMaterial, findPhone, findPrinter , phoneOf } from '@/data/registry';
import { caseSummary } from '@/services/caseSummary';
import { StatusDot, VerificationBadge, cx } from '@/components/glass-ui';

/** Graphics only: says nothing about the case, whose result is the first entry of the bar. */
const VIEWER: Record<ViewerStatus, string> = { idle: 'Starting', starting: 'Starting', ready: 'Working', lost: 'Being restored', unavailable: 'Unavailable in this browser' };

export function StatusBar({ className }: { className?: string }) {
  const g = useEditor((s) => s.geometry);
  const status = useEditor((s) => s.geometryStatus);
  const design = useEditor((s) => s.design);
  const setCategory = useEditor((s) => s.setCategory);
  const [open, setOpen] = useState(false);
  const viewer = useViewer((s) => s.status);
  const showNotice = () => { useViewer.getState().setNoticeOpen(true); useEditor.getState().setWorkspaceView('2d'); };
  const phone = phoneOf(design);
  const material = findMaterial(design.materialId);
  const summary = caseSummary(design, g);
  const printer = findPrinter(design.printerId);
  const checks = g?.checks ?? [];
  const fails = checks.filter((c) => c.status === 'fail').length;
  const report = useFeature('reports.manufacturing');
  const reviews = report ? checks.filter((c) => c.status === 'review').length : 0;
  const size = g ? g.stats.bbox.max.map((v, i) => v - g.stats.bbox.min[i]) : null;
  const overall = fails ? 'fail' : reviews ? 'review' : 'pass';
  const label = !g ? 'Analysing' : fails ? `${fails} issue${fails > 1 ? 's' : ''}` : reviews ? `${reviews} to review` : report ? 'All checks passed' : 'Geometry valid';
  const mode = g?.construction.mode ?? (material.flexibility === 'flexible' ? 'flexible' : 'rigid');
  const geo = status === 'working' ? 'Regenerating' : status === 'error' ? 'Geometry failed' : g ? `${g.stats.timeMs.toFixed(0)} ms` : '';

  return (
    <div className={cx('relative [container-type:inline-size]', className)}>
      {open && (
        <div className="glass-strong absolute inset-x-0 bottom-12 grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-[20px] p-4 text-[12px]" role="region" aria-label="Manufacturing details">
          <span className="ink-3">Validation</span><span className="text-right">{label}</span>
          <span className="ink-3">Dimensions</span><span className="text-right tabular-nums">{size ? `${size.map((v) => v.toFixed(1)).join(' × ')} mm` : '—'}</span>
          <span className="ink-3">Material use (solid model)</span><span className="text-right tabular-nums">{g ? `${g.stats.massGrams.toFixed(1)} g · ${(g.stats.volume / 1000).toFixed(1)} cm³` : '—'}</span>
          <span className="ink-3">Material</span><span className="text-right" data-testid="status-materials">{summary.materials}</span>
          <span className="ink-3">Printed as</span><span className="text-right" data-testid="status-printed-as">{summary.printedAs}</span>
          <span className="ink-3">Construction</span><span className="text-right">{mode}{g ? ` · lip ${g.construction.lip} · relief ${g.construction.relief}` : ''}</span>
          <span className="ink-3">Printer</span><span className="text-right">{printer ? `${printer.brand} ${printer.model} · ${printer.nozzle} mm` : 'None selected'}</span>
          <span className="ink-3">Phone profile</span><span className="text-right"><VerificationBadge level={phone.verification} /></span>
          <span className="ink-3">3D preview</span><span className="text-right" data-testid="status-viewer">{VIEWER[viewer]}</span>
          <span className="ink-3">Geometry</span><span className="text-right">{geo}{g ? ` · ${g.stats.triangles.toLocaleString()} triangles (preview mesh)` : ''}</span>
        </div>
      )}
      <footer className="glass flex h-10 items-center gap-3 overflow-hidden whitespace-nowrap rounded-full pl-4 pr-1.5 text-[12px] ink-2">
        <button onClick={() => setCategory('check')} className="flex shrink-0 items-center gap-1.5 font-medium text-[var(--ink)]">
          <StatusDot status={g ? overall : 'info'} />
          {label}
        </button>
        {size && <span className="flex min-w-0 items-center gap-1.5"><Ruler size={12} className="shrink-0" /><span className="truncate tabular-nums">{size.map((v) => v.toFixed(1)).join(' × ')} mm</span></span>}
        {g && <span className="hidden shrink-0 items-center gap-1.5 @[460px]:flex"><Weight size={12} />{g.stats.massGrams.toFixed(1)} g</span>}
        <span className="hidden min-w-0 items-center gap-1.5 @[560px]:flex"><ShieldCheck size={12} className="shrink-0" /><span className="truncate">{summary.materials} · {mode}</span></span>
        <span className="hidden min-w-0 items-center gap-1.5 @[700px]:flex"><Cpu size={12} className="shrink-0" /><span className="truncate">{printer ? `${printer.model} · ${printer.nozzle} mm` : 'No printer'}</span></span>
        <span className="hidden shrink-0 @[800px]:flex"><VerificationBadge level={phone.verification} short /></span>
        <span className="ml-auto flex shrink-0 items-center gap-1">
          {viewer === 'unavailable' && (
            <button onClick={showNotice} title="3D preview unavailable. The case itself is not affected." aria-label="3D preview unavailable: show details" data-testid="status-no-3d"
              className="flex h-7 items-center gap-1.5 rounded-full px-2 text-[var(--color-warn)] hover:bg-[var(--field)]"><MonitorOff size={14} /><span className="hidden @[620px]:inline">No 3D preview</span></button>
          )}
          {status === 'working' && <Loader2 size={13} className="animate-spin ink-3" aria-label="Regenerating geometry" />}
          {status === 'error' && <AlertTriangle size={13} className="text-[var(--color-bad)]" aria-label="Geometry failed" />}
          <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? 'Hide details' : 'Show manufacturing details'}
            className="grid h-7 w-7 place-items-center rounded-full hover:bg-[var(--field)]"><ChevronUp size={15} className={cx('transition-transform', !open && 'rotate-180')} /></button>
        </span>
      </footer>
    </div>
  );
}
