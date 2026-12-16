/** Custom phones through the real store: 2D dimensions, refusals, release rules, leaving a custom phone. */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { generate, getWasm } from '@/engine/pipeline';
import { generateDimensions } from '@/engine/drawing/dimensions';
import { planDimensionEdit } from '@/engine/drawing/edit';
import { exportBlockers } from '@/engine/validation/exportBlockers';
import { resizeBody } from '@/engine/customPhone';
import { findMaterial, phoneOf } from '@/data/registry';
import { createDefaultDesign } from '@/data/defaults';
import { BASELINE } from '@/data/release/state';
import { assertAvailable, compatibleCopy, designViolations, deviceExportProblem, dimensionLock } from '@/engine/release/eligibility';
import { blankPhone, copyPhone, editPhone, openCustomPhone } from '@/store/customPhone';
import { useEditor } from '@/store/editor';
import { builtinPhones } from '@/data/phones';
import type { Design } from '@/types/design';
import type { Wasm } from '@/engine/geometry/manifold';

vi.setConfig({ testTimeout: 240_000 });
let wasm: Wasm;
beforeAll(async () => { wasm = await getWasm(); });
const run = (d: Design) => generate(wasm, { design: d, phone: phoneOf(d), material: findMaterial(d.materialId), printer: null, fonts: {}, quality: 'preview' });
const dimsOf = (d: Design) => generateDimensions({ design: d, phone: phoneOf(d), material: findMaterial(d.materialId), printer: null, result: run(d) });
const fresh = (materialId = 'petg') => {
  useEditor.getState().load(createDefaultDesign({ materialId }));
  openCustomPhone(blankPhone());
  return useEditor.getState();
};

describe('2D drawing of a custom phone', () => {
  it('every phone and wall dimension can be typed and the rebuilt case shows the typed value', () => {
    fresh();
    const start = useEditor.getState().design;
    const list = dimsOf(start).filter((d) => d.role === 'driving' && (d.binding!.path.startsWith('phone.') || d.binding!.path.startsWith('shell.')));
    expect(list.length).toBeGreaterThan(25);
    for (const dim of list) {
      useEditor.getState().load(start);
      const want = dim.value + 0.2;
      const plan = planDimensionEdit(useEditor.getState().design, dim, want);
      expect(plan.ok, `${dim.id} ${'error' in plan ? plan.error : ''}`).toBe(true);
      if (!plan.ok) continue;
      const r = useEditor.getState().setValue(plan.path, plan.value);
      expect(r, dim.id).toEqual({ ok: true });
      const after = dimsOf(useEditor.getState().design).find((d) => d.id === dim.id)!;
      expect(after.value, dim.id).toBeCloseTo(want, 1);
      expect(dimensionLock(plan.path, BASELINE, useEditor.getState().design), dim.id).toBeNull();
    }
  });

  it('without an island a lens can go anywhere on the back, typed or dragged, and the case follows', () => {
    fresh();
    expect(editPhone((p) => ({ ...p, camera: { ...p.camera, layout: 'rings' } }))).toBeNull();
    const move = (i: number, u: number, v: number) => editPhone((p) => ({ ...p, camera: { ...p.camera, lenses: p.camera.lenses!.map((l, j) => (j === i ? { ...l, u, v } : l)) } }));
    expect(move(0, 20, 60)).toBeNull();
    expect(useEditor.getState().setValue('phone.camera.lenses.1.v', -20)).toEqual({ ok: true });
    const d = useEditor.getState().design, c = d.phone!.camera;
    for (const l of c.lenses!) { expect(Math.abs(l.u - c.u) + l.d / 2).toBeLessThanOrEqual(c.width / 2 + 0.01); expect(Math.abs(l.v - c.v) + l.d / 2).toBeLessThanOrEqual(c.height / 2 + 0.01); }
    expect(exportBlockers(run(d))).toEqual([]);
    expect(move(0, 45, 60)).toMatch(/back|edge|body/i); // past the phone is still refused
    expect(useEditor.getState().design.phone).toEqual(d.phone);
    // a raised island keeps its size: there the message is right
    fresh();
    expect(move(0, 20, 60)).toMatch(/outside the camera island/);
  });

  it('also with several islands, ovals and turned parts', () => {
    fresh();
    expect(editPhone((p) => ({ ...p, extraIslands: [{ u: 18, v: 52, width: 15, height: 30, cornerRadius: 5, rotation: -10, bump: 2, lenses: [{ id: 'lens-3', u: 18, v: 52, d: 10, w: 7, h: 10, shape: 'ellipse', rotation: 30 }] }], backFeatures: [{ id: 'flash-1', kind: 'flash', u: 16, v: 25, d: 10, w: 10, h: 4, shape: 'pill', rotation: 40 }] }))).toBeNull();
    const start = useEditor.getState().design;
    const list = dimsOf(start).filter((d) => d.role === 'driving' && /extraIslands|backFeatures/.test(d.binding!.path));
    expect(list.length).toBe(12);
    for (const dim of list) {
      useEditor.getState().load(start);
      const plan = planDimensionEdit(useEditor.getState().design, dim, dim.value + 0.2);
      if (!plan.ok) throw new Error(`${dim.id}: ${plan.error}`);
      expect(useEditor.getState().setValue(plan.path, plan.value), dim.id).toEqual({ ok: true });
      expect(dimsOf(useEditor.getState().design).find((d) => d.id === dim.id)!.value, dim.id).toBeCloseTo(dim.value + 0.2, 1);
    }
  });

  it('one typed value is one undo step, and impossible values are refused with the reason', () => {
    fresh();
    const before = useEditor.getState().design;
    expect(useEditor.getState().setValue('phone.body.width', 71)).toEqual({ ok: true });
    useEditor.getState().undo();
    expect(useEditor.getState().design).toEqual(before);
    const r = useEditor.getState().setValue('phone.camera.lenses.0.u', 30);
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toMatch(/Lens 1 lies outside the camera island|lens-1/);
    expect(useEditor.getState().design).toEqual(before);
    expect(editPhone((p) => ({ ...p, body: { ...p.body, thickness: 30 } }))).toMatch(/Thickness 30 mm/);
    expect(useEditor.getState().design.phone).toEqual(before.phone);
  });

  it('a new width keeps the measured distances to the edges', () => {
    const p = blankPhone(), q = resizeBody(p, { width: p.body.width + 4, height: p.body.height - 6 });
    const left = (x: typeof p) => x.camera.lenses!.map((l) => +(l.u + x.body.width / 2).toFixed(2)), top = (x: typeof p) => x.camera.lenses!.map((l) => +(x.body.height / 2 - l.v).toFixed(2));
    expect(left(q)).toEqual(left(p)); expect(top(q)).toEqual(top(p));
    expect(q.buttons).toEqual(p.buttons);
  });
});

