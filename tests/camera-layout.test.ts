/**
 * Camera layout regression tests (pure TypeScript, no WASM): independent openings, conflicts, ranges,
 * combined openings, persistence and edit guarding. See engine/camera/layout.ts.
 */
import { describe, expect, it } from 'vitest';
import { builtinPhones } from '@/data/phones';
import { builtinMaterials } from '@/data/materials';
import { builtinPrinters } from '@/data/printers';
import { createDefaultDesign } from '@/data/defaults';
import { designSchema, type Design } from '@/types/design';
import { cameraComponents, cameraFieldRange, cameraModeAvailability, cameraShapeAvailability, minWallFor, resolveCameraLayout, withField } from '@/engine/camera/layout';
import { area, containsConvex, separation } from '@/engine/camera/geom2d';
import { setDesignValue } from '@/engine/designPath';
import { guardEdit } from '@/engine/validation/editGuard';
import type { CameraLayoutResult } from '@/types/camera';

const TPU = builtinMaterials.find((m) => m.id === 'tpu-95a')!;
const PLA = builtinMaterials.find((m) => m.family === 'PLA')!;
const phoneOf = (id: string) => builtinPhones.find((p) => p.id === id)!;
const design = (phoneId: string, params: Partial<Design['params']> = {}, camera?: Partial<Design['camera']>): Design => {
  const d = createDefaultDesign({ phoneId });
  return { ...d, params: { ...d.params, ...params }, camera: { ...d.camera, ...camera } };
};
const layout = (d: Design, material = TPU) => resolveCameraLayout(d, phoneOf(d.phoneId), material, null);
const errors = (l: CameraLayoutResult) => l.conflicts.filter((c) => c.severity === 'error');
const op = (l: CameraLayoutResult, id: string) => l.openings.find((o) => o.id === id)!;

/** Separate-mode S25 with lens clearances reduced so the layout starts out valid. */
function validSeparateS25(): Design {
  let d = design('samsung-galaxy-s25', { cameraOpening: 'separate' });
  for (const id of ['cam:lens-1', 'cam:lens-2', 'cam:lens-3']) d = withField(d, id, 'clearance', 0.2);
  return d;
}

describe('camera components (hardware)', () => {
  it('gives every lens, flash and sensor a stable id and never derives hardware from case settings', () => {
    const ph = phoneOf('samsung-galaxy-s26-ultra');
    const ids = cameraComponents(ph).map((c) => c.id);
    // 1:1 Samsung sheet: right column = two-window sensor ring, flash, periscope ring (lens 4)
    expect([...ids].sort()).toEqual(['flash-1', 'lens-1', 'lens-2', 'lens-3', 'lens-4', 'module', 'sensor-1']);
    const a = layout(design(ph.id)).components;
    const b = layout(design(ph.id, { cameraClearance: 2.5, cameraShape: 'circle', cameraOpening: 'separate' })).components;
    expect(b).toEqual(a);
  });
});

