'use client';
/**
 * Parts panel: the multipart case as independent printable components. Lists exactly what the engine generated for this
 * phone (engine/assembly), lets each part be selected, coloured and given a material, switches the 3D view between
 * assembled / exploded / body / parts / one part, and starts the multipart downloads.
 * Availability: services/multipartAccess (view → colours and materials, dimensions → dimensional controls,
 * export → files). Exports are re-checked in services/multipartExport, never only here.
 */
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, Boxes, ChevronDown, Download, Eye, EyeOff, Focus, Lock, X } from 'lucide-react';
import { Badge, Button, ColorField, FILAMENT_SWATCHES, IconButton, Segmented, Select, Slider, StatusDot, Toggle, cx, spring } from '@/components/glass-ui';
import { useEditor } from '@/store/editor';
import { editComponent, useAssemblyView } from '@/store/assembly';
import { useViewer } from '@/store/viewer';
import { getMaterials } from '@/data/registry';
import { multipartAllowed } from '@/services/multipartAccess';
import { useRelease } from '@/store/release';
import { isAvailable, materialFeature } from '@/engine/release/eligibility';
import { exportMultipart, multipartBlockers, type MultipartTarget } from '@/services/multipartExport';
import { ConstructionChoice } from '@/components/export/ConstructionChoice';
import { waitForCurrentGeometry } from './exportGuard';
import { AdhesiveNote } from './AdhesiveNote';
import type { AssemblyComponent, AttachmentMethod } from '@/types/assembly';
import type { Part } from '@/types/engine';

const METHOD_LABEL: Record<AttachmentMethod, string> = { captured: 'Inserted from inside', snap: 'Snap-in', bonded: 'Glued in' };

/** Back view silhouette of a part (triangles facing the back, mirrored like the 2D drawing). */
function Thumb({ parts, color }: { parts: Part[]; color: string }) {
  const d = useMemo(() => {
    const out: string[] = [];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of parts) {
      const P = p.mesh.positions, I = p.mesh.indices;
      for (let i = 0; i < P.length; i += 3) { x0 = Math.min(x0, -P[i]); x1 = Math.max(x1, -P[i]); y0 = Math.min(y0, -P[i + 1]); y1 = Math.max(y1, -P[i + 1]); }
      for (let t = 0; t < I.length && out.length < 6000; t += 3) {
        const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
        const nz = (P[b] - P[a]) * (P[c + 1] - P[a + 1]) - (P[b + 1] - P[a + 1]) * (P[c] - P[a]);
        if (nz > -1e-6) continue;
        out.push(`M${(-P[a]).toFixed(1)} ${(-P[a + 1]).toFixed(1)}L${(-P[b]).toFixed(1)} ${(-P[b + 1]).toFixed(1)}L${(-P[c]).toFixed(1)} ${(-P[c + 1]).toFixed(1)}Z`);
      }
    }
    const pad = Math.max(x1 - x0, y1 - y0) * 0.08;
    return { path: out.join(''), box: `${x0 - pad} ${y0 - pad} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}` };
  }, [parts]);
  return (
    <svg viewBox={d.box} className="h-10 w-10 shrink-0 rounded-xl bg-[var(--field)]" aria-hidden>
      <path d={d.path} fill={color} stroke={color} strokeWidth={0.2} />
    </svg>
  );
}

