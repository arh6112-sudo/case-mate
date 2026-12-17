/** Internal prototype: single lens rings with a quarter-turn lock (engine/assembly/lensTwist.ts). Calculated; nothing was printed. */
import { describe, expect, it } from 'vitest';
import { scoped, type M } from '@/engine/geometry/manifold';
import { prism } from '@/engine/geometry/shapes';
import { buildLensTwist } from '@/engine/assembly/lensTwist';
import { resolveCameraLayout } from '@/engine/camera/layout';
import { createDefaultDesign } from '@/data/defaults';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { manufacturingMesh } from '@/engine/assembly/assemble';
import { dropToBed } from '@/engine/assembly/testPieces';
import { toMeshData } from '@/engine/geometry/mesh';
import { toBinarySTL } from '@/engine/export/stl';
// @ts-expect-error untyped ESM helper (plain JS, intentionally independent of the product code)
import { validateBytes } from '../scripts/validate-mesh.mjs';
import { input, wasmP } from './helpers';

const vol = (a: M, b: M) => a.intersect(b).volume();
const design = (phoneId: string, materialId: string) => { const d = createDefaultDesign({ phoneId, materialId, assembly: { enabled: true, components: {} } }); return { ...d, params: { ...d.params, cameraOpening: 'separate' as const } }; };
const PHONES: [string, number][] = [['apple-iphone-air', 1], ['xiaomi-15-ultra', 4], ['xiaomi-14-ultra', 4], ['redmi-note-13-pro-plus', 1], ['redmi-note-13-pro', 1], ['oneplus-13', 3], ['oneplus-13r', 1], ['oneplus-12', 3], ['oneplus-12r', 3], ['oneplus-11', 3]];

describe('lens rings with a quarter-turn lock', () => {
  it.each(PHONES)('%s: %i rings', async (phoneId, count) => {
    const wasm = await wasmP;
    for (const materialId of ['pla', 'petg', 'asa']) scoped(() => {
      const i = input(design(phoneId, materialId), 'final'), k = buildLensTwist(wasm, i), tag = `${phoneId} ${materialId}`;
      if (process.env.LOCK_LOG) console.log(tag, k.hostId, k.rings.map((r) => [r.id, +r.radius.toFixed(2), r.hold]), k.refused);
      expect(k.rings.length, `${tag} ${JSON.stringify(k.refused)}`).toBe(count);
      expect(k.host.decompose().length, `${tag} plate in one piece`).toBe(1);
      const layout = resolveCameraLayout(i.design, i.phone, i.material, i.printer);
      const holes = wasm.CrossSection.union(layout.openings.map((o) => wasm.CrossSection.ofPolygons([o.outline.map(([u, v]) => [-u, v] as [number, number]).reverse()])));
      const phone = wasm.Manifold.union([k.rest]);
      k.rings.forEach((r, n) => {
        const t = `${tag} ${r.id}`, [x, y] = r.center;
        const turned = (deg: number, z = 0) => r.ring.translate([-x, -y, 0]).rotate([0, 0, deg]).translate([x, y, z]);
        expect(r.ring.decompose().length, t).toBe(1);
        expect(vol(r.ring, k.host), `${t} in place`).toBeLessThan(0.02);
        expect(vol(r.ring, phone), `${t} clear of the other parts`).toBeLessThan(0.3);
        k.rings.forEach((o, m) => { if (m !== n) expect(vol(r.ring, o.ring), `${t} next to ${o.id}`).toBe(0); });
        for (const z of [-4, -2, -1, -0.5, 0]) expect(vol(turned(-r.turn, z), k.host), `${t} goes in through the slots, ${z} mm`).toBeLessThan(0.02);
        const way = [0.2, 0.4, 0.6, 0.8, 0.9].map((f) => vol(turned(-r.turn * (1 - f)), k.host));
        expect(Math.max(...way), `${t} only the bumps are in the way`).toBeLessThan(0.4);
        expect(Math.min(...way.slice(0, 3)), `${t} turns freely before the bumps`).toBeLessThan(0.02);
        expect(vol(turned(-3), k.host), `${t} bump stops it from turning back`).toBeGreaterThan(0.02);
        expect(vol(turned(5), k.host), `${t} stop`).toBeGreaterThan(0.05);
        // area of the lugs that rests on the plate: at 20 N and 3 mm² the plastic carries 7 MPa of the 40 to 50 it can take
        const out = (mm: number) => vol(r.ring.translate([0, 0, -mm]), k.host), bearing = (out(0.4) - out(0.3)) / 0.1;
        if (process.env.LOCK_LOG) console.log(t, 'bearing mm2', bearing.toFixed(1));
        expect(bearing, `${t} cannot be pulled out`).toBeGreaterThan(3);
        expect(vol(r.ring, prism(holes, -60, 0)), `${t} lenses free`).toBeLessThan(0.05);
      });
    });
  }, 300000);
  it.each(['apple-iphone-11-pro', 'samsung-galaxy-s25-edge'])('%s: lenses too close, refused with the reason', async (phoneId) => {
    const wasm = await wasmP;
    scoped(() => { const k = buildLensTwist(wasm, input(design(phoneId, 'pla'), 'final')); expect(k.rings).toHaveLength(0); expect(k.refused[0].reason).toContain('to the next opening'); });
  }, 60000);
  /** RING_KIT=1 writes set J5 of the ring joint kit: one lens of the OnePlus 12 */
  it('test set J5: clean, closed and small', async () => {
    const wasm = await wasmP;
    const make = () => scoped(() => {
      const k = buildLensTwist(wasm, input(design('oneplus-12', 'pla'), 'final')), r = k.rings[0], [x, y] = r.center, R = r.radius + 4;
      const b = k.host.boundingBox();
      const piece = k.host.intersect(wasm.Manifold.cylinder(60, R, R, 96).translate([x, y, -50])).decompose().sort((p, q) => q.volume() - p.volume())[0];
      const at = (deg: number, z: number) => r.ring.translate([-x, -y, 0]).rotate([0, 0, deg]).translate([x, y, z]);
      if (process.env.POSES) {
        mkdirSync(process.env.POSES, { recursive: true });
        for (const [n, m] of [['j5-plate', piece], ['j5-ring-out', at(-r.turn, -9)], ['j5-ring-in', at(-r.turn, 0)], ['j5-ring', r.ring]] as const) writeFileSync(join(process.env.POSES, n + '.stl'), new Uint8Array(toBinarySTL(toMeshData(m, false), n)));
      }
      expect(b.max[2]).toBeGreaterThan(-60);
      return [manufacturingMesh(piece), manufacturingMesh(r.ring)];
    });
    let total = 0;
    make().forEach((mesh, n) => {
      const name = ['V2_J5-1_plate_one_lens_OnePlus_12_PLA.stl', 'V2_J5-2_lens_ring_OnePlus_12_PLA.stl'][n], data = new Uint8Array(toBinarySTL(dropToBed(mesh), name));
      const c = validateBytes(data, 'stl') as { objects: { problems: string[]; components: number; volume: number }[] };
      expect(c.objects[0].problems, name).toEqual([]); expect(c.objects[0].components, name).toBe(1);
      const g = (c.objects[0].volume / 1000) * 1.24; total += g; if (process.env.LOCK_LOG) console.log(name, g.toFixed(1));
      if (process.env.RING_KIT === '1') writeFileSync(join(__dirname, '..', 'docs', 'physical-testing', 'ring-joints', name), data);
    });
    expect(total).toBeLessThan(4);
  }, 60000);
});
