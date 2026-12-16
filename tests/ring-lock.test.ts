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

describe('ring lock', () => {
  it.each([['apple-iphone-15', 'pla'], ['apple-iphone-15', 'petg'], ['apple-iphone-16-pro', 'pla'], ['apple-iphone-13', 'asa'], ['apple-iphone-air', 'petg'], ['apple-iphone-17-pro', 'pla']])('%s, %s', async (phoneId, materialId) => {
    const wasm = await wasmP;
    scoped(() => {
      const i = input(createDefaultDesign({ phoneId, materialId }), 'final');
      const k = buildRingLock(wasm, i);
      const B = i.design.params.back, tag = `${phoneId} ${materialId}`;
      for (const [n, m] of Object.entries({ body: k.body, ring: k.ring, plate: k.plate })) expect(m.decompose().length, `${tag} ${n}`).toBe(1);
      // in place: contact only
      const seated = { ringBody: vol(k.ring, k.body), ringPlate: vol(k.ring, k.plate), plateBody: vol(k.plate, k.body), phone: vol(k.ring, k.phone) + vol(k.plate, k.phone) };
      // the ring cannot leave outwards: the plate and the hook hold it
      const pull = { plate: vol(k.ring.translate([0, 0, -0.3]), k.plate), hook: vol(k.ring.translate([0, 0, -0.45]), k.body), plateOnCase: vol(k.plate.translate([0, 0, -0.3]), k.body) };
      // the plate slides in under the collar; only the low ridge is in its way
      const [ax, ay] = k.info.slide;
      const slide = [1, 0.8, 0.6, 0.4, 0.2].map((s) => vol(k.plate.translate([ax * s, ay * s, 0.0]), k.ring) + Math.max(0, vol(k.plate.translate([ax * s, ay * s, RING_LOCK.ridge + 0.01]), k.body)));
      const dropIn = [0.5, 1, 2, 4].map((z) => vol(k.plate.translate([ax, ay, z]), k.body) + vol(k.plate.translate([ax, ay, z]), k.ring));
      const back = vol(k.plate.translate([ax * 0.5, ay * 0.5, 0]), k.body); // the ridge stops it
      // the ring goes in tilted, hook first: at every angle there is a position without overlap
      const n = Math.hypot(ax, ay), ux = ax / n, uy = ay / n, phi = (Math.atan2(ux, -uy) * 180) / Math.PI;
      const pose = (deg: number, s: number, z: number) => k.ring.translate([-k.info.tilt[0], -k.info.tilt[1], 0.35]).rotate([0, 0, -phi]).rotate([deg, 0, 0]).rotate([0, 0, phi]).translate([k.info.tilt[0] + ux * s, k.info.tilt[1] + uy * s, -0.35 + z]);
      const far = (m: M) => { const bb = m.boundingBox(); return bb.min[2]; };
      const sign = far(pose(5, 0, 0)) < far(pose(-5, 0, 0)) ? 1 : -1;
      const path = [0, 0.5, 1, 2, 3, 5, 8].map((deg) => {
        let best = Infinity, at = [0, 0];
        for (const s of [0, 0.1, 0.2, 0.3, 0.45, 0.6, 0.8]) for (const z of [0, -0.05, -0.1, 0.05, 0.1, -0.2]) { const v = vol(pose(sign * deg, s, z), k.body); if (v < best) { best = v; at = [s, z]; } if (v < 0.01) return { deg, v, at: [s, z] }; }
        return { deg, v: best, at };
      });
      const layout = resolveCameraLayout(i.design, i.phone, i.material, i.printer);
      const holes = wasm.CrossSection.union(layout.openings.map((o) => wasm.CrossSection.ofPolygons([o.outline.map(([u, v]) => [-u, v] as [number, number]).reverse()])));
      const optics = vol(wasm.Manifold.union([k.ring, k.plate, k.body]), prism(holes, -60, 0));
      if (log) console.log(tag, JSON.stringify({ B, info: k.info, seated, pull, slide, dropIn, back, path, optics, volumes: [k.ring.volume(), k.plate.volume()] }, (_k, v) => (typeof v === 'number' ? +v.toFixed(2) : v)));
      for (const [w, v] of Object.entries(seated)) expect(v, `${tag} in place: ${w}`).toBeLessThan(0.3);
      expect(pull.plate, `${tag} plate holds the ring`).toBeGreaterThan(1);
      expect(pull.hook, `${tag} hook holds the ring`).toBeGreaterThan(0.3);
      expect(pull.plateOnCase, `${tag} case holds the plate`).toBeGreaterThan(5);
      expect(Math.max(...slide), `${tag} plate slides in`).toBeLessThan(0.5);
      expect(Math.max(...dropIn), `${tag} plate can be put into its recess`).toBeLessThan(0.5);
      expect(back, `${tag} ridge behind the plate`).toBeGreaterThan(0.5);
      for (const p of path) expect(p.v, `${tag} ring goes in, tilted ${p.deg} degrees`).toBeLessThan(0.5);
      expect(optics, `${tag} lenses and flash free`).toBeLessThan(0.05);
    });
  }, 240000);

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
      kit.push([`${n}-1_lock_case_${name}_${mat}.stl`, m.body, g], [`${n}-2_lock_ring_${name}_${mat}.stl`, m.ring, g], [`${n}-3_lock_plate_${name}_${mat}.stl`, m.plate, g]);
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
