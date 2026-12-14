/**
 * Every file format the browser can write without a canvas, for representative phones, all preview styles and all preview
 * materials, with patterns and textures, as one piece and as separate parts. Every phone meets every style, and every style
 * meets every material. PNG (picture and drawing) needs a canvas: e2e/exports.spec.ts.
 * A combination the engine refuses must give a reason and is listed in REFUSED, so a new refusal fails this test.
 */
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { exportMeshes, generate } from '@/engine/pipeline';
import { toBinarySTL } from '@/engine/export/stl';
import { to3MF } from '@/engine/export/threemf';
import { fileProblem } from '@/engine/export/verify';
import { parseProject, serializeProject } from '@/engine/export/project';
import { toPDF } from '@/engine/drawing/export/pdf';
import { toSVG } from '@/engine/drawing/export/svg';
import { toDXF } from '@/engine/drawing/export/dxf';
import { exportBlockers } from '@/engine/validation/exportBlockers';
import { buildDrawingPage } from '@/components/drawing/exportDrawing';
import { DEFAULT_DIM_CATEGORIES } from '@/store/drawing';
import { buildGLB, buildOBJ } from '@/services/download';
import { buildMultipartFiles, packageFromMeshes } from '@/services/multipartExport';
import { createDefaultDesign } from '@/data/defaults';
import { builtinPhones } from '@/data/phones';
import { DEFAULT_DEVICE_GROUP } from '@/data/release/devices';
import { fileDefects, flipFlatTriangles } from '@/engine/geometry/mesh';
import type { CaseStyleId } from '@/types/design';
// @ts-expect-error untyped ESM helper (plain JS, intentionally independent of the product code)
import { validateBytes } from '../scripts/validate-mesh.mjs';
import { input, wasmP } from './helpers';

/** SWEEP=full: every iPhone of the launch catalog instead of the representative ones (about 20 minutes). */
const PHONES = process.env.SWEEP === 'full' ? builtinPhones.filter((p) => ['preview', 'launch'].includes(DEFAULT_DEVICE_GROUP.get(p.id) ?? '') && p.id.startsWith('apple-')).map((p) => p.id) : ['apple-iphone-17-pro-max', 'apple-iphone-16-pro', 'apple-iphone-16', 'apple-iphone-15', 'apple-iphone-13-mini', 'apple-iphone-se-3'];
const STYLES: CaseStyleId[] = ['slim', 'rugged', 'bumper', 'lattice', 'designer'];
const MATERIALS = ['tpu-95a', 'petg', 'pla'];
const PATTERNS = ['none', 'hex', 'voronoi', 'waves', 'ripple', 'topographic', 'diamond'] as const;
const TEXTURES = ['none', 'ribs', 'dots', 'knurl'] as const;
/** Combinations that are refused on purpose, with the start of the reason. */
const REFUSED: Record<string, RegExp> = {};

const CASES = PHONES.flatMap((phoneId, i) => STYLES.map((style, j) => ({
  phoneId, style, materialId: MATERIALS[(i + j) % 3], pattern: PATTERNS[(i + 2 * j) % 7], texture: TEXTURES[(i * 2 + j) % 4],
})));

