/**
 * Internal prototype: separate camera ring without glue (engine/assembly/ringLock.ts). Checked on the solids: parts in place do
 * not overlap, each one blocks the next, and ring and plate can be put in along a real path. Calculated; nothing was printed.
 */
import { describe, expect, it } from 'vitest';
import { scoped, type M } from '@/engine/geometry/manifold';
import { prism } from '@/engine/geometry/shapes';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildRingLock, buildPressRing, pressRingMeshes, ringLockMeshes, RING_LOCK } from '@/engine/assembly/ringLock';
import { dropToBed } from '@/engine/assembly/testPieces';
import { toBinarySTL } from '@/engine/export/stl';
import { DENSITY } from '@/engine/cost';
import type { MeshData } from '@/types/engine';
// @ts-expect-error untyped ESM helper (plain JS, intentionally independent of the product code)
import { validateBytes } from '../scripts/validate-mesh.mjs';
import { resolveCameraLayout } from '@/engine/camera/layout';
import { createDefaultDesign } from '@/data/defaults';
import { input, wasmP } from './helpers';

const vol = (a: M, b: M) => a.intersect(b).volume();
const log = process.env.LOCK_LOG === '1';

/** turns `m` about a horizontal axis through `at`, so that the side in direction `u` goes up (deg > 0) or down */
const turn = (m: M, at: [number, number], z: number, u: [number, number], deg: number) => {
  const phi = (Math.atan2(u[1], u[0]) * 180) / Math.PI;
  return m.translate([-at[0], -at[1], -z]).rotate([0, 0, -phi]).rotate([0, -deg, 0]).rotate([0, 0, phi]).translate([at[0], at[1], z]);
};
const unit = (v: [number, number]): [number, number] => { const n = Math.hypot(...v); return [v[0] / n, v[1] / n]; };
/** smallest overlap over a set of small shifts */
const easiest = (f: (s: number, z: number) => number, ss: number[], zs: number[]) => { let best = Infinity; for (const s of ss) for (const z of zs) { best = Math.min(best, f(s, z)); if (best < 0.01) return best; } return best; };

