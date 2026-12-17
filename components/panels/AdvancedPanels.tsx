'use client';
/**
 * Advanced Engineering panels: camera, printer, Precision Fit, engineering inspection, calibration
 * and manufacturing cost. Every control edits the single design document or view state; nothing here
 * produces geometry on its own.
 */
import { useEffect, useMemo, useState } from 'react';
import { Download, Loader2, Plus, Ruler, Trash2, CheckCircle2, Scissors, Eye } from 'lucide-react';
import { useEditor } from '@/store/editor';
import { useViewer, viewerProblem } from '@/store/viewer';
import { DEFAULT_FIT, type Accessory, type Fit } from '@/types/design';
import type { PrinterProfile } from '@/types/profiles';
import {  findMaterial, findPhone, findPrinter, getPrinters, writeCustom , phoneOf } from '@/data/registry';
import { CALIBRATION_INFO, CALIBRATION_KINDS, type CalibrationKind } from '@/engine/calibration';
import { DEFAULT_COST, estimateCost, type CostAssumptions } from '@/engine/cost';
import { exportCalibrationGeometry, generateCalibrationGeometry } from '@/services/geometryClient';
import { deleteRecord, listRecords, saveRecord, type CalibrationRecord } from '@/services/calibrationLog';
import { saveBlob, fileBase } from '@/services/download';
import { requestExportAccess } from '@/store/paywall';
import { toBinarySTL } from '@/engine/export/stl';
import { to3MF } from '@/engine/export/threemf';
import { LIGHTING_OPTIONS } from '@/engine/rendering/lighting';
import { Badge, Button, Section, Segmented, Select, Slider, Toggle, VerificationBadge, cx } from '@/components/glass-ui';
import { CameraControls, Note, ParamSlider } from './controls';
import { CameraEditor } from './CameraEditor';

// ---------------------------------------------------------------- shared fit hook
function useFit() {
  const fit = useEditor((s) => s.design.fit ?? DEFAULT_FIT);
  const update = useEditor((s) => s.update);
  const set = (v: Partial<Fit>, key?: string) => update((d) => ({ ...d, fit: { ...(d.fit ?? DEFAULT_FIT), ...v } }), key ? `fit:${key}` : undefined);
  return { fit, set };
}

// ---------------------------------------------------------------- Camera
export function CameraPanel() {
  const { fit, set } = useFit();
  const phone = phoneOf(useEditor((s) => s.design));
  return (
    <div className="space-y-6">
      <Section title="Global settings"><CameraControls /></Section>
      <Section title="Openings"><CameraEditor /></Section>
      <Section title="Protector allowance">
        <Slider label="Lens protector thickness" value={fit.cameraProtector} min={0} max={1.5} step={0.05} reset={0} onChange={(cameraProtector) => set({ cameraProtector }, 'camProt')}
          hint="Raises the camera lip / pocket and widens separate lens holes." />
      </Section>
      <Note tone={phone.camera.lenses ? 'info' : 'warn'}>
        {phone.camera.lenses ? 'Lens positions come from the phone profile.' : 'Lens positions are estimated from the camera island shape. Check them against your phone, or print the camera calibration coupon first.'}
      </Note>
    </div>
  );
}

// ---------------------------------------------------------------- Printer
export function PrinterPanel() {
  const design = useEditor((s) => s.design);
  const update = useEditor((s) => s.update);
  const [printers, setPrinters] = useState<PrinterProfile[]>(() => getPrinters());
  const printer = findPrinter(design.printerId);
  const material = findMaterial(design.materialId);
  const [custom, setCustom] = useState(false);
  const brands = useMemo(() => [...new Set(printers.map((p) => p.brand))], [printers]);
  return (
    <div className="space-y-6">
      <Section title="3D printer (optional)">
        <Select label="Printer" value={design.printerId ?? ''} onChange={(v) => update((d) => ({ ...d, printerId: v || null }))}
          options={[{ value: '', label: 'No printer / not sure' }, ...brands.flatMap((b) => printers.filter((p) => p.brand === b).map((p) => ({ value: p.id, label: `${p.brand} ${p.model}` })))]} />
        {printer ? (
          <div className="field grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-2xl p-3 text-[12px]">
            <span className="ink-3">Build volume</span><span className="text-right tabular-nums">{printer.buildVolume.join(' × ')} mm</span>
            <span className="ink-3">Nozzle</span><span className="text-right">{printer.nozzle} mm · {printer.extruder}</span>
            <span className="ink-3">Layer height</span><span className="text-right">{printer.layerHeight.default} mm</span>
            <span className="ink-3">Enclosure</span><span className="text-right">{printer.enclosed ? 'Yes' : 'No'}</span>
            <span className="ink-3">Multicolour</span><span className="text-right">{printer.multicolor.supported ? `${printer.multicolor.maxColors} colours${printer.multicolor.system ? ` · ${printer.multicolor.system}` : ''}` : 'No'}</span>
            <span className="ink-3">Materials</span><span className="text-right">{printer.materials.join(', ')}</span>
            <span className="col-span-2 mt-1 ink-3">Slicers: {printer.slicers.join(', ')}</span>
            <span className="col-span-2 ink-3">{printer.sourceNote}</span>
          </div>
        ) : <Note>Without a printer, checks use a 0.4 mm nozzle and typical FDM limits. Material construction rules still apply.</Note>}
        {printer && !printer.materials.includes(material.family) && <Note tone="warn">{material.name} is not listed as supported by the {printer.model}.</Note>}
        <Button size="sm" variant="ghost" onClick={() => setCustom(!custom)}><Plus size={14} />Custom printer</Button>
        {custom && <CustomPrinterForm onCreated={(p) => { setPrinters(getPrinters()); update((d) => ({ ...d, printerId: p.id })); setCustom(false); }} />}
      </Section>
      <p className="text-[11.5px] ink-3">Manage saved printers, nozzles and calibration offsets on the <a className="underline" href="/printers">Printers</a> page.</p>
    </div>
  );
}

