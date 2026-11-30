'use client';
import { useMemo, useState } from 'react';
import { Copy, Eye, EyeOff, Lock, Trash2, Unlock, Search, AlignLeft, AlignCenter, AlignRight } from 'lucide-react';
import { useEditor } from '@/store/editor';
import type { ImageLayer, Layer, TextLayer } from '@/types/design';
import { fonts } from '@/data/fonts';
import { findPhone, findPrinter } from '@/data/registry';
import { ColorField, FILAMENT_SWATCHES, IconButton, Section, Segmented, Slider, Toggle, StatusDot, cx } from '@/components/glass-ui';
import { Note } from './controls';

const NO_CHECKS: never[] = [];

const MODE_OPTIONS = [
  { value: 'engrave', label: 'Engrave' },
  { value: 'emboss', label: 'Emboss' },
  { value: 'inlay', label: 'Inlay' },
  { value: 'visual', label: 'Visual' },
] as const;

const MODE_HINT: Record<Layer['mode'], string> = {
  engrave: 'Recessed into the back. Exported as real geometry.',
  emboss: 'Raised above the back surface. Exported as real geometry.',
  inlay: 'Flush colour region for multicolour printing (separate 3MF object).',
  visual: 'Preview only. Not part of the printed geometry.',
};

function LayerChecks({ id }: { id: string }) {
  const checks = (useEditor((s) => s.geometry?.checks) ?? NO_CHECKS).filter((c) => c.id.endsWith(id));
  const applyPatch = useEditor((s) => s.applyPatch);
  if (!checks.length) return null;
  return (
    <div className="space-y-2">
      {checks.map((c) => (
        <div key={c.id} className={cx('rounded-2xl p-3 text-[12px]', c.status === 'pass' ? 'field' : 'bg-[var(--color-warn)]/12')}>
          <div className="flex items-center gap-2 font-medium"><StatusDot status={c.status} />{c.label}</div>
          <p className="mt-1 ink-2">{c.detail}</p>
          {c.fixes?.map((f) => (
            <button key={f.label} onClick={() => applyPatch(f.patch)} className="mt-2 rounded-full bg-[var(--color-accent)] px-3 py-1 text-[11.5px] font-medium text-white">{f.label}</button>
          ))}
        </div>
      ))}
    </div>
  );
}

function LayerHeader({ layer }: { layer: Layer }) {
  const updateLayer = useEditor((s) => s.updateLayer);
  const removeLayer = useEditor((s) => s.removeLayer);
  const duplicateLayer = useEditor((s) => s.duplicateLayer);
  return (
    <div className="flex items-center gap-1">
      <input aria-label="Layer name" value={layer.name} onChange={(e) => updateLayer(layer.id, { name: e.target.value }, 'name')}
        className="min-w-0 flex-1 rounded-lg bg-transparent px-1.5 py-1 text-[15px] font-semibold outline-none hover:bg-[var(--field)] focus:bg-[var(--field)]" />
      <IconButton label={layer.visible ? 'Hide' : 'Show'} onClick={() => updateLayer(layer.id, { visible: !layer.visible })}>{layer.visible ? <Eye size={16} /> : <EyeOff size={16} />}</IconButton>
      <IconButton label={layer.locked ? 'Unlock' : 'Lock'} active={layer.locked} onClick={() => updateLayer(layer.id, { locked: !layer.locked })}>{layer.locked ? <Lock size={16} /> : <Unlock size={16} />}</IconButton>
      <IconButton label="Duplicate (Ctrl+D)" onClick={() => duplicateLayer(layer.id)}><Copy size={16} /></IconButton>
      <IconButton label="Delete" onClick={() => removeLayer(layer.id)}><Trash2 size={16} /></IconButton>
    </div>
  );
}

function TransformControls({ layer }: { layer: Layer }) {
  const updateLayer = useEditor((s) => s.updateLayer);
  const phone = findPhone(useEditor((s) => s.design.phoneId));
  const hu = Math.round(phone.body.width / 2), hv = Math.round(phone.body.height / 2);
  return (
    <Section title="Transform">
      <div className={cx('space-y-3', layer.locked && 'pointer-events-none opacity-40')}>
        <Slider label="Horizontal" value={layer.position[0]} min={-hu} max={hu} step={0.5} onChange={(u) => updateLayer(layer.id, { position: [u, layer.position[1]] }, 'pos-u')} />
        <Slider label="Vertical" value={layer.position[1]} min={-hv} max={hv} step={0.5} onChange={(v) => updateLayer(layer.id, { position: [layer.position[0], v] }, 'pos-v')} />
        <Slider label="Rotation" value={layer.rotation} min={-180} max={180} step={1} unit="°" onChange={(rotation) => updateLayer(layer.id, { rotation }, 'rot')} />
      </div>
      <p className="text-[11px] ink-3">Drag the layer directly on the case back. Arrow keys nudge (Shift for 5 mm).</p>
    </Section>
  );
}

const MIN_FLOOR = 0.6; // must match engine/geometry/case.ts

