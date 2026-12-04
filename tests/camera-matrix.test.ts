/**
 * Camera matrix: every builtin phone × every global shape × single/separate × clearance and ring width at their
 * limits × flexible/rigid material × no printer / 0.6 mm-nozzle printer.
 *
 * Invariants (measured INDEPENDENTLY of the engine's own distance code, by brute-force segment distance):
 *  - a layout reported valid has no pair of openings closer than its minWall, and every opening clears its hardware;
 *  - a layout with a measured violation must be reported invalid (no silent merges, no hidden thin walls);
 *  - openings only ever group components the hardware rule groups, or the user combined on purpose;
 *  - in individual mode, changing one opening never changes another opening's outline.
 */
import { describe, expect, it } from 'vitest';
import { builtinPhones } from '@/data/phones';
import { builtinMaterials } from '@/data/materials';
import { builtinPrinters } from '@/data/printers';
import { createDefaultDesign } from '@/data/defaults';
import { cameraFieldRange, resolveCameraLayout, withField } from '@/engine/camera/layout';
import { CAMERA_FIXTURES } from '@/data/phones/fixtures';
import { CAMERA_SHAPES, type Design } from '@/types/design';
import type { CameraLayoutResult, Vec2 } from '@/types/camera';

const segDist = (p: Vec2, a: Vec2, b: Vec2) => {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};
const inside = (p: Vec2, poly: Vec2[]) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
/** boundary distance between two polygons; negative (−1) if they intersect / one contains the other */
function gap(A: Vec2[], B: Vec2[]): number {
  if (A.some((p) => inside(p, B)) || B.some((p) => inside(p, A))) return -1;
  let m = Infinity;
  for (const p of A) for (let i = 0; i < B.length; i++) m = Math.min(m, segDist(p, B[i], B[(i + 1) % B.length]));
  for (const p of B) for (let i = 0; i < A.length; i++) m = Math.min(m, segDist(p, A[i], A[(i + 1) % A.length]));
  return m;
}

const tpu = builtinMaterials.find((m) => m.id === 'tpu-95a')!;
const pla = builtinMaterials.find((m) => m.id === 'pla')!;
const bigNozzle = builtinPrinters.find((p) => p.nozzle >= 0.6) ?? { ...builtinPrinters[0], nozzle: 0.6 };
const TOL = 0.02; // polygon tessellation of the engine's outlines

function violations(l: CameraLayoutResult): string[] {
  const out: string[] = [];
  const o = l.openings;
  for (let i = 0; i < o.length; i++)
    for (let j = i + 1; j < o.length; j++) {
      const g = gap(o[i].outline, o[j].outline);
      if (g < l.minWall - TOL) out.push(`${o[i].id}/${o[j].id} wall ${g.toFixed(2)} < ${l.minWall}`);
    }
  for (const op of o) if (op.clearance < 0) out.push(`${op.id} does not clear its hardware (${op.clearance.toFixed(2)})`);
  return out;
}

