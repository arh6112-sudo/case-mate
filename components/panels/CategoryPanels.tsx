'use client';
import { useMemo, useRef, useState } from 'react';
import {
  Smartphone, Shapes, FlaskConical, Wrench, Palette, Type, ImageIcon, Layers, ShieldCheck, Download,
  Search, Plus, Upload, Eye, EyeOff, Lock, Unlock, ChevronUp, ChevronDown, Copy, Trash2, Loader2, FileUp, CheckCircle2,
  Camera, Printer, Paperclip, Crosshair, Grid2x2, Star, ScanLine, Microscope, FlaskRound, QrCode,
} from 'lucide-react';
import { useEditor, type Category } from '@/store/editor';
import { getMaterials, getPhones, findPhone, findPrinter } from '@/data/registry';
import { criticalIssues, waitForCurrentGeometry } from './exportGuard';
import { caseStyles } from '@/data/case-styles';
import { createQRLayer, createShapeLayer, createTextLayer } from '@/data/defaults';
import { SHAPES, type ShapeKind } from '@/types/design';
import { AccessoriesPanel, CalibrationPanel, CameraPanel, CostSection, PrintPrepSection, EngineeringPanel, FitPanel, PrinterPanel } from './AdvancedPanels';
import { exportDesign, saveBlob, fileBase, type ExportFormat } from '@/services/download';
import { requestExportAccess } from '@/store/paywall';
import type { ExportKind } from '@/services/billing';
import { exportGLB, renderPNG } from '@/engine/rendering/bridge';
import { parseProject } from '@/engine/export/project';
import type { CaseStyleId } from '@/types/design';
import type { Check, CheckStatus } from '@/types/engine';
import { Badge, Button, Card, ColorField, FILAMENT_SWATCHES, IconButton, Section, Segmented, StatusDot, Toggle, VerificationBadge, cx } from '@/components/glass-ui';
import { FINISHES } from '@/types/design';
import { FINISH_PARAMS } from '@/engine/rendering/materials';
import { AccentTarget, CameraControls, ConstructionControls, ConstructionSummary, Note, ParamSegmented, ParamSelect, ParamSlider, SurfaceControls } from './controls';
import { ACCEPTED, importImage } from './imageImport';