export function CustomPrinterForm({ onCreated }: { onCreated: (p: PrinterProfile) => void }) {
  const [name, setName] = useState('My printer');
  const [vol, setVol] = useState<[number, number, number]>([220, 220, 250]);
  const [nozzle, setNozzle] = useState(0.4);
  const [colors, setColors] = useState(1);
  const [enclosed, setEnclosed] = useState(false);
  const [direct, setDirect] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const create = () => {
    const p: PrinterProfile = {
      id: `custom-${Date.now().toString(36)}`, brand: 'Custom', model: name.trim() || 'Printer', buildVolume: vol, nozzle,
      extruder: direct ? 'direct' : 'bowden', maxNozzleTemp: enclosed ? 300 : 260, maxBedTemp: 100, enclosed,
      materials: direct ? ['PLA', 'PETG', 'TPU', 'ABS', 'ASA', 'PA'] : ['PLA', 'PETG', 'ABS', 'ASA'],
      multicolor: { supported: colors > 1, maxColors: colors }, layerHeight: { min: 0.08, max: nozzle * 0.75, default: Math.min(0.2, nozzle * 0.5) },
      accuracy: 0.15, slicers: ['OrcaSlicer', 'PrusaSlicer', 'Cura'], verification: 'demonstration', sourceNote: 'User-defined profile.',
    };
    const existing = getPrinters().filter((x) => x.id.startsWith('custom-'));
    const r = writeCustom('printers', [...existing, p]);
    if (!r.ok) setError(r.error); else onCreated(p);
  };
  return (
    <div className="field space-y-3 rounded-2xl p-3">
      <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Printer name" className="h-9 w-full rounded-xl bg-[var(--field)] px-3 text-[13px] outline-none" />
      <div className="grid grid-cols-3 gap-2">
        {(['X', 'Y', 'Z'] as const).map((axis, i) => (
          <label key={axis} className="text-[11px] ink-3">{axis} mm
            <input type="number" min={50} max={1000} value={vol[i]} onChange={(e) => { const v = [...vol] as [number, number, number]; v[i] = Number(e.target.value) || 0; setVol(v); }}
              className="mt-1 h-8 w-full rounded-lg bg-[var(--field)] px-2 text-[13px] text-[var(--ink)] outline-none" />
          </label>
        ))}
      </div>
      <Segmented label="Nozzle" value={String(nozzle)} onChange={(v) => setNozzle(Number(v))} options={['0.2', '0.4', '0.6', '0.8'].map((v) => ({ value: v, label: `${v}` }))} />
      <Slider label="Filament colours" value={colors} min={1} max={16} step={1} unit="" onChange={setColors} />
      <Toggle label="Direct-drive extruder" hint="Needed for reliable TPU printing." checked={direct} onChange={setDirect} />
      <Toggle label="Enclosed" checked={enclosed} onChange={setEnclosed} />
      {error && <p className="whitespace-pre-wrap text-[11px] text-[var(--color-bad)]">{error}</p>}
      <Button size="sm" variant="primary" onClick={create}>Add printer</Button>
    </div>
  );
}

