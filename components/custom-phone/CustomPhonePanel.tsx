'use client';
/**
 * Custom phone generator inside the studio's phone selector. Every field edits design.phone (the phone) or design.shell /
 * design.params (the case); the 3D case, the 2D drawing and the files follow from the same values.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Copy, Plus, Ruler, Trash2 } from 'lucide-react';
import { Button, Section, Segmented, cx } from '@/components/glass-ui';
import { ask } from '@/components/glass-ui/ask';
import { Note } from '@/components/panels/controls';
import { useEditor } from '@/store/editor';
import { copyPhone, editPhone, forgetPhone, keepPhone, openCustomPhone, ownPhones } from '@/store/customPhone';
import { moveIsland, resizeBody } from '@/engine/customPhone';
import { findMaterial } from '@/data/registry';
import { resolveConstruction } from '@/engine/geometry/construction';
import { validatePhoneProfile } from '@/engine/validation/phoneProfile';
import type { BottomFeature, PhoneButton, PhoneProfile } from '@/types/profiles';
import type { CaseParams, Shell } from '@/types/design';
import { Mm, Pick } from './Field';
import { MeasuringGuide } from './MeasuringGuide';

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
interface Part { list: 'lenses' | 'features'; kind: keyof typeof PART_NAME; u: number; v: number; d: number; protrusion?: number }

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

export function CustomPhonePanel({ onLeave }: { onLeave: () => void }) {
  const p = useEditor((s) => s.design.phone);
  return p ? <Editor p={p} onLeave={onLeave} /> : null;
}

function Editor({ p, onLeave }: { p: PhoneProfile; onLeave: () => void }) {
  const design = useEditor((s) => s.design);
  const update = useEditor((s) => s.update);
  const select = useEditor((s) => s.select);
  const [mode, setMode] = useState<'simple' | 'advanced'>(p.body.corners || design.shell ? 'advanced' : 'simple');
  const [guide, setGuide] = useState<number | null>(null);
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

  const parts: Part[] = [
    ...(cam.lenses ?? []).map((l) => ({ list: 'lenses' as const, kind: 'lens' as const, u: l.u, v: l.v, d: l.d, protrusion: l.protrusion })),
    ...(p.backFeatures ?? []).map((f) => ({ list: 'features' as const, kind: f.kind, u: f.u, v: f.v, d: f.d, protrusion: f.protrusion })),
  ];
  const writeParts = (all: Part[], key: string) => editPhone((x) => {
    const lenses = all.filter((q) => q.list === 'lenses'), feats = all.filter((q) => q.list === 'features');
    const count: Record<string, number> = { lens: lenses.length };
    const value = ({ u, v, d, protrusion }: Part) => ({ u, v, d, ...(protrusion !== undefined ? { protrusion } : {}) });
    return {
      ...x, camera: { ...x.camera, lenses: lenses.map((l, i) => ({ id: `lens-${i + 1}`, ...value(l) })) },
      backFeatures: feats.map((f) => { count[f.kind] = (count[f.kind] ?? 0) + 1; return { id: `${ID_PREFIX[f.kind]}-${count[f.kind]}`, kind: f.kind, ...value(f) }; }),
    };
  }, key);
  const setPart = (i: number, v: Partial<Part>) => writeParts(parts.map((q, j) => (j === i ? { ...q, ...v } : q)), `part-${i}`);
  /** the first free place, so that a new part never touches another one */
  const addPart = (kind: Part['kind'], d: number, from?: Part) => {
    const area = island
      ? { x0: cam.u - cam.width / 2, x1: cam.u + cam.width / 2, y0: cam.v - cam.height / 2, y1: cam.v + cam.height / 2 }
      : { x0: -W / 2 + 4, x1: W / 2 - 4, y0: H / 2 - 60, y1: H / 2 - 4 };
    const protrusion = from?.protrusion ?? (kind === 'lens' ? cam.bump : island ? cam.plateau ?? cam.bump : 0);
    for (const size of [d, d * 0.8, d * 0.6, d * 0.45]) {
      for (let v = area.y1 - size / 2 - 1; v >= area.y0 + size / 2 + 1; v -= 1) for (let u = area.x0 + size / 2 + 1; u <= area.x1 - size / 2 - 1; u += 1) {
        const q: Part = { list: kind === 'lens' ? 'lenses' : 'features', kind, u: r2(u), v: r2(v), d: r2(size), protrusion };
        if (parts.some((o) => Math.hypot(o.u - q.u, o.v - q.v) < (o.d + q.d) / 2 + 0.6)) continue;
        if (writeParts([...parts, q], 'add') === null) { setNotice(null); return; }
      }
    }
    setNotice(island ? 'There is no free place on the camera island. Make it larger, or move another part first.' : 'There is no free place for this part. Move another part first.');
  };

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
          <Button size="sm" data-testid="keep-phone" onClick={() => setNotice(keepPhone(p) ?? `“${p.model}” is saved under My phones in this browser.`)}>Save to My phones</Button>
          <Button size="sm" variant="ghost" onClick={() => { openCustomPhone(copyPhone(p, `${p.model} copy`)); setNotice('You are now editing a copy.'); }}>Duplicate</Button>
          <Button size="sm" variant="ghost" data-testid="leave-custom" onClick={onLeave}>All phones</Button>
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
        {island && (
          <Row title="Camera island">
            <Mm label="Centre from left edge (back)" testId="island-x" value={r2(cam.u + W / 2)} onCommit={(v) => need(v, (n) => editPhone((x) => moveIsland(x, n - W / 2 - x.camera.u, 0), 'cam-u'))} />
            <Mm label="Centre from top edge" testId="island-y" value={r2(H / 2 - cam.v)} onCommit={(v) => need(v, (n) => editPhone((x) => moveIsland(x, 0, H / 2 - n - x.camera.v), 'cam-v'))} />
            <Mm label="Width" testId="island-width" value={cam.width} onCommit={(v) => need(v, (n) => camera({ width: n }, 'cam-w'))} />
            <Mm label="Height" testId="island-height" value={cam.height} onCommit={(v) => need(v, (n) => camera({ height: n }, 'cam-h'))} />
            <Mm label="Corner radius" testId="island-corner" value={cam.cornerRadius} onCommit={(v) => need(v, (n) => camera({ cornerRadius: n }, 'cam-r'))} />
            <Mm label="Island height (A)" value={cam.plateau ?? Math.max(0, cam.bump - 0.6)} onCommit={(v) => need(v, (n) => (n > cam.bump ? 'The island cannot be higher than the lens rings (B).' : camera({ plateau: n }, 'cam-a')))} />
          </Row>
        )}
        {island && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" onClick={() => { const d = Math.max(cam.width, cam.height); setNotice(camera({ width: d, height: d, cornerRadius: d / 2 }, 'round')); }}>Circle</Button>
            <Button size="sm" variant="ghost" onClick={() => setNotice(camera({ cornerRadius: Math.min(cam.width, cam.height) / 2 }, 'pill'))}>Pill</Button>
            <Button size="sm" variant="ghost" onClick={() => setNotice(camera({ cornerRadius: 0.5 }, 'rect'))}>Rectangle</Button>
          </div>
        )}
        <Mm label="Lens ring height (B), from the flat back" testId="lens-height" value={cam.bump} onCommit={(v) => need(v, (n) => editPhone((x) => ({
          ...x, camera: { ...x.camera, bump: n, ...(x.camera.plateau !== undefined ? { plateau: Math.min(x.camera.plateau, n) } : {}), ...(x.camera.lenses ? { lenses: x.camera.lenses.map((l) => ({ ...l, protrusion: n })) } : {}) },
        }), 'bump'))} />
        {parts.map((q, i) => (
          <Row key={i} title={`${PART_NAME[q.kind]} ${parts.slice(0, i + 1).filter((o) => o.kind === q.kind).length}`} onCopy={() => addPart(q.kind, q.d, q)}
            onRemove={q.list === 'lenses' && parts.filter((o) => o.list === 'lenses').length < 2 ? undefined : () => setNotice(writeParts(parts.filter((_, j) => j !== i), 'remove'))}>
            <Mm label="Centre from left edge (back)" testId={`part-${i}-x`} value={r2(q.u + W / 2)} onCommit={(v) => need(v, (n) => setPart(i, { u: r2(n - W / 2) }))} />
            <Mm label="Centre from top edge" testId={`part-${i}-y`} value={r2(H / 2 - q.v)} onCommit={(v) => need(v, (n) => setPart(i, { v: r2(H / 2 - n) }))} />
            <Mm label="Diameter" testId={`part-${i}-d`} value={q.d} onCommit={(v) => need(v, (n) => setPart(i, { d: n }))} />
            <Mm label="Height above the back" value={q.protrusion ?? 0} onCommit={(v) => need(v, (n) => setPart(i, { protrusion: n }))} />
          </Row>
        ))}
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
      {guide !== null && <MeasuringGuide start={guide} onClose={() => setGuide(null)} />}
    </div>
  );
}