describe('release rules', () => {
  const st = BASELINE;
  const custom = (o: Partial<Design> = {}): Design => { const phone = blankPhone(); return createDefaultDesign({ phoneId: phone.id, phone, ...o }); };
  it('custom phones, their case dimensions and their files are open in the public preview', () => {
    const d = custom({ shell: { walls: { left: 2 } } });
    d.params = { ...d.params, wall: 1.9, back: 2.1, screenLip: 1.3 };
    expect(designViolations(d, st)).toEqual([]);
    expect(() => assertAvailable('devices.custom', st)).not.toThrow();
    expect(deviceExportProblem(phoneOf(d), st)).toBeNull();
    expect(compatibleCopy(d, st)).toMatchObject({ phone: d.phone, shell: d.shell, params: d.params });
  });
  it('listed phones keep their goal locks, also when a design carries somebody else’s custom phone', () => {
    const d = createDefaultDesign({ shell: { walls: { left: 2 } } });
    expect(designViolations(d, st).map((v) => v.featureId)).toContain('shell.thickness');
    const stray = { ...createDefaultDesign(), phone: blankPhone() };
    stray.params = { ...stray.params, wall: 3.3 };
    expect(designViolations(stray, st).map((v) => v.featureId)).toContain('shell.thickness');
    expect(phoneOf(stray).id).toBe('apple-iphone-15');
    expect(dimensionLock('params.wall', st, stray)).toContain('goal 2');
  });
  it('later goals stay closed for custom phones too', () => {
    const d = custom({ materialId: 'abs' });
    expect(designViolations(d, st).map((v) => v.featureId)).toContain('materials.additional');
  });
  it('a copy never claims the library phone’s verification', () => {
    const src = builtinPhones.find((p) => p.verification !== 'demonstration')!;
    const c = copyPhone(src);
    expect([c.verification, c.custom, c.dataStatus, c.accessoryGuide]).toEqual(['demonstration', true, undefined, undefined]);
    expect(c.id).not.toBe(src.id);
  });
  it('choosing a listed phone leaves nothing of the custom one behind', () => {
    fresh('tpu-95a');
    useEditor.getState().update((d) => ({ ...d, shell: { outerCorner: 9 } }));
    useEditor.getState().update((d) => ({ ...d, phoneId: 'apple-iphone-16' }));
    const d = useEditor.getState().design;
    expect([d.phone, d.shell, d.phoneId]).toEqual([undefined, undefined, 'apple-iphone-16']);
  });
});
