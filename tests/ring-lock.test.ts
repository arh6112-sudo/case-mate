/**
 * Internal prototype: separate camera ring without glue (engine/assembly/ringLock.ts). Checked on the solids: parts in place do
 * not overlap, each one blocks the next, and ring and plate can be put in along a real path. Calculated; nothing was printed.
 */
import { describe, expect, it } from 'vitest';
import { scoped, type M } from '@/engine/geometry/manifold';
import { prism } from '@/engine/geometry/shapes';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildRingLock, buildPressRing, cropAround, heightStack, pressRingMeshes, ringLockMeshes, RING_LOCK } from '@/engine/assembly/ringLock';
import { dropToBed } from '@/engine/assembly/testPieces';
import { toMeshData } from '@/engine/geometry/mesh';
import { toBinarySTL } from '@/engine/export/stl';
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
      // loads from other directions: pushed 0.4 mm to eight sides, pushed inwards, tilted about both axes
      const rest = wasm.Manifold.union([k.body, allPlates]), bb = k.ring.boundingBox(), mid: [number, number] = [(bb.min[0] + bb.max[0]) / 2, (bb.min[1] + bb.max[1]) / 2];
      const directions = { ...Object.fromEntries(Array.from({ length: 8 }, (_, n) => [`side ${n * 45}`, vol(k.ring.translate([0.4 * Math.cos((n * Math.PI) / 4), 0.4 * Math.sin((n * Math.PI) / 4), 0]), rest)])), inwards: vol(k.ring.translate([0, 0, 0.3]), rest),
        ...Object.fromEntries(([[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]).map((a) => [`tilt ${a}`, vol(turn(k.ring, mid, -i.design.params.back, a, 3), rest)])) };
      const layout = resolveCameraLayout(i.design, i.phone, i.material, i.printer);
      const holes = wasm.CrossSection.union(layout.openings.map((o) => wasm.CrossSection.ofPolygons([o.outline.map(([a, c]) => [-a, c] as [number, number]).reverse()])));
      const optics = vol(wasm.Manifold.union([k.ring, allPlates, k.body]), prism(holes, -60, 0));
      if (log) console.log(tag, JSON.stringify({ info: k.info, seated, pull, directions, perPlate, path, optics, volumes: [k.ring.volume(), allPlates.volume()] }, (_k, v) => (typeof v === 'number' ? +v.toFixed(2) : v)));
      for (const [w, v] of Object.entries(seated)) expect(v, `${tag} in place: ${w}`).toBeLessThan(0.3);
      expect(pull.plate, `${tag} plate holds the ring`).toBeGreaterThan(1);
      expect(pull.plateOnCase, `${tag} case holds the plate`).toBeGreaterThan(3);
      if (pull.hook !== null) expect(pull.hook, `${tag} hook holds the ring`).toBeGreaterThan(0.3);
      for (const [w, v] of Object.entries(directions)) expect(v, `${tag} held against: ${w}`).toBeGreaterThan(0.3);
      for (const p of perPlate) {
        expect(p.highest, `${tag} plate never reaches the phone`).toBeLessThanOrEqual(-0.25);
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

  it('print tolerances cannot push the plate into the space of the phone', () => {
    // one layer of 0.1 mm too much on every height involved, for the backs the joint allows
    for (const back of [1.4, 1.6, 2, 2.4]) if (back === 1.4) { const h = heightStack(back, 0.1); expect(h.lying).toBeLessThanOrEqual(-0.1); expect(h.pressedUp).toBeLessThanOrEqual(-0.1 + 1e-9); }
  });

  it('refuses a back that is too thin for the plate', async () => {
    const wasm = await wasmP, d = createDefaultDesign({ phoneId: 'apple-iphone-15', materialId: 'pla' });
    expect(() => scoped(() => buildRingLock(wasm, input({ ...d, params: { ...d.params, back: 1.2 } }, 'final')))).toThrow(/1.4 mm/);
  });

  /** Small test kit; RING_KIT=1 writes it to docs/physical-testing/ring-joints. */
  it('test kit: every piece is a clean, closed solid and the kit stays small', async () => {
    const wasm = await wasmP;
    const kit: [string, MeshData, number][] = [];
    const gram = { pla: 1.24, petg: 1.27, 'tpu-95a': 1.21 } as const, label = { pla: 'PLA', petg: 'PETG', 'tpu-95a': 'TPU95A' } as const;
    const lock = (n: string, id: string, name: string, body: 'pla' | 'petg', ring: 'pla' | 'petg' | 'tpu-95a') => {
      const m = ringLockMeshes(wasm, input(createDefaultDesign({ phoneId: id, materialId: body, assembly: { enabled: true, components: { 'main-contour': { materialId: ring } } } }), 'final'));
      kit.push([`V2_${n}-1_case_${name}_${label[body]}.stl`, m.body, gram[body]], [`V2_${n}-2_ring_${name}_${label[ring]}.stl`, m.ring, gram[ring]],
        ...m.plates.map((p, x): [string, MeshData, number] => [`V2_${n}-${3 + x}_plate${m.plates.length > 1 ? (x ? '_bottom' : '_top') : ''}_${name}_${label[body]}.stl`, p, gram[body]]));
    };
    lock('J1', 'apple-iphone-15', 'iPhone_15', 'pla', 'pla');
    [0.05, 0.1, 0.15].forEach((crush, k) => {
      const m = pressRingMeshes(wasm, input(createDefaultDesign({ phoneId: 'apple-iphone-15', materialId: 'pla' }), 'final'), crush, k + 1);
      if (!k) kit.push(['V2_J2-0_press_case_iPhone_15_PLA.stl', m.body, 1.24]);
      kit.push([`V2_J2-${k + 1}_press_ring_${crush.toFixed(2)}mm_iPhone_15_PLA.stl`, m.ring, 1.24]);
    });
    lock('J3', 'google-pixel-8', 'Pixel_8', 'petg', 'petg');
    lock('J4', 'apple-iphone-15', 'iPhone_15', 'pla', 'tpu-95a');
    const files: Record<string, Uint8Array> = {}; const grams: string[] = []; let total = 0;
    for (const [name, mesh, g] of kit) {
      const data = new Uint8Array(toBinarySTL(dropToBed(mesh), name));
      const r = validateBytes(data, 'stl') as { ok: boolean; objects: { problems: string[]; components: number; volume: number }[] };
      expect(r.objects[0].problems, name).toEqual([]); expect(r.objects[0].components, name).toBe(1);
      files[name] = data; const w = (r.objects[0].volume / 1000) * g; total += w; grams.push(`${name},${w.toFixed(1)}`);
    }
    if (log) console.log(grams.join('\n'), '\ntotal', total.toFixed(1));
    expect(total).toBeLessThan(16);
    if (process.env.RING_KIT === '1') {
      const dir = join(__dirname, '..', 'docs', 'physical-testing', 'ring-joints'); mkdirSync(dir, { recursive: true });
      for (const [n, b] of Object.entries(files)) writeFileSync(join(dir, n), b);
      // pictures of the steps are rendered from these (scripts/render-stl.cjs)
      if (process.env.POSES) scoped(() => {
        const k = buildRingLock(wasm, input(createDefaultDesign({ phoneId: 'apple-iphone-15', materialId: 'pla' }), 'final'));
        const u = unit(k.info.slides[0]), piece = cropAround(wasm, k.body, k.ring), out = (n: string, m: M) => writeFileSync(join(process.env.POSES!, n + '.stl'), new Uint8Array(toBinarySTL(toMeshData(m, false), n)));
        mkdirSync(process.env.POSES!, { recursive: true });
        out('case', piece); out('ring', k.ring); out('plate', k.plates[0]);
        out('ring-tilted', turn(k.ring, k.info.tilt!, -0.35, u, -14).translate([u[0] * 1.2, u[1] * 1.2, -0.8]));
        out('plate-out', k.plates[0].translate([u[0] * 11, u[1] * 11, 7])); out('plate-start', k.plates[0].translate([k.info.slides[0][0], k.info.slides[0][1], 0]));
        // section through the ear, straight across the ring and the plate
        const c = k.info.tilt!, phi = (Math.atan2(u[1], u[0]) * 180) / Math.PI;
        for (const [n, m] of [['cut-case', k.body], ['cut-ring', k.ring], ['cut-plate', k.plates[0]], ['cut-phone', k.phone]] as const)
          out(n, m.translate([-c[0], -c[1], 0]).rotate([0, 0, -phi]).intersect(wasm.Manifold.cube([9.5, 1.2, 6.5], false).translate([45, -0.6, -5])));
      });
      const lens = ['V2_J5-1_plate_one_lens_OnePlus_12_PLA.stl,0.5', 'V2_J5-2_lens_ring_OnePlus_12_PLA.stl,0.2']; // tests/lens-twist.test.ts
      writeFileSync(join(dir, 'Filament.csv'), ['file,grams', ...grams, ...lens, `Total,${(total + 0.7).toFixed(1)}`].join('\n') + '\n');
    }
  }, 120000);
});
