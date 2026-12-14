/**
 * Internal fit coupons (always validated) and the representative multipart export fixtures in docs/audit/multipart
 * (written only with MULTIPART_FIXTURES=1, so ordinary test runs never touch the repository).
 */
import { describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { exportMeshes } from '@/engine/pipeline';
import { fitCoupons } from '@/engine/assembly/coupons';
import { slugPart } from '@/engine/export/multipart';
import { packageFromMeshes } from '@/services/multipartExport';
import { toBinarySTL } from '@/engine/export/stl';
import { createDefaultDesign } from '@/data/defaults';
import { builtinMaterials } from '@/data/materials';
import { builtinPhones } from '@/data/phones';
// @ts-expect-error untyped ESM helper (plain JS, intentionally independent of the product code)
import { validateBytes } from '../scripts/validate-mesh.mjs';
import { input, wasmP } from './helpers';

const WRITE = process.env.MULTIPART_FIXTURES === '1';
const DIR = join(__dirname, '..', 'docs', 'audit', 'multipart');

const FIXTURES = [
  { phoneId: 'samsung-galaxy-s26-ultra', materialId: 'pla', accent: '#ff7a1a' },
  { phoneId: 'apple-iphone-16-pro', materialId: 'tpu-95a', accent: '#3a6df0' },
  { phoneId: 'google-pixel-9-pro', materialId: 'petg', accent: '#2fb36b' },
];

describe('multipart fit coupons (internal)', () => {
  it('cropped pocket + part at three clearances, valid printable meshes', async () => {
    const wasm = await wasmP;
    const d = createDefaultDesign({ phoneId: 'samsung-galaxy-s26-ultra', materialId: 'pla', assembly: { enabled: true, components: {} } });
    const coupons = fitCoupons(wasm, input(d, 'final'), 'main-contour', [0.1, 0.15, 0.25]);
    expect(coupons).toHaveLength(3);
    for (const c of coupons) {
      for (const m of [c.body, c.part]) {
        const r = validateBytes(new Uint8Array(toBinarySTL(m, 'coupon')), 'stl');
        expect(r.objects[0].problems).toEqual([]);
        expect(r.objects[0].components).toBe(1);
        expect(r.objects[0].bbox.size[0]).toBeLessThan(60);
      }
      if (WRITE) {
        mkdirSync(join(DIR, 'coupons'), { recursive: true });
        const tag = `${slugPart(d.phoneId)}__${c.componentId}__clearance-${c.clearance.toFixed(2)}`;
        writeFileSync(join(DIR, 'coupons', `${tag}__body.stl`), new Uint8Array(toBinarySTL(c.body, tag)));
        writeFileSync(join(DIR, 'coupons', `${tag}__part.stl`), new Uint8Array(toBinarySTL(c.part, tag)));
      }
    }
  }, 120000);
});

describe.skipIf(!WRITE)('multipart export fixtures', () => {
  for (const f of FIXTURES) {
    it(f.phoneId, async () => {
      const wasm = await wasmP;
      const d = createDefaultDesign({ phoneId: f.phoneId, materialId: f.materialId, name: 'Multipart fixture', assembly: { enabled: true, components: { 'main-contour': { color: f.accent } } } });
      const m = exportMeshes(wasm, input(d, 'final'));
      const pkg = packageFromMeshes(d, m);
      mkdirSync(DIR, { recursive: true });
      writeFileSync(join(DIR, pkg.name.replace('.zip', `_${f.materialId}.zip`)), pkg.data);
    }, 120000);
  }
});