function ModeControls({ layer }: { layer: Layer }) {
  const updateLayer = useEditor((s) => s.updateLayer);
  const back = useEditor((s) => s.design.params.back);
  const update = useEditor((s) => s.update);
  // Recesses (engrave / inlay) can only go as deep as the back allows while keeping a printable floor.
  const recess = layer.mode === 'engrave' || layer.mode === 'inlay';
  const max = recess ? Math.max(0.2, +(back - MIN_FLOOR).toFixed(2)) : 3;
  const value = Math.min(layer.depth, max);
  return (
    <Section title="Print as">
      <Segmented value={layer.mode} options={MODE_OPTIONS.map((o) => ({ ...o }))} onChange={(mode) => updateLayer(layer.id, { mode })} />
      <p className="text-[11.5px] ink-3">{MODE_HINT[layer.mode]}</p>
      {layer.mode !== 'visual' && (
        <>
          <Slider label={layer.mode === 'emboss' ? 'Height' : 'Depth'} value={value} min={0.2} max={max} step={0.05} onChange={(depth) => updateLayer(layer.id, { depth }, 'depth')}
            hint={recess ? `Up to ${max.toFixed(2)} mm: the ${back.toFixed(1)} mm back keeps a ${MIN_FLOOR} mm floor.` : undefined} />
          {recess && back < 3.5 && (
            <button className="text-[11.5px] font-medium text-[var(--color-accent)]" onClick={() => update((d) => ({ ...d, params: { ...d.params, back: Math.min(4, +(d.params.back + 0.4).toFixed(1)) } }))}>
              Thicken back by 0.4 mm for deeper {layer.mode === 'engrave' ? 'engraving' : 'inlays'}
            </button>
          )}
        </>
      )}
    </Section>
  );
}

export function TextEditor({ layer }: { layer: TextLayer }) {
  const updateLayer = useEditor((s) => s.updateLayer);
  const printerId = useEditor((s) => s.design.printerId);
  const nozzle = findPrinter(printerId)?.nozzle ?? 0.4;
  const [q, setQ] = useState('');
  const list = useMemo(() => fonts.filter((f) => f.label.toLowerCase().includes(q.toLowerCase()) || f.category.includes(q.toLowerCase())), [q]);
  const font = fonts.find((f) => f.id === layer.fontId) ?? fonts[0];
  const set = (v: Partial<TextLayer>, key?: string) => updateLayer(layer.id, v, key);
  // Rough stroke-width heuristic: strokes are ~10-16% of the cap height depending on weight.
  const stroke = layer.size * 0.72 * (layer.weight >= 700 ? 0.16 : layer.weight >= 500 ? 0.13 : 0.1);
  const tooThin = layer.mode !== 'visual' && stroke < nozzle * 1.125;

  return (
    <div className="space-y-6">
      <LayerHeader layer={layer} />
      <Section title="Content">
        <textarea value={layer.text} onChange={(e) => set({ text: e.target.value }, 'text')} rows={2} aria-label="Text content"
          className="field w-full resize-y rounded-xl px-3 py-2 text-[14px] outline-none" style={{ fontFamily: font.css, fontWeight: layer.weight }} />
      </Section>
      <Section title="Font">
        <div className="field flex items-center gap-2 rounded-xl px-3">
          <Search size={14} className="ink-3" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search fonts" aria-label="Search fonts" className="h-9 flex-1 bg-transparent text-[13px] outline-none" />
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {list.map((f) => (
            <button key={f.id} onClick={() => set({ fontId: f.id, weight: f.weights.includes(layer.weight) ? layer.weight : f.weights[f.weights.length - 1] })}
              className={cx('field rounded-xl px-3 py-2 text-left text-[15px]', f.id === layer.fontId && 'ring-2 ring-inset ring-[var(--color-accent)]')} style={{ fontFamily: f.css }}>
              {f.label}
              <span className="block font-sans text-[10.5px] ink-3">{f.category}</span>
            </button>
          ))}
        </div>
        <Segmented label="Weight" value={String(layer.weight)} onChange={(w) => set({ weight: Number(w) as TextLayer['weight'] })}
          options={([400, 500, 700] as const).filter((w) => font.weights.includes(w)).map((w) => ({ value: String(w), label: w === 400 ? 'Regular' : w === 500 ? 'Medium' : 'Bold' }))} />
      </Section>
      <Section title="Typography">
        <Slider label="Size (cap height)" value={layer.size} min={2} max={60} step={0.5} onChange={(size) => set({ size }, 'size')} />
        {tooThin && <Note tone="warn">Strokes are about {stroke.toFixed(2)} mm wide, thinner than a {nozzle} mm nozzle prints reliably. Increase the size or use a bolder weight.</Note>}
        <Segmented label="Alignment" value={layer.align} onChange={(align) => set({ align })}
          options={[{ value: 'left', label: <AlignLeft size={15} className="mx-auto" /> }, { value: 'center', label: <AlignCenter size={15} className="mx-auto" /> }, { value: 'right', label: <AlignRight size={15} className="mx-auto" /> }]} />
        <Slider label="Letter spacing" value={layer.letterSpacing} min={-2} max={10} step={0.1} onChange={(letterSpacing) => set({ letterSpacing }, 'ls')} />
        <Slider label="Line spacing" value={layer.lineSpacing} min={0.6} max={3} step={0.05} unit="×" onChange={(lineSpacing) => set({ lineSpacing }, 'lh')} />
        <Segmented label="Orientation" value={layer.orientation} onChange={(orientation) => set({ orientation })}
          options={[{ value: 'horizontal', label: 'Horizontal' }, { value: 'vertical', label: 'Vertical' }, { value: 'curved', label: 'Curved' }]} />
        {layer.orientation === 'curved' && <Slider label="Curve radius" value={layer.curveRadius} min={10} max={300} step={1} onChange={(curveRadius) => set({ curveRadius }, 'curve')} />}
      </Section>
      <TransformControls layer={layer} />
      <ModeControls layer={layer} />
      {(layer.mode === 'inlay' || layer.mode === 'emboss' || layer.mode === 'visual') && (
        <Section title="Filament colour"><ColorField label="Text colour" value={layer.color} swatches={FILAMENT_SWATCHES} onChange={(color) => set({ color }, 'color')} /></Section>
      )}
      <LayerChecks id={layer.id} />
    </div>
  );
}

