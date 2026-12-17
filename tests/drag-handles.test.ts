/** Dragging in the 2D drawing: the part ends up where it was dropped, in every view, and impossible results are refused. */
import { describe, expect, it } from 'vitest';
import { phoneHandles } from '@/engine/drawing/handles';
import { project, VIEWS } from '@/engine/drawing/views';
import { resolveConstruction } from '@/engine/geometry/construction';
import { createDefaultDesign } from '@/data/defaults';
import { findMaterial } from '@/data/registry';
import { blankPhone, editPhone, openCustomPhone } from '@/store/customPhone';
import { useEditor } from '@/store/editor';
import { moveIsland, turnIsland } from '@/engine/customPhone';
import { validatePhoneProfile } from '@/engine/validation/phoneProfile';
import type { PhoneProfile } from '@/types/profiles';

const phone: PhoneProfile = { ...blankPhone(),
  buttons: [{ id: 'r', kind: 'power', side: 'right', fromTop: 50, length: 12, height: 2.6 }, { id: 'l', kind: 'volume-up', side: 'left', fromTop: 45, length: 12, height: 2.6 }, { id: 't', kind: 'custom', side: 'top', fromTop: 30, length: 9, height: 2.4 }],
  bottom: [{ id: 'usb', kind: 'usb-c', x: 0, width: 9.2, height: 3.6 }, { id: 'jack', kind: 'headphone', side: 'top', x: 15, width: 5, height: 5, shape: 'circle' }, { id: 'sim', kind: 'sim-tray', side: 'left', x: -20, width: 16, height: 2.4 }] };
/** two islands, one turned, with an oval lens, and a turned pill flash */
const shapes: PhoneProfile = { ...phone, camera: { ...phone.camera, rotation: 15 }, extraIslands: [{ u: 18, v: 52, width: 14, height: 30, cornerRadius: 5, shape: 'ellipse', rotation: -20, bump: 2, lenses: [{ id: 'lens-3', u: 18, v: 52, d: 10, w: 7, h: 10, shape: 'ellipse', rotation: 30 }] }], backFeatures: [{ id: 'flash-1', kind: 'flash', u: 16, v: 25, d: 10, w: 10, h: 4, shape: 'pill', rotation: 40 }] };
const of = (p: PhoneProfile) => phoneHandles(p, resolveConstruction(createDefaultDesign({ phoneId: p.id, phone: p }), p, findMaterial('petg')).dims);
const paper = (h: ReturnType<typeof of>[number]) => project(VIEWS[h.view], h.center);

describe('turned and oval parts', () => {
  it('the phone is valid', () => { expect(validatePhoneProfile(shapes).errors).toEqual([]); });
  it.each(of(shapes).filter((h) => h.view === 'back').map((h) => [h.id] as const))('%s: ends where it is dropped; pulling along its own sides changes that side only', (id) => {
    const h = of(shapes).find((x) => x.id === id)!, a = paper(h);
    const b = paper(of(h.edit(shapes, 0.8, 0.6, 'move')).find((x) => x.id === id)!);
    expect(b[0] - a[0]).toBeCloseTo(0.8, 1); expect(b[1] - a[1]).toBeCloseTo(0.6, 1);
    const r = ((h.rotation ?? 0) * Math.PI) / 180, wider = of(h.edit(shapes, 0.5 * Math.cos(r), 0.5 * Math.sin(r), 'resize')).find((x) => x.id === id)!;
    expect(wider.half[0] - h.half[0]).toBeCloseTo(0.5, 1);
    if (h.rotation) expect(wider.half[1]).toBeCloseTo(h.half[1], 1);
    expect(wider.rotation).toBe(h.rotation); expect(paper(wider)[0]).toBeCloseTo(a[0], 6);
  });
  it('an island takes its lenses along when it moves or turns', () => {
    const moved = moveIsland(shapes, 2, -3, 1).extraIslands![0];
    expect([moved.u, moved.v, moved.lenses![0].u, moved.lenses![0].v]).toEqual([20, 49, 20, 49]);
    const q = turnIsland(phone, 90), l = q.camera.lenses![0], o = phone.camera.lenses![0], c = phone.camera;
    expect(l.u - c.u).toBeCloseTo(-(o.v - c.v), 1); expect(l.v - c.v).toBeCloseTo(o.u - c.u, 1);
    expect(turnIsland(q, 0).camera.lenses!.map((x) => [x.u, x.v])).toEqual(phone.camera.lenses!.map((x) => [x.u, x.v]));
  });
});

describe('drag handles', () => {
  it('cover every part of the phone, in the view where it is seen', () => {
    expect(of(phone).map((h) => [h.id, h.view])).toEqual([['island', 'back'], ['lens-0', 'back'], ['lens-1', 'back'], ['feature-0', 'back'], ['button-0', 'right'], ['button-1', 'left'], ['button-2', 'top'], ['port-0', 'bottom'], ['port-1', 'top'], ['port-2', 'left']]);
  });
  it.each(of(phone).map((h) => [h.id] as const))('%s: ends where it is dropped, and resizing keeps its centre', (id) => {
    const h = of(phone).find((x) => x.id === id)!;
    const [dx, dy] = [h.axes === 'v' ? 0 : 1.2, h.axes === 'h' ? 0 : -0.7];
    const moved = of(h.edit(phone, dx, dy, 'move')).find((x) => x.id === id)!;
    const [a, b] = [paper(h), paper(moved)];
    expect(b[0] - a[0]).toBeCloseTo(dx, 1); expect(b[1] - a[1]).toBeCloseTo(dy, 1);
    expect(moved.half).toEqual(h.half);
    const bigger = of(h.edit(phone, h.axes === 'v' ? 0 : 0.5, h.axes === 'h' ? 0 : -0.5, 'resize')).find((x) => x.id === id)!;
    expect(Math.max(...bigger.half)).toBeCloseTo(Math.max(...h.half) + 0.5, 1);
    expect(paper(bigger)[0]).toBeCloseTo(a[0], 6); expect(paper(bigger)[1]).toBeCloseTo(a[1], 6);
    expect(h.text(phone)).toMatch(/\d/);
  });
  it('the island takes its lenses and flash along', () => {
    const q = of(phone)[0].edit(phone, 3, -2, 'move');
    q.camera.lenses!.forEach((l, i) => { expect(l.u - phone.camera.lenses![i].u).toBeCloseTo(3, 1); expect(l.v - phone.camera.lenses![i].v).toBeCloseTo(-2, 1); });
    expect(q.backFeatures![0].u - phone.backFeatures![0].u).toBeCloseTo(3, 1);
  });
  it('a lens dropped off the island or on another lens goes back, with the reason', () => {
    openCustomPhone(phone);
    const h = of(phone).find((x) => x.id === 'lens-0')!;
    expect(editPhone((p) => h.edit(p, 30, 0, 'move'))).toMatch(/outside the camera island/);
    expect(editPhone((p) => h.edit(p, 0, -15, 'move'))).toMatch(/overlap/);
    expect(useEditor.getState().design.phone).toEqual(phone);
    expect(editPhone((p) => h.edit(p, 0.5, 0, 'move'))).toBeNull();
    useEditor.getState().undo();
    expect(useEditor.getState().design.phone).toEqual(phone);
  });
});
