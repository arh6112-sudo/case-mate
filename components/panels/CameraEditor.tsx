'use client';
/**
 * Camera opening editor: global vs individual adjustment, the list of case openings with measured separating
 * material, per-opening numeric controls with geometric limits, conflict display, reset and intentional
 * combined openings.
 *
 * Every write goes through store.setValue(path, value), which schema-validates the value and rejects edits that
 * introduce a camera conflict (engine/validation/editGuard.ts). A rejected edit leaves the design at its last
 * valid state and the reason is shown next to the control. Physical phone hardware is read-only here.
 */
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { AlertTriangle, Combine, Focus, RotateCcw, Split } from 'lucide-react';
import { useEditor } from '@/store/editor';
import { useViewer, viewerProblem } from '@/store/viewer';
import {  findMaterial, findPhone, findPrinter , phoneOf } from '@/data/registry';
import { cameraFieldRange, combineGroups } from '@/engine/camera/layout';
import type { CameraConflict, CameraLayoutResult, CameraOpening, CameraOpeningField, Vec2 } from '@/types/camera';
import { Button, Section, Slider, cx } from '@/components/glass-ui';
import { Note } from './controls';
import { FIELD_LIMITS, componentIdOf, fieldWrite, nearestNeighbour, openingLabel, overridePath, useCameraLayout } from './cameraUi';

const fmt = (v: number, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '—');

function conflictsOf(layout: CameraLayoutResult, id: string): CameraConflict[] {
  return layout.conflicts.filter((c) => c.openings.includes(id));
}

/** Global / individual adjustment switch. */
export function CameraAdjustMode() {
  const adjust = useEditor((s) => s.design.camera?.adjust ?? 'global');
  const setValue = useEditor((s) => s.setValue);
  const [error, setError] = useState<string | null>(null);
  const choose = (v: 'global' | 'individual') => { const r = setValue('camera.adjust', v); setError(r.ok ? null : r.error); };
  return (
    <div className="space-y-1.5">
      <div className="text-[13px] ink-2">Adjustment</div>
      <div role="radiogroup" aria-label="Camera adjustment mode" className="field flex rounded-full p-0.5">
        {(['global', 'individual'] as const).map((v) => (
          <button key={v} role="radio" aria-checked={adjust === v} data-testid={`camera-adjust-${v}`} onClick={() => choose(v)}
            className={cx('flex-1 rounded-full px-2 py-1.5 text-[12.5px] font-medium transition-colors', adjust === v ? 'bg-[var(--glass-strong)] text-[var(--ink)] shadow-sm' : 'ink-3 hover:text-[var(--ink-2)]')}>
            {v === 'global' ? 'All openings' : 'Individual openings'}
          </button>
        ))}
      </div>
      <p className="text-[11.5px] ink-3">
        {adjust === 'global' ? 'Shape, clearance and surround settings apply to every opening.' : 'Each opening can be sized and placed on its own. Unchanged values follow the global settings.'}
      </p>
      {error && <p data-testid="camera-conflict" className="text-[11.5px] text-[var(--color-bad)]">{error}</p>}
    </div>
  );
}

function OpeningRow({ o, layout, selected, onSelect }: { o: CameraOpening; layout: CameraLayoutResult; selected: boolean; onSelect: () => void }) {
  const n = nearestNeighbour(o, layout.openings);
  const errors = conflictsOf(layout, o.id).filter((c) => c.severity === 'error');
  const low = n && n.gap < layout.minWall;
  return (
    <button data-testid={`camera-opening-${o.id}`} aria-pressed={selected} onClick={onSelect}
      className={cx('field w-full rounded-2xl px-3 py-2 text-left transition-colors', selected && 'ring-2 ring-inset ring-[var(--color-accent)] !bg-[var(--glass-strong)]')}>
      <div className="flex items-center justify-between gap-2 text-[12.5px]">
        <span className="font-medium">{openingLabel(o)}</span>
        <span className="tabular-nums ink-2">{o.shape === 'circle' ? `⌀ ${fmt(o.diameter ?? o.width)}` : `${fmt(o.width, 1)} × ${fmt(o.height, 1)}`} mm</span>
      </div>
      <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] ink-3">
        <span>clearance {fmt(o.clearance)} mm{o.overridden.length ? ' · edited' : ''}</span>
        {n && <span className={cx('tabular-nums', (!!low || errors.length > 0) && 'font-medium text-[var(--color-bad)]')}>{n.gap < 0 ? 'overlaps' : `wall ${fmt(n.gap)} mm`}</span>}
      </div>
    </button>
  );
}