export function ImageEditor({ layer }: { layer: ImageLayer }) {
  const updateLayer = useEditor((s) => s.updateLayer);
  const set = (v: Partial<ImageLayer>, key?: string) => updateLayer(layer.id, v, key);
  const c = layer.crop;
  return (
    <div className="space-y-6">
      <LayerHeader layer={layer} />
      <div className="field overflow-hidden rounded-2xl p-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={layer.preview} alt="" className="mx-auto max-h-36 rounded-lg object-contain" style={{ opacity: layer.opacity }} />
      </div>
      <Section title="Size and crop">
        <Slider label="Width" value={layer.width} min={5} max={120} step={0.5} onChange={(width) => set({ width }, 'width')} />
        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
          {(['left', 'right', 'top', 'bottom'] as const).map((side) => (
            <Slider key={side} label={`Crop ${side}`} value={c[side] * 100} min={0} max={45} step={1} unit="%" onChange={(v) => set({ crop: { ...c, [side]: v / 100 } }, `crop-${side}`)} />
          ))}
        </div>
      </Section>
      <TransformControls layer={layer} />
      <Section title="Conversion to printable geometry">
        <Segmented value={layer.conversion} onChange={(conversion) => set({ conversion, ...(conversion === 'multicolor' && layer.mode !== 'visual' ? { mode: 'inlay' as const } : {}) })}
          options={[{ value: 'silhouette', label: 'Silhouette' }, { value: 'relief', label: 'Relief' }, { value: 'multicolor', label: 'Multicolour' }]} />
        <p className="text-[11.5px] ink-3">
          {layer.conversion === 'silhouette' && 'One shape traced from brightness. Best for logos and line art.'}
          {layer.conversion === 'relief' && 'Brightness becomes stepped height levels, like a lithophane-style relief.'}
          {layer.conversion === 'multicolor' && 'Colours are reduced to a palette and each colour becomes its own printable region.'}
        </p>
        <Toggle label="Remove background" hint="Flood-fills the border colour away." checked={layer.removeBackground} onChange={(removeBackground) => set({ removeBackground })} />
        {layer.removeBackground && <Slider label="Background tolerance" value={layer.bgTolerance} min={0} max={160} step={1} unit="" onChange={(bgTolerance) => set({ bgTolerance }, 'bgtol')} />}
        {layer.conversion === 'silhouette' && <Slider label="Threshold" value={layer.threshold} min={0} max={255} step={1} unit="" onChange={(threshold) => set({ threshold }, 'thr')} />}
        {layer.conversion === 'relief' && <Slider label="Height levels" value={layer.levels} min={2} max={6} step={1} unit="" onChange={(levels) => set({ levels }, 'levels')} />}
        {layer.conversion === 'multicolor' && <Slider label="Colours" value={layer.colors} min={2} max={8} step={1} unit="" onChange={(colors) => set({ colors }, 'colors')} />}
        {layer.conversion !== 'multicolor' && <Toggle label="Invert" checked={layer.invert} onChange={(invert) => set({ invert })} />}
      </Section>
      <ModeControls layer={layer} />
      {layer.conversion !== 'multicolor' && layer.mode !== 'engrave' && (
        <Section title="Filament colour"><ColorField label="Region colour" value={layer.color} swatches={FILAMENT_SWATCHES} onChange={(color) => set({ color }, 'color')} /></Section>
      )}
      <Section title="Preview">
        <Slider label="Opacity" value={layer.opacity * 100} min={0} max={100} step={1} unit="%" hint="Visual preview only; printed parts are always solid." onChange={(v) => set({ opacity: v / 100 }, 'opacity')} />
      </Section>
      <LayerChecks id={layer.id} />
    </div>
  );
}

export function LayerEditor({ layer }: { layer: Layer }) {
  return layer.type === 'text' ? <TextEditor layer={layer} /> : <ImageEditor layer={layer} />;
}
