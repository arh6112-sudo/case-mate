/**
 * The complete-case ZIP for every preview and launch phone in TPU, PETG and PLA, as separate parts and as one piece:
 * every STL and 3MF must pass the independent validator without a single problem. Found by the release session
 * (2026-12-14): 18 of 96 multipart bodies had sliver triangles, two of them open edges.
 */
import { describe, expect, it } from 'vitest';
import { unzipSync } from 'fflate';
import { exportMeshes } from '@/engine/pipeline';
import { createDefaultDesign } from '@/data/defaults';
import { builtinPhones } from '@/data/phones';
import { buildMultipartFiles, packageFromMeshes } from '@/services/multipartExport';
// @ts-expect-error untyped ESM helper (plain JS, intentionally independent of the product code)
import { validateBytes } from '../scripts/validate-mesh.mjs';
import { input, wasmP } from './helpers';

const IPHONES = '17-pro-max 17-pro 17 air 16-pro-max 16-pro 16 16-plus 16e 15-pro-max 15-pro 15-plus 15 14-pro-max 14-pro 14-plus 14 13-pro-max 13-pro 13 13-mini 12-pro-max 12-pro 12 12-mini se-3';
const GALAXIES = 's26-ultra s26-plus s26 s25-ultra s25-plus s25';
/** Preview + launch groups of data/release/devices.ts (release branch). */
const PHONES = [...IPHONES.split(' ').map((x) => `apple-iphone-${x}`), ...GALAXIES.split(' ').map((x) => `samsung-galaxy-${x}`)];

type Report = { ok: boolean; objects: { problems: string[] }[] };
const problems = (zip: Uint8Array) => Object.entries(unzipSync(zip)).filter(([f]) => /\.(stl|3mf)$/.test(f))
  .flatMap(([f, b]) => { const r = validateBytes(b, f.endsWith('.stl') ? 'stl' : '3mf') as Report; return r.ok ? [] : [`${f}: ${r.objects.flatMap((o) => o.problems).join('; ')}`]; });

describe('complete-case package, all launch phones', () => {
  it('lists 32 existing phones', () => {
    expect(PHONES).toHaveLength(32);
    for (const id of PHONES) expect(builtinPhones.some((p) => p.id === id), id).toBe(true);
  });

  it.each(PHONES)('%s: every file is a clean closed solid', async (phoneId) => {
    const wasm = await wasmP;
    const bad: string[] = [];
    for (const materialId of ['tpu-95a', 'petg', 'pla']) for (const enabled of [true, false]) {
      const d = createDefaultDesign({ phoneId, materialId, assembly: { enabled, components: {} } });
      bad.push(...problems(packageFromMeshes(d, exportMeshes(wasm, input(d, 'final'))).data).map((p) => `${materialId} ${enabled ? 'parts' : 'one piece'} ${p}`));
    }
    expect(bad).toEqual([]);
  }, 180_000);

  it('refuses to write a body that is not closed', async () => {
    const wasm = await wasmP;
    const d = createDefaultDesign({ phoneId: 'apple-iphone-16-pro', assembly: { enabled: true, components: {} } });
    const m = exportMeshes(wasm, input(d, 'final'));
    const body = m.assembly!.components[0];
    const broken = { ...body, mesh: { ...body.mesh, indices: body.mesh.indices.slice(3) } };
    const a = { ...m.assembly!, components: [broken, ...m.assembly!.components.slice(1)] };
    expect(() => packageFromMeshes(d, { ...m, assembly: a })).toThrow(/Main case body is not closed/);
    expect(() => buildMultipartFiles(d, a, { kind: 'stl', componentId: 'main-body' })).toThrow(/not closed/);
    expect(() => buildMultipartFiles(d, a, { kind: '3mf', mode: 'separate' })).toThrow(/not closed/);
  });
});