function ComponentRow({ c, parts, open, onOpen }: { c: AssemblyComponent; parts: Part[]; open: boolean; onOpen: () => void }) {
  const view = useAssemblyView();
  const hidden = view.hidden.includes(c.id);
  const release = useRelease((s) => s.state);
  const materials = getMaterials();
  const offered = materials.filter((m) => m.id === c.materialId || isAvailable(materialFeature(m.id), release));
  const ov = useEditor((s) => s.design.assembly?.components?.[c.id]) ?? {};
  const dims = multipartAllowed('multipart.dimensions');
  const body = c.type === 'main-body';
  const no3D = useViewer((s) => s.status === 'unavailable');
  const fails = c.checks.filter((k) => k.status === 'fail');
  return (
    <div className={cx('rounded-2xl transition-colors', open ? 'bg-[var(--glass-strong)] ring-2 ring-inset ring-[var(--color-accent)]' : 'field')}>
      <div className="flex items-center gap-2.5 p-2">
        <button className="flex min-w-0 flex-1 items-center gap-2.5 text-left" onClick={onOpen} aria-expanded={open}>
          <Thumb parts={parts} color={c.color} />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-[13px] font-medium"><StatusDot status={c.status} /><span className="truncate">{c.name}</span></span>
            <span className="block truncate text-[11px] ink-3">
              {materials.find((m) => m.id === c.materialId)?.name ?? c.materialId} · {c.size[0].toFixed(1)} × {c.size[1].toFixed(1)} × {c.size[2].toFixed(1)} mm · {c.massGrams.toFixed(1)} g
            </span>
          </span>
        </button>
        {!no3D && <><IconButton label={hidden ? `Show ${c.name}` : `Hide ${c.name}`} onClick={() => view.toggleHidden(c.id)}>{hidden ? <EyeOff size={15} /> : <Eye size={15} />}</IconButton>
        <IconButton label={`Show only ${c.name}`} active={view.show === 'isolate' && view.isolate === c.id}
          onClick={() => view.set(view.show === 'isolate' && view.isolate === c.id ? { show: 'all', isolate: null } : { show: 'isolate', isolate: c.id, selected: c.id })}><Focus size={15} /></IconButton></>}
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring} className="overflow-hidden">
            <div className="space-y-3 px-3 pb-3">
              <div className="flex flex-wrap gap-1.5">
                <Badge>Qty 1</Badge>
                {c.attachment && <Badge>{METHOD_LABEL[c.attachment.method]}</Badge>}
                {c.attachment && !c.attachment.closed && <Badge>{c.attachment.keys} keys</Badge>}
                {c.tolerance && <Badge>{c.tolerance.radial.toFixed(2)} mm gap</Badge>}
                {c.exportable ? <Badge tone="ok">Printable</Badge> : <Badge tone="bad">Not printable</Badge>}
              </div>
              {fails.map((k) => <p key={k.id} className="flex gap-1.5 text-[12px] text-[var(--color-bad)]"><AlertTriangle size={13} className="mt-0.5 shrink-0" />{k.detail}</p>)}
              {body ? (
                <p className="text-[12px] ink-3">Colour, material and shape of the main body are set in the regular panels.</p>
              ) : (
                <>
                  <ColorField label="Colour" value={c.color} swatches={FILAMENT_SWATCHES} onChange={(color) => editComponent(c.id, { color })} />
                  <Select label="Material" value={c.materialId} options={offered.map((m) => ({ value: m.id, label: m.name }))} onChange={(materialId) => editComponent(c.id, { materialId }, false)} />
                  {dims && (
                    <div className="space-y-3 rounded-xl border border-dashed border-[var(--glass-border)] p-2.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] ink-3"><Lock size={11} /> Internal: dimensions</div>
                      <Slider label="Protection height" value={ov.height ?? c.height ?? 0} min={0} max={5} step={0.05} onChange={(height) => editComponent(c.id, { height })} hint="Height above the case back. Changing it does not change any other part." />
                      {c.type !== 'camera-ring' && <Slider label="Contour width" value={ov.width ?? c.width ?? 1.6} min={0.9} max={4} step={0.05} onChange={(width) => editComponent(c.id, { width })} hint="The pocket in the body follows." />}
                      <Slider label="Assembly clearance" value={ov.clearance ?? c.tolerance?.assembly ?? 0.15} min={0} max={0.5} step={0.01} onChange={(clearance) => editComponent(c.id, { clearance })} hint="Gap per side between this part and the case, before printer compensation." />
                      <Segmented label="Attachment" value={(ov.method ?? 'auto') as AttachmentMethod | 'auto'} onChange={(method) => editComponent(c.id, { method: method === 'auto' ? undefined : method }, false)}
                        options={[{ value: 'auto', label: 'Auto' }, { value: 'captured', label: 'Inside' }, { value: 'snap', label: 'Snap' }, { value: 'bonded', label: 'Glue' }]} />
                    </div>
                  )}
                  <Toggle label="Separate part" checked={ov.enabled !== false} onChange={(enabled) => editComponent(c.id, { enabled }, false)} hint="Off: this area stays part of the main body." />
                </>
              )}
              {c.attachment && <p className="text-[12px] leading-snug ink-2">{c.attachment.instructions}</p>}
              <p className="text-[11px] ink-3">Fit and hold come from design rules; they have not been tested on a printed part.</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Exports() {
  const design = useEditor((s) => s.design);
  const geometry = useEditor((s) => s.geometry);
  const selected = useAssemblyView((s) => s.selected);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  if (!multipartAllowed('multipart.export')) {
    return <p className="flex items-start gap-2 rounded-2xl bg-[var(--field)] p-3 text-[12px] ink-2"><Lock size={14} className="mt-0.5 shrink-0" />Print files for separate parts are not available at the moment.</p>;
  }
  const blockers = multipartBlockers(design, geometry);
  const sel = geometry?.assembly?.components.find((c) => c.id === selected);
  const run = async (key: string, t: MultipartTarget) => {
    setBusy(key); setMsg(null);
    try {
      const n = await exportMultipart(useEditor.getState().design, t, { current: () => waitForCurrentGeometry() });
      if (n) setMsg(`Downloaded ${(n / 1e6).toFixed(1)} MB.`);
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(null); }
  };
  const dis = !!busy || blockers.length > 0;
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <Button size="sm" variant="primary" disabled={dis} onClick={() => run('zip', { kind: 'zip' })} className="col-span-2"><Download size={14} />{busy === 'zip' ? 'Preparing…' : blockers.length ? 'Separate parts (ZIP)' : `${geometry?.assembly?.components.length ?? ''} separate parts (ZIP)`}</Button>
        <Button size="sm" disabled={dis} onClick={() => run('sep', { kind: '3mf', mode: 'separate' })}>Print plates (3MF)</Button>
        <Button size="sm" disabled={dis} onClick={() => run('asm', { kind: '3mf', mode: 'assembled' })}>Assembly reference</Button>
        {sel && <Button size="sm" disabled={dis} onClick={() => run('stl', { kind: 'stl', componentId: sel.id })} className="col-span-2">STL: {sel.name}</Button>}
      </div>
      {blockers.length > 0 && <p className="text-[12px] text-[var(--color-bad)]">{blockers[0]}</p>}
      {msg && <p className="text-[12px] ink-2" role="status">{msg}</p>}
      <p className="text-[11px] ink-3">The ZIP holds every part as its own STL and 3MF, already turned for printing. Print plates, an assembly reference, the parts list and the guide are in folders of their own.</p>
    </div>
  );
}