// ---------------------------------------------------------------- Precision Fit
export function FitPanel() {
  const { fit, set } = useFit();
  const design = useEditor((s) => s.design);
  const material = findMaterial(design.materialId);
  const printer = findPrinter(design.printerId);
  const phone = phoneOf(design);
  const base = material.fitClearance + design.params.clearanceAdjust;
  const cx_ = Math.max(0, base + fit.clearanceX + fit.printerCompensation);
  const cy_ = Math.max(0, base + fit.clearanceY + fit.printerCompensation);
  const cz_ = Math.max(0, base + fit.clearanceZ);
  const shrink = fit.shrinkageOverride ?? material.shrinkage;
  const update = useEditor((s) => s.update);
  return (
    <div className="space-y-6">
      <div className="field grid grid-cols-4 gap-1 rounded-2xl p-3 text-center text-[11px]">
        <span className="ink-3" />
        <span className="ink-3">X</span><span className="ink-3">Y</span><span className="ink-3">Z</span>
        <span className="text-left ink-3">per side</span>
        {[cx_, cy_, cz_].map((v, i) => <span key={i} className="font-semibold tabular-nums">{v.toFixed(2)}</span>)}
        <span className="text-left ink-3">total</span>
        {[cx_, cy_].map((v, i) => <span key={i} className="tabular-nums ink-2">{(2 * v).toFixed(2)}</span>)}
        <span className="tabular-nums ink-2">{cz_.toFixed(2)}</span>
      </div>
      <p className="text-[11.5px] ink-3">mm. X and Y open both opposite walls, so the cavity grows by twice the per-side value. Z is the gap between the phone and the retaining lip. Base: {material.name} recommends {material.fitClearance.toFixed(2)} mm{design.params.clearanceAdjust ? `, ${design.params.clearanceAdjust > 0 ? '+' : ''}${design.params.clearanceAdjust.toFixed(2)} global adjustment` : ''}.</p>
      <Section title="Clearance (per side, added)">
        <ParamSlider k="clearanceAdjust" label="Global" min={-0.3} max={0.6} step={0.05} />
        <Slider label="Width (X)" value={fit.clearanceX} min={-0.3} max={0.8} step={0.01} reset={0} onChange={(clearanceX) => set({ clearanceX }, 'x')} />
        <Slider label="Length (Y)" value={fit.clearanceY} min={-0.3} max={0.8} step={0.01} reset={0} onChange={(clearanceY) => set({ clearanceY }, 'y')} />
        <Slider label="Thickness (Z)" value={fit.clearanceZ} min={-0.3} max={0.8} step={0.01} reset={0} onChange={(clearanceZ) => set({ clearanceZ }, 'z')} />
      </Section>
      <Section title="Manufacturing compensation">
        <Slider label="Printer XY compensation" value={fit.printerCompensation} min={-0.4} max={0.4} step={0.01} reset={0} onChange={(printerCompensation) => set({ printerCompensation }, 'comp')}
          hint={`Positive opens the cavity (for printers that print inner dimensions small). ${printer ? `${printer.model} typical accuracy ±${printer.accuracy} mm (not measured).` : 'Use a calibration coupon to measure it.'}`} />
        <Toggle label="Override material shrinkage" checked={fit.shrinkageOverride !== null} onChange={(on) => set({ shrinkageOverride: on ? material.shrinkage : null })}
          hint={`Profile value: ${material.shrinkage}% (${material.name}, generic).`} />
        {fit.shrinkageOverride !== null && <Slider label="Shrinkage" value={fit.shrinkageOverride} min={0} max={2} step={0.05} unit="%" onChange={(shrinkageOverride) => set({ shrinkageOverride }, 'shrink')} />}
        <p className="text-[11.5px] ink-3">Cavity scaled by +{shrink.toFixed(2)}%.</p>
      </Section>
      <Section title="Protectors">
        <Slider label="Screen protector" value={fit.screenProtector} min={0} max={1} step={0.05} reset={0} onChange={(screenProtector) => set({ screenProtector }, 'screen')} hint="Raises the lip so the protector's edge is not lifted." />
        <Slider label="Camera lens protector" value={fit.cameraProtector} min={0} max={1.5} step={0.05} reset={0} onChange={(cameraProtector) => set({ cameraProtector }, 'camProt')} />
      </Section>
      <Section title="Shell and openings" collapsible defaultOpen={false}>
        <ParamSlider k="wall" label="Sidewall thickness" min={0.6} max={4} />
        <ParamSlider k="back" label="Back thickness" min={0.8} max={4} />
        <ParamSlider k="screenLip" label="Screen lip height" min={0} max={2.5} step={0.05} />
        <ParamSlider k="lipOverhang" label="Retaining lip depth" min={0} max={3} step={0.1} />
        <ParamSlider k="cameraClearance" label="Camera clearance" min={0.2} max={3} step={0.05} />
        <ParamSlider k="cameraProtection" label="Camera protection height" min={0} max={2} step={0.05} />
        <RemovalSliders />
      </Section>
      <div className="flex gap-2">
        <Button size="sm" variant="ghost" onClick={() => update((d) => ({ ...d, fit: { ...DEFAULT_FIT } }))}>Reset precision fit</Button>
      </div>
      <Note tone="warn">There is no universally correct fit tolerance. {phone.verification === 'demonstration' ? 'This phone profile is a demonstration profile, so ' : ''}Print the calibration coupons for your printer and filament and transfer the best result here.</Note>
    </div>
  );
}

function RemovalSliders() {
  const k = useEditor((s) => s.design.construction.relief);
  const update = useEditor((s) => s.update);
  const setRelief = (v: Partial<typeof k>, key: string) => update((d) => ({ ...d, construction: { ...d.construction, relief: { ...d.construction.relief, ...v } } }), `relief:${key}`);
  return (
    <>
      <Slider label="Removal slot length margin" value={k.margin} min={0} max={20} step={0.5} reset={6} onChange={(margin) => setRelief({ margin }, 'margin')} />
      <Slider label="Removal slot depth" value={k.depth * 100} min={20} max={100} step={1} unit="%" reset={100} onChange={(v) => setRelief({ depth: v / 100 }, 'depth')} />
      <Slider label="Removal slot radius" value={k.edgeRadius} min={0.3} max={6} step={0.1} reset={2} onChange={(edgeRadius) => setRelief({ edgeRadius }, 'radius')} />
      <Slider label="Notch width" value={k.notchWidth} min={6} max={20} step={0.5} reset={12} onChange={(notchWidth) => setRelief({ notchWidth }, 'notch')} />
    </>
  );
}

