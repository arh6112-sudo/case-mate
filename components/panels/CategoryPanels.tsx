'use client';
import { useMemo, useRef, useState } from 'react';
import {
  Smartphone, Shapes, FlaskConical, Wrench, Palette, Type, ImageIcon, Layers, ShieldCheck, Download,
  Search, Plus, Upload, Eye, EyeOff, Lock, Unlock, ChevronUp, ChevronDown, Copy, Trash2, Loader2, FileUp, CheckCircle2,
} from 'lucide-react';
import { useEditor, type Category } from '@/store/editor';
import { getMaterials, getPhones, getPrinters, findPrinter, writeCustom } from '@/data/registry';
import { caseStyles } from '@/data/case-styles';
import { createTextLayer } from '@/data/defaults';
import { exportDesign, saveBlob, slug, type ExportFormat } from '@/services/download';
import { exportGLB, renderPNG } from '@/engine/rendering/bridge';
import { parseProject } from '@/engine/export/project';
import type { CaseStyleId } from '@/types/design';
import type { Check, CheckStatus } from '@/types/engine';
import type { PrinterProfile } from '@/types/profiles';
import { Badge, Button, Card, ColorField, FILAMENT_SWATCHES, IconButton, Section, Segmented, Select, Slider, StatusDot, Toggle, cx } from '@/components/glass-ui';
import { AccentTarget, ConstructionControls, ConstructionSummary, Note, ParamSegmented, ParamSelect, ParamSlider, SurfaceControls } from './controls';
import { ACCEPTED, importImage } from './imageImport';

export const CATEGORIES: { id: Category; label: string; icon: typeof Smartphone }[] = [
  { id: 'phone', label: 'Phone', icon: Smartphone },
  { id: 'style', label: 'Style', icon: Shapes },
  { id: 'material', label: 'Material', icon: FlaskConical },
  { id: 'construction', label: 'Construction', icon: Wrench },
  { id: 'appearance', label: 'Colours', icon: Palette },
  { id: 'text', label: 'Text', icon: Type },
  { id: 'images', label: 'Images', icon: ImageIcon },
  { id: 'layers', label: 'Layers', icon: Layers },
  { id: 'check', label: 'Checks', icon: ShieldCheck },
  { id: 'export', label: 'Export', icon: Download },
];

// ---------------------------------------------------------------- Phone
function PhonePanel() {
  const phoneId = useEditor((s) => s.design.phoneId);
  const update = useEditor((s) => s.update);
  const phones = useMemo(() => getPhones(), []);
  const brands = useMemo(() => [...new Set(phones.map((p) => p.brand))], [phones]);
  const current = phones.find((p) => p.id === phoneId);
  const [brand, setBrand] = useState(current?.brand ?? brands[0]);
  const [q, setQ] = useState('');
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = phones
    .filter((p) => (words.length ? words.every((w) => `${p.brand} ${p.model} ${p.year}`.toLowerCase().includes(w)) : p.brand === brand))
    .sort((a, b) => b.year - a.year);
  const count = (b: string) => phones.filter((p) => p.brand === b).length;
  return (
    <div className="space-y-4">
      <div className="field flex items-center gap-2 rounded-xl px-3">
        <Search size={14} className="ink-3" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search models" aria-label="Search phone models" className="h-9 flex-1 bg-transparent text-[13px] outline-none" />
      </div>
      {!q && (
        <div className="flex flex-wrap gap-1.5">
          {brands.map((b) => (
            <button key={b} onClick={() => setBrand(b)} className={cx('rounded-full px-3 py-1 text-[12.5px] font-medium transition-colors', b === brand ? 'bg-[var(--ink)] text-[var(--bg-1)]' : 'field ink-2')}>
              {b} <span className="opacity-50">{count(b)}</span>
            </button>
          ))}
        </div>
      )}
      <div className="space-y-1.5">
        {list.map((p) => (
          <Card key={p.id} selected={p.id === phoneId} onClick={() => update((d) => ({ ...d, phoneId: p.id }))}>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-[13.5px] font-medium">{p.brand} {p.model}</div>
                <div className="text-[11.5px] tabular-nums ink-3">{p.body.width} × {p.body.height} × {p.body.thickness} mm · {p.year}</div>
              </div>
              {p.verification === 'verified' ? <Badge tone="ok">Verified</Badge> : <Badge tone="warn">Demo</Badge>}
            </div>
          </Card>
        ))}
        {!list.length && <p className="text-[12.5px] ink-3">No models match.</p>}
      </div>
      {current && <Note tone={current.verification === 'verified' ? 'info' : 'warn'}>{current.verification === 'verified' ? 'Verified dimensional profile. ' : 'Demonstration profile: dimensions are from public specifications and have not been physically fit-tested. '}{current.sourceNote}</Note>}
    </div>
  );
}