/** Own phones saved in this browser, shown in the phone selector. */
export function MyPhones({ current, onOpen }: { current: string; onOpen: () => void }) {
  const [list, setList] = useState<PhoneProfile[]>([]);
  useEffect(() => setList(ownPhones()), []); // after mounting: the server-rendered page cannot know this browser's phones
  if (!list.length) return null;
  return (
    <div className="space-y-1.5" data-testid="my-phones">
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] ink-3">My phones</h3>
      {list.map((p) => (
        <div key={p.id} className={cx('field flex items-center gap-2 rounded-2xl px-3 py-2', p.id === current && 'ring-1 ring-[var(--color-accent)]')}>
          <button type="button" className="min-w-0 flex-1 text-left" onClick={() => { if (p.id !== current) openCustomPhone(p); onOpen(); }}>
            <span className="block truncate text-[13px] font-medium">{p.brand} {p.model}</span>
            <span className="block text-[11.5px] tabular-nums ink-3">{p.body.width} × {p.body.height} × {p.body.thickness} mm</span>
          </button>
          <button type="button" aria-label={`Delete ${p.model}`} title="Delete" className="rounded-lg p-1.5 ink-3 hover:text-[var(--ink)]"
            onClick={async () => { if (await ask({ title: `Delete “${p.model}”?`, body: 'Designs that use this phone keep it.', confirm: 'Delete', danger: true }) !== null) { forgetPhone(p.id); setList(ownPhones()); } }}><Trash2 size={14} /></button>
        </div>
      ))}
    </div>
  );
}
