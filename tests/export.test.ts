import { describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { exportMeshes } from '@/engine/pipeline';
import { toBinarySTL, parseBinarySTL } from '@/engine/export/stl';
import { to3MF } from '@/engine/export/threemf';
import { toOBJ } from '@/engine/export/obj';
import { serializeProject, parseProject } from '@/engine/export/project';
import { checkWatertight } from '@/engine/geometry/mesh';
import { createDefaultDesign, createTextLayer } from '@/data/defaults';
import { input, wasmP } from './helpers';

describe('exports', () => {
  it('writes a binary STL in millimetres that round-trips and is watertight', async () => {
    const wasm = await wasmP;
    const m = exportMeshes(wasm, input({}, 'final'));
    expect(checkWatertight(m.combined).ok).toBe(true);
    const stl = toBinarySTL(m.combined, 'test');
    const parsed = parseBinarySTL(stl);
    expect(parsed.triangles).toBe(m.combined.indices.length / 3);
    expect(stl.byteLength).toBe(84 + parsed.triangles * 50);
    const xs = Array.from(parsed.positions.filter((_, i) => i % 3 === 0));
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(70); // mm, not metres
  });

  it('writes a multicolour 3MF with one part per filament colour in a single assembly', async () => {
    const wasm = await wasmP;
    const d = createDefaultDesign();
    const m = exportMeshes(wasm, input({ layers: [createTextLayer({ mode: 'inlay', color: '#ff0000', size: 10 })], appearance: { ...d.appearance, accent: '#00ff00' } }, 'final'));
    expect(m.groups.length).toBe(3); // body, accent (button covers + camera lip), red inlay
    for (const g of m.groups) expect(checkWatertight(g.mesh).ok).toBe(true);
    const zip = unzipSync(to3MF(m, { title: 'Test' }));
    expect(Object.keys(zip)).toEqual(expect.arrayContaining(['[Content_Types].xml', '_rels/.rels', '3D/3dmodel.model']));
    const model = strFromU8(zip['3D/3dmodel.model']);
    expect(model).toContain('unit="millimeter"');
    expect(model).toContain('displaycolor="#FF0000FF"');
    expect((model.match(/<object [^>]*><mesh>/g) ?? []).length).toBe(3);
    // one build item: slicers drop separate items onto the bed, so a raised colour part would lose its height
    expect(model.match(/<item /g)).toHaveLength(1);
    const root = model.match(/<item objectid="(\d+)"/)![1];
    expect(model).toContain(`<object id="${root}" name="Test" type="model"><components>`);
    expect(model.match(/<component /g)).toHaveLength(3);
  });

  it('writes OBJ with materials', async () => {
    const wasm = await wasmP;
    const m = exportMeshes(wasm, input());
    const { obj, mtl } = toOBJ(m, 'case');
    expect(obj).toContain('mtllib case.mtl');
    expect(mtl).toContain('newmtl filament_1');
  });

  it('round-trips project files and rejects invalid ones', () => {
    const d = createDefaultDesign({ name: 'Mine', layers: [createTextLayer()] });
    const r = parseProject(serializeProject(d));
    expect(r.ok && r.design).toEqual(d);
    expect(parseProject('{"format":"other"}').ok).toBe(false);
    expect(parseProject('not json').ok).toBe(false);
  });
});