// ---------------------------------------------------------------- Style
/** Case-back pictograms: every detail is clipped to the case outline so nothing spills out of the icon. */
function StyleIcon({ id }: { id: CaseStyleId }) {
  const clip = `style-clip-${id}`;
  const body = { x: 8.5, y: 3, width: 15, height: 26, rx: 4.5 };
  const hex = (cx: number, cy: number, r = 1.9) =>
    `M${cx - r} ${cy}l${r / 2} ${-r * 0.866}h${r}l${r / 2} ${r * 0.866}l${-r / 2} ${r * 0.866}h${-r}z`;
  const detail: Record<CaseStyleId, React.ReactNode> = {
    slim: null,
    rugged: (
      <g fill="currentColor" opacity="0.85">
        <rect x="7" y="1.5" width="6" height="6" /><rect x="19" y="1.5" width="6" height="6" />
        <rect x="7" y="24.5" width="6" height="6" /><rect x="19" y="24.5" width="6" height="6" />
      </g>
    ),
    bumper: <rect x="11.5" y="14" width="9" height="12" rx="2" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.1" />,
    lattice: (
      <path fill="none" stroke="currentColor" strokeWidth="0.9"
        d={[[11.5, 16], [16, 16], [20.5, 16], [13.75, 19.3], [18.25, 19.3], [11.5, 22.6], [16, 22.6], [20.5, 22.6], [13.75, 25.9], [18.25, 25.9]].map(([x, y]) => hex(x, y)).join('')} />
    ),
    magnetic: <g fill="none" stroke="currentColor"><circle cx="16" cy="19" r="5" strokeWidth="1.2" /><circle cx="16" cy="19" r="3" strokeWidth="0.9" strokeDasharray="1.2 1.2" /></g>,
    designer: <path fill="none" stroke="currentColor" strokeWidth="0.9" d="M4 14l16 16M4 20l16 16M8 12l18 18M14 12l14 14M28 14L12 30M28 20L16 32M24 12L6 30M18 12L2 28" />,
  };
  return (
    <svg viewBox="0 0 32 32" className="h-9 w-9 ink-2" aria-hidden>
      <defs><clipPath id={clip}><rect {...body} /></clipPath></defs>
      <g clipPath={`url(#${clip})`}>
        {detail[id]}
      </g>
      <rect {...body} fill="none" stroke="currentColor" strokeWidth={id === 'rugged' ? 1.8 : 1.4} />
      <rect x="11" y="5.5" width="6.5" height="6.5" rx="2" fill="none" stroke="currentColor" strokeWidth="1.1" />
    </svg>
  );
}