describe('independent openings', () => {
  it('enlarging one opening neither resizes nor moves the other openings or the lenses', () => {
    const base = validSeparateS25();
    const l0 = layout(base);
    expect(errors(l0)).toEqual([]);
    const d1 = withField(base, 'cam:lens-2', 'diameter', op(l0, 'cam:lens-2').diameter! + 0.3);
    const l1 = layout(d1);
    for (const o of l0.openings) {
      if (o.id === 'cam:lens-2') continue;
      expect(op(l1, o.id).outline).toEqual(o.outline);
      expect(op(l1, o.id).center).toEqual(o.center);
    }
    expect(op(l1, 'cam:lens-2').diameter).toBeCloseTo(op(l0, 'cam:lens-2').diameter! + 0.3, 6);
    expect(l1.components).toEqual(l0.components);
  });

  it('detects overlapping openings and too-thin separating material instead of merging them', () => {
    const base = validSeparateS25();
    const l0 = layout(base);
    const lens2 = op(l0, 'cam:lens-2');
    // centre distance of lens 1 and 2 minus radii gives the analytic wall (circle rule)
    const c1 = op(l0, 'cam:lens-1');
    const wall = Math.hypot(c1.center[0] - lens2.center[0], c1.center[1] - lens2.center[1]) - c1.diameter! / 2 - lens2.diameter! / 2;
    const thin = layout(withField(base, 'cam:lens-2', 'diameter', lens2.diameter! + 2 * (wall - l0.minWall / 2)));
    expect(errors(thin).map((c) => c.kind)).toContain('min-wall');
    const over = layout(withField(base, 'cam:lens-2', 'diameter', lens2.diameter! + 2 * wall + 1));
    const kinds = errors(over).map((c) => c.kind);
    expect(kinds).toContain('opening-overlap');
    // still two separate openings: nothing was merged
    expect(over.openings.filter((o) => o.id === 'cam:lens-1' || o.id === 'cam:lens-2')).toHaveLength(2);
  });

  it('detects intersections of irregular (non-circular, rotated) openings with polygon distances', () => {
    let d = validSeparateS25();
    d = { ...d, camera: { ...d.camera, openings: { ...d.camera.openings, 'lens-2': { clearance: 0.2, shape: 'rounded-rect', width: 12, height: 26, rotation: 30, cornerRadius: 2 } } } };
    const l = layout(d);
    const e = errors(l).filter((c) => c.openings.includes('cam:lens-2'));
    expect(e.length).toBeGreaterThan(0);
    const { gap } = separation(op(l, 'cam:lens-2').outline, op(l, 'cam:lens-1').outline);
    expect(Math.min(...e.map((c) => c.gap))).toBeLessThan(l.minWall);
    expect(gap).toBeLessThan(l.minWall);
  });

  it('keeps every opening clear of its own hardware (enclosure) and the flash / sensor openings open', () => {
    for (const ph of builtinPhones) {
      for (const mode of ['single', 'separate'] as const) {
        const l = layout(design(ph.id, { cameraOpening: mode }));
        const flashes = l.components.filter((c) => c.kind === 'flash' || c.kind === 'sensor');
        for (const f of flashes) expect(l.openings.some((o) => o.componentIds.includes(f.id)), `${ph.id}/${mode} ${f.id}`).toBe(true);
        for (const o of l.openings) expect(o.clearance, `${ph.id}/${mode} ${o.id}`).toBeGreaterThanOrEqual(0.05 - 1e-6);
      }
    }
    // a diameter smaller than the lens is rejected as an enclosure conflict
    const l = layout(withField(validSeparateS25(), 'cam:lens-1', 'diameter', 8));
    expect(errors(l).map((c) => c.kind)).toContain('enclosure');
  });

  it('keeps the module opening around all of its member hardware and reports openings that run onto the edge', () => {
    const l = layout(design('samsung-galaxy-s25-ultra'));
    const mod = op(l, 'cam:module');
    for (const id of ['lens-1', 'lens-2', 'lens-3']) expect(mod.componentIds).toContain(id);
    // periscope ring well clear of the ring column keeps its own opening (separated camera groups)
    expect(l.openings.some((o) => o.componentIds.includes('lens-4') && o.id !== 'cam:module')).toBe(true);
    // S26 Ultra: the sensor ring joins the island, and the periscope ring is then too close for a printable web, so
    // it joins the one opening instead of producing two openings 0.1 mm apart
    const u = op(layout(design('samsung-galaxy-s26-ultra')), 'cam:module');
    for (const id of ['lens-1', 'lens-2', 'lens-3', 'lens-4', 'sensor-1']) expect(u.componentIds).toContain(id);
    // a flash opening pushed off the flat back is an edge conflict
    const off = layout(withField(design('google-pixel-8', { cameraOpening: 'separate' }), 'cam:flash-1', 'offsetU', 10));
    const kinds = off.conflicts.filter((c) => c.openings.includes('cam:flash-1')).map((c) => c.kind);
    expect(kinds.some((k) => k === 'edge' || k === 'enclosure')).toBe(true);
  });
});

describe('every built-in phone', () => {
  it('builds the default single opening without error conflicts; separate mode is valid or reported unavailable', () => {
    const bad: string[] = [];
    for (const ph of builtinPhones) {
      const d = design(ph.id);
      const l = layout(d);
      if (errors(l).length) bad.push(`${ph.id}: ${errors(l)[0].message}`);
      const modes = cameraModeAvailability(d, ph, TPU, null);
      const sep = layout(design(ph.id, { cameraOpening: 'separate' }));
      expect(modes.separate.available, ph.id).toBe(errors(sep).length === 0);
      if (!modes.separate.available) expect(modes.separate.reason).toBeTruthy();
      const shapes = cameraShapeAvailability(d, ph, TPU, null);
      expect(shapes.match.available, `${ph.id} match`).toBe(true);
    }
    expect(bad).toEqual([]);
  });

  it('disables shapes that collide with other openings, with a reason', () => {
    const ph = phoneOf('samsung-galaxy-s25');
    const s = cameraShapeAvailability(design(ph.id), ph, TPU, null);
    expect(s.triangle.available).toBe(false);
    expect(s.triangle.reason).toMatch(/Flash|mm/);
    const l = layout(design(ph.id, { cameraShape: 'triangle' }));
    expect(errors(l).length).toBeGreaterThan(0);
  });

  it('is fast enough to run on every edit', () => {
    const t0 = performance.now();
    let n = 0;
    for (const ph of builtinPhones) { layout(design(ph.id)); layout(design(ph.id, { cameraOpening: 'separate' })); n += 2; }
    expect((performance.now() - t0) / n).toBeLessThan(15);
  });
});