function FieldControl({ o, field, componentId, offset, value, overridden, disabled }: {
  o: CameraOpening; field: CameraOpeningField; componentId: string; offset: Vec2; value: number; overridden: boolean; disabled?: boolean;
}) {
  const design = useEditor((s) => s.design);
  const setValue = useEditor((s) => s.setValue);
  const [error, setError] = useState<string | null>(null);
  const lim = FIELD_LIMITS[field];
  const range = useMemo(() => {
    let r = { min: lim.min, max: lim.max, reason: undefined as string | undefined };
    try {
      const g = cameraFieldRange(design, phoneOf(design), findMaterial(design.materialId), findPrinter(design.printerId), o.id, field);
      r = { min: Math.max(lim.min, g.min), max: Math.min(lim.max, g.max), reason: g.reason };
    } catch { /* fall back to schema limits */ }
    // a design loaded with a pre-existing conflict must still show (and be repairable from) its current value
    if (r.min > r.max) r = { ...r, min: Math.min(r.min, value), max: Math.max(r.min, value) };
    return { ...r, min: Math.min(r.min, value), max: Math.max(r.max, value) };
  }, [design, o.id, field, lim.min, lim.max, value]);
  const write = (v: number) => {
    const w = fieldWrite(componentId, field, v, offset);
    const r = setValue(w.path, w.value, `camera:${componentId}:${field}`);
    setError(r.ok ? null : `${r.error}${r.limit !== undefined ? ` (limit ${fmt(r.limit)} ${lim.unit})` : ''}`);
  };
  const reset = () => {
    const path = field === 'offsetU' || field === 'offsetV' ? overridePath(componentId, 'offset') : overridePath(componentId, field);
    const r = setValue(path, undefined);
    setError(r.ok ? null : r.error);
  };
  return (
    <div data-testid={`camera-field-${field}`} className="space-y-1">
      <Slider label={lim.label} value={value} min={range.min} max={range.max} step={lim.step} unit={lim.unit} disabled={disabled} onChange={write} />
      <div className="flex items-center justify-between gap-2 text-[10.5px] ink-3">
        <span className="tabular-nums">allowed {fmt(range.min)} – {fmt(range.max)} {lim.unit}{range.reason ? ` · ${range.reason}` : ''}</span>
        {overridden && <button type="button" onClick={reset} className="rounded-full px-1.5 font-medium text-[var(--color-accent)] hover:bg-[var(--field)]">reset</button>}
      </div>
      {error && <p role="alert" data-testid="camera-conflict" className="text-[11.5px] text-[var(--color-bad)]">{error}</p>}
    </div>
  );
}