export function ComponentsPanel({ flat }: { /** at the lower edge of the 2D view, when there is no 3D view */ flat?: boolean } = {}) {
  const no3D = useViewer((s) => s.status === 'unavailable');
  const [open, setOpen] = useState(false);
  const enabled = useEditor((s) => !!s.design.assembly?.enabled);
  const geometry = useEditor((s) => s.geometry);
  const status = useEditor((s) => s.geometryStatus);
  const showPhone = useEditor((s) => s.view.showPhone);
  const setView = useEditor((s) => s.setView);
  const view = useAssemblyView();
  useRelease((s) => s.state); // re-render when the release state arrives or changes
  const a = geometry?.assembly;
  if (!multipartAllowed('multipart.view')) return null;
  const partsOf = (id: string) => (geometry?.parts ?? []).filter((p) => p.printable && (id === 'main-body' ? !p.componentId : p.componentId === id));
  return (
    <div className={cx('pointer-events-none absolute z-20 flex', flat ? 'bottom-9 right-2 sm:bottom-1.5' : 'inset-x-0 top-[106px] justify-center px-3 lg:top-[84px]')}>
      <div className={cx('pointer-events-auto', !flat && 'w-[min(380px,100%)]')}>
        <button onClick={() => setOpen(!open)} aria-expanded={open}
          className="glass mx-auto flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium">
          <Boxes size={14} />
          {enabled ? `${a?.components.length ?? '…'} ${a?.components.length === 1 ? 'part' : 'parts'}` : 'One-piece case'}
          {enabled && a && !a.valid && <StatusDot status="fail" />}
          <ChevronDown size={14} className={cx('transition-transform', open && 'rotate-180')} />
        </button>
        {/* beside the case, never over it: the properties column on wide screens, a lower sheet on small ones */}
        {typeof document !== 'undefined' && createPortal(<AnimatePresence>
          {open && (
            <motion.div initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 8, opacity: 0 }} transition={spring}
              className="scroll-thin fixed inset-x-3 bottom-3 z-40 max-h-[46dvh] space-y-3 overflow-y-auto rounded-[var(--radius-glass)] border border-[var(--glass-border)] bg-[var(--bg-1)] p-4 shadow-xl lg:bottom-[64px] lg:left-auto lg:right-3 lg:top-[76px] lg:max-h-none lg:w-[310px]" role="dialog" aria-label="Parts of the case">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-semibold">Parts of the case</h2>
                  <p className="text-[12px] ink-3">Choose whether the case is one model or several parts with their own colour and material.</p>
                </div>
                <IconButton label="Close parts panel" onClick={() => setOpen(false)}><X size={16} /></IconButton>
              </div>
              <ConstructionChoice />
              {enabled && (
                <>
                  {no3D ? <p className="text-[12px] ink-3" data-testid="parts-no-3d">The exploded view and the view of a single part need the 3D preview, which is unavailable in this browser.</p> : <>
                  <Segmented value={view.exploded ? 'exploded' : 'assembled'} onChange={(v) => view.set({ exploded: v === 'exploded' })} options={[{ value: 'assembled', label: 'Assembled' }, { value: 'exploded', label: 'Exploded' }]} />
                  <Segmented value={view.show === 'isolate' ? 'all' : view.show} onChange={(show) => view.set({ show, isolate: null })} options={[{ value: 'all', label: 'All' }, { value: 'body', label: 'Body' }, { value: 'components', label: 'Contours' }]} />
                  <div className="grid grid-cols-2 gap-3">
                    <Toggle label="Phone" checked={showPhone} onChange={(v) => setView({ showPhone: v })} />
                    <Toggle label="Inspect joints" checked={view.inspect} onChange={(inspect) => view.set({ inspect })} />
                  </div>
                  </>}
                  {view.notice && <p className="flex gap-1.5 rounded-xl bg-[var(--color-warn)]/12 p-2 text-[12px]" role="alert"><AlertTriangle size={13} className="mt-0.5 shrink-0 text-[var(--color-warn)]" />{view.notice}</p>}
                  <AdhesiveNote components={a?.components} />
                  {!a ? <p className="text-[12px] ink-3">{status === 'working' ? 'Generating parts…' : 'No parts yet.'}</p> : (
                    <div className="space-y-2">
                      {a.components.map((c) => <ComponentRow key={c.id} c={c} parts={partsOf(c.id)} open={view.selected === c.id} onOpen={() => view.set({ selected: view.selected === c.id ? null : c.id })} />)}
                    </div>
                  )}
                  {a && (a.unavailable.length > 0 || a.notes.length > 0) && (
                    <details className="text-[12px] ink-2">
                      <summary className="cursor-pointer select-none font-medium">Not separate on this phone ({a.unavailable.length})</summary>
                      <ul className="mt-2 space-y-1.5">
                        {a.unavailable.map((u) => (
                          <li key={u.id}>
                            <b>{u.name}</b>: {u.reason}
                            {(u.reason.startsWith('Kept in') || u.reason.startsWith('Optional')) && (
                              <button className="ml-1 text-[var(--color-accent)]" onClick={() => editComponent(u.id, { enabled: true }, false)}>Make separate</button>
                            )}
                          </li>
                        ))}
                        {a.notes.map((n) => <li key={n} className="ink-3">{n}</li>)}
                      </ul>
                    </details>
                  )}
                  <Exports />
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>, document.body)}
      </div>
    </div>
  );
}
