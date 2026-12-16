/**
 * The parts shown in the preview are the parts in the files: same parts, same joints. Borderline cases used to be decided on the
 * coarser curves of the preview. PREVIEW_FULL=1 checks 13 material pairs instead of 4 on every phone.
 */
import { describe, expect, it } from 'vitest';
import { scoped } from '@/engine/geometry/manifold';
import { QUALITY } from '@/engine/geometry/shapes';
import { buildCase } from '@/engine/geometry/case';
import { resolveConstruction } from '@/engine/geometry/construction';
import { resolveCameraLayout } from '@/engine/camera/layout';
import { createDefaultDesign } from '@/data/defaults';
import { builtinPhones } from '@/data/phones';
import { input, wasmP } from './helpers';

const PAIRS: [string, string][] = process.env.PREVIEW_FULL === '1'
  ? ['pla', 'petg', 'pa', 'abs', 'tpu-95a'].flatMap((m) => [...new Set([m, 'tpu-95a', 'pla'])].map((r): [string, string] => [m, r]))
  : [['pla', 'pla'], ['petg', 'pla'], ['pa', 'tpu-95a'], ['tpu-95a', 'tpu-95a']];
const joints = async (phoneId: string, materialId: string, ring: string, quality: 'preview' | 'final') => {
  const wasm = await wasmP;
  return scoped(() => {
    const i = input(createDefaultDesign({ phoneId, materialId, assembly: { enabled: true, components: { 'main-contour': { materialId: ring } } } }), quality);
    const { dims, resolved } = resolveConstruction(i.design, i.phone, i.material);
    const b = buildCase(wasm, QUALITY[quality], i.design, i.phone, dims, resolved, i.fonts, quality, resolveCameraLayout(i.design, i.phone, i.material, i.printer), { material: i.material, printer: i.printer });
    return { parts: b.assembly!.components.map((c) => `${c.id}: ${c.attachment.method}`), left: b.assembly!.unavailable.map((u) => u.id) };
  });
};
describe('preview and files agree on parts and joints', () => {
  it.each(builtinPhones.map((p) => p.id))('%s', async (id) => {
    for (const [m, r] of PAIRS) expect(await joints(id, m, r, 'preview'), `${m} case, ${r} ring`).toEqual(await joints(id, m, r, 'final'));
  }, 120000);
});
