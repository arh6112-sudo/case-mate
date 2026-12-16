'use client';
/**
 * Custom phone generator inside the studio's phone selector. Every field edits design.phone (the phone) or design.shell /
 * design.params (the case); the 3D case, the 2D drawing and the files follow from the same values.
 */
import { useState, type ReactNode } from 'react';
import { Copy, Plus, Ruler, Trash2 } from 'lucide-react';
import { Button, Section, Segmented } from '@/components/glass-ui';
import { Note } from '@/components/panels/controls';
import { useEditor } from '@/store/editor';
import { copyPhone, editPhone, openCustomPhone } from '@/store/customPhone';
import { islandsOf, moveIsland, norm, reshape, resizeBody, turnIsland, withIsland, type Island } from '@/engine/customPhone';
import { findMaterial } from '@/data/registry';
import { resolveConstruction } from '@/engine/geometry/construction';
import { validatePhoneProfile } from '@/engine/validation/phoneProfile';
import type { BottomFeature, PhoneButton, PhoneProfile } from '@/types/profiles';
import type { CaseParams, Shell } from '@/types/design';
import { Mm, Pick } from './Field';
import { MeasuringGuide } from './MeasuringGuide';
import { SavePhoneButton } from './MyPhones';
import { ReferencePhotos } from './ReferencePhotos';

const BUTTONS = [['power', 'Power'], ['volume-up', 'Volume up'], ['volume-down', 'Volume down'], ['volume-rocker', 'Volume rocker'], ['action', 'Action button'], ['camera-control', 'Camera control'], ['alert-slider', 'Slider'], ['custom', 'Custom button']] as const;
const PORTS = [['usb-c', 'USB-C'], ['lightning', 'Lightning'], ['headphone', 'Headphones'], ['speaker', 'Speaker'], ['microphone', 'Microphone'], ['sim-tray', 'SIM tray'], ['custom', 'Other opening']] as const;
const SIDES = [['left', 'Left'], ['right', 'Right'], ['top', 'Top'], ['bottom', 'Bottom']] as const;
const SHAPES = [['pill', 'Pill'], ['rounded-rect', 'Rounded'], ['rect', 'Rectangle'], ['circle', 'Circle']] as const;
const PORT_SIZE: Record<BottomFeature['kind'], Partial<BottomFeature>> = {
  'usb-c': { width: 9.2, height: 3.6 }, lightning: { width: 8, height: 3 }, headphone: { width: 5, height: 5, shape: 'circle' }, speaker: { width: 11, height: 2.2 },
  microphone: { width: 2, height: 2, shape: 'circle' }, 'sim-tray': { width: 16, height: 2.4 }, custom: { width: 6, height: 2.5 },
};
const PART_NAME = { lens: 'Lens', flash: 'Flash', sensor: 'Sensor', microphone: 'Microphone' } as const;
const ID_PREFIX = { lens: 'lens', flash: 'flash', sensor: 'sensor', microphone: 'mic' } as const;
type PartShape = 'circle' | 'ellipse' | 'rounded-rect' | 'pill';
/** `island`: 0 = main, 1 ... = further islands (lenses only) */
interface Part { list: 'lenses' | 'features'; island: number; kind: keyof typeof PART_NAME; u: number; v: number; d: number; protrusion?: number; shape?: PartShape; w?: number; h?: number; cornerRadius?: number; rotation?: number }
type Pick5 = Pick_<Part, 'shape' | 'w' | 'h' | 'rotation' | 'cornerRadius'>;
type Pick_<T, K extends keyof T> = { [P in K]: T[P] };
const PART_SHAPE = [['circle', 'Circle'], ['ellipse', 'Ellipse'], ['rounded-rect', 'Rectangle'], ['pill', 'Pill']] as const;

