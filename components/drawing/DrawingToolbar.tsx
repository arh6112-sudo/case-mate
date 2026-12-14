'use client';
/** 2D drawing toolbar: Views, Dimensions, Section, Measure, Settings, Export, zoom / fit, dimension list. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Crosshair, Download, Grid3x3, LayoutGrid, List, Maximize2, Ruler, Scissors, SlidersHorizontal, ZoomIn, ZoomOut, Search, Loader2 } from 'lucide-react';
import { cx } from '@/components/glass-ui';
import type { ViewId } from '@/types/drawing';
import { DIM_CATEGORIES } from '@/engine/drawing/dimensions';
import { VIEWS } from '@/engine/drawing/views';
import { useDrawing, type DetailPreset } from '@/store/drawing';
import type { DrawingFormat } from './exportDrawing';
import { useFeature } from '@/store/release';

type Menu = 'views' | 'dims' | 'settings' | 'export' | null;

function TBtn({ label, active, onClick, children, testid, disabled }: { label: string; active?: boolean; onClick: () => void; children: ReactNode; testid?: string; disabled?: boolean }) {
  return (
    <button type="button" title={label} aria-label={label} aria-pressed={active} data-testid={testid} disabled={disabled} onClick={onClick}
      className={cx('flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium transition-colors disabled:opacity-40',
        active ? 'bg-[var(--color-accent)]/15 text-[var(--color-accent)]' : 'ink-2 hover:bg-[var(--field)] hover:text-[var(--ink)]')}>
      {children}
    </button>
  );
}

function Pop({ children, className }: { children: ReactNode; className?: string }) {
  return <div role="menu" className={cx('glass-strong absolute left-0 top-10 z-40 min-w-[220px] rounded-2xl p-2 text-[12.5px] shadow-xl', className)}>{children}</div>;
}
function Item({ children, onClick, active, testid }: { children: ReactNode; onClick: () => void; active?: boolean; testid?: string }) {
  return <button role="menuitemradio" aria-checked={!!active} data-testid={testid} onClick={onClick}
    className={cx('flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--field-hover)]', active && 'font-semibold text-[var(--color-accent)]')}>{children}</button>;
}
function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-[var(--field-hover)]">
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="accent-[var(--color-accent)]" />{label}</label>;
}
const Head = ({ children }: { children: ReactNode }) => <div className="px-2.5 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] ink-3">{children}</div>;

export function DrawingToolbar(props: {
  onFit: () => void; onZoom: (f: number) => void; onExport: (f: DrawingFormat) => void; exporting: DrawingFormat | null;
  listOpen: boolean; onToggleList: () => void; hasRelief: boolean;
}) {
  // release management: the viewer and the drawing files are separate features (export.drawing)
  const drawingFiles = useFeature('export.drawing');
  const d = useDrawing();
  const [menu, setMenu] = useState<Menu>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setMenu(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(null); };
    window.addEventListener('pointerdown', close); window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', esc); };
  }, [menu]);
  const toggle = (m: Menu) => setMenu((x) => (x === m ? null : m));
  const ic = { size: 15, strokeWidth: 1.7 };
  const views: ViewId[] = ['front', 'back', 'left', 'right', 'top', 'bottom', 'iso'];
  const modeLabel = d.mode.kind === 'all' ? 'All views' : d.mode.kind === 'single' ? VIEWS[d.mode.view].label.replace(' VIEW', '').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) : d.mode.kind === 'section' ? 'Section' : 'Detail';
  const presets: { id: DetailPreset; label: string }[] = [{ id: 'camera', label: 'Camera region' }, { id: 'lip', label: 'Retaining lip' }, { id: 'relief', label: 'Removal slot' }, { id: 'port', label: 'Charging port' }];

  return (
    <div ref={ref} role="toolbar" aria-label="Drawing tools" className="glass relative flex max-w-[calc(100%-16px)] items-center gap-0.5 overflow-visible rounded-full p-1">
      <div className="relative">
        <TBtn label="Views" testid="drawing-views-button" active={menu === 'views'} onClick={() => toggle('views')}><LayoutGrid {...ic} /> <span className="hidden sm:inline">{modeLabel}</span><ChevronDown size={12} /></TBtn>
        {menu === 'views' && (
          <Pop>
            <Head>Views</Head>
            {views.map((v) => <Item key={v} testid={`drawing-view-${v}`} active={d.mode.kind === 'single' && d.mode.view === v} onClick={() => { d.set({ mode: { kind: 'single', view: v } }); setMenu(null); }}>{VIEWS[v].label.replace(' VIEW', '').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}</Item>)}
            <Item testid="drawing-view-all" active={d.mode.kind === 'all'} onClick={() => { d.set({ mode: { kind: 'all' } }); setMenu(null); }}>All orthographic views</Item>
            <Item testid="drawing-view-section" active={d.mode.kind === 'section'} onClick={() => { d.set({ mode: { kind: 'section' } }); setMenu(null); }}>Section view</Item>
            <Item testid="drawing-view-detail" active={d.mode.kind === 'detail'} onClick={() => { d.set({ mode: { kind: 'detail' } }); setMenu(null); }}>Enlarged detail view</Item>
            {d.mode.kind === 'detail' && <div className="mt-1 grid grid-cols-2 gap-1 px-1">
              {presets.filter((p) => p.id !== 'relief' || props.hasRelief).map((p) => <button key={p.id} data-testid={`drawing-detail-${p.id}`} onClick={() => d.set({ detail: { ...d.detail, preset: p.id } })}
                className={cx('rounded-lg px-2 py-1 text-[11.5px]', d.detail.preset === p.id ? 'bg-[var(--color-accent)]/15 text-[var(--color-accent)]' : 'hover:bg-[var(--field-hover)]')}>{p.label}</button>)}
            </div>}
            <Head>Projection</Head>
            <div className="flex gap-1 px-1">
              {(['first-angle', 'third-angle'] as const).map((c) => <button key={c} data-testid={`drawing-projection-${c}`} aria-pressed={d.convention === c} onClick={() => d.set({ convention: c })}
                className={cx('flex-1 rounded-lg px-2 py-1 text-[11.5px]', d.convention === c ? 'bg-[var(--color-accent)]/15 font-semibold text-[var(--color-accent)]' : 'hover:bg-[var(--field-hover)]')}>{c === 'first-angle' ? 'First angle (ISO)' : 'Third angle'}</button>)}
            </div>
          </Pop>
        )}
      </div>
      <span className="mx-0.5 h-5 w-px bg-[var(--field-hover)]" />
      <div className="relative flex items-center">
        <TBtn label={d.showDims ? 'Hide dimensions' : 'Show dimensions'} testid="drawing-dimensions-button" active={d.showDims} onClick={() => d.set({ showDims: !d.showDims })}><Ruler {...ic} /><span className="hidden md:inline">Dimensions</span></TBtn>
        <button type="button" aria-label="Dimension categories" data-testid="drawing-dimension-categories" onClick={() => toggle('dims')} className="flex h-8 w-5 items-center justify-center rounded-full ink-3 hover:bg-[var(--field)]"><ChevronDown size={12} /></button>
        {menu === 'dims' && (
          <Pop>
            <Head>Dimension categories</Head>
            {DIM_CATEGORIES.map((c) => <Check key={c.id} label={c.label} checked={d.dimCategories.includes(c.id)} onChange={() => d.toggleCategory(c.id)} />)}
            <Check label="All camera details (position, clearance, surround)" checked={d.show.cameraDetails} onChange={(v) => d.setShow({ cameraDetails: v })} />
            <p className="px-2.5 pt-1 text-[11px] ink-3">Blue values drive the design (click to edit). Values in (parentheses) are reference dimensions.</p>
            <button className="mt-1 w-full rounded-lg px-2.5 py-1.5 text-left text-[11.5px] ink-2 hover:bg-[var(--field-hover)]" onClick={() => d.set({ labelOffsets: {} })}>Reset label positions</button>
          </Pop>
        )}
      </div>
      <TBtn label="Section view" testid="drawing-section-button" active={d.mode.kind === 'section'} onClick={() => d.set({ mode: d.mode.kind === 'section' ? { kind: 'all' } : { kind: 'section' } })}><Scissors {...ic} /><span className="hidden md:inline">Section</span></TBtn>
      <TBtn label="Detail view" testid="drawing-detail-button" active={d.mode.kind === 'detail'} onClick={() => d.set({ mode: d.mode.kind === 'detail' ? { kind: 'all' } : { kind: 'detail' } })}><Search {...ic} /></TBtn>
      <TBtn label={d.measure ? 'Stop measuring' : 'Measure (click two points)'} testid="drawing-measure-button" active={d.measure} onClick={() => d.set({ measure: !d.measure })}><Crosshair {...ic} /></TBtn>
      {d.measurements.length > 0 && <button className="h-8 rounded-full px-2 text-[11px] ink-3 hover:bg-[var(--field)]" onClick={d.clearMeasurements}>Clear</button>}
      <span className="mx-0.5 h-5 w-px bg-[var(--field-hover)]" />
      <TBtn label="Zoom out" testid="drawing-zoom-out" onClick={() => props.onZoom(1 / 1.3)}><ZoomOut {...ic} /></TBtn>
      <TBtn label="Zoom in" testid="drawing-zoom-in" onClick={() => props.onZoom(1.3)}><ZoomIn {...ic} /></TBtn>
      <TBtn label="Fit to view" testid="drawing-fit-button" onClick={props.onFit}><Maximize2 {...ic} /></TBtn>
      <TBtn label={d.show.grid ? 'Hide grid' : 'Show grid'} active={d.show.grid} onClick={() => d.setShow({ grid: !d.show.grid })}><Grid3x3 {...ic} /></TBtn>
      <div className="relative">
        <TBtn label="Drawing settings" testid="drawing-settings-button" active={menu === 'settings'} onClick={() => toggle('settings')}><SlidersHorizontal {...ic} /></TBtn>
        {menu === 'settings' && (
          <Pop className="left-auto right-0">
            <Head>Show</Head>
            <Check label="Case geometry" checked={d.show.case} onChange={(v) => d.setShow({ case: v })} />
            <Check label="Hidden edges" checked={d.show.hidden} onChange={(v) => d.setShow({ hidden: v })} />
            <Check label="Centrelines" checked={d.show.center} onChange={(v) => d.setShow({ center: v })} />
            <Check label="Phone reference" checked={d.show.phone} onChange={(v) => d.setShow({ phone: v })} />
            <Check label="Construction geometry" checked={d.show.construction} onChange={(v) => d.setShow({ construction: v })} />
            <Check label="Section indicators" checked={d.show.sectionIndicators} onChange={(v) => d.setShow({ sectionIndicators: v })} />
            <Head>Drawing theme</Head>
            <div className="flex gap-1 px-1">
              {(['auto', 'light', 'dark'] as const).map((t) => <button key={t} data-testid={`drawing-theme-${t}`} onClick={() => d.set({ theme: t })} className={cx('flex-1 rounded-lg px-2 py-1 text-[11.5px] capitalize', d.theme === t ? 'bg-[var(--color-accent)]/15 font-semibold text-[var(--color-accent)]' : 'hover:bg-[var(--field-hover)]')}>{t}</button>)}
            </div>
          </Pop>
        )}
      </div>
      {drawingFiles && <div className="relative">
        <TBtn label="Export drawing" testid="drawing-export-button" active={menu === 'export'} onClick={() => toggle('export')}>{props.exporting ? <Loader2 {...ic} className="animate-spin" /> : <Download {...ic} />}<span className="hidden md:inline">Export</span></TBtn>
        {menu === 'export' && (
          <Pop className="left-auto right-0 w-[260px]">
            <Head>Sheet</Head>
            <div className="grid grid-cols-2 gap-1 px-1">
              {(['A4', 'A3'] as const).map((s) => <button key={s} onClick={() => d.set({ exportOpts: { ...d.exportOpts, size: s } })} className={cx('rounded-lg px-2 py-1 text-[11.5px]', d.exportOpts.size === s ? 'bg-[var(--color-accent)]/15 font-semibold text-[var(--color-accent)]' : 'hover:bg-[var(--field-hover)]')}>{s}</button>)}
              {(['landscape', 'portrait'] as const).map((o) => <button key={o} onClick={() => d.set({ exportOpts: { ...d.exportOpts, orientation: o } })} className={cx('rounded-lg px-2 py-1 text-[11.5px] capitalize', d.exportOpts.orientation === o ? 'bg-[var(--color-accent)]/15 font-semibold text-[var(--color-accent)]' : 'hover:bg-[var(--field-hover)]')}>{o}</button>)}
            </div>
            <label className="mt-1 flex items-center justify-between px-2.5 py-1">Scale
              <select data-testid="drawing-export-scale" value={String(d.exportOpts.scale)} onChange={(e) => d.set({ exportOpts: { ...d.exportOpts, scale: e.target.value === 'auto' ? 'auto' : Number(e.target.value) } })} className="rounded-md bg-[var(--field)] px-1.5 py-0.5">
                <option value="auto">Fit (standard)</option><option value="2">2:1</option><option value="1">1:1</option><option value="0.5">1:2</option><option value="0.4">1:2.5</option>
              </select></label>
            <Check label="Title block" checked={d.exportOpts.titleBlock} onChange={(v) => d.set({ exportOpts: { ...d.exportOpts, titleBlock: v } })} />
            <Check label="All views on one sheet" checked={d.exportOpts.allViews} onChange={(v) => d.set({ exportOpts: { ...d.exportOpts, allViews: v } })} />
            <Head>Format</Head>
            <div className="grid grid-cols-4 gap-1 px-1">
              {(['pdf', 'svg', 'dxf', 'png'] as const).map((f) => <button key={f} data-testid={`drawing-export-${f}`} disabled={!!props.exporting} onClick={() => props.onExport(f)} className="rounded-lg bg-[var(--field)] px-2 py-1.5 text-[11.5px] font-semibold uppercase hover:bg-[var(--field-hover)] disabled:opacity-50">{f}</button>)}
            </div>
            <p className="px-2.5 pt-1.5 text-[10.5px] leading-snug ink-3">PDF / SVG / PNG: sheet at the stated scale; print PDFs at 100 % and check the 50 mm bar. DXF: model space 1:1 in mm.</p>
          </Pop>
        )}
      </div>}
      <TBtn label="Dimension list" testid="drawing-dimension-list-button" active={props.listOpen} onClick={props.onToggleList}><List {...ic} /></TBtn>
    </div>
  );
}
