/**
 * Multicolour 3MF: every case is one object on the build plate with one assignable part per colour, every part where the
 * design puts it, in both packagings (standard for Bambu Studio and OrcaSlicer, prusa for PrusaSlicer). The same files are opened in real slicers (docs/SLICERS.md):
 *   SLICER_FIXTURES=<folder> node node_modules/vitest/vitest.mjs run tests/multicolor-3mf.test.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createDefaultDesign, createTextLayer } from '@/data/defaults';
import { layoutPlates, meshBounds, multipart3MF } from '@/engine/export/multipart';
import { toBinarySTL } from '@/engine/export/stl';
import { to3MF } from '@/engine/export/threemf';
import { bytesToB64 } from '@/engine/images/raster';
import { exportMeshes } from '@/engine/pipeline';
import type { AssemblyExport } from '@/types/assembly';
import type { Design, ImageLayer } from '@/types/design';
// @ts-expect-error untyped ESM helper (plain JS, intentionally independent of the product code)
import { validateBytes } from '../scripts/validate-mesh.mjs';
import { input, wasmP } from './helpers';

interface FileReport { ok: boolean; objects: { problems: string[]; volume: number; bbox: { min: number[]; max: number[] } }[]; build: { volume: number; bbox: { min: number[]; max: number[] } } }

/** Uploaded picture: a black ring with a red dot and a blue bar. */
function picture(): ImageLayer {
  const w = 48, h = 48, d = new Uint8Array(w * h * 4).fill(255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const ring = x >= 8 && x < 40 && y >= 4 && y < 34 && !(x >= 14 && x < 34 && y >= 10 && y < 28);
    const dot = x >= 19 && x < 29 && y >= 14 && y < 24, bar = x >= 8 && x < 40 && y >= 38 && y < 44;
    const c = ring ? [0, 0, 0] : dot ? [220, 20, 20] : bar ? [20, 60, 220] : null;
    if (c) d.set(c, (y * w + x) * 4);
  }
  return {
    id: 'img1', type: 'image', name: 'Logo', visible: true, locked: false, position: [0, -20], rotation: 0, depth: 0.6, preview: '', raster: { w, h, rgba: bytesToB64(d) },
    width: 34, crop: { left: 0, top: 0, right: 0, bottom: 0 }, removeBackground: true, bgTolerance: 40, threshold: 128, invert: false, opacity: 1,
    conversion: 'multicolor', mode: 'inlay', levels: 3, colors: 3, color: '#ffffff',
  };
}

/**
 * The parts of a PrusaSlicer 3MF as separate objects of a standard 3MF, for the validator: the parts touch each other, so
 * as one welded mesh they would share edges, while PrusaSlicer keeps them as separate volumes.
 */
function prusaParts(bytes: Uint8Array): Uint8Array {
  const z = unzipSync(bytes);
  const model = strFromU8(z['3D/3dmodel.model']);
  // volume ranges count the triangles of their own object
  const meshes = [...model.matchAll(/<object id="(\d+)"[^>]*><mesh>([\s\S]*?)<\/mesh>/g)].map((o) => ({
    id: o[1], verts: [...o[2].matchAll(/<vertex [^>]*\/>/g)].map((m) => m[0]), tris: [...o[2].matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)].map((m) => [+m[1], +m[2], +m[3]]),
  }));
  const config = strFromU8(z['Metadata/Slic3r_PE_model.config']);
  const ranges = [...config.matchAll(/<object id="(\d+)"[\s\S]*?<\/object>/g)].flatMap((o) => [...o[0].matchAll(/<volume firstid="(\d+)" lastid="(\d+)">/g)].map((v) => ({ mesh: meshes.find((m) => m.id === o[1])!, first: +v[1], last: +v[2] })));
  const objects = ranges.map(({ mesh: { verts, tris }, first, last }, i) => {
    const used = new Map<number, number>();
    const t = tris.slice(first, last + 1).map((tri) => tri.map((v) => used.get(v) ?? used.set(v, used.size).get(v)!));
    const v = [...used.keys()].map((k) => verts[k]);
    return `<object id="${i + 2}" type="model"><mesh><vertices>${v.join('')}</vertices><triangles>${t.map((x) => `<triangle v1="${x[0]}" v2="${x[1]}" v3="${x[2]}"/>`).join('')}</triangles></mesh></object>`;
  });
  z['3D/3dmodel.model'] = strToU8(model.replace(/<object[\s\S]*<\/resources>/, () => `${objects.join('')}</resources>`).replace(/<build>.*<\/build>/, `<build>${objects.map((_, i) => `<item objectid="${i + 2}"/>`).join('')}</build>`));
  return zipSync(z);
}