describe('camera matrix (layout level, all phones)', () => {
  // one test per phone: short synchronous blocks keep the test runner responsive
  it.each(builtinPhones.map((p) => [p.id, p] as const))('%s: valid layouts are really valid; measured violations are always reported', (_id, phone) => {
    const problems: string[] = [];
    let cases = 0, valid = 0;
    {
      for (const cameraShape of CAMERA_SHAPES)
        for (const cameraOpening of ['single', 'separate'] as const)
          for (const cameraClearance of [0.2, 3])
            for (const cameraRingWidth of [0.8, 4])
              for (const material of [tpu, pla])
                for (const printer of [null, bigNozzle]) {
                  const d = createDefaultDesign({ phoneId: phone.id, materialId: material.id });
                  const design: Design = { ...d, params: { ...d.params, cameraShape, cameraOpening, cameraClearance, cameraRingWidth } };
                  const l = resolveCameraLayout(design, phone, material, printer);
                  cases++;
                  const v = violations(l);
                  if (l.valid) valid++;
                  if (l.valid && v.length) problems.push(`${phone.id}/${cameraShape}/${cameraOpening}/c${cameraClearance}/r${cameraRingWidth}/${material.id}/${printer ? 'n0.6' : 'none'}: reported valid but ${v[0]}`);
                  // no opening may span components of different groups unless combined (combined is empty here)
                  const ids = l.openings.flatMap((op) => op.componentIds);
                  if (new Set(ids).size !== ids.length) problems.push(`${phone.id}: a component is in two openings`);
                }
    }
    if (problems.length) console.error(problems.slice(0, 30).join('\n'));
    expect(problems).toEqual([]);
    expect(cases).toBe(CAMERA_SHAPES.length * 32);
    expect(valid, "at least one configuration of this phone is buildable").toBeGreaterThan(0);
  });

  it('every phone has a valid default single-opening design (TPU and PLA)', () => {
    const bad: string[] = [];
    for (const phone of builtinPhones)
      for (const material of [tpu, pla]) {
        const l = resolveCameraLayout(createDefaultDesign({ phoneId: phone.id, materialId: material.id }), phone, material, null);
        if (!l.valid) bad.push(`${phone.id}/${material.id}: ${l.conflicts.filter((c) => c.severity === 'error').map((c) => c.message)[0]}`);
      }
    expect(bad).toEqual([]);
  });

  it('material changes never move or resize camera openings', () => {
    for (const phone of builtinPhones) {
      const a = resolveCameraLayout(createDefaultDesign({ phoneId: phone.id, materialId: 'tpu-95a' }), phone, tpu, null);
      const b = resolveCameraLayout(createDefaultDesign({ phoneId: phone.id, materialId: 'pla' }), phone, pla, null);
      expect(b.openings.map((o) => [o.id, o.center, o.width, o.height]), phone.id).toEqual(a.openings.map((o) => [o.id, o.center, o.width, o.height]));
    }
  });

  it('individual mode: enlarging one opening up to its valid maximum leaves every other opening unchanged', () => {
    const failures: string[] = [];
    for (const fx of CAMERA_FIXTURES) {
      const phone = fx.profile;
      const base0 = createDefaultDesign({ phoneId: phone.id });
      const base: Design = { ...base0, params: { ...base0.params, cameraOpening: 'separate', cameraClearance: 0.2 }, camera: { ...base0.camera, adjust: 'individual' } };
      const l0 = resolveCameraLayout(base, phone, tpu, null);
      for (const op of l0.openings) {
        const field = op.shape === 'circle' ? 'diameter' : 'width';
        const r = cameraFieldRange(base, phone, tpu, null, op.id, field);
        if (!(r.max > r.min)) continue;
        const l1 = resolveCameraLayout(withField(base, op.id, field, r.max), phone, tpu, null);
        for (const other of l0.openings) {
          if (other.id === op.id) continue;
          const after = l1.openings.find((x) => x.id === other.id);
          if (!after || JSON.stringify(after.outline) !== JSON.stringify(other.outline)) failures.push(`${phone.id}: ${op.id}→${field}=${r.max} changed ${other.id}`);
        }
        // the range maximum itself must not introduce an error conflict that the base did not have
        const before = new Set(l0.conflicts.filter((c) => c.severity === 'error').map((c) => c.id));
        const added = l1.conflicts.filter((c) => c.severity === 'error' && !before.has(c.id));
        if (added.length) failures.push(`${phone.id}: ${op.id} ${field} max ${r.max} introduces ${added[0].message}`);
      }
    }
    if (failures.length) console.error(failures.slice(0, 20).join('\n'));
    expect(failures).toEqual([]);
  });

  // QA-020: an opening that is already in conflict must stay editable towards a repair (the range used to collapse
  // to the current value, so the UI clamped every input and the conflict could not be fixed from the field).
  it('openings in conflict keep a usable range whose ends never add a new error conflict', () => {
    const failures: string[] = [];
    let conflicted = 0;
    for (const phone of builtinPhones) {
      const base0 = createDefaultDesign({ phoneId: phone.id });
      const base: Design = { ...base0, params: { ...base0.params, cameraOpening: 'separate' }, camera: { ...base0.camera, adjust: 'individual' } };
      const l0 = resolveCameraLayout(base, phone, tpu, null);
      const errIds = new Set(l0.conflicts.filter((c) => c.severity === 'error').map((c) => c.id));
      for (const op of l0.openings) {
        if (!l0.conflicts.some((c) => c.severity === 'error' && c.openings.includes(op.id))) continue;
        conflicted++;
        const field = op.shape === 'circle' ? 'diameter' : 'width';
        const r = cameraFieldRange(base, phone, tpu, null, op.id, field);
        if (!(r.max > r.min)) { failures.push(`${phone.id}: ${op.id} ${field} range collapsed at ${r.min}`); continue; }
        for (const v of [r.min, r.max]) {
          const added = resolveCameraLayout(withField(base, op.id, field, v), phone, tpu, null).conflicts.filter((c) => c.severity === 'error' && !errIds.has(c.id));
          if (added.length) failures.push(`${phone.id}: ${op.id} ${field}=${v} adds ${added[0].id}`);
        }
      }
    }
    if (failures.length) console.error(failures.slice(0, 20).join('\n'));
    expect(conflicted).toBeGreaterThan(0);
    expect(failures).toEqual([]);
  });

  it('QA-020 repro: Galaxy S25 Ultra lens 1 can be shrunk to clear its min-wall conflict', () => {
    const phone = builtinPhones.find((p) => p.id === 'samsung-galaxy-s25-ultra')!;
    const base0 = createDefaultDesign({ phoneId: phone.id });
    const base: Design = { ...base0, params: { ...base0.params, cameraOpening: 'separate' }, camera: { ...base0.camera, adjust: 'individual' } };
    const l0 = resolveCameraLayout(base, phone, tpu, null);
    const lens1 = l0.openings.find((o) => o.id === 'cam:lens-1')!;
    const before = l0.conflicts.filter((c) => c.severity === 'error' && c.openings.includes(lens1.id));
    expect(before.length).toBeGreaterThan(0);
    const r = cameraFieldRange(base, phone, tpu, null, lens1.id, 'diameter');
    expect(r.min).toBeLessThan(lens1.width);
    const after = resolveCameraLayout(withField(base, lens1.id, 'diameter', r.min), phone, tpu, null)
      .conflicts.filter((c) => c.severity === 'error' && c.openings.includes(lens1.id) && c.kind === 'min-wall');
    expect(after.length).toBeLessThan(before.filter((c) => c.kind === 'min-wall').length);
  });
});

