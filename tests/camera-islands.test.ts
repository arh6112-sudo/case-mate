/** Custom phones with several camera islands, ellipses and turned parts: openings, contours, separate parts, files, refusals. */
import { beforeAll, describe, expect, it } from 'vitest';
import { exportMeshes, generate, getWasm } from '@/engine/pipeline';
import { exportBlockers } from '@/engine/validation/exportBlockers';
import { validatePhoneProfile } from '@/engine/validation/phoneProfile';
import { hwPoly, cameraComponents, resolveCameraLayout } from '@/engine/camera/layout';
import { containsConvex, separation } from '@/engine/camera/geom2d';
import { fileDefects } from '@/engine/geometry/mesh';
import { createDefaultDesign } from '@/data/defaults';
import { findMaterial } from '@/data/registry';
import { designSchema, type Design } from '@/types/design';
import { phoneProfileSchema, type PhoneProfile } from '@/types/profiles';
import type { Wasm } from '@/engine/geometry/manifold';

const phone = (o: Record<string, unknown>): PhoneProfile => phoneProfileSchema.parse({
  id: 'custom-islands', brand: 'Custom', model: 'Islands', year: 2026, verification: 'demonstration', custom: true, sourceNote: 'test',
  body: { width: 76, height: 160, thickness: 8.4, cornerRadius: 10, edgeRadius: 1.6 },
  camera: { u: -19, v: 60, width: 24, height: 24, cornerRadius: 6, bump: 2.2, plateau: 1.4, lenses: [{ u: -19, v: 60, d: 14 }] },
  buttons: [{ id: 'pwr', kind: 'power', side: 'right', fromTop: 60, length: 12 }], bottom: [{ id: 'usb', kind: 'usb-c', x: 0, width: 9.2, height: 3.6 }], tolerance: 0.15, ...o,
});
const PHONES: Record<string, PhoneProfile> = {
  'two islands side by side': phone({ extraIslands: [{ u: 17, v: 60, width: 22, height: 22, cornerRadius: 11, bump: 1.8, lenses: [{ u: 17, v: 60, d: 13 }] }] }),
  'three islands, different heights': phone({ extraIslands: [{ u: -19, v: 30, width: 20, height: 20, cornerRadius: 4, bump: 1.2, lenses: [{ u: -19, v: 30, d: 11 }] }, { u: 16, v: 52, width: 14, height: 34, cornerRadius: 7, bump: 2.8, lenses: [{ u: 16, v: 61, d: 9 }, { u: 16, v: 44, d: 9 }] }] }),
  'elliptical island': phone({ camera: { u: -14, v: 58, width: 40, height: 26, cornerRadius: 1, shape: 'ellipse', bump: 2.4, plateau: 1.6, lenses: [{ u: -21, v: 58, d: 11 }, { u: -7, v: 58, d: 11 }] } }),
  'turned island with an oval sensor and a turned pill flash': phone({ camera: { u: -12, v: 54, width: 34, height: 18, cornerRadius: 6, rotation: 35, bump: 2, plateau: 1.4, lenses: [{ u: -12, v: 54, d: 12 }] },
    backFeatures: [{ kind: 'sensor', u: 16, v: 62, d: 9, shape: 'ellipse', w: 9, h: 5, rotation: 20 }, { kind: 'flash', u: 18, v: 40, d: 10, shape: 'pill', w: 10, h: 4, rotation: -30 }] }),
  'rectangular and oval lenses without an island': phone({ camera: { u: -10, v: 58, width: 40, height: 16, cornerRadius: 5, bump: 1.6, layout: 'rings', lenses: [{ u: -20, v: 58, d: 14, shape: 'rounded-rect', w: 14, h: 10, cornerRadius: 2 }, { u: 0, v: 58, d: 13, shape: 'ellipse', w: 13, h: 9, rotation: 90 }] } }),
  'main island and a turned second one at the edge': phone({ extraIslands: [{ u: 22, v: 58, width: 26, height: 14, cornerRadius: 7, rotation: 90, bump: 2, lenses: [{ u: 22, v: 64, d: 9 }, { u: 22, v: 52, d: 9 }] }] }),
};
let wasm: Wasm;
beforeAll(async () => { wasm = await getWasm(); });
const design = (p: PhoneProfile, materialId: string, o: Partial<Design> = {}, mode: 'single' | 'separate' = 'single') => { const d = createDefaultDesign({ phoneId: p.id, phone: p, materialId, ...o }); d.params = { ...d.params, cameraOpening: mode }; return d; };
const input = (d: Design, quality: 'preview' | 'final' = 'preview') => ({ design: d, phone: d.phone!, material: findMaterial(d.materialId), printer: null, fonts: {}, quality });