const uid = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 4)}`;
const r2 = (v: number) => Math.round(v * 100) / 100;
const need = (v: number | undefined, f: (n: number) => string | null) => (v === undefined ? 'Enter a number in millimetres.' : f(v));

function Row({ title, onRemove, onCopy, children }: { title: string; onRemove?: () => void; onCopy?: () => void; children: ReactNode }) {
  return (
    <div className="field space-y-2 rounded-2xl p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12.5px] font-semibold">{title}</span>
        <span className="flex gap-1">
          {onCopy && <button type="button" aria-label={`Duplicate ${title}`} title="Duplicate" onClick={onCopy} className="rounded-lg p-1.5 ink-3 hover:text-[var(--ink)]"><Copy size={14} /></button>}
          {onRemove && <button type="button" aria-label={`Remove ${title}`} title="Remove" onClick={onRemove} className="rounded-lg p-1.5 ink-3 hover:text-[var(--ink)]"><Trash2 size={14} /></button>}
        </span>
      </div>
      <div className="grid grid-cols-2 items-end gap-2">{children}</div>
    </div>
  );
}

export function CustomPhonePanel() {
  const p = useEditor((s) => s.design.phone);
  return p ? <Editor p={p} /> : null;
}

function Editor({ p }: { p: PhoneProfile }) {
  const design = useEditor((s) => s.design);
  const update = useEditor((s) => s.update);
  const select = useEditor((s) => s.select);
  const [mode, setMode] = useState<'simple' | 'advanced'>(p.body.corners || design.shell ? 'advanced' : 'simple');
  const [guide, setGuide] = useState<number | null>(null);
  const [photos, setPhotos] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const adv = mode === 'advanced';
  const b = p.body, cam = p.camera;
  const W = b.width, H = b.height;
  const island = cam.layout !== 'rings';
  const check = validatePhoneProfile(p);
  const dims = resolveConstruction(design, p, findMaterial(design.materialId)).dims;
  const where = (step: number) => <button type="button" className="text-[11.5px] underline ink-3" onClick={() => setGuide(step)}>Where to measure</button>;

  // ---------------------------------------------------------------- phone
  const body = (v: Partial<PhoneProfile['body']>, key: string) => editPhone((x) => ({ ...x, body: { ...x.body, ...v } }), key);
  const corner = (k: 'tl' | 'tr' | 'bl' | 'br', v: number) => body({ corners: { ...(b.corners ?? { tl: b.cornerRadius, tr: b.cornerRadius, bl: b.cornerRadius, br: b.cornerRadius }), [k]: v } }, `corner-${k}`);
  const camera = (v: Partial<PhoneProfile['camera']>, key: string) => editPhone((x) => ({ ...x, camera: { ...x.camera, ...v } }), key);

  const islands = islandsOf(p), several = islands.length > 1;
  const setIsland = (i: number, v: Partial<Island>, key: string) => editPhone((x) => { const q = { ...islandsOf(x)[i], ...v }; for (const k of Object.keys(v) as (keyof Island)[]) if (v[k] === undefined) delete q[k]; return withIsland(x, i, q); }, `${key}-${i}`);
  const parts: Part[] = [
    ...islands.flatMap((c, island) => (c.lenses ?? []).map(({ id: _id, ...l }) => ({ list: 'lenses' as const, kind: 'lens' as const, island, ...l }))),
    ...(p.backFeatures ?? []).map(({ id: _id, ...q }) => ({ list: 'features' as const, island: 0, ...q })),
  ];
  const writeParts = (all: Part[], key: string) => editPhone((x) => {
    const count: Record<string, number> = { lens: 0 };
    const value = ({ list: _l, island: _i, kind: _k, ...q }: Part) => JSON.parse(JSON.stringify(q)) as { u: number; v: number; d: number };
    let next = x;
    islandsOf(x).forEach((c, i) => { next = withIsland(next, i, { ...c, lenses: all.filter((q) => q.list === 'lenses' && q.island === i).map((l) => ({ id: `lens-${++count.lens}`, ...value(l) })) }); });
    return { ...next, backFeatures: all.filter((q) => q.list === 'features').map((q) => { count[q.kind] = (count[q.kind] ?? 0) + 1; return { id: `${ID_PREFIX[q.kind]}-${count[q.kind]}`, kind: q.kind, ...value(q) }; }) };
  }, key);
  const setPart = (i: number, v: Partial<Part>) => writeParts(parts.map((q, j) => (j === i ? { ...q, ...v } : q)), `part-${i}`);
  const shapePart = (i: number, v: Partial<Pick5>) => writeParts(parts.map((q, j) => (j === i ? reshape(q, v) : q)), `part-${i}`);
  const boxOf = (c: Island) => { const r = ((c.rotation ?? 0) * Math.PI) / 180, w = Math.abs(c.width * Math.cos(r)) + Math.abs(c.height * Math.sin(r)), h = Math.abs(c.width * Math.sin(r)) + Math.abs(c.height * Math.cos(r)); return { x0: c.u - w / 2, x1: c.u + w / 2, y0: c.v - h / 2, y1: c.v + h / 2 }; };
  /** the first free place on the island, so that a new part never touches another one */
  const addPart = (kind: Part['kind'], d: number, at = 0, from?: Part) => {
    const plate = at > 0 || island, c = islands[at];
    const area = plate ? boxOf(c) : { x0: -W / 2 + 4, x1: W / 2 - 4, y0: H / 2 - 60, y1: H / 2 - 4 };
    const protrusion = from?.protrusion ?? (kind === 'lens' ? c.bump : plate ? c.plateau ?? c.bump : 0);
    for (const k of [1, 0.8, 0.6, 0.45]) {
      const size = d * k;
      for (let v = area.y1 - size / 2 - 1; v >= area.y0 + size / 2 + 1; v -= 1) for (let u = area.x0 + size / 2 + 1; u <= area.x1 - size / 2 - 1; u += 1) {
        const q: Part = { ...from, list: kind === 'lens' ? 'lenses' : 'features', island: kind === 'lens' ? at : 0, kind, u: r2(u), v: r2(v), d: r2(size), protrusion, ...(from?.w ? { w: r2(from.w * k), h: r2((from.h ?? from.w) * k) } : {}) };
        if (parts.some((o) => Math.hypot(o.u - q.u, o.v - q.v) < (o.d + q.d) / 2 + 0.6)) continue;
        if (writeParts([...parts, q], 'add') === null) { setNotice(null); return; }
      }
    }
    setNotice(plate ? 'There is no free place on this camera island. Make it larger, or move another part first.' : 'There is no free place for this part. Move another part first.');
  };
  /** the first free place on the back for another island with one lens */
  const addIsland = () => {
    for (const size of [22, 18, 14]) for (let v = H / 2 - size / 2 - 5; v > -H / 2 + size; v -= 2) for (let u = W / 2 - size / 2 - 5; u > -W / 2 + size / 2 + 4; u -= 2) {
      const x: Island = { u: r2(u), v: r2(v), width: size, height: size, cornerRadius: size / 4, bump: cam.bump, ...(cam.plateau !== undefined ? { plateau: cam.plateau } : {}), lenses: [{ id: `lens-${parts.filter((q) => q.kind === 'lens').length + 1}`, u: r2(u), v: r2(v), d: r2(size * 0.55), protrusion: cam.bump }] };
      const clear = islands.every((c, i) => { if (!i && !island) return true; const b = boxOf(c); return u + size / 2 + 5 < b.x0 || u - size / 2 - 5 > b.x1 || v + size / 2 + 5 < b.y0 || v - size / 2 - 5 > b.y1; });
      const free = parts.every((q) => Math.abs(q.u - u) > size / 2 + q.d / 2 + 2.5 || Math.abs(q.v - v) > size / 2 + q.d / 2 + 2.5);
      if (clear && free && editPhone((y) => ({ ...y, extraIslands: [...(y.extraIslands ?? []), x] }), 'add-island') === null) { setNotice(null); return; }
    }
    setNotice('There is no free place for another camera island.');
  };
  const removeIsland = (i: number) => setNotice(editPhone((x) => {
    const { extraIslands, ...y } = x, rest = extraIslands!.filter((_, j) => j !== i - 1);
    let n = (y.camera.lenses ?? []).length; // lens numbers stay without gaps
    return rest.length ? { ...y, extraIslands: rest.map((c) => ({ ...c, lenses: c.lenses?.map((l) => ({ ...l, id: `lens-${++n}` })) })) } : y;
  }, 'remove-island'));

  const buttons = (f: (l: PhoneButton[]) => PhoneButton[], key: string) => editPhone((x) => ({ ...x, buttons: f(x.buttons) }), key);
  const ports = (f: (l: BottomFeature[]) => BottomFeature[], key: string) => editPhone((x) => ({ ...x, bottom: f(x.bottom) }), key);
  const setButton = (id: string, v: Partial<PhoneButton>) => buttons((l) => l.map((x) => (x.id === id ? { ...x, ...v } : x)), `btn-${id}`);
  const setPort = (id: string, v: Partial<BottomFeature>) => ports((l) => l.map((x) => (x.id === id ? { ...x, ...v } : x)), `port-${id}`);
  const addButton = (src?: PhoneButton) => {
    const sides: PhoneButton['side'][] = src ? [src.side, 'right', 'left', 'top'] : ['right', 'left', 'top'];
    for (const side of sides) for (let at = 12; at < (side === 'top' || side === 'bottom' ? W : H) - 12; at += 2) {
      const x: PhoneButton = { ...(src ?? { kind: 'custom', length: 10, height: 2.6 }), id: uid('b'), side, fromTop: at };
      if (buttons((l) => [...l, x], 'add') === null) { setNotice(null); return; }
    }
    setNotice('There is no free place for another button.');
  };
  const addPort = (src?: BottomFeature) => {
    const sides: NonNullable<BottomFeature['side']>[] = src ? [src.side ?? 'bottom', 'bottom', 'top', 'left', 'right'] : ['bottom', 'top', 'left', 'right'];
    for (const side of sides) for (let at = 0; at < (side === 'left' || side === 'right' ? H : W) / 2; at += 2) for (const x of at ? [at, -at] : [0]) {
      const f: BottomFeature = { ...(src ?? { kind: 'custom', width: 6, height: 2.5 }), id: uid('p'), side, x };
      if (p.bottom.some((o) => (o.side ?? 'bottom') === side && Math.abs(o.x - x) < (o.width + f.width) / 2 + 3)) continue;
      if (ports((l) => [...l, f], 'add') === null) { setNotice(null); return; }
    }
    setNotice('There is no free place for another opening.');
  };

  // ---------------------------------------------------------------- case (never touches the phone)
  const param = (k: keyof CaseParams, name: string, min: number, max: number) => (v: number | undefined) => need(v, (n) => {
    if (n < min || n > max) return `${name} must be between ${min} and ${max} mm.`;
    update((d) => ({ ...d, params: { ...d.params, [k]: n } }), `case:${k}`);
    return null;
  });
  const shell = (v: Partial<Shell>, key: string) => update((d) => {
    const next: Shell = { ...d.shell, ...v };
    for (const k of Object.keys(next) as (keyof Shell)[]) if (next[k] === undefined) delete next[k];
    const { shell: _old, ...rest } = d;
    return Object.keys(next).length ? { ...rest, shell: next } : rest;
  }, `case:${key}`);
  const shellValue = (k: 'innerCornerExtra' | 'outerCorner' | 'edgeRound', min: number, max: number) => (v: number | undefined) => {
    if (v !== undefined && (v < min || v > max)) return `Between ${min} and ${max} mm.`;
    shell({ [k]: v }, k);
    return null;
  };
  const wall = (side: 'left' | 'right' | 'top' | 'bottom') => (v: number | undefined) => {
    if (v !== undefined && (v < 0.6 || v > 4)) return 'A wall must be between 0.6 and 4 mm thick.';
    const walls = { ...design.shell?.walls, [side]: v };
    if (v === undefined) delete walls[side];
    shell({ walls: Object.keys(walls).length ? walls : undefined }, `wall-${side}`);
    return null;
  };

  const text = (label: string, key: 'brand' | 'model', max: number) => (
    <label className="flex flex-col gap-1 text-[11.5px] ink-3">{label}
      <input value={p[key]} maxLength={max} data-testid={`custom-${key}`} onChange={(e) => editPhone((x) => ({ ...x, [key]: e.target.value }), key)} className="field h-8 rounded-lg px-2 text-[13px] text-[var(--ink)] outline-none" />
    </label>
  );
  const focus = (id: string) => () => select({ kind: 'feature', id });

  return (
    <div className="space-y-6" data-testid="custom-phone-panel">
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">{text('Manufacturer', 'brand', 40)}{text('Model', 'model', 60)}</div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="primary" onClick={() => setGuide(0)} data-testid="open-guide"><Ruler size={14} />How to measure</Button>
          <Button size="sm" data-testid="open-photos" onClick={() => setPhotos(true)}>Use photos</Button>
          <SavePhoneButton phone={p} onResult={setNotice} />
          <Button size="sm" variant="ghost" onClick={() => { openCustomPhone(copyPhone(p, `${p.model} copy`)); setNotice('You are now editing a copy.'); }}>Duplicate</Button>
        </div>
        <Segmented label="Detail" hideLabel value={mode} onChange={setMode} options={[{ value: 'simple', label: 'Simple' }, { value: 'advanced', label: 'Advanced' }]} />
        {notice && <Note>{notice}</Note>}
        {check.errors.map((e) => <Note key={e} tone="warn">{e}</Note>)}
        {check.warnings.map((w) => <Note key={w} tone="warn">{w}</Note>)}
      </div>

      <Section title="Phone body" collapsible aside={where(0)}>
        <div className="grid grid-cols-3 items-end gap-2">
          <Mm label="Width" testId="phone-width" value={b.width} onCommit={(v) => need(v, (n) => editPhone((x) => resizeBody(x, { width: n }), 'width'))} />
          <Mm label="Height" testId="phone-height" value={b.height} onCommit={(v) => need(v, (n) => editPhone((x) => resizeBody(x, { height: n }), 'height'))} />
          <Mm label="Thickness" testId="phone-thickness" value={b.thickness} onCommit={(v) => need(v, (n) => body({ thickness: n }, 'thickness'))} />
        </div>
        {!adv ? (
          <div className="grid grid-cols-2 items-end gap-2">
            <Mm label="Corner radius (all four)" testId="phone-corner" value={b.cornerRadius} onCommit={(v) => need(v, (n) => body({ cornerRadius: n, corners: undefined }, 'corner'))} />
            <Mm label="Edge radius" testId="phone-edge" value={b.edgeRadius} onCommit={(v) => need(v, (n) => body({ edgeRadius: n, frontEdge: undefined, backEdge: undefined }, 'edge'))} />
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 items-end gap-2">
              {([['tl', 'Upper left corner'], ['tr', 'Upper right corner'], ['bl', 'Lower left corner'], ['br', 'Lower right corner']] as const).map(([k, l]) => (
                <Mm key={k} label={l} testId={`corner-${k}`} value={b.corners?.[k] ?? b.cornerRadius} onCommit={(v) => need(v, (n) => corner(k, n))} />
              ))}
              <Mm label="Front edge radius" value={b.frontEdge ?? b.edgeRadius} onCommit={(v) => need(v, (n) => body({ frontEdge: n }, 'front'))} />
              <Mm label="Back edge radius" value={b.backEdge ?? b.edgeRadius} onCommit={(v) => need(v, (n) => body({ backEdge: n }, 'back'))} />
              <Mm label="Side curvature" value={b.sideCurve ?? 0} hint="How far the middle of the side stands out beyond a flat side" onCommit={(v) => need(v, (n) => body({ sideCurve: n || undefined }, 'side'))} />
              <Mm label="Screen curvature" value={b.screenCurve ?? 0} hint="How far the glass curves in at the long edges" onCommit={(v) => need(v, (n) => body({ screenCurve: n || undefined }, 'screen'))} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="ghost" onClick={() => setNotice(body({ sideCurve: undefined, frontEdge: 0.5, backEdge: 0.5 }, 'flat'))}>Flat sides</Button>
              <Button size="sm" variant="ghost" onClick={() => setNotice(body({ frontEdge: r2(b.thickness / 2 - 0.15), backEdge: r2(b.thickness / 2 - 0.15) }, 'round'))}>Fully rounded sides</Button>
            </div>
            <p className="text-[11.5px] ink-3">Left and right are as you see them when you look at the screen.</p>
          </>
        )}
      </Section>

      <Section title="Camera" collapsible aside={where(4)}>
        <Segmented label="Camera form" value={island ? 'island' : 'rings'} onChange={(v) => setNotice(camera({ layout: v }, 'layout'))} options={[{ value: 'island', label: 'Raised island' }, { value: 'rings', label: 'Single lenses' }]} />
        {islands.map((c, i) => (i || island) && (
          <div key={i} className="space-y-2">
            <Row title={several ? `Camera island ${i + 1}` : 'Camera island'} onRemove={i ? () => removeIsland(i) : undefined}>
              <Mm label="Centre from left edge (back)" testId={i ? `island-${i + 1}-x` : 'island-x'} value={r2(c.u + W / 2)} onCommit={(v) => need(v, (n) => editPhone((x) => moveIsland(x, n - W / 2 - islandsOf(x)[i].u, 0, i), `cam-u-${i}`))} />
              <Mm label="Centre from top edge" testId={i ? `island-${i + 1}-y` : 'island-y'} value={r2(H / 2 - c.v)} onCommit={(v) => need(v, (n) => editPhone((x) => moveIsland(x, 0, H / 2 - n - islandsOf(x)[i].v, i), `cam-v-${i}`))} />
              <Mm label="Width" testId={i ? `island-${i + 1}-width` : 'island-width'} value={c.width} onCommit={(v) => need(v, (n) => setIsland(i, { width: n }, 'cam-w'))} />
              <Mm label="Height" testId={i ? `island-${i + 1}-height` : 'island-height'} value={c.height} onCommit={(v) => need(v, (n) => setIsland(i, { height: n }, 'cam-h'))} />
              <Pick label="Form" testId={i ? `island-${i + 1}-shape` : 'island-shape'} value={c.shape ?? 'rounded-rect'} options={[['rounded-rect', 'Rounded rectangle'], ['ellipse', 'Ellipse']] as const} onChange={(v) => setNotice(setIsland(i, { shape: v === 'ellipse' ? v : undefined, cornerRadius: Math.min(c.cornerRadius, c.width / 2, c.height / 2) }, 'cam-s'))} />
              {c.shape !== 'ellipse' && <Mm label="Corner radius" testId={i ? `island-${i + 1}-corner` : 'island-corner'} value={c.cornerRadius} onCommit={(v) => need(v, (n) => setIsland(i, { cornerRadius: n }, 'cam-r'))} />}
              <Mm label="Rotation" unit="°" hint="Counter-clockwise, looking at the back. Lenses turn with the island." testId={i ? `island-${i + 1}-turn` : 'island-turn'} value={c.rotation ?? 0} onCommit={(v) => need(v, (n) => editPhone((x) => turnIsland(x, n, i), `cam-t-${i}`))} />
              <Mm label="Island height (A)" value={c.plateau ?? Math.max(0, c.bump - 0.6)} onCommit={(v) => need(v, (n) => (n > c.bump ? 'The island cannot be higher than the lens rings (B).' : setIsland(i, { plateau: n }, 'cam-a')))} />
              <Mm label="Lens ring height (B)" testId={i ? `island-${i + 1}-bump` : 'lens-height'} value={c.bump} onCommit={(v) => need(v, (n) => setIsland(i, { bump: n, ...(c.plateau !== undefined ? { plateau: Math.min(c.plateau, n) } : {}), ...(c.lenses ? { lenses: c.lenses.map((l) => ({ ...l, protrusion: n })) } : {}) }, 'bump'))} />
            </Row>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="ghost" onClick={() => { const d = Math.max(c.width, c.height); setNotice(setIsland(i, { width: d, height: d, cornerRadius: d / 2, shape: undefined }, 'round')); }}>Circle</Button>
              <Button size="sm" variant="ghost" onClick={() => setNotice(setIsland(i, { cornerRadius: Math.min(c.width, c.height) / 2, shape: undefined }, 'pill'))}>Pill</Button>
              <Button size="sm" variant="ghost" onClick={() => setNotice(setIsland(i, { cornerRadius: 0.5, shape: undefined }, 'rect'))}>Rectangle</Button>
              {several && <Button size="sm" variant="ghost" data-testid={`add-lens-${i + 1}`} onClick={() => addPart('lens', 9, i)}><Plus size={14} />Lens here</Button>}
            </div>
          </div>
        ))}
        {!island && <Mm label="Lens ring height (B), from the flat back" testId="lens-height" value={cam.bump} onCommit={(v) => need(v, (n) => setIsland(0, { bump: n, ...(cam.lenses ? { lenses: cam.lenses.map((l) => ({ ...l, protrusion: n })) } : {}) }, 'bump'))} />}
        <Button size="sm" variant="ghost" data-testid="add-island" disabled={islands.length > 4} onClick={addIsland}><Plus size={14} />Another camera island</Button>
        {parts.map((q, i) => {
          const shaped = !!q.shape && q.shape !== 'circle', siblings = parts.filter((o) => o.list === 'lenses' && o.island === q.island).length;
          return (
            <Row key={i} title={`${PART_NAME[q.kind]} ${parts.slice(0, i + 1).filter((o) => o.kind === q.kind).length}${several && q.list === 'lenses' ? ` (island ${q.island + 1})` : ''}`} onCopy={() => addPart(q.kind, q.d, q.island, q)}
              onRemove={q.list === 'lenses' && siblings < 2 ? undefined : () => setNotice(writeParts(parts.filter((_, j) => j !== i), 'remove'))}>
              <Mm label="Centre from left edge (back)" testId={`part-${i}-x`} value={r2(q.u + W / 2)} onCommit={(v) => need(v, (n) => setPart(i, { u: r2(n - W / 2) }))} />
              <Mm label="Centre from top edge" testId={`part-${i}-y`} value={r2(H / 2 - q.v)} onCommit={(v) => need(v, (n) => setPart(i, { v: r2(H / 2 - n) }))} />
              <Pick label="Form" testId={`part-${i}-shape`} value={q.shape ?? 'circle'} options={PART_SHAPE} onChange={(shape) => setNotice(shapePart(i, { shape }))} />
              {!shaped && <Mm label="Diameter" testId={`part-${i}-d`} value={q.d} onCommit={(v) => need(v, (n) => setPart(i, { d: n }))} />}
              {shaped && <Mm label="Width" testId={`part-${i}-w`} value={q.w} onCommit={(v) => need(v, (n) => shapePart(i, { w: n }))} />}
              {shaped && <Mm label="Height" testId={`part-${i}-h`} value={q.h} onCommit={(v) => need(v, (n) => shapePart(i, { h: n }))} />}
              {shaped && <Mm label="Rotation" unit="°" testId={`part-${i}-turn`} value={q.rotation ?? 0} onCommit={(v) => need(v, (n) => shapePart(i, { rotation: norm(n) }))} />}
              {q.shape === 'rounded-rect' && <Mm label="Corner radius" value={q.cornerRadius} placeholder="automatic" onCommit={(v) => shapePart(i, { cornerRadius: v })} />}
              <Mm label="Height above the back" value={q.protrusion ?? 0} onCommit={(v) => need(v, (n) => setPart(i, { protrusion: n }))} />
            </Row>
          );
        })}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" data-testid="add-lens" onClick={() => addPart('lens', 11)}><Plus size={14} />Lens</Button>
          <Button size="sm" variant="ghost" onClick={() => addPart('flash', 5)}><Plus size={14} />Flash</Button>
          <Button size="sm" variant="ghost" onClick={() => addPart('sensor', 4)}><Plus size={14} />Sensor</Button>
          <Button size="sm" variant="ghost" onClick={() => addPart('microphone', 1.5)}><Plus size={14} />Microphone</Button>
        </div>
      </Section>

      <Section title="Buttons" collapsible aside={where(5)}>
        {p.buttons.map((x) => {
          const end = x.side === 'top' || x.side === 'bottom';
          return (
            <Row key={x.id} title={BUTTONS.find(([k]) => k === x.kind)![1]} onCopy={() => addButton(x)} onRemove={() => setNotice(buttons((l) => l.filter((y) => y.id !== x.id), 'remove'))}>
              <Pick label="Type" value={x.kind} options={BUTTONS} onChange={(kind) => setNotice(setButton(x.id, { kind }))} />
              <Pick label="Side" value={x.side} options={SIDES} onChange={(side) => setNotice(setButton(x.id, { side, ...(side === 'top' || side === 'bottom' ? { fromTop: r2(W / 2) } : end ? { fromTop: 45 } : {}) }))} />
              <Mm label={end ? 'Centre from left edge' : 'Centre from top edge'} testId={`btn-${x.kind}-at`} value={x.fromTop} onFocus={focus(`btn:${x.id}`)} onCommit={(v) => need(v, (n) => setButton(x.id, { fromTop: n }))} />
              <Mm label="Length" testId={`btn-${x.kind}-length`} value={x.length} onFocus={focus(`btn:${x.id}`)} onCommit={(v) => need(v, (n) => setButton(x.id, { length: n }))} />
              {adv && <>
                <Mm label="Width (across the frame)" value={x.height} onCommit={(v) => need(v, (n) => setButton(x.id, { height: n }))} />
                <Mm label="Centre from the back" value={x.fromBack} placeholder="middle" onCommit={(v) => setButton(x.id, { fromBack: v })} />
                <Mm label="Corner radius" value={x.cornerRadius} placeholder="round" onCommit={(v) => setButton(x.id, { cornerRadius: v })} />
                <Mm label="Clearance per side" value={x.clearance} placeholder="automatic" onCommit={(v) => setButton(x.id, { clearance: v })} />
                {!end && <Pick label="Case construction" value={x.construction ?? 'auto'} options={[['auto', 'By material'], ['cutout', 'Open slot'], ['cover', 'Covered']] as const} onChange={(c) => setNotice(setButton(x.id, { construction: c === 'auto' ? undefined : c }))} />}
              </>}
            </Row>
          );
        })}
        <Button size="sm" variant="ghost" data-testid="add-button" onClick={() => addButton()}><Plus size={14} />Add button</Button>
      </Section>

      <Section title="Ports and openings" collapsible aside={where(6)}>
        {p.bottom.map((f) => {
          const side = f.side ?? 'bottom', along = side === 'left' || side === 'right', round = f.shape === 'circle';
          return (
            <Row key={f.id} title={PORTS.find(([k]) => k === f.kind)![1]} onCopy={() => addPort(f)} onRemove={() => setNotice(ports((l) => l.filter((y) => y.id !== f.id), 'remove'))}>
              <Pick label="Type" value={f.kind} options={PORTS} onChange={(kind) => setNotice(setPort(f.id, { kind, shape: undefined, cornerRadius: undefined, ...PORT_SIZE[kind] }))} />
              <Pick label="Side" value={side} options={SIDES} onChange={(s) => setNotice(setPort(f.id, { side: s, x: 0 }))} />
              <Mm label={along ? 'Centre from top edge' : 'From the middle (right is +)'} testId={`port-${f.kind}-at`} value={along ? r2(H / 2 - f.x) : f.x} onFocus={focus(`port:${f.id}`)} onCommit={(v) => need(v, (n) => setPort(f.id, { x: along ? r2(H / 2 - n) : n }))} />
              <Pick label="Shape" value={f.shape ?? 'pill'} options={SHAPES} onChange={(shape) => setNotice(setPort(f.id, { shape, ...(shape === 'circle' ? { width: f.height } : {}) }))} />
              <Mm label={round ? 'Diameter' : 'Width'} testId={`port-${f.kind}-width`} value={f.width} onFocus={focus(`port:${f.id}`)} onCommit={(v) => need(v, (n) => setPort(f.id, round ? { width: n, height: n } : { width: n }))} />
              {!round && <Mm label="Height" value={f.height} onCommit={(v) => need(v, (n) => setPort(f.id, { height: n }))} />}
              {f.shape === 'rounded-rect' && <Mm label="Corner radius" value={f.cornerRadius} placeholder="round" onCommit={(v) => setPort(f.id, { cornerRadius: v })} />}
              {adv && <Mm label="Clearance per side" value={f.clearance} placeholder="automatic" onCommit={(v) => setPort(f.id, { clearance: v })} />}
              {adv && <Mm label="Centre from the back" value={f.fromBack} placeholder="middle" onCommit={(v) => setPort(f.id, { fromBack: v })} />}
            </Row>
          );
        })}
        <Button size="sm" variant="ghost" data-testid="add-port" onClick={() => addPort()}><Plus size={14} />Add opening</Button>
      </Section>

      <Section title="Case dimensions" collapsible>
        <p className="text-[11.5px] ink-3">These change only the printed case. The phone keeps its measurements.</p>
        <div className="grid grid-cols-2 items-end gap-2">
          {adv
            ? (['left', 'right', 'top', 'bottom'] as const).map((s) => <Mm key={s} label={`${s[0].toUpperCase()}${s.slice(1)} wall`} testId={`wall-${s}`} value={design.shell?.walls?.[s]} placeholder={String(r2(design.params.wall))} onCommit={wall(s)} />)
            : <Mm label="Wall thickness" testId="case-wall" value={design.params.wall} onCommit={param('wall', 'The wall', 0.6, 4)} />}
          <Mm label="Back thickness" testId="case-back" value={design.params.back} onCommit={param('back', 'The back', 0.8, 4)} />
          <Mm label="Extra phone clearance" hint="Added to the clearance the material needs" value={design.params.clearanceAdjust} onCommit={param('clearanceAdjust', 'The extra clearance', -0.3, 0.6)} />
          <Mm label="Screen protection height" value={design.params.screenLip} onCommit={param('screenLip', 'The screen protection', 0, 2.5)} />
          <Mm label="Camera protection height" value={design.params.cameraProtection} onCommit={param('cameraProtection', 'The camera protection', 0, 2)} />
          <Mm label="Retaining lip depth" hint="Hard materials: limited to what the wall can bend" value={design.params.lipOverhang} onCommit={param('lipOverhang', 'The lip', 0, 3)} />
          <Mm label="Corner reinforcement" value={design.params.cornerReinforcement} onCommit={param('cornerReinforcement', 'The reinforcement', 0, 3)} />
          {adv && <>
            <Mm label="Extra inner corner radius" value={design.shell?.innerCornerExtra} placeholder="0" onCommit={shellValue('innerCornerExtra', 0, 6)} />
            <Mm label="Outer corner radius" value={design.shell?.outerCorner} placeholder={String(r2(dims.outerCorners.tl))} onCommit={shellValue('outerCorner', 1, 30)} />
            <Mm label="Outer edge rounding" value={design.shell?.edgeRound} placeholder="automatic" onCommit={shellValue('edgeRound', 0, 4)} />
          </>}
        </div>
        <p className="text-[11.5px] tabular-nums ink-3">Case outside: {(dims.xL + dims.xR).toFixed(2)} × {(dims.yT + dims.yB).toFixed(2)} mm. Lip used: {dims.lipOverhang.toFixed(2)} mm. Clearance: {dims.c.toFixed(2)} mm per side.</p>
      </Section>
      <Note tone="warn">You measured this phone yourself. CASEVO checks that the case can be printed, not that the measurements are right. The fit is not verified.</Note>
      <Button size="sm" data-testid="open-fit-tests" onClick={() => useEditor.getState().setCategory('calibration')}>Print a fit test first</Button>
      {photos && <ReferencePhotos phone={p} onClose={() => setPhotos(false)} />}
      {guide !== null && <MeasuringGuide start={guide} onClose={() => setGuide(null)} />}
    </div>
  );
}
