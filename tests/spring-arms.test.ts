/**
 * Retention of thin phones in PLA: spring arms in the long walls, lips only on the straight ends.
 * Calculations and geometry only; the hold itself still needs a printed test (docs/PLA-RETENTION.md).
 */
import { describe, expect, it } from 'vitest';
import { builtinPhones } from '@/data/phones';
import { builtinMaterials } from '@/data/materials';
import { createDefaultDesign } from '@/data/defaults';
import { exportMeshes, generate, exportBlockers } from '@/engine/pipeline';
import { buildCase } from '@/engine/geometry/case';
import { computeDimensions, resolveConstruction } from '@/engine/geometry/construction';
import { armSection, notchPosition } from '@/engine/geometry/springArms';
import { QUALITY } from '@/engine/geometry/shapes';
import { analyzeMechanics, MIN_RIGID_ENGAGEMENT } from '@/engine/validation/mechanics';
import { guardEdit } from '@/engine/validation/editGuard';
import { fileDefects } from '@/engine/geometry/mesh';
import type { Design } from '@/types/design';
import { input, wasmP } from './helpers';

/** the 13 phones whose fixed lip keeps less than 0.15 mm on a phone that has slid to one side (PLA, default design) */
export const MARGINAL = ['apple-iphone-12-pro-max', 'apple-iphone-12-pro', 'apple-iphone-12', 'apple-iphone-12-mini', 'apple-iphone-se-3',
  'samsung-galaxy-s26-plus', 'samsung-galaxy-s26', 'samsung-galaxy-s26-fe', 'samsung-galaxy-s25-plus', 'samsung-galaxy-s25', 'samsung-galaxy-s25-fe', 'samsung-galaxy-a56', 'samsung-galaxy-a36'];
const PLA = builtinMaterials.find((m) => m.id === 'pla')!;
const solve = (phoneId: string, materialId = 'pla', over: Partial<Design> = {}) => {
  const design = createDefaultDesign({ phoneId, materialId, ...over });
  const phone = builtinPhones.find((p) => p.id === phoneId)!;
  const material = builtinMaterials.find((m) => m.id === materialId)!;
  const { dims, resolved } = resolveConstruction(design, phone, material);
  return { design, phone, material, dims, resolved, checks: analyzeMechanics(design, phone, material, null, dims, resolved).checks };
};

describe('which cases get spring arms', () => {
  it('exactly the 13 marginal phones in PLA (default design)', () => {
    const got = builtinPhones.filter((p) => solve(p.id).resolved.springArms).map((p) => p.id);
    expect(got.sort()).toEqual([...MARGINAL].sort());
  });
  it('TPU and PETG keep their construction on every phone', () => {
    for (const p of builtinPhones) for (const m of ['tpu-95a', 'tpu-85a', 'petg']) {
      const r = solve(p.id, m);
      expect(r.resolved.springArms, `${p.id}/${m}`).toBeUndefined();
      expect(r.dims.lipOverhang).toBe(computeDimensions(r.design, r.phone, r.material, r.resolved.mode === 'rigid').lipOverhang);
    }
  });
  it('phones whose ends are not held at all stay refused in PLA', () => {
    for (const id of ['apple-iphone-air', 'samsung-galaxy-s25-edge']) {
      const r = solve(id);
      expect(r.resolved.springArms).toBeUndefined();
      expect(r.checks.find((c) => c.id === 'mech-hold')!.status).toBe('fail');
    }
  });
});

describe('layout and calculated load of the arms', () => {
  it.each(MARGINAL)('%s: one arm per long side, clear of buttons, relief, notch and corners; strain within the limit', (id) => {
    const { design, phone, dims, resolved, checks } = solve(id);
    const arms = resolved.springArms!;
    expect(arms.map((a) => a.side).sort()).toEqual(['left', 'right']);
    const notch = notchPosition(design, phone, resolved);
    for (const a of arms) {
      const clear = (lo: number, hi: number, gap: number) => expect(a.y1 + gap <= lo || a.y0 - gap >= hi, `${a.side} ${a.y0}..${a.y1} vs ${lo}..${hi}`).toBe(true);
      for (const b of phone.buttons.filter((x) => x.side === a.side)) { const y = dims.H / 2 - b.fromTop; clear(y - b.length / 2 - 1, y + b.length / 2 + 1, 2.9); }
      for (const s of resolved.reliefSpans.filter((x) => x.side === a.side)) clear(s.y0, s.y1, 9.9);
      if (notch?.side === a.side) clear(notch.y - design.construction.relief.notchWidth / 2, notch.y + design.construction.relief.notchWidth / 2, 3.9);
      expect(Math.max(Math.abs(a.y0), Math.abs(a.y1))).toBeLessThanOrEqual(dims.H / 2 - dims.R - 8 + 1e-6);
      expect(a.strain).toBeLessThanOrEqual(0.6 * PLA.allowableStrain + 1e-9);
      expect(a.overhang - Math.max(dims.cx, dims.cy)).toBeCloseTo(0.4, 6);
    }
    expect(dims.lipOverhang - dims.cy).toBeGreaterThanOrEqual(MIN_RIGID_ENGAGEMENT);
    expect(checks.find((c) => c.id === 'mech-insertion')!.status).toBe('pass');
    expect(checks.find((c) => c.id === 'mech-hold')!.status).toBe('pass');
    // a calculation is not a test result: the arms stay "review" until a printed sample confirms them
    expect(checks.find((c) => c.id === 'mech-arms')).toMatchObject({ status: 'review', detail: expect.stringMatching(/Not confirmed by a printed test/) });
  });
  it('the section model agrees with a plain rectangle when there is no rounding or foot to speak of', () => {
    const s = armSection({ B: 0.0001, t: 2, zTop: 10, e: 0, c: 0 }, 'flat', 1);
    expect(s.inertia).toBeGreaterThan((10 * 2 ** 3 / 12) * 0.96);
    expect(s.inertia).toBeLessThan((10 * 2 ** 3 / 12) * 1.01);
  });
});