const base = createDefaultDesign({ phoneId: 'apple-iphone-16-pro' });
const params = (p: Partial<Design['params']>) => ({ params: { ...base.params, ...p } });
export const CASES: { name: string; colours: number; d: Partial<Design> }[] = [
  { name: 'two-colours', colours: 2, d: {} },
  { name: 'three-colours', colours: 3, d: { layers: [createTextLayer({ text: 'THREE', mode: 'inlay', color: '#ffd400', size: 9 })] } },
  { name: 'raised-text', colours: 3, d: { layers: [createTextLayer({ text: 'RAISED', mode: 'emboss', color: '#ffffff', size: 9, depth: 0.8 })] } },
  { name: 'recessed-text', colours: 2, d: { layers: [createTextLayer({ text: 'RECESS', mode: 'engrave', size: 9 })] } },
  { name: 'pattern', colours: 2, d: params({ pattern: 'hexagonal', patternMode: 'inlay' }) },
  { name: 'picture', colours: 5, d: { layers: [picture()] } },
  { name: 'custom-dimensions', colours: 2, d: params({ wall: 2.4, back: 2.2, screenLip: 1.8, cameraClearance: 1.4, cameraProtection: 1.5 }) },
];
const save = (file: string, data: Uint8Array | ArrayBuffer) => {
  const dir = process.env.SLICER_FIXTURES;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, file), new Uint8Array(data));
};

describe('multicolour 3MF', () => {
  it.each(CASES)('$name', async ({ name, colours, d }) => {
    const m = exportMeshes(await wasmP, input({ ...base, ...d }, 'final'));
    expect(new Set(m.groups.map((g) => g.color)).size).toBe(colours);
    const bytes = to3MF(m, { title: name });
    save(`${name}.3mf`, bytes);
    save(`${name}.stl`, toBinarySTL(m.combined, name));
    const r = validateBytes(bytes, '3mf') as FileReport;
    for (const o of r.objects) expect(o.problems).toEqual([]);
    // assembled exactly like the one-piece solid: same size, same volume, standing on the plate
    const whole = meshBounds(m.combined);
    for (const i of [0, 1, 2]) expect(r.build.bbox.max[i] - r.build.bbox.min[i]).toBeCloseTo(whole.size[i], 2);
    expect(r.build.bbox.min[2]).toBeCloseTo(0, 3);
    const solid = validateBytes(new Uint8Array(toBinarySTL(m.combined, name)), 'stl') as FileReport;
    expect(Math.abs(r.build.volume - solid.objects[0].volume) / solid.objects[0].volume).toBeLessThan(0.002);
    const model = strFromU8(unzipSync(bytes)['3D/3dmodel.model']);
    expect(model.match(/<item /g)).toHaveLength(1);
    const settings = strFromU8(unzipSync(bytes)['Metadata/model_settings.config']);
    expect(settings.match(/<part /g)).toHaveLength(m.groups.length);
    expect(new Set([...settings.matchAll(/<part [^>]*>.*?key="extruder" value="(\d+)"/g)].map((x) => x[1])).size).toBe(m.groups.length);

    // PrusaSlicer: one mesh, the same solid at the same place, its parts named in Slic3r_PE_model.config
    const prusa = to3MF(m, { title: name, slicer: 'prusa' });
    save(`${name}.prusa.3mf`, prusa);
    expect(strFromU8(unzipSync(prusa)['3D/3dmodel.model']).match(/<object /g)).toHaveLength(1);
    const p = validateBytes(prusaParts(prusa), '3mf') as FileReport;
    expect(p.objects).toHaveLength(m.groups.length);
    p.objects.forEach((o, i) => {
      expect(o.problems, m.groups[i].name).toEqual([]);
      expect(Math.abs(o.volume - r.objects[i].volume) / r.objects[i].volume, m.groups[i].name).toBeLessThan(1e-4);
      for (const k of [0, 1, 2]) expect(o.bbox.min[k] - r.objects[i].bbox.min[k], m.groups[i].name).toBeCloseTo(0, 3);
    });
    const pz = unzipSync(prusa);
    expect(strFromU8(pz['Metadata/Slic3r_PE_model.config']).match(/<volume /g)).toHaveLength(m.groups.length);
    expect(strFromU8(pz['3D/3dmodel.model']).match(/<item objectid="2"\/>/)).not.toBeNull();
  });

  it('separate camera protection parts', async () => {
    const d = { ...base, assembly: { enabled: true, components: {} }, layers: [createTextLayer({ text: 'PARTS', mode: 'inlay', color: '#ffd400', size: 9 })] };
    const a = exportMeshes(await wasmP, input(d, 'final')).assembly as AssemblyExport;
    const plates = layoutPlates(a);
    for (const [name, bytes] of [['parts-assembled', multipart3MF(a, { title: 'Parts', mode: 'assembled' })], ['parts-plate', multipart3MF(a, { title: 'Parts', mode: 'separate', plate: plates.plates[0] })], ['parts-assembled.prusa', multipart3MF(a, { title: 'Parts', mode: 'assembled', slicer: 'prusa' })], ['parts-plate.prusa', multipart3MF(a, { title: 'Parts', mode: 'separate', plate: plates.plates[0], slicer: 'prusa' })]] as const) {
      save(`${name}.3mf`, bytes);
      for (const o of (validateBytes(name.endsWith('prusa') ? prusaParts(bytes) : bytes, '3mf') as FileReport).objects) expect(o.problems).toEqual([]);
    }
  });
});