function StylePanel() {
  const style = useEditor((s) => s.design.style);
  const setStyle = useEditor((s) => s.setStyle);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-2">
        {caseStyles.map((s) => (
          <Card key={s.id} selected={s.id === style} onClick={() => setStyle(s.id)} className="flex flex-col items-start gap-1">
            <StyleIcon id={s.id} />
            <span className="text-[13.5px] font-medium">{s.name}</span>
            <span className="text-[11px] ink-3">{s.tagline}</span>
          </Card>
        ))}
      </div>
      <Section title="Shell">
        <ParamSlider k="wall" label="Wall thickness" min={0.6} max={4} />
        <ParamSlider k="back" label="Back thickness" min={0.8} max={4} />
        <ParamSlider k="cornerReinforcement" label="Corner reinforcement" min={0} max={3} />
        <ParamSegmented k="edgeShape" label="Edge shape" options={[{ value: 'rounded', label: 'Rounded' }, { value: 'chamfer', label: 'Chamfer' }, { value: 'flat', label: 'Flat' }]} />
        <ParamSegmented k="grip" label="Side grip" options={[{ value: 'none', label: 'Smooth' }, { value: 'ribs', label: 'Ribs' }]} />
      </Section>
      <Section title="Protection">
        <ParamSlider k="screenLip" label="Screen lip height" min={0} max={2.5} step={0.05} />
        <ParamSlider k="cameraProtection" label="Camera lip height" min={0} max={2} step={0.05} />
        <ParamSlider k="cameraClearance" label="Camera clearance" min={0.2} max={3} step={0.05} />
        <ParamSlider k="cameraRingWidth" label="Camera ring width" min={0.8} max={4} />
      </Section>
      {style === 'bumper' && <Section title="Bumper"><ParamSlider k="bumperRim" label="Back rim width" min={4} max={20} step={0.5} /></Section>}
      {style === 'magnetic' && (
        <Section title="Magnet insert">
          <ParamSlider k="magnetRecessDepth" label="Recess depth" min={0} max={1.5} step={0.05} />
          <Note>The recess is sized for a common self-adhesive magnet ring. Check the ring you will use before printing.</Note>
        </Section>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Material & printer
function MaterialPanel() {
  const design = useEditor((s) => s.design);
  const update = useEditor((s) => s.update);
  const materials = useMemo(() => getMaterials(), []);
  const [printers, setPrinters] = useState(() => getPrinters());
  const printer = findPrinter(design.printerId);
  const [custom, setCustom] = useState(false);
  const flex = { flexible: 'ok', 'semi-rigid': 'warn', rigid: 'accent' } as const;

  return (
    <div className="space-y-6">
      <Section title="Printing material">
        <div className="space-y-1.5">
          {materials.map((m) => {
            const unsupported = printer && !printer.materials.includes(m.family);
            return (
              <Card key={m.id} selected={m.id === design.materialId} onClick={() => update((d) => ({ ...d, materialId: m.id }))}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13.5px] font-medium">{m.name}</span>
                  <Badge tone={flex[m.flexibility]}>{m.flexibility}</Badge>
                </div>
                <p className="mt-1 line-clamp-2 text-[11.5px] ink-3">{m.description}</p>
                {unsupported && <p className="mt-1 text-[11px] text-[var(--color-warn)]">Not listed as supported by {printer.model}.</p>}
              </Card>
            );
          })}
        </div>
      </Section>
      <Section title="Construction from material"><ConstructionSummary /></Section>
      <Section title="3D printer (optional)">
        <Select label="Printer" value={design.printerId ?? ''} onChange={(v) => update((d) => ({ ...d, printerId: v || null }))}
          options={[{ value: '', label: 'No printer / not sure' }, ...printers.map((p) => ({ value: p.id, label: `${p.brand} ${p.model}` }))]} />
        {printer ? (
          <div className="field grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-2xl p-3 text-[12px]">
            <span className="ink-3">Build volume</span><span className="text-right tabular-nums">{printer.buildVolume.join(' × ')} mm</span>
            <span className="ink-3">Nozzle</span><span className="text-right">{printer.nozzle} mm · {printer.extruder}</span>
            <span className="ink-3">Layer height</span><span className="text-right">{printer.layerHeight.default} mm</span>
            <span className="ink-3">Enclosure</span><span className="text-right">{printer.enclosed ? 'Yes' : 'No'}</span>
            <span className="ink-3">Multicolour</span><span className="text-right">{printer.multicolor.supported ? `${printer.multicolor.maxColors} colours${printer.multicolor.system ? ` · ${printer.multicolor.system}` : ''}` : 'No'}</span>
            <span className="ink-3">Materials</span><span className="text-right">{printer.materials.join(', ')}</span>
            <span className="col-span-2 mt-1 ink-3">Slicers: {printer.slicers.join(', ')}</span>
          </div>
        ) : <Note>Without a printer, checks use a 0.4 mm nozzle and typical FDM limits. Material construction rules still apply.</Note>}
        <Button size="sm" variant="ghost" onClick={() => setCustom(!custom)}><Plus size={14} />Custom printer</Button>
        {custom && <CustomPrinterForm onCreated={(p) => { setPrinters(getPrinters()); update((d) => ({ ...d, printerId: p.id })); setCustom(false); }} />}
      </Section>
    </div>
  );
}

function CustomPrinterForm({ onCreated }: { onCreated: (p: PrinterProfile) => void }) {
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
      multicolor: { supported: colors > 1, maxColors: colors }, layerHeight: { min: 0.08, max: nozzle * 0.75, default: 0.2 },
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

// ---------------------------------------------------------------- Construction
function ConstructionPanel() {
  return (
    <div className="space-y-6">
      <Note tone="accent">The phone sets the dimensions, the material sets the construction, the printer sets the manufacturing limits. Rigid materials such as PLA automatically get open button sections and an interrupted lip so the phone can go in and come out.</Note>
      <Section title="Resolved construction"><ConstructionSummary /></Section>
      <ConstructionControls />
      <Note>These checks are computed from geometry and material models. Only a physical test print confirms fit, retention and safe removal.</Note>
    </div>
  );
}

// ---------------------------------------------------------------- Appearance
function AppearancePanel() {
  const a = useEditor((s) => s.design.appearance);
  const update = useEditor((s) => s.update);
  const setA = (v: Partial<typeof a>, key?: string) => update((d) => ({ ...d, appearance: { ...d.appearance, ...v } }), key);
  return (
    <div className="space-y-6">
      <Section title="Filament colours">
        <ColorField label="Primary" value={a.primary} swatches={FILAMENT_SWATCHES} onChange={(primary) => setA({ primary }, 'primary')} />
        <ColorField label="Accent" value={a.accent} swatches={FILAMENT_SWATCHES} onChange={(accent) => setA({ accent }, 'accent')} />
        <div className="space-y-2.5 pt-1">
          <AccentTarget k="camera" label="Camera ring" />
          <AccentTarget k="buttons" label="Button covers" />
          <AccentTarget k="bumpers" label="Corner bumpers" />
          <AccentTarget k="pattern" label="Back pattern" />
        </div>
        <p className="text-[11.5px] ink-3">Accent parts are exported as separate objects in 3MF for multicolour printers.</p>
      </Section>
      <Section title="Visual finish" aside={<Badge>preview only</Badge>}>
        <Segmented value={a.finish} onChange={(finish) => setA({ finish })} options={[{ value: 'matte', label: 'Matte' }, { value: 'satin', label: 'Satin' }, { value: 'glossy', label: 'Glossy' }]} />
        <Toggle label="Simulated layer lines" hint="Shader effect showing the printed look." checked={a.layerLines} onChange={(layerLines) => setA({ layerLines })} />
      </Section>
      <Section title="Physical surface" aside={<Badge tone="accent">exported</Badge>}>
        <SurfaceControls />
        <p className="text-[11.5px] ink-3">Physical textures and patterns are real geometry and appear in STL and 3MF exports.</p>
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------- Layers (shared list)
function LayerList({ filter }: { filter?: 'text' | 'image' }) {
  const layers = useEditor((s) => s.design.layers);
  const selection = useEditor((s) => s.selection);
  const select = useEditor((s) => s.select);
  const updateLayer = useEditor((s) => s.updateLayer);
  const moveLayer = useEditor((s) => s.moveLayer);
  const duplicateLayer = useEditor((s) => s.duplicateLayer);
  const removeLayer = useEditor((s) => s.removeLayer);
  const list = layers.map((l, i) => ({ l, i })).filter(({ l }) => !filter || l.type === filter).reverse();
  if (!list.length) return <p className="text-[12.5px] ink-3">No {filter === 'text' ? 'text ' : filter === 'image' ? 'image ' : ''}layers yet.</p>;
  return (
    <ul className="space-y-1">
      {list.map(({ l, i }) => {
        const sel = selection?.kind === 'layer' && selection.id === l.id;
        return (
          <li key={l.id} className={cx('field group flex items-center gap-1 rounded-xl py-1 pl-2.5 pr-1', sel && 'ring-2 ring-inset ring-[var(--color-accent)]')}>
            <button className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left" onClick={() => select({ kind: 'layer', id: l.id })}>
              {l.type === 'text' ? <Type size={14} className="shrink-0 ink-3" /> : <ImageIcon size={14} className="shrink-0 ink-3" />}
              <span className={cx('truncate text-[13px]', !l.visible && 'ink-3 line-through')}>{l.type === 'text' ? l.text || l.name : l.name}</span>
              <span className="ml-auto shrink-0 text-[10.5px] ink-3">{l.mode}</span>
            </button>
            <IconButton label={l.visible ? 'Hide' : 'Show'} className="h-7 w-7" onClick={() => updateLayer(l.id, { visible: !l.visible })}>{l.visible ? <Eye size={14} /> : <EyeOff size={14} />}</IconButton>
            <IconButton label={l.locked ? 'Unlock' : 'Lock'} className="h-7 w-7" onClick={() => updateLayer(l.id, { locked: !l.locked })}>{l.locked ? <Lock size={14} /> : <Unlock size={14} />}</IconButton>
            {!filter && <>
              <IconButton label="Move up" className="h-7 w-7" disabled={i === layers.length - 1} onClick={() => moveLayer(l.id, 1)}><ChevronUp size={14} /></IconButton>
              <IconButton label="Move down" className="h-7 w-7" disabled={i === 0} onClick={() => moveLayer(l.id, -1)}><ChevronDown size={14} /></IconButton>
            </>}
            <IconButton label="Duplicate" className="h-7 w-7" onClick={() => duplicateLayer(l.id)}><Copy size={14} /></IconButton>
            <IconButton label="Delete" className="h-7 w-7" onClick={() => removeLayer(l.id)}><Trash2 size={14} /></IconButton>
          </li>
        );
      })}
    </ul>
  );
}

function TextPanel() {
  const addLayer = useEditor((s) => s.addLayer);
  const count = useEditor((s) => s.design.layers.filter((l) => l.type === 'text').length);
  return (
    <div className="space-y-4">
      <Button variant="primary" className="w-full" onClick={() => addLayer(createTextLayer({ name: `Text ${count + 1}`, position: [0, -30 + count * -10] }))}><Plus size={15} />Add text</Button>
      <LayerList filter="text" />
      <p className="text-[11.5px] ink-3">Select a text layer, on the case or in this list, to edit its font, size, spacing, curvature and engraving depth in the properties panel.</p>
    </div>
  );
}

function ImagesPanel() {
  const addLayer = useEditor((s) => s.addLayer);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const handle = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setError(null);
    try {
      for (const f of Array.from(files)) addLayer(await importImage(f));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };
  return (
    <div className="space-y-4">
      <button
        onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); handle(e.dataTransfer.files); }}
        className={cx('flex w-full flex-col items-center gap-2 rounded-2xl border-[1.5px] border-dashed p-6 text-center transition-colors', over ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/8' : 'border-[var(--field-hover)] field')}
      >
        {busy ? <Loader2 size={22} className="animate-spin ink-3" /> : <Upload size={22} className="ink-3" />}
        <span className="text-[13px] font-medium">Drop artwork or click to upload</span>
        <span className="text-[11px] ink-3">PNG, JPG, WebP or SVG · up to 15 MB</span>
      </button>
      <input ref={input} type="file" accept={ACCEPTED.join(',')} multiple hidden onChange={(e) => handle(e.target.files)} />
      {error && <Note tone="warn">{error}</Note>}
      <LayerList filter="image" />
      <Note>A photo cannot be printed with its colours on an FDM printer. Images are converted into a silhouette, a stepped relief, or separate colour regions for multicolour printing.</Note>
    </div>
  );
}

function LayersPanel() {
  return <div className="space-y-4"><LayerList /><p className="text-[11.5px] ink-3">The top of the list is applied last. Hidden layers are not exported.</p></div>;
}

// ---------------------------------------------------------------- Checks
const GROUPS: { id: Check['group']; label: string }[] = [
  { id: 'geometry', label: 'Geometry' },
  { id: 'manufacturing', label: 'Manufacturing' },
  { id: 'mechanical', label: 'Fit and mechanics' },
  { id: 'material', label: 'Material' },
];
const BASIS: Record<Check['basis'], string> = { geometry: 'computed from mesh', model: 'estimated by model', profile: 'from profile data' };
const ORDER: Record<CheckStatus, number> = { fail: 0, review: 1, info: 2, pass: 3 };

function ChecksPanel() {
  const g = useEditor((s) => s.geometry);
  const applyPatch = useEditor((s) => s.applyPatch);
  if (!g) return <div className="flex items-center gap-2 text-[13px] ink-2"><Loader2 size={14} className="animate-spin" />Analysing geometry</div>;
  return (
    <div className="space-y-6">
      {GROUPS.map((grp) => {
        const list = g.checks.filter((c) => c.group === grp.id).sort((a, b) => ORDER[a.status] - ORDER[b.status]);
        if (!list.length) return null;
        return (
          <Section key={grp.id} title={grp.label}>
            <div className="space-y-1.5">
              {list.map((c) => (
                <details key={c.id} className="field group rounded-xl px-3 py-2" open={c.status === 'fail'}>
                  <summary className="flex cursor-pointer list-none items-center gap-2 text-[13px]">
                    <StatusDot status={c.status} />
                    <span className="flex-1">{c.label}</span>
                    <span className="text-[10.5px] capitalize ink-3">{c.status === 'info' ? 'info' : c.status === 'pass' ? 'passed' : c.status}</span>
                  </summary>
                  <p className="mt-1.5 text-[12px] leading-relaxed ink-2">{c.detail}</p>
                  <p className="mt-1 text-[10.5px] ink-3">{BASIS[c.basis]}</p>
                  {c.fixes?.length ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {c.fixes.map((f) => <button key={f.label} onClick={() => applyPatch(f.patch)} className="rounded-full bg-[var(--color-accent)] px-3 py-1 text-[11.5px] font-medium text-white">{f.label}</button>)}
                    </div>
                  ) : null}
                </details>
              ))}
            </div>
          </Section>
        );
      })}
      {g.warnings.length > 0 && <Section title="Engine notes">{g.warnings.map((w, i) => <Note key={i} tone="warn">{w}</Note>)}</Section>}
      <Note>Passing these checks means the geometry is valid and consistent with the profiles. It does not replace a physical fit test on the actual phone.</Note>
    </div>
  );
}

// ---------------------------------------------------------------- Export
export function ExportPanel({ compact }: { compact?: boolean }) {
  const design = useEditor((s) => s.design);
  const g = useEditor((s) => s.geometry);
  const load = useEditor((s) => s.load);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const fails = g?.checks.filter((c) => c.status === 'fail') ?? [];
  const printer = findPrinter(design.printerId);
  const run = async (id: string, fn: () => Promise<number | void>) => {
    setBusy(id); setError(null); setDone(null);
    try {
      const size = await fn();
      setDone(typeof size === 'number' ? `${id.toUpperCase()} downloaded (${(size / 1024).toFixed(0)} KB)` : `${id.toUpperCase()} downloaded`);
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  };
  const file = (fmt: ExportFormat) => run(fmt, () => exportDesign(design, fmt));
  const items: { id: string; title: string; desc: string; action: () => void; primary?: boolean }[] = [
    { id: '3mf', title: '3MF', desc: 'Preferred. One object per filament colour for multicolour slicing.', action: () => file('3mf'), primary: true },
    { id: 'stl', title: 'STL', desc: 'Single-material, watertight solid in millimetres.', action: () => file('stl') },
    { id: 'obj', title: 'OBJ + MTL', desc: 'Geometry with colour materials for design tools.', action: () => file('obj') },
    { id: 'glb', title: 'GLB', desc: 'Visual model with PBR materials. Not for printing.', action: () => run('glb', async () => { const b = await exportGLB(); saveBlob(b, `${slug(design.name)}.glb`, 'model/gltf-binary'); return b.byteLength; }) },
    { id: 'png', title: 'PNG render', desc: 'High-resolution product render of the current view.', action: () => run('png', async () => { const b = await renderPNG(2); saveBlob(b, `${slug(design.name)}.png`, 'image/png'); return b.size; }) },
    { id: 'project', title: 'Project file', desc: 'Re-open and keep editing every parameter later.', action: () => file('project') },
  ];
  return (
    <div className="space-y-5">
      {fails.length > 0 && <Note tone="warn">{fails.length} check{fails.length > 1 ? 's' : ''} failed: {fails.map((f) => f.label).join(', ')}. You can still export, but review them first.</Note>}
      <div className="space-y-1.5">
        {items.map((it) => (
          <button key={it.id} onClick={it.action} disabled={!!busy}
            className={cx('flex w-full items-center gap-3 rounded-2xl p-3 text-left transition-all active:scale-[0.99] disabled:opacity-50', it.primary ? 'bg-[var(--ink)] text-[var(--bg-1)]' : 'field')}>
            <div className="flex-1">
              <div className="text-[13.5px] font-semibold">{it.title}</div>
              <div className={cx('text-[11.5px]', it.primary ? 'opacity-70' : 'ink-3')}>{it.desc}</div>
            </div>
            {busy === it.id ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} className="opacity-60" />}
          </button>
        ))}
      </div>
      {done && <p className="flex items-center gap-1.5 text-[12px] text-[var(--color-ok)]"><CheckCircle2 size={14} />{done}</p>}
      {error && <Note tone="warn">{error}</Note>}
      {!compact && (
        <>
          <Section title="Slicers">
            <p className="text-[12px] leading-relaxed ink-2">Open the 3MF or STL in Bambu Studio, OrcaSlicer, PrusaSlicer or Cura. Print with the back on the build plate{printer ? `, ${printer.layerHeight.default} mm layers on your ${printer.model}` : ''}. CaseStudio does not generate G-code: slice with your printer's own validated profile.</p>
          </Section>
          <Section title="Import">
            <Button size="sm" onClick={() => fileRef.current?.click()}><FileUp size={14} />Open project file</Button>
            <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const r = parseProject(await f.text());
              if (r.ok) load(r.design); else setError(r.error);
              e.target.value = '';
            }} />
          </Section>
        </>
      )}
    </div>
  );
}

export function CategoryPanel({ category }: { category: Category }) {
  switch (category) {
    case 'phone': return <PhonePanel />;
    case 'style': return <StylePanel />;
    case 'material': return <MaterialPanel />;
    case 'construction': return <ConstructionPanel />;
    case 'appearance': return <AppearancePanel />;
    case 'text': return <TextPanel />;
    case 'images': return <ImagesPanel />;
    case 'layers': return <LayersPanel />;
    case 'check': return <ChecksPanel />;
    case 'export': return <ExportPanel />;
  }
}
