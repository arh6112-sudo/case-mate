/**
 * Camera heights of the Galaxy S26 series reach everything that is made from them: an old saved project, the phone model
 * and case in 3D, the 2D drawing, the separate contour and every file format. Projects store the design only, never
 * geometry or phone measurements, so a corrected profile applies the next time one is opened.
 */
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { createDefaultDesign } from '@/data/defaults';
import { exportMeshes, generate } from '@/engine/pipeline';
import { generateDimensions } from '@/engine/drawing/dimensions';
import { parseProject, serializeProject } from '@/engine/export/project';
import { parseBinarySTL, toBinarySTL } from '@/engine/export/stl';
import { to3MF } from '@/engine/export/threemf';
import { toOBJ } from '@/engine/export/obj';
import { packageFromMeshes } from '@/services/multipartExport';
import type { Design } from '@/types/design';
import { input, wasmP } from './helpers';

const PROTECTION = 0.6;
const lowest = (pos: ArrayLike<number>, axis = 2) => { let m = Infinity; for (let i = axis; i < pos.length; i += 3) m = Math.min(m, pos[i]); return m; };
const extent = (nums: number[]) => Math.max(...nums) - Math.min(...nums);

describe.each([
  ['samsung-galaxy-s26', 1.92, 3.2],
  ['samsung-galaxy-s26-plus', 1.92, 3.2],
  ['samsung-galaxy-s26-ultra', 2.65, 4.44],
])('%s: island %f, rings %f', (phoneId, island, ring) => {
  // a project file as written before the correction: design only
  const text = serializeProject(createDefaultDesign({ phoneId, materialId: 'tpu-95a' }));
  const saved = parseProject(text);
  if (!saved.ok) throw new Error(saved.error);
  const rim = ring + PROTECTION;

  it('the project file holds no measurements of the phone', () => { expect(text).not.toMatch(/plateau|"bump"|protrusion/); });

  it('3D, drawing and every file use the rings as reference', async () => {
    const w = await wasmP, i = input(saved.design, 'final');
    expect(i.phone.camera.plateau).toBe(island);
    const r = generate(w, i);
    // phone model in the preview: highest point is the ring; case: the rim
    const phone = r.parts.find((p) => p.role === 'phone')!;
    expect(-lowest(phone.mesh.positions)).toBeCloseTo(ring, 2);
    expect(-r.stats.bbox.min[2]).toBeCloseTo(rim, 2);
    const depth = generateDimensions({ design: saved.design, phone: i.phone, material: i.material, printer: i.printer, result: r }).find((d) => d.id === 'envelope:depth')!;
    expect(-Math.min(depth.a[2], depth.b[2])).toBeCloseTo(rim, 2);
    // files
    const height = r.stats.bbox.max[2] + rim, m = exportMeshes(w, i);
    const stl = parseBinarySTL(toBinarySTL(m.combined));
    expect(extent(Array.from(stl.positions).filter((_, k) => k % 3 === 2))).toBeCloseTo(height, 2);
    const model = Object.entries(unzipSync(to3MF(m, { title: 't' }))).filter(([k]) => k.endsWith('.model')).map(([, v]) => strFromU8(v)).join('');
    expect(extent([...model.matchAll(/ z="([-\d.e]+)"/g)].map((x) => +x[1]))).toBeCloseTo(height, 2);
    const v = toOBJ(m, 't').obj.split('\n').filter((l) => l.startsWith('v ')).map((l) => l.split(/\s+/).slice(1, 4).map(Number));
    expect([0, 1, 2].some((a) => Math.abs(extent(v.map((p) => p[a])) - height) < 0.01)).toBe(true);
  });

  it('the separate contour reaches the same height, in the model and in the ZIP', async () => {
    const w = await wasmP, d: Design = { ...saved.design, assembly: { enabled: true, components: {} } }, i = input(d, 'final');
    const r = generate(w, i), c = r.assembly!.components.find((x) => x.id === 'main-contour')!;
    const part = r.parts.filter((p) => p.componentId === c.id);
    expect(-Math.min(...part.map((p) => lowest(p.mesh.positions)))).toBeCloseTo(rim, 2);
    const zip = unzipSync(packageFromMeshes(d, exportMeshes(w, i)).data);
    const file = Object.entries(zip).find(([k]) => /02_Main_Camera_Contour_\w+\.stl$/.test(k))![1];
    const z = Array.from(parseBinarySTL(file.slice().buffer as ArrayBuffer).positions).filter((_, k) => k % 3 === 2);
    expect(extent(z)).toBeCloseTo(c.size[2], 2);
  });
});