type Report = { ok: boolean; error?: string; objects: { problems: string[]; volume: number }[] };
const mesh = (b: Uint8Array, kind: 'stl' | '3mf', label: string) => {
  const r = validateBytes(b, kind) as Report;
  expect(r.ok, `${label}: ${r.error ?? r.objects.flatMap((o) => o.problems).join('; ')}`).toBe(true);
  return r.objects.reduce((s, o) => s + o.volume, 0);
};
/** Volume enclosed by an OBJ; also proves that every face uses an existing vertex. */
function objVolume(text: string) {
  const v: number[][] = []; let vol = 0;
  for (const l of text.split('\n')) {
    if (l.startsWith('v ')) v.push(l.slice(2).trim().split(/\s+/).map(Number));
    else if (l.startsWith('f ')) {
      const [a, b, c] = l.slice(2).trim().split(/\s+/).map((x) => v[parseInt(x, 10) - 1]);
      vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
  }
  return vol;
}
const near = (a: number, b: number, label: string) => expect(Math.abs(a - b) / b, `${label}: ${a} vs ${b}`).toBeLessThan(0.003);

describe('every export format, representative phones × styles × materials', () => {
  it('covers every style with every phone and every material', () => {
    expect(new Set(CASES.map((c) => c.phoneId + c.style)).size).toBe(PHONES.length * STYLES.length);
    expect(new Set(CASES.map((c) => c.style + c.materialId)).size).toBe(15);
  });

  it.each(CASES)('$phoneId $style $materialId $pattern $texture', async (c) => {
    const wasm = await wasmP;
    const base = createDefaultDesign({ phoneId: c.phoneId, style: c.style, materialId: c.materialId });
    const one = { ...base, params: { ...base.params, pattern: c.pattern, texture: c.texture } };
    for (const enabled of [false, true]) {
      const d = { ...one, assembly: { enabled, components: {} } };
      const label = `${c.phoneId} ${c.style} ${c.materialId} ${enabled ? 'parts' : 'one piece'}`;
      const inp = input(d);
      const result = generate(wasm, inp);
      const reasons = exportBlockers(result);
      if (REFUSED[label]) { expect(reasons[0], label).toMatch(REFUSED[label]); continue; }
      expect(reasons, label).toEqual([]);
      const m = exportMeshes(wasm, input(d, 'final'));

      const glb = buildGLB(d, result).data as Uint8Array;
      expect(fileProblem('x.glb', glb), label).toBeNull();
      const obj = unzipSync(buildOBJ(d, m).data as Uint8Array);
      const objs = Object.keys(obj).filter((n) => n.endsWith('.obj'));
      for (const n of objs) expect(objVolume(strFromU8(obj[n])), `${label} ${n}`).toBeGreaterThan(0);

      const pack = unzipSync(packageFromMeshes(d, m).data);
      for (const [n, b] of Object.entries(pack)) {
        expect(fileProblem(n, b), `${label} ${n}`).toBeNull();
        if (/\.(stl|3mf)$/.test(n)) mesh(b, n.endsWith('.stl') ? 'stl' : '3mf', `${label} ${n}`);
      }

      if (enabled) {
        for (const mode of ['assembled', 'separate'] as const) for (const f of buildMultipartFiles(d, m.assembly!, { kind: '3mf', mode })) {
          if (f.name.endsWith('.3mf')) mesh(f.data, '3mf', `${label} ${f.name}`);
          else for (const [n, b] of Object.entries(unzipSync(f.data))) mesh(b, '3mf', `${label} ${n}`);
        }
        const parts = m.assembly!.components.filter((x) => x.exportable);
        expect(objs).toHaveLength(parts.length + 1);
      } else {
        const stl = new Uint8Array(toBinarySTL(m.combined, d.name));
        expect(fileProblem('x.stl', stl)).toBeNull();
        const v = mesh(stl, 'stl', label);
        // every format describes the same solid
        near(mesh(to3MF(m, { title: d.name }), '3mf', label), v, `${label} 3MF`);
        near(objVolume(strFromU8(obj[objs[0]])), v, `${label} OBJ`);
      }

      const page = (f: 'pdf' | 'svg' | 'dxf') => buildDrawingPage(f, {
        ctx: { design: d, phone: inp.phone, material: inp.material, printer: inp.printer, result }, revision: 1, mode: { kind: 'all' }, allViews: true, section: { axis: 'x', pos: 0 }, detailPreset: 'camera',
        settings: { convention: 'first-angle', showDims: true, dimCategories: DEFAULT_DIM_CATEGORIES, show: { hidden: true, center: true, phone: false, case: true, construction: true, sectionIndicators: true, cameraDetails: false }, selectedFeature: null, labelOffsets: {}, detailPreset: 'camera' },
        sheet: { size: 'A3', orientation: 'landscape', scale: 'auto', titleBlock: true },
      });
      const enc = (s: string) => new TextEncoder().encode(s);
      expect(fileProblem('x.pdf', toPDF(await page('pdf'))), label).toBeNull();
      const svg = toSVG(await page('svg')), dxf = toDXF(await page('dxf'));
      expect(fileProblem('x.svg', enc(svg)), label).toBeNull();
      expect(fileProblem('x.dxf', enc(dxf)), label).toBeNull();
      expect(`${svg}${dxf}`, label).not.toMatch(/NaN|Infinity|undefined/);

      const project = serializeProject(d);
      expect(fileProblem('x.json', enc(project))).toBeNull();
      const back = parseProject(project);
      expect(JSON.stringify('design' in back ? back.design : back)).toContain(c.phoneId);
    }
  }, 240_000);
});

it('a triangle without area is turned over: same solid, closed for a strict reader', () => {
  // a 10 mm tetrahedron with an extra corner in the middle of one edge, used by only one of the two faces beside it
  const mesh = {
    positions: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 10, 5, 0, 0]),
    indices: new Uint32Array([0, 2, 1, /* front, split at corner 4 */ 0, 4, 3, 4, 1, 3, 0, 3, 2, 1, 2, 3, /* flat */ 0, 1, 4]),
  };
  expect(fileDefects(mesh)).toEqual({ openEdges: 3, degenerate: 1 });
  const fixed = flipFlatTriangles(mesh);
  expect(fileDefects(fixed)).toEqual({ openEdges: 0, degenerate: 0 });
  expect(fixed.positions).toBe(mesh.positions);
  expect(mesh.indices[0]).toBe(0); // the input is not changed
});