describe('ring lock', () => {
  it.each([['apple-iphone-15', 'pla'], ['apple-iphone-15', 'petg'], ['apple-iphone-16-pro', 'pla'], ['apple-iphone-13', 'asa'], ['samsung-galaxy-s21', 'pla'], ['apple-iphone-air', 'petg'], ['apple-iphone-17-pro', 'pla'],
    ['google-pixel-8', 'pla'], ['google-pixel-7-pro', 'petg'], ['apple-iphone-15', 'pla', 'tpu-95a'], ['apple-iphone-air', 'petg', 'tpu-85a']])('%s, case %s, soft ring: %s', async (phoneId, materialId, ringMaterial?: string) => {
    const wasm = await wasmP;
    scoped(() => {
      const i = input(createDefaultDesign({ phoneId, materialId, ...(ringMaterial ? { assembly: { enabled: true, components: { 'main-contour': { materialId: ringMaterial } } } } : {}) }), 'final');
      const k = buildRingLock(wasm, i);
      const tag = `${phoneId} ${materialId} ${ringMaterial ?? ''}`;
      for (const [n, m] of Object.entries({ body: k.body, ring: k.ring, ...Object.fromEntries(k.plates.map((p, x) => ['plate' + x, p])) })) expect(m.decompose().length, `${tag} ${n}`).toBe(1);
      const allPlates = wasm.Manifold.union(k.plates), smooth = k.body.subtract(k.stops);
      // in place: contact only
      const seated = { ringBody: vol(k.ring, k.body), ringPlate: vol(k.ring, allPlates), plateBody: vol(allPlates, k.body), phone: vol(k.ring, k.phone) + vol(allPlates, k.phone) };
      // the ring cannot leave outwards, and not sideways out of the plates
      const pull = { plate: vol(k.ring.translate([0, 0, -0.3]), allPlates), plateOnCase: vol(allPlates.translate([0, 0, -0.3]), k.body), hook: k.info.tilt ? vol(k.ring.translate([0, 0, -0.45]), k.body) : null };
      const perPlate = k.plates.map((p, x) => {
        const back = k.info.slides[x], u = unit(back), bb = p.boundingBox();
        const pts: [number, number][] = [[bb.min[0], bb.min[1]], [bb.max[0], bb.min[1]], [bb.min[0], bb.max[1]], [bb.max[0], bb.max[1]]];
        const ear = pts.reduce((a, c) => (c[0] * u[0] + c[1] * u[1] > a[0] * u[0] + a[1] * u[1] ? c : a));
        const top = bb.max[2];
        return {
          // highest point with all the play there is: the ear meets its roof before the plate reaches the inside face
          highest: top + RING_LOCK.gap, roof: vol(p.translate([0, 0, RING_LOCK.gap + 0.05]), k.body),
          // locked: cannot slide back, not even when it is lifted as far as the phone allows
          locked: vol(p.translate([back[0] * 0.5, back[1] * 0.5, 0]), k.body), lockedLifted: vol(p.translate([back[0] * 0.5, back[1] * 0.5, RING_LOCK.plateTop]), k.stops),
          // sliding in: free apart from the stops, which only the ends of the plate pass
          slide: Math.max(...[1, 0.8, 0.6, 0.4, 0.2].map((t) => vol(p.translate([back[0] * t, back[1] * t, 0]), smooth) + vol(p.translate([back[0] * t, back[1] * t, 0]), k.ring))),
          // putting it in: tilted, ear first
          putIn: [0, 2, 5, 10, 15, 25].map((deg) => easiest((s, z) => { const m = turn(p.translate([back[0] - u[0] * s, back[1] - u[1] * s, z]), ear, -0.7, [-u[0], -u[1]], deg); return vol(m, smooth) + vol(m, k.ring); },
            [0, -0.05, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.15, 1.3, 1.6], deg < 2 ? [0, 0.05, -0.05, 0.1] : [0, 0.05, 0.1, 0.2, 0.3, 0.45, 0.6, 1])),
        };
      });
      // a hard ring goes in tilted, hook first: at every angle there is a position without overlap. A soft ring is bent in.
      const u = k.info.tilt ? unit(k.info.slides[0]) : null;
      const path = !u || k.info.softRing ? [] : [0, 0.5, 1, 2, 3, 5, 8].map((deg) => easiest((s, z) => vol(turn(k.ring, k.info.tilt!, -0.35, u, -deg).translate([u[0] * s, u[1] * s, z]), k.body), [0, 0.1, 0.2, 0.3, 0.45, 0.6, 0.8, 1], [0, -0.05, -0.1, 0.05, 0.1, -0.2, -0.3]));
      const layout = resolveCameraLayout(i.design, i.phone, i.material, i.printer);
      const holes = wasm.CrossSection.union(layout.openings.map((o) => wasm.CrossSection.ofPolygons([o.outline.map(([a, c]) => [-a, c] as [number, number]).reverse()])));
      const optics = vol(wasm.Manifold.union([k.ring, allPlates, k.body]), prism(holes, -60, 0));
      if (log) console.log(tag, JSON.stringify({ info: k.info, seated, pull, perPlate, path, optics, volumes: [k.ring.volume(), allPlates.volume()] }, (_k, v) => (typeof v === 'number' ? +v.toFixed(2) : v)));
      for (const [w, v] of Object.entries(seated)) expect(v, `${tag} in place: ${w}`).toBeLessThan(0.3);
      expect(pull.plate, `${tag} plate holds the ring`).toBeGreaterThan(1);
      expect(pull.plateOnCase, `${tag} case holds the plate`).toBeGreaterThan(3);
      if (pull.hook !== null) expect(pull.hook, `${tag} hook holds the ring`).toBeGreaterThan(0.3);
      for (const p of perPlate) {
        expect(p.highest, `${tag} plate never reaches the phone`).toBeLessThanOrEqual(-0.05);
        expect(p.roof, `${tag} roof stops the ear`).toBeGreaterThan(0.02);
        expect(p.locked, `${tag} stop`).toBeGreaterThan(0.3);
        expect(p.lockedLifted, `${tag} stop with the phone in`).toBeGreaterThan(0.12);
        expect(p.slide, `${tag} plate slides in`).toBeLessThan(0.3);
        for (const v of p.putIn) expect(v, `${tag} plate goes in tilted`).toBeLessThan(0.3);
      }
      for (const v of path) expect(v, `${tag} ring goes in tilted`).toBeLessThan(0.5);
      expect(optics, `${tag} lenses and flash free`).toBeLessThan(0.05);
    });
  }, 400000);

  it('press fit for comparison: ribs reach past the pocket wall by the amount asked for', async () => {
    const wasm = await wasmP;
    scoped(() => {
      const i = input(createDefaultDesign({ phoneId: 'apple-iphone-15', materialId: 'pla' }), 'final');
      let last = 0;
      for (const crush of [0.05, 0.1, 0.15]) {
        const k = buildPressRing(wasm, i, crush);
        expect(k.ring.decompose().length).toBe(1); expect(k.body.decompose().length).toBe(1);
        const v = vol(k.ring, k.body); if (log) console.log('press', crush, v.toFixed(2));
        expect(v).toBeGreaterThan(last); last = v;
      }
      expect(last).toBeLessThan(6);
    });
  }, 120000);

  it('refuses a back that is too thin for the plate', async () => {
    const wasm = await wasmP, d = createDefaultDesign({ phoneId: 'apple-iphone-15', materialId: 'pla' });
    expect(() => scoped(() => buildRingLock(wasm, input({ ...d, params: { ...d.params, back: 1.2 } }, 'final')))).toThrow(/1.4 mm/);
  });

  /** Small test kit; RING_KIT=1 writes it to docs/physical-testing/ring-joints. */
  it('test kit: every piece is a clean, closed solid and the kit stays small', async () => {
    const wasm = await wasmP;
    const kit: [string, MeshData, number][] = [];
    for (const [id, name, materialId] of [['apple-iphone-15', 'iPhone_15', 'pla'], ['apple-iphone-air', 'iPhone_Air', 'petg']] as const) {
      const n = materialId === 'pla' ? 'J1' : 'J3', mat = materialId.toUpperCase();
      const m = ringLockMeshes(wasm, input(createDefaultDesign({ phoneId: id, materialId }), 'final'));
      const g = DENSITY[mat as 'PLA' | 'PETG'] ?? 1.24;
      kit.push([`${n}-1_lock_case_${name}_${mat}.stl`, m.body, g], [`${n}-2_lock_ring_${name}_${mat}.stl`, m.ring, g], ...m.plates.map((p, x): [string, MeshData, number] => [`${n}-${3 + x}_lock_plate_${name}_${mat}.stl`, p, g]));
    }
    [0.05, 0.1, 0.15].forEach((crush, k) => {
      const m = pressRingMeshes(wasm, input(createDefaultDesign({ phoneId: 'apple-iphone-15', materialId: 'pla' }), 'final'), crush, k + 1);
      if (!k) kit.push(['J2-0_press_case_iPhone_15_PLA.stl', m.body, 1.24]);
      kit.push([`J2-${k + 1}_press_ring_${crush.toFixed(2)}mm_iPhone_15_PLA.stl`, m.ring, 1.24]);
    });
    const files: Record<string, Uint8Array> = {}; const grams: string[] = []; let total = 0;
    for (const [name, mesh, g] of kit) {
      const data = new Uint8Array(toBinarySTL(dropToBed(mesh), name));
      const r = validateBytes(data, 'stl') as { ok: boolean; objects: { problems: string[]; components: number; volume: number }[] };
      expect(r.objects[0].problems, name).toEqual([]); expect(r.objects[0].components, name).toBe(1);
      files[name] = data; const w = (r.objects[0].volume / 1000) * g; total += w; grams.push(`${name},${w.toFixed(1)}`);
    }
    if (log) console.log(grams.join('\n'), '\ntotal', total.toFixed(1));
    expect(total).toBeLessThan(25);
    if (process.env.RING_KIT === '1') {
      const dir = join(__dirname, '..', 'docs', 'physical-testing', 'ring-joints'); mkdirSync(dir, { recursive: true });
      for (const [n, b] of Object.entries(files)) writeFileSync(join(dir, n), b);
      writeFileSync(join(dir, 'Filament.csv'), ['file,grams', ...grams, `Total,${total.toFixed(1)}`].join('\n') + '\n');
    }
  }, 120000);
});