describe('materials, printers and minimum wall', () => {
  it('derives the minimum separating wall from nozzle and material, not a universal constant', () => {
    const p06 = builtinPrinters.find((p) => p.nozzle >= 0.6);
    const a = minWallFor(TPU, null).minWall;
    expect(a).toBeGreaterThanOrEqual(0.9);
    if (p06) expect(minWallFor(TPU, p06).minWall).toBeGreaterThan(a);
    expect(minWallFor({ ...PLA, minWall: 3 }, null).minWall).toBeCloseTo(1.5, 6);
  });

  it('changing the material does not move camera openings', () => {
    const a = layout(design('samsung-galaxy-s25-ultra'), TPU);
    const b = layout(design('samsung-galaxy-s25-ultra'), PLA);
    expect(b.openings.map((o) => o.center)).toEqual(a.openings.map((o) => o.center));
    expect(op(b, 'cam:module').outline).toEqual(op(a, 'cam:module').outline);
  });
});

describe('intentional combined openings', () => {
  it('combines conflicting lens openings only when the user asks for it, and the result clears every lens', () => {
    const d0 = design('google-pixel-8', { cameraOpening: 'separate' });
    expect(errors(layout(d0)).some((c) => c.openings.includes('cam:lens-1') && c.openings.includes('cam:lens-2'))).toBe(true);
    const d1 = { ...d0, camera: { ...d0.camera, combined: [['lens-1', 'lens-2']] } };
    const l = layout(d1);
    const comb = op(l, 'cam:combined-1');
    expect(comb.componentIds).toEqual(expect.arrayContaining(['lens-1', 'lens-2']));
    expect(errors(l).filter((c) => c.openings.includes('cam:combined-1'))).toEqual([]);
    for (const c of l.components.filter((x) => x.id === 'lens-1' || x.id === 'lens-2')) expect(containsConvex(comb.outline, [c.center])).toBe(true);
    expect(area(comb.outline)).toBeGreaterThan(0);
  });
});

describe('persistence, ranges and edit guarding', () => {
  it('per-opening overrides survive save and reload', () => {
    const d = withField(withField(validSeparateS25(), 'cam:lens-2', 'offsetU', 0.1), 'cam:flash-1', 'clearance', 0.7);
    const reloaded = designSchema.parse(JSON.parse(JSON.stringify(d)));
    expect(reloaded.camera).toEqual(d.camera);
    expect(layout(reloaded).openings).toEqual(layout(d).openings);
  });

  it('computes the valid adjustment range from the real conflicts', () => {
    const d = validSeparateS25();
    const ph = phoneOf(d.phoneId);
    const r = cameraFieldRange(d, ph, TPU, null, 'cam:lens-2', 'diameter');
    const hw = layout(d).components.find((c) => c.id === 'lens-2')!.width;
    expect(r.min).toBeGreaterThanOrEqual(hw + 0.1 - 1e-3);
    expect(r.max).toBeGreaterThan(r.min);
    expect(r.reason).toBeTruthy();
    const at = errors(layout(withField(d, 'cam:lens-2', 'diameter', r.max))).filter((c) => c.openings.includes('cam:lens-2'));
    const past = errors(layout(withField(d, 'cam:lens-2', 'diameter', r.max + 0.05))).filter((c) => c.openings.includes('cam:lens-2'));
    expect(at).toEqual([]);
    expect(past.length).toBeGreaterThan(0);
  });

  it('rejects committed edits that introduce a conflict and keeps the last valid design', () => {
    const d = validSeparateS25();
    const big = setDesignValue(d, 'camera.openings.lens-2.diameter', 30);
    expect(big.ok).toBe(true);
    if (!big.ok) return;
    const g = guardEdit(d, big.design);
    expect(g.ok).toBe(false);
    const small = setDesignValue(d, 'camera.openings.lens-2.diameter', layout(d).openings.find((o) => o.id === 'cam:lens-2')!.diameter! + 0.05);
    expect(small.ok && guardEdit(d, small.design).ok).toBe(true);
  });
});
