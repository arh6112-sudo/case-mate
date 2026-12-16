'use client';
/**
 * "Material per part" in the Material tab: one material for the whole case, or its own for every separate part the engine
 * built for this phone. Writes the same overrides as the parts panel (design.assembly.components), so there is one system.
 */
import { AlertTriangle, Printer } from 'lucide-react';
import { Badge, Button, ColorField, FILAMENT_SWATCHES, Section, Segmented, Select, cx } from '@/components/glass-ui';
import { useEditor } from '@/store/editor';
import { editComponent, setMultipartEnabled, useAssemblyView } from '@/store/assembly';
import { findMaterial, findPrinter, getMaterials } from '@/data/registry';
import { isAvailable, materialFeature } from '@/engine/release/eligibility';
import { useRelease } from '@/store/release';
import { multipartAllowed } from '@/services/multipartAccess';
import { checkPair, PAIR_LABEL, type PairLevel } from '@/engine/assembly/compatibility';
import { printerIssues, printJobs, printSettings } from '@/engine/export/printPlan';
import { Note } from './controls';

const TONE: Record<PairLevel, 'ok' | 'neutral' | 'warn' | 'bad'> = { tested: 'ok', computed: 'neutral', experimental: 'warn', unsupported: 'bad' };

export function PartMaterials() {
  const design = useEditor((s) => s.design);
  const update = useEditor((s) => s.update);
  const assembly = useEditor((s) => s.geometry?.assembly);
  const working = useEditor((s) => s.geometryStatus === 'working');
  const release = useRelease((s) => s.state);
  const view = useAssemblyView();
  if (!multipartAllowed('multipart.view')) return null;
  const enabled = !!design.assembly?.enabled;
  const printer = findPrinter(design.printerId);
  const body = findMaterial(design.materialId);
  const offered = getMaterials().filter((m) => isAvailable(materialFeature(m.id), release));
  /** one material for everything; the parts stay separate and keep their colours */
  const applyToAll = (materialId: string) => update((d) => ({
    ...d, materialId, ...(d.assembly ? { assembly: { ...d.assembly, components: Object.fromEntries(Object.entries(d.assembly.components).map(([id, { materialId: _m, ...o }]) => [id, o])) } } : {}),
  }));
  const setMode = (v: 'single' | 'parts') => {
    if (v === 'parts') { setMultipartEnabled(true); return; }
    // one material again: the parts and their colours stay
    update((d) => (d.assembly ? { ...d, assembly: { ...d.assembly, components: Object.fromEntries(Object.entries(d.assembly.components).map(([id, { materialId: _m, ...o }]) => [id, o])) } } : d));
    if (!Object.values(design.assembly?.components ?? {}).some((o) => o.materialId)) setMultipartEnabled(false);
  };
  const parts = enabled ? assembly?.components ?? [] : [];
  const jobs = parts.length > 1 ? printJobs(parts.map((c) => ({ id: c.id, name: c.name, color: c.color, materialId: c.materialId })), findMaterial, printer) : null;
  return (
    <Section title="Parts and materials">
      <Segmented label="Material mode" hideLabel value={enabled ? 'parts' : 'single'} onChange={setMode} options={[{ value: 'single', label: 'Single material' }, { value: 'parts', label: 'Material per part' }]} />
      {enabled && !parts.length && <p className="text-[12px] ink-3">{working ? 'Generating the parts…' : 'This case has no separate parts.'}</p>}
      {enabled && parts.length > 0 && (
        <div className="space-y-2" data-testid="part-materials">
          <Select label="Use one material for all parts" value={parts.every((c) => c.materialId === design.materialId) ? design.materialId : ''} onChange={(id) => id && applyToAll(id)}
            options={[...(parts.every((c) => c.materialId === design.materialId) ? [] : [{ value: '', label: 'Different materials' }]), ...offered.map((x) => ({ value: x.id, label: x.name }))]} />
          <p className="text-[11.5px] ink-3">The colours of the parts do not change.</p>
          {parts.map((c) => {
            const m = findMaterial(c.materialId), main = c.type === 'main-body', t = printSettings(m, printer, c);
            const pair = c.attachment ? checkPair(body, m, c.attachment.method) : null;
            const issues = printerIssues(m, printer), open = view.selected === c.id;
            return (
              <div key={c.id} data-testid={`material-${c.id}`} className={cx('field space-y-2 rounded-2xl p-3', open && 'ring-1 ring-[var(--color-accent)]')}>
                <button type="button" aria-expanded={open} onClick={() => view.set({ selected: open ? null : c.id })} className="flex w-full items-center justify-between gap-2 text-left">
                  <span className="flex min-w-0 items-center gap-2"><span className="h-4 w-4 shrink-0 rounded-full border border-[var(--glass-border)]" style={{ background: c.color }} /><span className="truncate text-[13px] font-medium">{c.name}</span></span>
                  {pair ? <Badge tone={TONE[pair.level]}>{PAIR_LABEL[pair.level]}</Badge> : <span className="text-[11.5px] ink-3">{c.massGrams.toFixed(1)} g</span>}
                </button>
                <Select label={main ? 'Material of the main body' : 'Material'} value={c.materialId} options={[...offered, ...(offered.some((x) => x.id === c.materialId) ? [] : [m])].map((x) => ({ value: x.id, label: x.name }))}
                  onChange={(materialId) => (main ? update((d) => ({ ...d, materialId })) : editComponent(c.id, { materialId }, false))} />
                {pair?.reasons.map((r) => <p key={r} className="flex gap-1.5 text-[11.5px] leading-snug ink-2"><AlertTriangle size={12} className="mt-0.5 shrink-0 text-[var(--color-warn)]" />{r}</p>)}
                {issues.map((x) => <p key={x.text} className={cx('flex gap-1.5 text-[11.5px] leading-snug', x.level === 'fail' ? 'text-[var(--color-bad)]' : 'ink-2')}><Printer size={12} className="mt-0.5 shrink-0" />{x.text}</p>)}
                {open && (
                  <div className="space-y-2">
                    {main ? <p className="text-[11.5px] ink-3">Its colours are set in the Colours panel.</p> : <ColorField label="Colour" value={c.color} swatches={FILAMENT_SWATCHES} onChange={(color) => editComponent(c.id, { color })} />}
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[11.5px] ink-2">
                      <dt className="ink-3">Nozzle / bed</dt><dd>{t.nozzleTemp.join('–')} °C / {t.bedTemp.join('–')} °C</dd>
                      <dt className="ink-3">Layers, walls</dt><dd>{t.layerHeight} mm, {t.walls} walls, {t.infill} % infill</dd>
                      <dt className="ink-3">On the bed</dt><dd>{t.orientation}</dd>
                      <dt className="ink-3">Drying</dt><dd>{t.drying.hours} h at {t.drying.tempC} °C, {t.drying.need}</dd>
                      {c.tolerance && <><dt className="ink-3">Gap to the case</dt><dd>{c.tolerance.radial.toFixed(2)} mm per side</dd></>}
                    </dl>
                  </div>
                )}
              </div>
            );
          })}
          {jobs && (
            <div className="field space-y-1 rounded-2xl p-3 text-[12px]" data-testid="print-jobs">
              <div className="font-semibold">{jobs.jobs.length === 1 ? 'One print job' : `${jobs.jobs.length} print jobs`}</div>
              {jobs.jobs.map((j) => <p key={j.materialId} className="ink-2">{j.materialName}: {j.parts.map((x) => x.name).join(', ')}</p>)}
              <p className="text-[11.5px] ink-3">{jobs.reason}</p>
            </div>
          )}
          {!printer && <Button size="sm" variant="ghost" onClick={() => useEditor.getState().setCategory('printer')}>Choose your printer for exact checks</Button>}
          <Note tone="warn">“Calculated” means that the design rules allow the pair. No combination has been printed and tested yet. Print the smallest part first.</Note>
        </div>
      )}
    </Section>
  );
}