// ---------------------------------------------------------------- Engineering inspection
export function EngineeringPanel() {
  const view = useEditor((s) => s.view);
  const setView = useEditor((s) => s.setView);
  const g = useEditor((s) => s.geometry);
  const measurements = useEditor((s) => s.measurements);
  const removeMeasurement = useEditor((s) => s.removeMeasurement);
  const clearMeasurements = useEditor((s) => s.clearMeasurements);
  const presetCamera = useEditor((s) => s.presetCamera);
  const no3D = useViewer((s) => viewerProblem(s.status));
  const bb = g?.stats.bbox;
  const axisRange = (a: 'x' | 'y' | 'z') => {
    const i = a === 'x' ? 0 : a === 'y' ? 1 : 2;
    return bb ? [Math.floor(bb.min[i]), Math.ceil(bb.max[i])] : [-80, 80];
  };
  const [lo, hi] = axisRange(view.section.axis);
  const setSection = (v: Partial<typeof view.section>) => setView({ section: { ...view.section, ...v } });
  const dist = (m: (typeof measurements)[number]) => Math.hypot(m.a[0] - m.b[0], m.a[1] - m.b[1], m.a[2] - m.b[2]);
  return (
    <fieldset disabled={!!no3D} className={cx('min-w-0 space-y-6', no3D && '[&_input]:opacity-50')}>
      {no3D && <Note tone="warn">{no3D} Sections and dimensions are also in the 2D view.</Note>}
      <Section title="Cross-section" aside={<Scissors size={14} className="ink-3" />}>
        <Toggle label="Section view" hint="Non-destructive: only the view is cut, never the geometry." checked={view.section.enabled} onChange={(enabled) => setSection({ enabled, pos: enabled && view.section.pos === 0 && bb ? 0 : view.section.pos })} />
        {view.section.enabled && (
          <>
            <Segmented label="Plane" value={view.section.axis} onChange={(axis) => setSection({ axis, pos: 0 })} options={[{ value: 'x', label: 'X (width)' }, { value: 'y', label: 'Y (length)' }, { value: 'z', label: 'Z (depth)' }]} />
            <Slider label="Position" value={Math.min(hi, Math.max(lo, view.section.pos))} min={lo} max={hi} step={0.1} reset={0} onChange={(pos) => setSection({ pos })} />
            <Toggle label="Flip side" checked={view.section.flip} onChange={(flip) => setSection({ flip })} />
            <div className="flex flex-wrap gap-1.5">
              {(['front', 'right', 'top', 'back'] as const).map((p) => <Button key={p} size="sm" variant="soft" onClick={() => presetCamera(p)}>{p}</Button>)}
            </div>
            <p className="text-[11.5px] ink-3">Cut faces are shown in orange (case) and grey (phone). Combine with the transparent phone to inspect the cavity, retaining lip and camera clearance.</p>
          </>
        )}
      </Section>
      <Section title="Measure" aside={<Ruler size={14} className="ink-3" />}>
        <Toggle label="Point-to-point measurement" hint="Click two points on the model. Results are in millimetres." checked={view.measure} onChange={(measure) => setView({ measure })} />
        {measurements.length > 0 && (
          <ul className="space-y-1">
            {measurements.map((m, i) => (
              <li key={m.id} className="field flex items-center justify-between rounded-xl px-3 py-1.5 text-[12.5px]">
                <span className="ink-3">#{i + 1}</span>
                <span className="font-semibold tabular-nums">{dist(m).toFixed(2)} mm</span>
                <span className="text-[10.5px] tabular-nums ink-3">Δ {Math.abs(m.a[0] - m.b[0]).toFixed(1)} / {Math.abs(m.a[1] - m.b[1]).toFixed(1)} / {Math.abs(m.a[2] - m.b[2]).toFixed(1)}</span>
                <button aria-label="Delete measurement" onClick={() => removeMeasurement(m.id)} className="ink-3 hover:text-[var(--ink)]"><Trash2 size={13} /></button>
              </li>
            ))}
            <Button size="sm" variant="ghost" onClick={clearMeasurements}>Clear all</Button>
          </ul>
        )}
        {g && (
          <div className="field grid grid-cols-2 gap-x-3 gap-y-1 rounded-2xl p-3 text-[12px]">
            <span className="ink-3">Overall size</span><span className="text-right tabular-nums">{g.stats.bbox.max.map((v, i) => (v - g.stats.bbox.min[i]).toFixed(1)).join(' × ')} mm</span>
            <span className="ink-3">Volume</span><span className="text-right tabular-nums">{(g.stats.volume / 1000).toFixed(2)} cm³</span>
            <span className="ink-3">Clearance (min per side)</span><span className="text-right tabular-nums">{g.construction.clearance.toFixed(2)} mm</span>
          </div>
        )}
      </Section>
      <Section title="Heatmap" aside={<Badge>approximate</Badge>}>
        <Segmented value={view.heatmap} onChange={(heatmap) => setView({ heatmap })} options={[{ value: 'none', label: 'Off' }, { value: 'overhang', label: 'Overhang' }, { value: 'clearance', label: 'Phone gap' }]} />
        {view.heatmap !== 'none' && (
          <div className="space-y-1.5 text-[11.5px]">
            <div className="flex items-center gap-3">
              <Legend c="#e5484d" t={view.heatmap === 'overhang' ? 'steep overhang' : 'interference'} />
              <Legend c="#e8a317" t={view.heatmap === 'overhang' ? 'overhang > 50°' : '< 0.15 mm'} />
              {view.heatmap === 'clearance' && <Legend c="#2fb36b" t="0.15–0.8 mm" />}
            </div>
            <p className="ink-3">{view.heatmap === 'overhang' ? 'Faces pointing down more than 50° from vertical when printed back-down. Bed contact is excluded.' : 'Distance from each case surface to the phone body model (rounded box from the profile). Camera bump and buttons are not included.'} These are geometric indicators, not a structural simulation (no finite element analysis).</p>
          </div>
        )}
      </Section>
      <Section title="View">
        <Select label="Lighting" value={view.lighting} onChange={(lighting) => setView({ lighting })} options={LIGHTING_OPTIONS} />
        <Slider label="Exposure" value={view.exposure} min={0.4} max={2} step={0.05} unit="×" reset={1} onChange={(exposure) => setView({ exposure })} />
        <Toggle label="Transparent phone" checked={view.ghostPhone} onChange={(ghostPhone) => setView({ ghostPhone, showPhone: true })} />
        <Toggle label="Orthographic camera" checked={view.ortho} onChange={(ortho) => setView({ ortho })} />
        <Toggle label="Reference grid (5 / 50 mm)" checked={view.grid} onChange={(grid) => setView({ grid })} />
      </Section>
    </fieldset>
  );
}