describe('combineGroups (QA-021)', () => {
  it('combining a conflicting pair on every phone leaves the combined opening without overlap / min-wall errors to other independent openings', async () => {
    const { combineGroups } = await import('@/engine/camera/layout');
    const failures: string[] = [];
    let tried = 0;
    for (const phone of builtinPhones) {
      const d0 = createDefaultDesign({ phoneId: phone.id });
      const d: Design = { ...d0, params: { ...d0.params, cameraOpening: 'separate' } };
      const l = resolveCameraLayout(d, phone, tpu, null);
      const byId = new Map(l.openings.map((o) => [o.id, o]));
      const c = l.conflicts.find((x) => x.severity === 'error' && ['opening-overlap', 'min-wall', 'surround-overlap'].includes(x.kind)
        && x.openings.length >= 2 && x.openings.every((id) => byId.get(id) && byId.get(id)!.kind !== 'module' && byId.get(id)!.kind !== 'combined'));
      if (!c) continue;
      tried++;
      const groups = combineGroups(d, phone, tpu, null, c.openings.flatMap((id) => byId.get(id)!.componentIds));
      const flat = groups.flat();
      if (new Set(flat).size !== flat.length) failures.push(`${phone.id}: component in two groups`);
      const l2 = resolveCameraLayout({ ...d, camera: { ...d.camera, combined: groups } }, phone, tpu, null);
      const comb = new Set(l2.openings.filter((o) => o.kind === 'combined').map((o) => o.id));
      const left = l2.conflicts.filter((x) => x.severity === 'error' && ['opening-overlap', 'min-wall', 'surround-overlap'].includes(x.kind)
        && x.openings.some((id) => comb.has(id)) && x.openings.every((id) => l2.openings.find((o) => o.id === id)?.kind !== 'module'));
      if (left.length) failures.push(`${phone.id}: ${left[0].message}`);
    }
    if (failures.length) console.error(failures.slice(0, 20).join('\n'));
    expect(tried).toBeGreaterThan(0);
    expect(failures).toEqual([]);
  });
});

describe('QA-011 regression: separate lenses at clearance 3.0 mm + lens protector 1.0 mm', () => {
  it.each(['samsung-galaxy-s25-ultra', 'motorola-edge-50-ultra'])('%s: the solid is manifold, or export is blocked', async (id) => {
    const { generate, exportBlockers } = await import('@/engine/pipeline');
    const { input, wasmP } = await import('./helpers');
    const wasm = await wasmP;
    const d0 = createDefaultDesign({ phoneId: id });
    const d: Design = { ...d0, params: { ...d0.params, cameraOpening: 'separate', cameraClearance: 3 }, fit: { ...d0.fit, cameraProtector: 1 } };
    const r = generate(wasm, input(d));
    const watertight = r.checks.find((c) => c.id === 'watertight')?.status;
    console.info(`QA-011 ${id}: watertight=${watertight}, cameraValid=${r.camera?.valid}, blockers=${exportBlockers(r).length}`);
    if (watertight !== 'pass') expect(exportBlockers(r).length, `${id}: non-manifold but exportable`).toBeGreaterThan(0);
    else expect(watertight).toBe('pass');
  }, 120_000);
});
