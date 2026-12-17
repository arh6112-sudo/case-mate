'use client';
/**
 * 2D engineering drawing workspace.
 *
 * Reads the editor store (design, geometry, selection, revisions) and its own view-state store. The drawing is
 * projected from the engine's printable meshes in a worker; dimensions are generated from the design the shown
 * geometry was built from. Edits go through store.setValue (validated, one undo step); the geometry worker then
 * regenerates, and the drawing updates when the new geometry arrives. While geometry is pending the drawing is
 * dimmed, marked "Updating", and editing is paused, so stale values are never presented as current.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';
import type { Design } from '@/types/design';
import type { DimensionDef, ViewId } from '@/types/drawing';
import { useEditor } from '@/store/editor';
import { sheetCategories, useDrawing } from '@/store/drawing';
import {  findMaterial, findPhone, findPrinter , phoneOf } from '@/data/registry';
import { generateDimensions, dimsForFeature } from '@/engine/drawing/dimensions';
import { composeDrawing, fmtScale, type PlacedDim } from '@/engine/drawing/compose';
import { composeInput, modeSpec, type DrawingContext } from '@/engine/drawing/document';
import { planDimensionEdit, parseNumber } from '@/engine/drawing/edit';
import { dimensionLock } from '@/engine/release/eligibility';
import { useRelease } from '@/store/release';
import { THEMES } from '@/engine/drawing/style';
import { resolveConstruction } from '@/engine/geometry/construction';
import type { SectionProjection, ViewProjection } from '@/engine/drawing/projection';
import { projectDrawing } from '@/services/drawingClient';
import { phoneHandles, type DragMode, type PhoneHandle } from '@/engine/drawing/handles';
import { editPhone } from '@/store/customPhone';
import { PhoneHandles } from './PhoneHandles';
import { DrawingCanvas, type CanvasHandle } from './DrawingCanvas';
import { DrawingToolbar } from './DrawingToolbar';
import { DimensionList } from './DimensionList';
import { exportDrawing, type DrawingFormat } from './exportDrawing';
import { waitForCurrentGeometry } from '@/components/panels/exportGuard';
import { editComponent, useAssemblyView } from '@/store/assembly';
import { applyDimensionEdit, useDimensionEdit } from '@/store/dimensionEdit';

interface ProjState { key: string; revision: number; ctx: DrawingContext; views: Partial<Record<ViewId, ViewProjection>>; section: SectionProjection | null; specKey: string }

function useDarkClass() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const el = document.documentElement;
    const upd = () => setDark(el.classList.contains('dark'));
    upd();
    const mo = new MutationObserver(upd);
    mo.observe(el, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, []);
  return dark;
}

export function DrawingWorkspace() {
  const design = useEditor((s) => s.design);
  const geometry = useEditor((s) => s.geometry);
  const geometryStatus = useEditor((s) => s.geometryStatus);
  const designRevision = useEditor((s) => s.designRevision);
  const geometryRevision = useEditor((s) => s.geometryRevision);
  const selection = useEditor((s) => s.selection);
  const select = useEditor((s) => s.select);
  const d = useDrawing();
  const dark = useDarkClass();
  const theme = THEMES[d.theme === 'auto' ? (dark ? 'dark' : 'light') : d.theme];
  const canvas = useRef<CanvasHandle>(null);
  const [proj, setProj] = useState<ProjState | null>(null);
  const [projError, setProjError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ pd: PlacedDim; text: string; error: string | null; limit?: number } | null>(null);
  const [info, setInfo] = useState<PlacedDim | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [exporting, setExporting] = useState<DrawingFormat | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  // a part-dimension edit that the regenerated parts reject is undone; say why here as well as in the Parts panel
  const partNotice = useAssemblyView((s) => s.notice);
  useEffect(() => { if (partNotice) setToast(partNotice); }, [partNotice]);
  const editNotice = useDimensionEdit((s) => s.notice);
  useEffect(() => { if (editNotice) { setToast(editNotice); useDimensionEdit.setState({ notice: null }); } }, [editNotice]);

  // remember which design each revision was, so the drawing pairs geometry with the design it was built from
  const designs = useRef(new Map<number, Design>());
  useEffect(() => {
    designs.current.set(designRevision, design);
    if (designs.current.size > 40) designs.current.delete(designs.current.keys().next().value!);
  }, [designRevision, design]);
  const geomDesign = designs.current.get(geometryRevision) ?? design;

  const ctx: DrawingContext | null = useMemo(() => geometry ? ({
    design: geomDesign, phone: phoneOf(geomDesign), material: findMaterial(geomDesign.materialId), printer: findPrinter(geomDesign.printerId), result: geometry,
  }) : null, [geometry, geomDesign]);
  const reliefSide = ctx ? resolveConstruction(ctx.design, ctx.phone, ctx.material).resolved.reliefSpans[0]?.side ?? null : null;
  const spec = useMemo(() => modeSpec(d.mode, d.section, d.detail.preset, reliefSide), [d.mode, d.section, d.detail.preset, reliefSide]);
  const specKey = JSON.stringify([spec.project, spec.section]);

  useEffect(() => {
    if (!ctx || !geometry) return;
    const meshes = geometry.parts.filter((p) => p.printable).map((p) => p.mesh);
    const key = `${geometryRevision}:${geometry.parts.length}:${geometry.stats.volume.toFixed(3)}`;
    let alive = true;
    const t = setTimeout(() => {
      projectDrawing(key, meshes, spec.project, spec.section)
        .then((r) => {
          if (!alive || !r) return;
          setProj({ key, revision: geometryRevision, ctx, views: Object.fromEntries(r.views.map((v) => [v.view, v])), section: r.section, specKey });
          setProjError(null);
        })
        .catch((e: Error) => alive && setProjError(e.message));
    }, spec.section ? 40 : 0);
    return () => { alive = false; clearTimeout(t); };
  }, [geometry, geometryRevision, ctx, spec, specKey]);

  const shownCtx = proj?.ctx ?? null;
  const release = useRelease((s) => s.state);
  // release management: a dimension whose parameter is not released yet is shown as a reference value
  const dims: DimensionDef[] = useMemo(() => (shownCtx ? generateDimensions(shownCtx) : []).map((d) => {
    const lock = d.role === 'driving' && d.binding ? dimensionLock(d.binding.path, release, design) : null;
    return lock ? { ...d, role: 'reference' as const, readOnlyReason: lock } : d;
  }), [shownCtx, release]);
  const selectedFeature = selection?.kind === 'feature' ? selection.id : null;
  const doc = useMemo(() => {
    if (!proj || !shownCtx) return null;
    const projSpec = proj.specKey === specKey ? spec : modeSpec(d.mode, d.section, d.detail.preset, reliefSide);
    return composeDrawing(composeInput(shownCtx, projSpec, proj.views, proj.section, dims, {
      convention: d.convention, showDims: d.showDims, dimCategories: d.dimCategories, show: d.show, selectedFeature, labelOffsets: d.labelOffsets, detailPreset: d.detail.preset, detailK: undefined,
    }));
  }, [proj, shownCtx, spec, specKey, dims, d.convention, d.showDims, d.dimCategories, d.show, selectedFeature, d.labelOffsets, d.detail.preset, d.mode, d.section, reliefSide]);

  const stale = !proj || designRevision > geometryRevision || geometryStatus === 'working' || proj.revision !== geometryRevision || proj.specKey !== specKey;
  const highlight = useMemo(() => dimsForFeature(dims, selectedFeature), [dims, selectedFeature]);

  useEffect(() => { if (stale) setEditing(null); }, [stale]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), Math.max(3200, toast.length * 60)); return () => clearTimeout(t); }, [toast]);

  /** commit a typed value through the shared, validated edit path; returns an error message or null */
  const commit = useCallback((dim: DimensionDef, text: string): string | null => {
    if (stale) return 'The geometry is updating; try again in a moment.';
    const v = parseNumber(text);
    if (v === null) return 'Enter a number in millimetres.';
    const st = useEditor.getState();
    const plan = planDimensionEdit(st.design, dim, v);
    if (!plan.ok) return plan.error + (plan.limit !== undefined ? ` Nearest allowed: ${plan.limit.toFixed(dim.precision)} mm.` : '');
    if (Math.abs(v - dim.value) < 0.5 * 10 ** -dim.precision) return null;
    // the edit regenerates the geometry and is undone, with the reason, when the result fails (last valid design kept);
    // a separate part is judged together with its pocket (store/assembly.ts)
    const part = /^assembly\.components\.([^.]+)\.(\w+)$/.exec(plan.path);
    if (part) {
      const lock = dimensionLock(plan.path, useRelease.getState().state, useEditor.getState().design);
      if (lock) return lock;
      editComponent(part[1], { [part[2]]: plan.value }, false);
      return null;
    }
    return applyDimensionEdit(plan.path, plan.value, `dim:${dim.id}`);
  }, [stale]);

  // custom phones: camera parts, buttons and openings can be dragged while "My phone" is shown
  const handles = useMemo(() => (shownCtx?.design.phone && shownCtx.design.phone.id === shownCtx.design.phoneId && d.showDims && d.dimCategories.includes('phone') && (d.mode.kind === 'all' || d.mode.kind === 'single')
    ? phoneHandles(shownCtx.phone, resolveConstruction(shownCtx.design, shownCtx.phone, shownCtx.material).dims) : []), [shownCtx, d.showDims, d.dimCategories, d.mode.kind]);
  const dragPhone = useCallback((h: PhoneHandle, right: number, up: number, mode: DragMode) => {
    const why = editPhone((p) => h.edit(p, right, up, mode));
    if (why) setToast(`Not changed. ${why}`);
  }, []);

  const onDimClick = useCallback((pd: PlacedDim) => {
    if (pd.dim.featureId) select({ kind: 'feature', id: pd.dim.featureId });
    if (pd.dim.role !== 'driving') { setInfo(pd); setEditing(null); return; }
    setInfo(null);
    if (stale) { setToast('The geometry is updating; editing resumes when it is done.'); return; }
    setEditing({ pd, text: pd.dim.value.toFixed(pd.dim.precision), error: null });
  }, [select, stale]);

  const submit = () => {
    if (!editing) return;
    const err = commit(editing.pd.dim, editing.text);
    if (err) setEditing({ ...editing, error: err });
    else setEditing(null);
  };

  const onExport = async (f: DrawingFormat) => {
    if (exporting) return;
    setExporting(f);
    try {
      // always the current design: wait for a regeneration that is still running
      const result = await waitForCurrentGeometry();
      const st = useEditor.getState();
      const r = await exportDrawing(f, {
        ctx: { design: st.design, phone: phoneOf(st.design), material: findMaterial(st.design.materialId), printer: findPrinter(st.design.printerId), result }, revision: st.geometryRevision, mode: d.mode, allViews: d.exportOpts.allViews, section: d.section, detailPreset: d.detail.preset,
        settings: { convention: d.convention, showDims: d.showDims, dimCategories: sheetCategories(d.dimCategories), show: d.show, selectedFeature: null, labelOffsets: {}, detailPreset: d.detail.preset },
        sheet: { size: d.exportOpts.size, orientation: d.exportOpts.orientation, scale: d.exportOpts.scale, titleBlock: d.exportOpts.titleBlock },
      });
      if (r) setToast(`${f.toUpperCase()} exported (${f === 'dxf' ? 'model space 1:1' : `scale ${fmtScale(r.scale)}`}, ${(r.bytes / 1024).toFixed(0)} KB)`);
    } catch (e) {
      setToast(`Export failed: ${(e as Error).message}`);
    } finally { setExporting(null); }
  };

  const screen = editing ? canvas.current?.toScreen(editing.pd.label) : info ? canvas.current?.toScreen(info.label) : null;
  const fitKey = `${specKey}:${d.mode.kind}:${d.convention}:${d.showDims}`;
  const { dims: D } = shownCtx ? resolveConstruction(shownCtx.design, shownCtx.phone, shownCtx.material) : { dims: null };
  void D;

  return (
    <div data-testid="drawing-workspace" data-geometry-revision={proj?.revision ?? -1} data-stale={stale ? 'true' : 'false'} className="relative h-full w-full overflow-hidden">
      {doc ? (
        <DrawingCanvas ref={canvas} doc={doc} theme={theme} grid={d.show.grid} stale={stale} fitKey={fitKey} selectedFeature={selectedFeature} highlightDims={highlight}
          editingDim={editing?.pd.dim.id ?? null} measure={d.measure} measurements={d.measurements}
          onPickFeature={(id) => { setEditing(null); setInfo(null); select(id ? { kind: 'feature', id } : null); }}
          onDimClick={onDimClick} labelOffsets={d.labelOffsets} onLabelDrag={(k, o) => d.setLabelOffset(k, o)} onMeasure={d.addMeasurement}
          overlay={handles.length && shownCtx ? (o) => <PhoneHandles {...o} phone={shownCtx.phone} handles={handles} rebuild={(p) => phoneHandles(p, resolveConstruction({ ...shownCtx.design, phone: p }, p, shownCtx.material).dims)} views={doc.views} color={theme.accent} paper={theme.paper} disabled={stale} onEdit={dragPhone} /> : undefined} />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center" style={{ background: theme.paper }}>
          <div className="flex items-center gap-2 text-[13px] ink-3"><Loader2 size={15} className="animate-spin" /> {projError ? `Drawing failed: ${projError}` : 'Projecting manufacturing geometry…'}</div>
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 top-2 z-20 flex justify-center px-2">
        <div className="pointer-events-auto">
          <DrawingToolbar onFit={() => canvas.current?.fit()} onZoom={(f) => canvas.current?.zoom(f)} onExport={onExport} exporting={exporting}
            listOpen={listOpen} onToggleList={() => setListOpen((v) => !v)} hasRelief={!!reliefSide} />
        </div>
      </div>

      {d.mode.kind === 'section' && (
        <div className="glass absolute left-1/2 top-14 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full px-3 py-1.5 text-[12px]" data-testid="drawing-section-controls">
          <span className="ink-3">Plane</span>
          {(['x', 'y', 'z'] as const).map((a) => <button key={a} aria-pressed={d.section.axis === a} onClick={() => d.set({ section: { axis: a, pos: 0 } })}
            className={`rounded-full px-2 py-0.5 font-semibold uppercase ${d.section.axis === a ? 'bg-[var(--color-accent)]/15 text-[var(--color-accent)]' : 'ink-2 hover:bg-[var(--field)]'}`}>{a}</button>)}
          <input type="range" aria-label="Section plane position (mm)" data-testid="drawing-section-pos" min={shownCtx ? -sectionExtent(shownCtx, d.section.axis) : -80} max={shownCtx ? sectionExtent(shownCtx, d.section.axis) : 80} step={0.5}
            value={d.section.pos} onChange={(e) => d.set({ section: { ...d.section, pos: Number(e.target.value) } })} className="w-40 accent-[var(--color-accent)]" />
          <span className="w-16 tabular-nums ink-2">{d.section.pos.toFixed(1)} mm</span>
        </div>
      )}

      {listOpen && (
        <div className="glass absolute bottom-12 right-2 top-14 z-20 flex w-[290px] flex-col overflow-hidden rounded-[var(--radius-glass)]">
          <div className="flex items-center justify-between px-3 pt-2.5"><h2 className="text-[13px] font-semibold">Dimensions</h2>
            <button aria-label="Close dimension list" onClick={() => setListOpen(false)} className="rounded-full p-1 ink-3 hover:bg-[var(--field)]"><X size={14} /></button></div>
          <DimensionList dims={dims} onCommit={commit} selectedFeature={selectedFeature} disabled={stale} onSelect={(id) => select(id ? { kind: 'feature', id } : null)} />
        </div>
      )}

      {editing && screen && (
        <div className="absolute z-30" style={{ left: screen[0], top: screen[1], transform: 'translate(-50%, -50%)' }}>
          <div className="glass-strong flex flex-col gap-1 rounded-xl p-1.5 shadow-xl">
            <div className="flex items-center gap-1">
              <input autoFocus data-testid="dim-input" aria-label={`${editing.pd.dim.label} in mm`} inputMode="decimal" value={editing.text}
                onChange={(e) => setEditing({ ...editing, text: e.target.value, error: null })}
                onFocus={(e) => e.target.select()}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } if (e.key === 'Escape') { e.preventDefault(); setEditing(null); } e.stopPropagation(); }}
                className="w-[92px] rounded-md bg-[var(--field)] px-2 py-1 text-right text-[13px] font-semibold tabular-nums outline-none ring-2 ring-[var(--color-accent)]" />
              <span className="text-[11px] ink-3">mm</span>
            </div>
            <div className="max-w-[240px] px-0.5 text-[10.5px] leading-snug ink-3">
              {editing.pd.dim.label} · {editing.pd.dim.binding?.range.min.toFixed(editing.pd.dim.precision)}–{editing.pd.dim.binding?.range.max.toFixed(editing.pd.dim.precision)} mm · Enter to apply, Esc to cancel
            </div>
            {editing.error && <div data-testid="dim-error" role="alert" className="flex max-w-[240px] items-start gap-1 px-0.5 text-[11px] text-[var(--color-bad)]"><AlertTriangle size={12} className="mt-0.5 shrink-0" />{editing.error}</div>}
          </div>
        </div>
      )}
      {info && screen && (
        <div data-testid="dim-readonly" role="status" className="glass-strong absolute z-30 max-w-[260px] rounded-xl p-2.5 text-[11.5px] shadow-xl" style={{ left: screen[0] + 10, top: screen[1] + 10 }}>
          <div className="mb-0.5 flex items-start justify-between gap-2 font-semibold">{info.dim.label}: {info.dim.value.toFixed(info.dim.precision)} mm (reference)
            <button aria-label="Close" onClick={() => setInfo(null)} className="ink-3"><X size={12} /></button></div>
          <p className="ink-2">{info.dim.readOnlyReason}</p>
        </div>
      )}

      <div className="pointer-events-none absolute bottom-2 left-2 z-20 flex items-center gap-2 rounded-full px-3 py-1 text-[11px] ink-3 glass">
        {stale ? <><Loader2 size={11} className="animate-spin" /> Updating drawing…</> : <>Model 1:1 · mm · {d.convention === 'first-angle' ? 'First-angle' : 'Third-angle'} · rev {proj?.revision}</>}
      </div>
      {toast && <div role="status" className="glass-strong absolute bottom-12 left-1/2 z-30 -translate-x-1/2 rounded-full px-3 py-1.5 text-[12px] font-medium">{toast}</div>}
    </div>
  );
}

function sectionExtent(ctx: DrawingContext, axis: 'x' | 'y' | 'z') {
  const { dims: D } = resolveConstruction(ctx.design, ctx.phone, ctx.material);
  return axis === 'x' ? Math.max(D.xL, D.xR) : axis === 'y' ? Math.max(D.yT, D.yB) : D.zTop + 0.5;
}

export default DrawingWorkspace;