function Legend({ c, t }: { c: string; t: string }) {
  return <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />{t}</span>;
}

// ---------------------------------------------------------------- Calibration
const LEVELS = { installation: ['easy', 'firm', 'too-tight', 'not-tested'], removal: ['easy', 'firm', 'too-tight', 'not-tested'], retention: ['secure', 'loose', 'not-tested'], alignment: ['aligned', 'offset', 'not-tested'] } as const;

export function CalibrationPanel() {
  const design = useEditor((s) => s.design);
  const calibration = useEditor((s) => s.calibration);
  const setCalibration = useEditor((s) => s.setCalibration);
  const update = useEditor((s) => s.update);
  const [kind, setKind] = useState<CalibrationKind>(calibration?.kind ?? 'corner');
  const [start, setStart] = useState(-0.1);
  const [step, setStep] = useState(0.1);
  const [count, setCount] = useState(4);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [records, setRecords] = useState<CalibrationRecord[]>([]);
  useEffect(() => setRecords(listRecords()), []);
  const offsets = useMemo(() => Array.from({ length: count }, (_, i) => Math.round((start + i * step) * 1000) / 1000), [start, step, count]);
  const printer = findPrinter(design.printerId);
  const material = findMaterial(design.materialId);
  const phone = phoneOf(design);

  // regenerate the preview whenever the request or the design changes while the panel is open
  useEffect(() => {
    let live = true;
    setCalibration({ kind, offsets, result: useEditor.getState().calibration?.result ?? null, status: 'working' });
    const t = setTimeout(() => {
      generateCalibrationGeometry(design, { kind, offsets })
        .then((result) => { if (live && result) setCalibration({ kind, offsets, result, status: 'idle' }); })
        .catch((e: Error) => live && setCalibration({ kind, offsets, result: null, status: 'error', error: e.message }));
    }, 150);
    return () => { live = false; clearTimeout(t); };
  }, [design, kind, offsets, setCalibration]);
  useEffect(() => () => setCalibration(null), [setCalibration]);

  const exportFile = async (fmt: 'stl' | '3mf') => {
    setError(null);
    const permit = await requestExportAccess(fmt === 'stl' ? 'calibration-stl' : 'calibration-3mf');
    if (!permit) return;
    setBusy(fmt);
    try {
      const meshes = await exportCalibrationGeometry(design, { kind, offsets });
      const name = `${fileBase(design)}-calibration-${kind}`;
      if (fmt === 'stl') saveBlob(toBinarySTL(meshes.combined, name), `${name}.stl`, 'model/stl', 'export.calibration');
      else saveBlob(to3MF(meshes, { title: `${design.name} calibration (${CALIBRATION_INFO[kind].label})` }), `${name}.3mf`, 'model/3mf', 'export.calibration');
      void permit.complete();
    } catch (e) { void permit.cancel(); setError((e as Error).message); } finally { setBusy(null); }
  };

  // result form
  const [best, setBest] = useState<number | null>(null);
  const [obs, setObs] = useState({ installation: 'not-tested', removal: 'not-tested', retention: 'not-tested', alignment: 'not-tested' } as Record<keyof typeof LEVELS, string>);
  const [cracking, setCracking] = useState(false);
  const [notes, setNotes] = useState('');
  const record = () => {
    const r = saveRecord({ kind, phoneId: design.phoneId, materialId: design.materialId, printerId: design.printerId, nozzle: printer?.nozzle ?? null, offsets, best, cracking, notes,
      installation: obs.installation as CalibrationRecord['installation'], removal: obs.removal as CalibrationRecord['removal'], retention: obs.retention as CalibrationRecord['retention'], alignment: obs.alignment as CalibrationRecord['alignment'] });
    setRecords([r, ...records]);
  };
  const apply = (r: CalibrationRecord) => {
    if (r.best === null) return;
    const off = r.offsets[r.best];
    update((d) => ({ ...d, fit: { ...(d.fit ?? DEFAULT_FIT), clearanceX: d.fit.clearanceX + off, clearanceY: d.fit.clearanceY + off, clearanceZ: d.fit.clearanceZ + off } }));
  };
  const relevant = records.filter((r) => r.phoneId === design.phoneId && r.materialId === design.materialId);
  const pieces = calibration?.result?.pieces ?? [];

  return (
    <div className="space-y-6">
      <Note>Small pieces cut from your own case, each with a slightly different clearance. Print them, try them on the phone, and use the best one for the whole case. This saves filament and failed prints.</Note>
      <Section title="Test piece">
        <Select label="What to test" value={kind} onChange={setKind} options={CALIBRATION_KINDS.map((k) => ({ value: k, label: CALIBRATION_INFO[k].label }))} />
        <p className="text-[11.5px] ink-3">{CALIBRATION_INFO[kind].tests}</p>
        <Slider label="Smallest extra clearance (per side)" value={start} min={-0.3} max={0.4} step={0.05} onChange={setStart} />
        <Slider label="Difference between pieces" value={step} min={0.05} max={0.3} step={0.05} onChange={setStep} />
        <Slider label="Number of pieces" value={count} min={2} max={6} step={1} unit="" onChange={setCount} />
        <div className="flex flex-wrap gap-1 text-[11px]">
          {offsets.map((o, i) => <span key={i} className="field rounded-full px-2 py-0.5 tabular-nums">#{i + 1} {o >= 0 ? '+' : ''}{o.toFixed(2)}</span>)}
        </div>
        <p className="text-[11px] ink-3">The dots on the back of a piece are its number. 0.00 is the clearance your case has now.</p>
      </Section>
      <Section title="Preview and export">
        {calibration?.status === 'working' && <p className="flex items-center gap-2 text-[12px] ink-2"><Loader2 size={13} className="animate-spin" />Building the test pieces</p>}
        {calibration?.status === 'error' && <Note tone="warn">{calibration.error}</Note>}
        {pieces.length > 0 && (
          <ul className="space-y-1 text-[12px]">
            {pieces.map((p) => (
              <li key={p.id} className="field flex justify-between rounded-xl px-3 py-1.5">
                <span>{p.label.split(' (')[0].replace(CALIBRATION_INFO[kind].label + ' ', '')} <span className="ink-3">({p.offset >= 0 ? '+' : ''}{p.offset.toFixed(2)})</span></span>
                <span className="tabular-nums ink-3">{p.bbox.map((v) => v.toFixed(0)).join('×')} mm · {(p.volume / 1000 * 1.24).toFixed(1)} g{p.bodies !== 1 ? ` · ${p.bodies} bodies` : ''}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2">
          <Button size="sm" variant="primary" disabled={!!busy} onClick={() => exportFile('3mf')}>{busy === '3mf' ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}3MF (one object each)</Button>
          <Button size="sm" disabled={!!busy} onClick={() => exportFile('stl')}>{busy === 'stl' ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}STL</Button>
        </div>
        {error && <Note tone="warn">{error}</Note>}
        <p className="flex items-center gap-1.5 text-[11px] ink-3"><Eye size={12} />The 3D view shows the test pieces while this panel is open.</p>
      </Section>
      <Section title="Record test result">
        <Select label="Best-fitting piece" value={best === null ? '' : String(best)} onChange={(v) => setBest(v === '' ? null : Number(v))}
          options={[{ value: '', label: 'None fitted / not decided' }, ...offsets.map((o, i) => ({ value: String(i), label: `#${i + 1} (${o >= 0 ? '+' : ''}${o.toFixed(2)} mm)` }))]} />
        {(Object.keys(LEVELS) as (keyof typeof LEVELS)[]).map((k) => (
          <Select key={k} label={k[0].toUpperCase() + k.slice(1)} value={obs[k]} onChange={(v) => setObs({ ...obs, [k]: v })} options={LEVELS[k].map((v) => ({ value: v, label: v.replace('-', ' ') }))} />
        ))}
        <Toggle label="Cracking or deformation observed" checked={cracking} onChange={setCracking} />
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Observations (printer settings, orientation, ...)" aria-label="Calibration notes"
          className="field w-full resize-y rounded-xl px-3 py-2 text-[12.5px] outline-none" />
        <Button size="sm" variant="primary" onClick={record}><CheckCircle2 size={14} />Save record</Button>
        <p className="text-[11px] ink-3">Saved for {phone.brand} {phone.model} · {material.name}{printer ? ` · ${printer.model} ${printer.nozzle} mm` : ''}. A record documents this configuration only; it does not verify the phone profile.</p>
      </Section>
      {relevant.length > 0 && (
        <Section title="Records for this phone and material">
          <ul className="space-y-1.5">
            {relevant.map((r) => (
              <li key={r.id} className="field rounded-xl p-2.5 text-[12px]">
                <div className="flex items-center justify-between">
                  <span className="font-medium">{CALIBRATION_INFO[r.kind as CalibrationKind].label}</span>
                  <span className="text-[10.5px] ink-3">{new Date(r.createdAt).toLocaleDateString()}</span>
                </div>
                <p className="mt-0.5 ink-2">Best: {r.best === null ? 'none' : `${r.offsets[r.best] >= 0 ? '+' : ''}${r.offsets[r.best].toFixed(2)} mm`} · install {r.installation} · removal {r.removal} · retention {r.retention}{r.cracking ? ' · cracking' : ''}</p>
                {r.notes && <p className="mt-0.5 ink-3">{r.notes}</p>}
                <div className="mt-1.5 flex gap-2">
                  {r.best !== null && !r.cracking && <button className="text-[11.5px] font-medium text-[var(--color-accent)]" onClick={() => apply(r)}>Use this clearance for my case</button>}
                  <button className="text-[11.5px] ink-3" onClick={() => { deleteRecord(r.id); setRecords(listRecords()); }}>Delete</button>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Accessories
export function AccessoriesPanel() {
  const accessories = useEditor((s) => s.design.accessories ?? []);
  const update = useEditor((s) => s.update);
  const warnings = useEditor((s) => s.geometry?.warnings ?? []);
  const setAcc = (id: string, v: Partial<Accessory>, key?: string) =>
    update((d) => ({ ...d, accessories: (d.accessories ?? []).map((a) => (a.id === id ? ({ ...a, ...v } as Accessory) : a)) }), key ? `acc:${id}:${key}` : undefined);
  const add = (a: Accessory) => update((d) => ({ ...d, accessories: [...(d.accessories ?? []), a] }));
  const remove = (id: string) => update((d) => ({ ...d, accessories: (d.accessories ?? []).filter((a) => a.id !== id) }));
  const uid = () => Math.random().toString(36).slice(2, 8);
  const has = (k: Accessory['kind']) => accessories.some((a) => a.kind === k);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-2">
        <Button size="sm" disabled={has('lanyard-tab')} onClick={() => add({ id: uid(), kind: 'lanyard-tab', visible: true, anchor: 'left', hole: 3.5, length: 9, thickness: 2.4 })}><Plus size={14} />Lanyard tab</Button>
        <Button size="sm" disabled={has('strap-slots')} onClick={() => add({ id: uid(), kind: 'strap-slots', visible: true, v: -45, strapWidth: 20, slotWidth: 3, bridge: 12 })}><Plus size={14} />Wrist-strap slots</Button>
      </div>
      {!accessories.length && <p className="text-[12.5px] ink-3">No accessories. They become part of the printed case geometry.</p>}
      {accessories.map((a) => (
        <Section key={a.id} title={a.kind === 'lanyard-tab' ? 'Lanyard tab' : 'Wrist-strap slots'} aside={<button aria-label="Remove accessory" onClick={() => remove(a.id)} className="ink-3 hover:text-[var(--ink)]"><Trash2 size={14} /></button>}>
          <Toggle label="Enabled" checked={a.visible} onChange={(visible) => setAcc(a.id, { visible })} />
          {a.kind === 'lanyard-tab' ? (
            <>
              <Segmented label="Corner (seen from the back)" value={a.anchor} onChange={(anchor) => setAcc(a.id, { anchor })} options={[{ value: 'left', label: 'Bottom left' }, { value: 'right', label: 'Bottom right' }]} />
              <Slider label="Hole diameter" value={a.hole} min={2} max={6} step={0.1} reset={3.5} onChange={(hole) => setAcc(a.id, { hole }, 'hole')} />
              <Slider label="Tab length" value={a.length} min={6} max={14} step={0.5} reset={9} onChange={(length) => setAcc(a.id, { length }, 'len')} />
              <Slider label="Tab thickness" value={a.thickness} min={1.6} max={4} step={0.1} reset={2.4} onChange={(thickness) => setAcc(a.id, { thickness }, 'th')} />
              <p className="text-[11.5px] ink-3">A flat loop on the bed plane, so it prints without supports. Load strength is not tested: do not rely on it to hold the phone's weight in a fall.</p>
            </>
          ) : (
            <>
              <Slider label="Vertical position" value={a.v} min={-75} max={40} step={0.5} onChange={(v) => setAcc(a.id, { v }, 'v')} />
              <Slider label="Strap width" value={a.strapWidth} min={8} max={30} step={0.5} reset={20} onChange={(strapWidth) => setAcc(a.id, { strapWidth }, 'sw')} />
              <Slider label="Slot width" value={a.slotWidth} min={2} max={5} step={0.1} reset={3} onChange={(slotWidth) => setAcc(a.id, { slotWidth }, 'slot')} />
              <Slider label="Bridge" value={a.bridge} min={6} max={30} step={0.5} reset={12} onChange={(bridge) => setAcc(a.id, { bridge }, 'bridge')} />
              <p className="text-[11.5px] ink-3">Two slots through the back; the strap wraps around the bridge between them, inside the case. Keep them clear of the camera and magnet area.</p>
            </>
          )}
        </Section>
      ))}
      {warnings.filter((w) => w.includes('Strap slots')).map((w, i) => <Note key={i} tone="warn">{w}</Note>)}
      <Note>Not yet available: kickstands, card holders, finger grips, sliding camera covers, decorative inserts and 3D model import.</Note>
    </div>
  );
}

// ---------------------------------------------------------------- Print preparation
/** Orientation and generic slicer starting points. Derived from profiles, never from a sliced toolpath. */
export function PrintPrepSection() {
  const g = useEditor((s) => s.geometry);
  const design = useEditor((s) => s.design);
  const material = findMaterial(design.materialId);
  const printer = findPrinter(design.printerId);
  if (!g) return null;
  const nozzle = printer?.nozzle ?? 0.4;
  const flexible = material.flexibility === 'flexible';
  const layer = printer ? printer.layerHeight.default : 0.2;
  const ew = +(nozzle * 1.125).toFixed(2);
  const walls = Math.max(2, Math.ceil(design.params.wall / ew));
  const size = g.stats.bbox.max.map((v, i) => v - g.stats.bbox.min[i]);
  const fits = printer ? [[size[0], size[1]], [size[1], size[0]]].some(([a, b]) => a <= printer.buildVolume[0] && b <= printer.buildVolume[1]) && size[2] <= printer.buildVolume[2] : null;
  const embossed = design.layers.some((l) => l.visible && l.mode === 'emboss') || (design.params.pattern !== 'none' && design.params.patternMode === 'emboss');
  return (
    <Section title="Print preparation" aside={<Badge>generic suggestions</Badge>}>
      <div className="field grid grid-cols-2 gap-x-3 gap-y-1 rounded-2xl p-3 text-[12px]">
        <span className="ink-3">Orientation</span><span className="text-right">Back on the plate (recommended)</span>
        <span className="ink-3">Footprint</span><span className="text-right tabular-nums">{size[0].toFixed(1)} × {size[1].toFixed(1)} × {size[2].toFixed(1)} mm</span>
        <span className="ink-3">Build volume</span><span className="text-right">{fits === null ? 'no printer selected' : fits ? `fits ${printer!.model}` : `exceeds ${printer!.model}`}</span>
        <span className="ink-3">Supports</span><span className="text-right">{embossed ? 'raised back features: supports or a raft may be needed' : 'usually none (lip and port roofs bridge)'}</span>
        <span className="ink-3">Layer height</span><span className="text-right">{layer} mm</span>
        <span className="ink-3">Line width</span><span className="text-right">{ew} mm ({nozzle} mm nozzle)</span>
        <span className="ink-3">Walls</span><span className="text-right">{walls} (sidewall {design.params.wall.toFixed(1)} mm)</span>
        <span className="ink-3">Infill</span><span className="text-right">{flexible ? '100 % (or 4+ walls)' : '40–100 % gyroid'}</span>
        <span className="ink-3">Nozzle / bed</span><span className="text-right">{material.nozzleTemp.join('–')} / {material.bedTemp.join('–')} °C</span>
        <span className="ink-3">Notes</span><span className="text-right">{[flexible && 'slow (≈20–30 mm/s), minimal retraction', material.requiresEnclosure && 'enclosure', material.prefersDirectDrive && 'direct drive'].filter(Boolean).join(' · ') || '—'}</span>
      </div>
      <p className="text-[11px] ink-3">Starting points from the generic {material.name} profile{printer ? ` and the ${printer.model} specification` : ''}, not verified settings for your machine. Use your slicer's validated profile for {material.name}; print time and exact filament use come from the slicer.</p>
    </Section>
  );
}

// ---------------------------------------------------------------- Cost
const COST_KEY = 'casestudio.cost';
function readCost(): CostAssumptions {
  try { return { ...DEFAULT_COST, ...JSON.parse(localStorage.getItem(COST_KEY) ?? '{}') }; } catch { return DEFAULT_COST; }
}

export function CostSection() {
  const g = useEditor((s) => s.geometry);
  const materialId = useEditor((s) => s.design.materialId);
  const material = findMaterial(materialId);
  const [a, setA] = useState<CostAssumptions>(DEFAULT_COST);
  useEffect(() => setA(readCost()), []);
  const set = (v: Partial<CostAssumptions>) => { const next = { ...a, ...v }; setA(next); try { localStorage.setItem(COST_KEY, JSON.stringify(next)); } catch { /* ignore */ } };
  if (!g) return null;
  const c = estimateCost(g.stats.volume, material.family, a, g.assembly ? g.stats.massGrams : undefined);
  const money = (v: number | null) => (v === null ? '—' : `${v.toFixed(2)} ${a.currency}`);
  const num = (label: string, value: number | null, key: keyof CostAssumptions, stepv = 0.01, placeholder = '') => (
    <label className="flex items-center justify-between gap-2 text-[12px] ink-2">{label}
      <input type="number" step={stepv} min={0} value={value ?? ''} placeholder={placeholder} aria-label={label}
        onChange={(e) => set({ [key]: e.target.value === '' ? null : Number(e.target.value) } as Partial<CostAssumptions>)}
        className="num h-7 w-24 text-[12px] text-[var(--ink)]" />
    </label>
  );
  return (
    <Section title="Material and cost">
      <div className="field grid grid-cols-2 gap-x-3 gap-y-1 rounded-2xl p-3 text-[12px]">
        <span className="ink-3">Filament</span><span className="text-right tabular-nums">{c.grams.toFixed(1)} g · {c.filamentMeters.toFixed(2)} m</span>
        <span className="ink-3">Material</span><span className="text-right tabular-nums">{money(c.material)}</span>
        <span className="ink-3">Electricity</span><span className="text-right tabular-nums">{money(c.electricity)}</span>
        <span className="ink-3">Depreciation + maintenance</span><span className="text-right tabular-nums">{c.depreciation === null ? '—' : money((c.depreciation ?? 0) + (c.maintenance ?? 0))}</span>
        <span className="ink-3">Labour</span><span className="text-right tabular-nums">{money(c.labor)}</span>
        <span className="ink-3">Failed-print allowance</span><span className="text-right tabular-nums">{money(c.failure)}</span>
        <span className="font-medium">Total</span><span className="text-right font-semibold tabular-nums">{money(c.total)}</span>
      </div>
      <p className="text-[11px] ink-3">{c.massSource === 'solid-model' ? 'Solid-model estimate (100 % infill): an upper bound. Enter the slicer’s filament weight for a real figure.' : 'Using the slicer-reported filament weight.'}{c.timeUnknown ? ' Print time unknown: enter the slicer’s estimate to include electricity and machine costs.' : ''}</p>
      <details className="field rounded-xl px-3 py-2">
        <summary className="cursor-pointer text-[12.5px]">Assumptions</summary>
        <div className="mt-2 space-y-1.5">
          <label className="flex items-center justify-between gap-2 text-[12px] ink-2">Currency
            <input value={a.currency} maxLength={4} onChange={(e) => set({ currency: e.target.value.toUpperCase() })} aria-label="Currency" className="num h-7 w-24 text-[12px] text-[var(--ink)]" />
          </label>
          {num('Filament price per kg', a.pricePerKg, 'pricePerKg', 0.5)}
          {num('Slicer filament weight (g)', a.slicerGrams, 'slicerGrams', 0.1, 'not entered')}
          {num('Slicer print time (h)', a.printHours, 'printHours', 0.1, 'not entered')}
          {num('Average power (W)', a.powerWatts, 'powerWatts', 5)}
          {num('Electricity per kWh', a.pricePerKWh, 'pricePerKWh', 0.01)}
          {num('Depreciation per hour', a.depreciationPerHour, 'depreciationPerHour', 0.01)}
          {num('Maintenance per hour', a.maintenancePerHour, 'maintenancePerHour', 0.01)}
          {num('Labour hours', a.laborHours, 'laborHours', 0.1)}
          {num('Labour rate per hour', a.laborRate, 'laborRate', 0.5)}
          {num('Failed-print allowance (%)', a.failurePercent, 'failurePercent', 1)}
          <label className="flex items-center justify-between gap-2 text-[12px] ink-2">Filament diameter
            <select value={a.filamentDiameter} onChange={(e) => set({ filamentDiameter: Number(e.target.value) })} aria-label="Filament diameter" className="num h-7 w-24 text-[12px] text-[var(--ink)]">
              <option value={1.75}>1.75 mm</option><option value={2.85}>2.85 mm</option>
            </select>
          </label>
        </div>
      </details>
    </Section>
  );
}

export { VerificationBadge, cx };