describe('geometry', () => {
  it.each(MARGINAL)('%s: one closed solid, no collision with the phone, hooks over the screen edge, exportable', async (id) => {
    const wasm = await wasmP;
    const d = createDefaultDesign({ phoneId: id, materialId: 'pla' });
    expect(exportBlockers(generate(wasm, input(d)))).toEqual([]);
    const { dims, resolved } = solve(id);
    const i = input(d, 'final');
    const b = buildCase(wasm, QUALITY.final, d, i.phone, dims, resolved, i.fonts, 'final');
    expect(b.combined.decompose().length).toBe(1);
    expect(b.combined.intersect(b.parts.find((x) => x.id === 'phone')!.m).volume()).toBeLessThan(0.01);
    for (const a of resolved.springArms!) {
      const sg = a.side === 'right' ? 1 : -1;
      const at = (y: number, x: number, z = dims.zTop - 0.6) => b.combined.intersect(wasm.Manifold.cube([0.1, 0.5, 0.1], true).translate([sg * x, y, z])).volume() > 1e-4;
      expect(at((a.hookY0 + a.hookY1) / 2, dims.W / 2 - a.overhang + 0.1), 'hook').toBe(true);
      expect(at((a.y0 + a.hookY0) / 2, dims.W / 2 - 0.1), 'no lip beside the hook').toBe(false);
      expect(at(a.y1 - 0.5, dims.Wo / 2 - dims.t / 2, dims.T / 2), 'slit is open').toBe(false);
      expect(at((a.y0 + a.y1) / 2, dims.Wc / 2 - 1.7, -dims.B / 2), 'floor slot is open').toBe(false);
      expect(at((a.y0 + a.y1) / 2, dims.Wc / 2 - 0.5, -dims.B / 2), 'foot under the wall').toBe(true);
    }
    const m = exportMeshes(wasm, i);
    expect(fileDefects(m.combined)).toMatchObject({ openEdges: 0, degenerate: 0 });
  }, 120000);

  it('going in at an angle the phone meets far less rigid material than with the lip on the corners', async () => {
    const wasm = await wasmP;
    const { design, dims, resolved } = solve('samsung-galaxy-s25');
    const i = input(design);
    const blocked = (arms: boolean) => {
      const k = arms ? resolved : { ...resolved, springArms: undefined };
      const d = arms ? dims : computeDimensions(design, i.phone, i.material, true);
      const b = buildCase(wasm, QUALITY.preview, design, i.phone, d, k, i.fonts, 'preview');
      const phone = b.parts.find((x) => x.id === 'phone')!.m;
      const zone = (x0: number, x1: number, y0: number, y1: number) => wasm.Manifold.cube([x1 - x0, y1 - y0, 100], false).translate([x0, y0, -50]);
      // what is allowed to bend: the top wall between the corners, and the arms
      const flexible = [zone(-(d.W / 2 - d.R), d.W / 2 - d.R, d.H / 2 - 4, d.H / 2 + 10), ...(k.springArms ?? []).map((a) => zone(a.side === 'right' ? 25 : -60, a.side === 'right' ? 60 : -25, a.y0, a.y1))];
      const stiff = b.combined.subtract(wasm.Manifold.union(flexible));
      let best = Infinity;
      for (let dy = -0.3; dy <= 0.31; dy += 0.1) for (let dz = 0; dz <= 0.61; dz += 0.2)
        best = Math.min(best, stiff.intersect(phone.translate([0, d.H / 2, 0]).rotate([1, 0, 0]).translate([0, -d.H / 2 + dy, dz])).volume());
      return best;
    };
    const before = blocked(false), after = blocked(true);
    expect(before).toBeGreaterThan(10);
    expect(after).toBeLessThan(1);
  }, 180000);
});

describe('edits cannot take the hold away', () => {
  const d = createDefaultDesign({ phoneId: 'samsung-galaxy-s25', materialId: 'pla' });
  it('a fit clearance that frees the phone is refused; a small one is accepted', () => {
    expect(guardEdit(d, { ...d, fit: { ...d.fit, clearanceX: 0.05 } }).ok).toBe(true);
    const r = guardEdit(d, { ...d, fit: { ...d.fit, clearanceX: 0.3 } });
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toMatch(/would not be held/);
  });
  it('the same clearance is fine in TPU', () => {
    const t = { ...d, materialId: 'tpu-95a' };
    expect(guardEdit(t, { ...t, fit: { ...t.fit, clearanceX: 0.3 } }).ok).toBe(true);
  });
});