/** Numeric controls for one opening. */
export function CameraOpeningEditor({ opening: o, layout }: { opening: CameraOpening; layout: CameraLayoutResult }) {
  const design = useEditor((s) => s.design);
  const setValue = useEditor((s) => s.setValue);
  const select = useEditor((s) => s.select);
  const presetCamera = useEditor((s) => s.presetCamera);
  const no3D = useViewer((s) => viewerProblem(s.status));
  const [error, setError] = useState<string | null>(null);
  const individual = design.camera?.adjust === 'individual';
  const componentId = componentIdOf(o);
  const ov = componentId ? design.camera?.openings?.[componentId] ?? {} : {};
  const hardware = layout.components.filter((c) => o.componentIds.includes(c.id));
  const hw = hardware[0];
  const offset: Vec2 = (ov.offset as Vec2 | undefined) ?? (hw && o.kind !== 'combined' ? [+(o.center[0] - hw.center[0]).toFixed(3), +(o.center[1] - hw.center[1]).toFixed(3)] : [0, 0]);
  const n = nearestNeighbour(o, layout.openings);
  const conflicts = conflictsOf(layout, o.id);
  const combinedIndex = o.kind === 'combined' ? Number(o.id.match(/combined-(\d+)$/)?.[1] ?? 0) - 1 : -1;

  const fields: { field: CameraOpeningField; value: number; key: string }[] = [];
  if (o.shape === 'circle') fields.push({ field: 'diameter', value: o.diameter ?? o.width, key: 'diameter' });
  else {
    fields.push({ field: 'width', value: o.width, key: 'width' }, { field: 'height', value: o.height, key: 'height' });
    if (o.shape !== 'pill') fields.push({ field: 'cornerRadius', value: o.cornerRadius, key: 'cornerRadius' });
    fields.push({ field: 'rotation', value: o.rotation, key: 'rotation' });
  }
  fields.push(
    { field: 'clearance', value: o.clearance, key: 'clearance' },
    { field: 'offsetU', value: offset[0], key: 'offset' },
    { field: 'offsetV', value: offset[1], key: 'offset' },
    { field: 'protection', value: o.surround?.height ?? ov.protection ?? design.params.cameraProtection, key: 'protection' },
    { field: 'surroundWidth', value: o.surround?.width ?? ov.surroundWidth ?? design.params.cameraRingWidth, key: 'surroundWidth' },
  );

  const resetOpening = () => { if (!componentId) return; const r = setValue(overridePath(componentId), undefined); setError(r.ok ? null : r.error); };
  const split = () => {
    const combined = (design.camera?.combined ?? []).filter((_, i) => i !== combinedIndex);
    const r = setValue('camera.combined', combined);
    setError(r.ok ? null : r.error);
    if (r.ok) select(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-[14px] font-semibold">{openingLabel(o)}</h3>
          <p className="text-[11.5px] ink-3">{o.shape === 'circle' ? 'Round opening' : o.shape === 'polygon' ? 'Shaped opening' : o.shape === 'pill' ? 'Pill opening' : 'Rounded-rectangle opening'} · {o.componentIds.length} component{o.componentIds.length === 1 ? '' : 's'}</p>
        </div>
        <Button size="sm" variant="soft" disabled={!!no3D} onClick={() => presetCamera('camera-detail')} title={no3D ?? 'Frame the camera region closely (orthographic back view works best)'}><Focus size={13} />Zoom</Button>
      </div>

      <div className="field grid grid-cols-2 gap-x-3 gap-y-1 rounded-2xl p-3 text-[11.5px]">
        <span className="ink-3">Clearance to hardware</span><span className="text-right tabular-nums">{fmt(o.clearance)} mm</span>
        <span className="ink-3">Nearest opening</span><span className="text-right tabular-nums">{n ? openingLabel(layout.openings.find((x) => x.id === n.id)!) : '—'}</span>
        <span className="ink-3">Centre distance</span><span className="text-right tabular-nums">{n ? `${fmt(n.centerDistance)} mm` : '—'}</span>
        <span className="ink-3">Separating material</span>
        <span className={cx('text-right tabular-nums', n && n.gap < layout.minWall && 'font-semibold text-[var(--color-bad)]')}>{n ? (n.gap < 0 ? 'overlap' : `${fmt(n.gap)} mm`) : '—'}</span>
        <span className="ink-3">Required minimum</span><span className="text-right tabular-nums">{fmt(layout.minWall)} mm</span>
      </div>
      <p className="text-[10.5px] ink-3">{layout.minWallBasis}</p>

      {conflicts.map((c) => (
        <Note key={c.id} tone="warn"><span data-testid="camera-conflict">{c.message}</span></Note>
      ))}

      {o.kind === 'combined' ? (
        <div className="space-y-2">
          <Note>This combined opening was chosen on purpose: its components share one cut-out.</Note>
          <Button size="sm" onClick={split}><Split size={13} />Split into separate openings</Button>
        </div>
      ) : !individual ? (
        <Note>Switch to <b>Individual openings</b> above to size or move this opening on its own.</Note>
      ) : (
        <div className="space-y-3">
          {fields.map((f) => (
            <FieldControl key={f.field} o={o} field={f.field} componentId={componentId!} offset={offset} value={f.value}
              overridden={(ov as Record<string, unknown>)[f.key] !== undefined} />
          ))}
          {Object.keys(ov).length > 0 && <Button size="sm" variant="soft" onClick={resetOpening}><RotateCcw size={13} />Reset this opening</Button>}
        </div>
      )}
      {error && <p role="alert" data-testid="camera-conflict" className="text-[11.5px] text-[var(--color-bad)]">{error}</p>}

      {hardware.length > 0 && (
        <Section title="Phone hardware (read-only)" collapsible defaultOpen={false}>
          <ul className="space-y-1 text-[11.5px] ink-2">
            {hardware.map((c) => (
              <li key={c.id} className="flex justify-between gap-2">
                <span className="capitalize">{c.id.replace('-', ' ')}{c.estimated ? ' · estimated' : ''}</span>
                <span className="tabular-nums ink-3">({fmt(c.center[0], 1)}, {fmt(c.center[1], 1)}) · {c.shape === 'circle' ? `⌀ ${fmt(c.width, 1)}` : `${fmt(c.width, 1)} × ${fmt(c.height, 1)}`} · +{fmt(c.protrusion, 1)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] ink-3">Hardware positions are locked during case design. To correct them, use the <Link href="/phones/new" className="text-[var(--color-accent)] underline">custom phone editor</Link>.</p>
        </Section>
      )}
    </div>
  );
}

/** Conflicts between two independent openings that the user can resolve by combining them on purpose. */
function CombineOffers({ layout }: { layout: CameraLayoutResult }) {
  const setValue = useEditor((s) => s.setValue);
  const [error, setError] = useState<string | null>(null);
  const byId = new Map(layout.openings.map((o) => [o.id, o]));
  const offers = layout.conflicts.filter((c) => c.severity === 'error' && ['opening-overlap', 'min-wall', 'surround-overlap'].includes(c.kind) && c.openings.length >= 2
    && c.openings.every((id) => byId.get(id) && byId.get(id)!.kind !== 'combined' && byId.get(id)!.kind !== 'module'));
  if (!offers.length) return null;
  const combine = (c: CameraConflict) => {
    const ids = c.openings.flatMap((id) => byId.get(id)!.componentIds);
    // merges with any existing group sharing a member (a component is never in two groups) and absorbs openings the
    // merged cut-out would conflict with, so the conflict is resolved rather than moved (QA-021)
    const d = useEditor.getState().design;
    const r = setValue('camera.combined', combineGroups(d, phoneOf(d), findMaterial(d.materialId), findPrinter(d.printerId), ids));
    setError(r.ok ? null : r.error);
  };
  return (
    <div className="space-y-2">
      {offers.map((c) => (
        <div key={c.id} className="rounded-2xl bg-[var(--color-bad)]/10 p-3 text-[12px]">
          <p className="flex gap-1.5"><AlertTriangle size={14} className="mt-0.5 shrink-0 text-[var(--color-bad)]" /><span data-testid="camera-conflict">{c.message}</span></p>
          <p className="mt-1 text-[11px] ink-3">Independent openings are not possible here with the current clearance and minimum wall ({fmt(c.required)} mm). Reduce the clearance, or cut them as one opening on purpose:</p>
          <Button size="sm" className="mt-2" onClick={() => combine(c)}><Combine size={13} />Combine {c.openings.map((id) => openingLabel(byId.get(id)!)).join(' + ')}</Button>
        </div>
      ))}
      {error && <p role="alert" className="text-[11.5px] text-[var(--color-bad)]">{error}</p>}
    </div>
  );
}

/** Opening list + editor for the selected opening. `focusId` comes from a 3D / 2D feature selection. */
export function CameraEditor({ focusId }: { focusId?: string }) {
  const layout = useCameraLayout();
  const selection = useEditor((s) => s.selection);
  const select = useEditor((s) => s.select);
  const setValue = useEditor((s) => s.setValue);
  const hasOverrides = useEditor((s) => Object.keys(s.design.camera?.openings ?? {}).length > 0 || (s.design.camera?.combined ?? []).length > 0);
  const selectedId = focusId ?? (selection?.kind === 'feature' && selection.id.startsWith('cam:') ? selection.id : null);
  const selected = layout.openings.find((o) => o.id === selectedId) ?? null;
  const hardwareIssues = layout.conflicts.filter((c) => c.kind === 'hardware-overlap');
  const [resetError, setResetError] = useState<string | null>(null);

  if (!layout.openings.length) {
    return <Note>Camera openings appear here once the camera layout has been resolved for this phone.</Note>;
  }
  return (
    <div className="space-y-4">
      {!focusId && <CameraAdjustMode />}
      {!layout.valid && (
        <Note tone="warn">
          {layout.conflicts.filter((c) => c.severity === 'error').length} camera conflict(s). Manufacturing export stays blocked until they are resolved.
        </Note>
      )}
      {hardwareIssues.length > 0 && <Note tone="warn">The phone profile itself has overlapping camera hardware: {hardwareIssues.map((c) => c.message).join(' ')} Check the profile before printing.</Note>}
      {!focusId && <CombineOffers layout={layout} />}
      {!focusId && (
        <div className="space-y-1.5" role="list" aria-label="Camera openings">
          {layout.openings.map((o) => (
            <OpeningRow key={o.id} o={o} layout={layout} selected={o.id === selectedId} onSelect={() => select(o.id === selectedId ? null : { kind: 'feature', id: o.id })} />
          ))}
        </div>
      )}
      {selected && <div className={cx(!focusId && 'border-t border-[var(--field-hover)] pt-4')}><CameraOpeningEditor key={selected.id} opening={selected} layout={layout} /></div>}
      {!focusId && hasOverrides && (
        <Button size="sm" variant="soft" onClick={() => {
          // one undo step; still guarded (resetting must not silently re-create a conflict that was resolved on purpose)
          const cam = useEditor.getState().design.camera;
          const r = setValue('camera', { ...cam, openings: {}, combined: [] });
          setResetError(r.ok ? null : r.error);
        }}><RotateCcw size={13} />Reset all openings</Button>
      )}
      {resetError && <p role="alert" data-testid="camera-conflict" className="text-[11.5px] text-[var(--color-bad)]">{resetError}</p>}
    </div>
  );
}
