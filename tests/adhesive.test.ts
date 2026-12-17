/** A customer must learn before printing that a case needs glue, and must not be told so when it does not. */
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { adhesiveNotice } from '@/engine/assembly/adhesive';
import { exportMeshes, generate } from '@/engine/pipeline';
import { packageFromMeshes } from '@/services/multipartExport';
import { createDefaultDesign } from '@/data/defaults';
import { input, wasmP } from './helpers';

const design = (phoneId: string, materialId: string, ring?: string) => createDefaultDesign({ phoneId, materialId, assembly: { enabled: true, components: ring ? { 'main-contour': { materialId: ring } } : {} } });
const CASES: [string, string, string | undefined, boolean][] = [
  ['apple-iphone-15', 'pla', undefined, true], ['apple-iphone-15', 'petg', 'pla', true], ['apple-iphone-15', 'asa', 'tpu-95a', true], // camera next to the edge, hard body
  ['apple-iphone-15', 'tpu-95a', undefined, false], ['apple-iphone-15', 'tpu-95a', 'pla', false], // snaps into the soft body
  ['samsung-galaxy-s26-plus', 'petg', undefined, false], ['samsung-galaxy-s26-plus', 'pa', undefined, true], ['apple-iphone-12', 'pla', undefined, false], ['apple-iphone-12', 'pa', undefined, true], // known limit: nylon needs more clearance, so the flange no longer fits (docs/RING-JOINTS.md)
  ['samsung-galaxy-s26-ultra', 'pla', undefined, false], ['samsung-galaxy-s25-ultra', 'petg', undefined, false], // pushed in from inside
];
describe('glue notice', () => {
  it.each(CASES)('%s, body %s, ring %s: glue %s', async (phoneId, body, ring, needed) => {
    const wasm = await wasmP, d = design(phoneId, body, ring);
    const n = adhesiveNotice(generate(wasm, input(d)).assembly!.components);
    expect(!!n).toBe(needed);
    if (n) { expect(n.parts).toContain('Main camera contour'); expect(n.text).toContain('Glue is not part of the download'); }
    const zip = unzipSync(packageFromMeshes(d, exportMeshes(wasm, input(d, 'final'))).data);
    const text = strFromU8(zip['Component_Information.txt']), manifest = JSON.parse(strFromU8(zip['manifest.json']));
    expect(text.includes('You need glue for this case')).toBe(needed);
    expect(manifest.needsAdhesive).toBe(needed);
    expect(manifest.components.some((c: { needsAdhesive: boolean }) => c.needsAdhesive)).toBe(needed);
  }, 120000);
  it('a one-piece case never asks for glue', () => { expect(adhesiveNotice(undefined)).toBeNull(); expect(adhesiveNotice([])).toBeNull(); });
});