describe.each(Object.entries(PHONES))('%s', (_n, p) => {
  it('is a valid phone, and every opening clears its hardware by the same distance all round', () => {
    expect(validatePhoneProfile(p).errors).toEqual([]);
    for (const mode of ['single', 'separate'] as const) {
      const l = resolveCameraLayout(design(p, 'petg', {}, mode), p, findMaterial('petg'), null);
      expect(l.conflicts.filter((c) => c.severity === 'error').map((c) => c.message), mode).toEqual([]);
      const comps = new Map(cameraComponents(p).map((c) => [c.id, c]));
      for (const o of l.openings) for (const id of o.componentIds) if (comps.get(id)!.kind !== 'module' || mode === 'single') expect(containsConvex(o.outline, hwPoly(comps.get(id)!), 1e-3), `${mode} ${o.id} ${id}`).toBe(true);
      const covered = new Set(l.openings.flatMap((o) => o.componentIds));
      for (const c of comps.values()) if (c.kind !== 'module') expect(covered.has(c.id), c.id).toBe(true);
    }
  });
  it.each([['tpu-95a', 'single', false], ['pla', 'single', false], ['petg', 'single', true], ['tpu-95a', 'single', true], ['petg', 'separate', false], ['pla', 'separate', true]] as const)('%s, %s opening, separate parts %s: printable, closed contours, clean file', (m, mode, parts) => {
    // known limit of the lens-ring joint, also with round lenses: the check refuses it with a reason (handed to the ring-joint work)
    if (parts && mode === 'separate' && p.camera.layout === 'rings') { expect(exportBlockers(generate(wasm, input(design(p, m, { assembly: { enabled: true, components: {} } }, mode)))).join(' ')).toMatch(/Camera pocket wall is open/); return; }
    const d = design(p, m, parts ? { assembly: { enabled: true, components: {} } } : {}, mode);
    const r = generate(wasm, input(d));
    expect(exportBlockers(r)).toEqual([]);
    expect(r.checks.find((c) => c.id === 'camera-contour')?.status ?? 'pass').toBe('pass');
    const x = exportMeshes(wasm, input(d, 'final'));
    const f = fileDefects(x.combined); expect([f.openEdges, f.degenerate]).toEqual([0, 0]);
    for (const c of x.assembly?.components ?? []) { const q = fileDefects(c.mesh); expect([q.openEdges, q.degenerate], c.id).toEqual([0, 0]); }
    if (parts && p.extraIslands) expect(r.assembly!.components.length + r.assembly!.unavailable.length).toBeGreaterThan(p.extraIslands.length);
  }, 120_000);
});

describe('refusals and storage', () => {
  const two = PHONES['two islands side by side'];
  const errors = (o: Record<string, unknown>) => validatePhoneProfile({ ...two, ...o }).errors.join(' ');
  it('explains what is impossible', () => {
    expect(errors({ extraIslands: [{ ...two.extraIslands![0], u: -2 }] })).toMatch(/Camera island 1 and Camera island 2 overlap/);
    expect(errors({ extraIslands: [{ ...two.extraIslands![0], lenses: [{ u: 17, v: 45, d: 13 }] }] })).toMatch(/lies outside camera island 2/);
    expect(errors({ extraIslands: [{ ...two.extraIslands![0], u: 30 }] })).toMatch(/Camera island 2 extends beyond the phone body/);
    expect(errors({ backFeatures: [{ kind: 'flash', u: 6, v: 60, d: 5 }] })).toMatch(/straddles the edge of camera island 2/);
    // fits upright, not when turned
    const bar = { ...two.extraIslands![0], width: 30, height: 8, cornerRadius: 4, v: 20, u: 0, lenses: [{ u: 0, v: 20, d: 6 }] };
    expect(errors({ extraIslands: [bar] })).toBe('');
    expect(errors({ extraIslands: [bar, { ...bar, v: 30, rotation: 90, lenses: [{ u: 0, v: 30, d: 6 }] }] })).toMatch(/overlap/);
  });
  it('islands too close for a printable wall are a conflict of the case, not merged silently', () => {
    const near = { ...two, extraIslands: [{ ...two.extraIslands![0], u: 4.6, lenses: [{ u: 4.6, v: 60, d: 13 }] }] };
    expect(validatePhoneProfile(near).errors).toEqual([]);
    const l = resolveCameraLayout(design(near, 'petg'), near, findMaterial('petg'), null);
    expect(l.conflicts.some((c) => c.severity === 'error' && c.openings.includes('cam:module-2'))).toBe(true);
    expect(separation(l.openings[0].outline, l.openings[1].outline).gap).toBeLessThan(l.minWall);
  });
  it('is stored in the design unchanged', () => { const d = design(two, 'petg'); expect(designSchema.parse(JSON.parse(JSON.stringify(d))).phone).toEqual(two); });
});