export const CATEGORIES: { id: Category; label: string; icon: typeof Smartphone; group: 'device' | 'design' | 'content' | 'make' | 'inspect' }[] = [
  { id: 'phone', label: 'Phone', icon: Smartphone, group: 'device' },
  { id: 'style', label: 'Style', icon: Shapes, group: 'design' },
  { id: 'camera', label: 'Camera', icon: Camera, group: 'design' },
  { id: 'appearance', label: 'Colours', icon: Palette, group: 'design' },
  { id: 'patterns', label: 'Patterns', icon: Grid2x2, group: 'design' },
  { id: 'text', label: 'Text', icon: Type, group: 'content' },
  { id: 'images', label: 'Images', icon: ImageIcon, group: 'content' },
  { id: 'shapes', label: 'Shapes', icon: Star, group: 'content' },
  { id: 'accessories', label: 'Add-ons', icon: Paperclip, group: 'content' },
  { id: 'layers', label: 'Layers', icon: Layers, group: 'content' },
  { id: 'material', label: 'Material', icon: FlaskConical, group: 'make' },
  { id: 'printer', label: 'Printer', icon: Printer, group: 'make' },
  { id: 'construction', label: 'Build', icon: Wrench, group: 'make' },
  { id: 'fit', label: 'Fit', icon: Crosshair, group: 'make' },
  { id: 'calibration', label: 'Calibrate', icon: FlaskRound, group: 'make' },
  { id: 'engineering', label: 'Inspect', icon: Microscope, group: 'inspect' },
  { id: 'check', label: 'Checks', icon: ShieldCheck, group: 'inspect' },
  { id: 'export', label: 'Export', icon: Download, group: 'inspect' },
];
export const CATEGORY_TITLE: Partial<Record<Category, string>> = { construction: 'Construction', fit: 'Precision Fit', calibration: 'Calibration prints', engineering: 'Engineering inspection', shapes: 'Shapes, icons and QR codes', accessories: 'Accessories' };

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
              <VerificationBadge level={p.verification} short />
            </div>
          </Card>
        ))}
        {!list.length && <p className="text-[12.5px] ink-3">No models match.</p>}
      </div>
      {current && <Note tone={current.verification === 'demonstration' ? 'warn' : 'info'}>{current.verification === 'print-tested' ? 'Print-tested profile (for the documented configuration only). ' : current.verification === 'dimension-verified' ? 'Dimension-verified profile; not print-tested. ' : 'Demonstration profile: dimensions are from public specifications and have not been physically fit-tested. '}{current.sourceNote}</Note>}
      <p className="text-[11.5px] ink-3">Phone not listed, or measured your own? Create a profile in the <a className="underline" href="/phones/new">custom phone editor</a>.</p>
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
  const workspace = useEditor((s) => s.workspace);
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
      </Section>
      {workspace === 'basic' && <Section title="Camera"><CameraControls /></Section>}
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
  const printer = findPrinter(design.printerId);
  const setCategory = useEditor((s) => s.setCategory);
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
      <Section title="3D printer">
        <p className="text-[12px] ink-2">{printer ? `${printer.brand} ${printer.model} · ${printer.nozzle} mm nozzle` : 'No printer selected. Material rules still apply.'}</p>
        <Button size="sm" variant="ghost" onClick={() => setCategory('printer')}>Choose printer</Button>
      </Section>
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
  const setCategory = useEditor((s) => s.setCategory);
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
        <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Visual finish">
          {FINISHES.map((f) => (
            <button key={f} role="radio" aria-checked={a.finish === f} onClick={() => setA({ finish: f })}
              className={cx('field rounded-xl py-1.5 text-[11.5px]', a.finish === f ? 'ring-2 ring-inset ring-[var(--color-accent)] !bg-[var(--glass-strong)] text-[var(--ink)]' : 'ink-2')}>{FINISH_PARAMS[f].label}</button>
          ))}
        </div>
        <p className="text-[11px] ink-3">Finishes only change how the preview looks. What you get depends on the filament you load.</p>
        <Toggle label="Simulated layer lines" hint="Shader effect showing the printed look." checked={a.layerLines} onChange={(layerLines) => setA({ layerLines })} />
      </Section>
      <Section title="Physical surface" aside={<Badge tone="accent">exported</Badge>}>
        <p className="text-[12px] ink-2">Patterns and textures are real geometry and appear in STL and 3MF exports.</p>
        <Button size="sm" variant="ghost" onClick={() => setCategory('patterns')}>Edit patterns and textures</Button>
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------- Layers (shared list)
function LayerList({ filter }: { filter?: 'text' | 'image' | 'shape' }) {
  const layers = useEditor((s) => s.design.layers);
  const selection = useEditor((s) => s.selection);
  const select = useEditor((s) => s.select);
  const updateLayer = useEditor((s) => s.updateLayer);
  const moveLayer = useEditor((s) => s.moveLayer);
  const duplicateLayer = useEditor((s) => s.duplicateLayer);
  const removeLayer = useEditor((s) => s.removeLayer);
  const list = layers.map((l, i) => ({ l, i })).filter(({ l }) => !filter || l.type === filter || (filter === 'shape' && l.type === 'qr')).reverse();
  if (!list.length) return <p className="text-[12.5px] ink-3">No {filter === 'text' ? 'text ' : filter === 'image' ? 'image ' : filter === 'shape' ? 'shape or QR ' : ''}layers yet.</p>;
  return (
    <ul className="space-y-1">
      {list.map(({ l, i }) => {
        const sel = selection?.kind === 'layer' && selection.id === l.id;
        return (
          <li key={l.id} className={cx('field group flex items-center gap-1 rounded-xl py-1 pl-2.5 pr-1', sel && 'ring-2 ring-inset ring-[var(--color-accent)]')}>
            <button className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left" onClick={() => select({ kind: 'layer', id: l.id })}>
              {l.type === 'text' ? <Type size={14} className="shrink-0 ink-3" /> : l.type === 'image' ? <ImageIcon size={14} className="shrink-0 ink-3" /> : l.type === 'qr' ? <QrCode size={14} className="shrink-0 ink-3" /> : <Star size={14} className="shrink-0 ink-3" />}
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

const SHAPE_ICON: Record<ShapeKind, React.ReactNode> = {
  circle: <circle cx="12" cy="12" r="7" />, ellipse: <ellipse cx="12" cy="12" rx="8" ry="5" />, rect: <rect x="5" y="7" width="14" height="10" />,
  'rounded-rect': <rect x="5" y="7" width="14" height="10" rx="3" />, triangle: <path d="M4.5 18h15L12 5z" />, star: <path d="M12 4l2.4 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z" />,
  heart: <path d="M12 19s-7-4.4-7-9a4 4 0 017-2.6A4 4 0 0119 10c0 4.6-7 9-7 9z" />, polygon: <path d="M12 4l7 5-2.7 8.5H7.7L5 9z" />,
  arrow: <path d="M4 12h12M12 7l5 5-5 5" />, line: <path d="M5 12h14" />,
};

function ShapesPanel() {
  const addLayer = useEditor((s) => s.addLayer);
  const n = useEditor((s) => s.design.layers.filter((l) => l.type === 'shape' || l.type === 'qr').length);
  return (
    <div className="space-y-5">
      <Section title="Add shape">
        <div className="grid grid-cols-5 gap-1.5">
          {SHAPES.map((sh) => (
            <button key={sh} title={sh} aria-label={`Add ${sh}`} onClick={() => addLayer(createShapeLayer({ shape: sh, name: sh[0].toUpperCase() + sh.slice(1).replace('-', ' '), position: [0, -20 - n * 6], stroke: sh === 'line' ? 1.2 : 0, height: sh === 'arrow' ? 10 : 18 }))}
              className="field flex aspect-square items-center justify-center rounded-xl ink-2 hover:text-[var(--ink)]">
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" aria-hidden>{SHAPE_ICON[sh]}</svg>
            </button>
          ))}
        </div>
      </Section>
      <Button variant="primary" className="w-full" onClick={() => addLayer(createQRLayer({ position: [0, -25 - n * 6] }))}><QrCode size={15} />Add QR code</Button>
      <LayerList filter="shape" />
      <Note>Shapes and QR codes become real engraved, raised or inlaid geometry. QR codes keep their quiet zone free of patterns; test the printed code with your phone.</Note>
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
  const phone = findPhone(design.phoneId);
  const stale = useEditor((s) => s.geometryRevision < s.designRevision || s.geometryStatus === 'working');
  // critical geometry errors block manufacturing formats (STL / 3MF); visual formats stay available
  const blockers = stale ? [] : criticalIssues(g);
  const manufacturing = (fmt: ExportFormat) => run(fmt, async () => {
    // never export while a regeneration is pending: wait for geometry of the CURRENT design, then re-check it
    const current = await waitForCurrentGeometry();
    const b = criticalIssues(current);
    if (b.length) throw new Error(`Export blocked: ${b[0]}`);
    return exportDesign(useEditor.getState().design, fmt);
  });
  const run = async (id: string, fn: () => Promise<number | void>) => {
    setError(null); setDone(null);
    // every format except the project file is behind the export paywall (no-op while the paywall is off)
    if (id !== 'project' && !(await requestExportAccess(id as ExportKind))) return;
    setBusy(id);
    try {
      const size = await fn();
      setDone(typeof size === 'number' ? `${id.toUpperCase()} downloaded (${(size / 1024).toFixed(0)} KB)` : `${id.toUpperCase()} downloaded`);
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  };
  const file = (fmt: ExportFormat) => run(fmt, () => exportDesign(design, fmt));
  const items: { id: string; title: string; desc: string; action: () => void; primary?: boolean; mfg?: boolean }[] = [
    { id: '3mf', title: '3MF', desc: 'Preferred. One object per filament colour for multicolour slicing.', action: () => manufacturing('3mf'), primary: true, mfg: true },
    { id: 'stl', title: 'STL', desc: 'Single watertight solid in millimetres. STL carries no colour or material information.', action: () => manufacturing('stl'), mfg: true },
    { id: 'obj', title: 'OBJ + MTL', desc: 'Visualisation: geometry with colour materials for design tools.', action: () => file('obj') },
    { id: 'glb', title: 'GLB', desc: 'Visual model with PBR materials. Not for printing.', action: () => run('glb', async () => { const b = await exportGLB(); saveBlob(b, `${fileBase(design)}.glb`, 'model/gltf-binary'); return b.byteLength; }) },
    { id: 'png', title: 'PNG render', desc: 'Visualisation: high-resolution render of the current view.', action: () => run('png', async () => { const b = await renderPNG(2); saveBlob(b, `${fileBase(design)}.png`, 'image/png'); return b.size; }) },
    { id: 'project', title: 'Project file', desc: 'Re-open and keep editing every parameter later.', action: () => file('project') },
  ];
  return (
    <div className="space-y-5">
      {blockers.length > 0 ? (
        <div data-testid="export-blocked" role="alert" className="rounded-2xl bg-[var(--color-bad)]/10 p-3 text-[12px] leading-relaxed">
          <p className="font-semibold text-[var(--color-bad)]">STL and 3MF export is blocked</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 ink-2">{blockers.slice(0, 5).map((b) => <li key={b}>{b}</li>)}</ul>
          <p className="mt-1.5 text-[11px] ink-3">Resolve these first (see Check). The case would not print as a valid, independent solid.</p>
        </div>
      ) : fails.length > 0 && <Note tone="warn">{fails.length} check{fails.length > 1 ? 's' : ''} failed: {fails.map((f) => f.label).join(', ')}. You can still export, but review them first.</Note>}
      {stale && <p className="flex items-center gap-1.5 text-[12px] ink-3"><Loader2 size={13} className="animate-spin" />Geometry is regenerating; manufacturing exports wait for the current design.</p>}
      {phone.verification !== 'print-tested' && (
        <Note tone="warn">
          {phone.verification === 'demonstration'
            ? `${phone.model}: camera, button and port positions are estimates, not measurements. Print a calibration coupon or a test print before relying on the fit.`
            : `${phone.model}: dimensions come from documented measurements, but this profile has not been print-tested. Only a test print confirms the fit.`}
        </Note>
      )}
      <div className="space-y-1.5">
        {items.map((it) => (
          <button key={it.id} onClick={it.action} disabled={!!busy || (it.mfg && blockers.length > 0)} data-testid={`export-${it.id}`}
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
      {!compact && <PrintPrepSection />}
      {!compact && <CostSection />}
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
    case 'camera': return <CameraPanel />;
    case 'printer': return <PrinterPanel />;
    case 'fit': return <FitPanel />;
    case 'patterns': return <div className="space-y-4"><SurfaceControls accentToggle /></div>;
    case 'shapes': return <ShapesPanel />;
    case 'engineering': return <EngineeringPanel />;
    case 'calibration': return <CalibrationPanel />;
    case 'accessories': return <AccessoriesPanel />;
  }
}
