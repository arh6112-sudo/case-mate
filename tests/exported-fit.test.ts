/**
 * The exported files themselves: every part is put back into its place with the transforms of the manifest and measured
 * against the case. It has to go in without touching, with the stated gap, and must be held.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { exportMeshes, generate, getWasm } from '@/engine/pipeline';
import { createDefaultDesign } from '@/data/defaults';
import { findMaterial, phoneOf } from '@/data/registry';
import { packageFromMeshes } from '@/services/multipartExport';
import { blankPhone } from '@/store/customPhone';
import type { Design } from '@/types/design';
import type { M, Wasm } from '@/engine/geometry/manifold';

let wasm: Wasm;
beforeAll(async () => { wasm = await getWasm(); });
const custom = blankPhone();
/** solid from an STL file, welded at 1 µm */
function solid(stl: Uint8Array): M {
  const dv = new DataView(stl.buffer, stl.byteOffset, stl.byteLength), n = dv.getUint32(80, true), ids = new Map<string, number>(), v: number[] = [], t: number[] = [];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
    const p = [0, 1, 2].map((c) => dv.getFloat32(84 + i * 50 + 12 + k * 12 + c * 4, true)), key = p.map((x) => Math.round(x * 1e4)).join();
    if (!ids.has(key)) { ids.set(key, v.length / 3); v.push(...p); }
    t.push(ids.get(key)!);
  }
  return new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: new Float32Array(v), triVerts: new Uint32Array(t) }));
}
/** the print transforms are a shift, or a half turn about x and a shift: undone in the reverse order */
const assembled = (m: M, t: number[]) => { const s = m.translate([-t[9], -t[10], -t[11]]); return t[4] < 0 ? s.rotate([180, 0, 0]) : s; };

const CASES: [string, Partial<Design>, string, string][] = [
  ['iPhone 16 Pro, TPU with PETG', { phoneId: 'apple-iphone-16-pro' }, 'tpu-95a', 'petg'], ['iPhone 16 Pro, PETG with TPU', { phoneId: 'apple-iphone-16-pro' }, 'petg', 'tpu-95a'], ['iPhone 15 Pro, TPU with ABS', { phoneId: 'apple-iphone-15-pro' }, 'tpu-95a', 'abs'], ['iPhone 15, PLA with ABS', { phoneId: 'apple-iphone-15' }, 'pla', 'abs'],
  ['Galaxy S26 Ultra, PLA with ASA', { phoneId: 'samsung-galaxy-s26-ultra' }, 'pla', 'asa'], ['Galaxy S25 Ultra, TPU with PLA', { phoneId: 'samsung-galaxy-s25-ultra' }, 'tpu-95a', 'pla'], ['custom phone, ABS with nylon', { phoneId: custom.id, phone: custom }, 'abs', 'pa'],
];
describe('exported parts fit together (calculated, not printed)', () => {
  it.each(CASES)('%s', (_n, o, body, part) => {
    const d = createDefaultDesign({ ...o, materialId: body, assembly: { enabled: true, components: {} } });
    const inp = (quality: 'preview' | 'final') => ({ design: d, phone: phoneOf(d), material: findMaterial(d.materialId), printer: null, fonts: {}, quality });
    for (const c of generate(wasm, inp('preview')).assembly!.components.slice(1)) d.assembly!.components[c.id] = { materialId: part };
    const zip = unzipSync(packageFromMeshes(d, exportMeshes(wasm, inp('final'))).data), man = JSON.parse(strFromU8(zip['manifest.json']));
    const all = man.components.map((c: { id: string; file: string; stlTransform: number[]; tolerance: { radial: number } | null; attachment: string | null }) => ({ ...c, m: assembled(solid(zip[c.file]), c.stlTransform) }));
    const host: M = all[0].m;
    expect(all.length).toBeGreaterThan(1);
    for (const c of all.slice(1)) {
      expect(c.m.status(), c.file).toBe('NoError');
      expect(c.m.intersect(host).volume(), `${c.id} overlaps the case`).toBeLessThan(0.5);
      for (const q of all.slice(1)) if (q !== c) expect(c.m.intersect(q.m).volume(), `${c.id} / ${q.id}`).toBeLessThan(0.01);
      // sideways there is the stated gap: free just before it, contact just after it, in all four directions
      const shifted = (by: number) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => c.m.translate([x * by, y * by, 0]).intersect(host).volume());
      const rest = c.m.intersect(host).volume(), gap = c.tolerance!.radial;
      expect(Math.max(...shifted(gap * 0.6)) - rest, `${c.id}: room inside the gap of ${gap} mm`).toBeLessThan(0.3);
      expect(Math.max(...shifted(gap + 0.25)) - rest, `${c.id}: held beyond the gap`).toBeGreaterThan(0.3);
    }
  }, 240_000);
});
