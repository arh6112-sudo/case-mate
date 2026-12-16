/** Mixed materials never open a camera contour. The 12 public phones always; every phone in the catalogue with CONTOUR_FULL=1. */
import { beforeAll, expect, it } from 'vitest';
import { generate, getWasm } from '@/engine/pipeline';
import { exportBlockers } from '@/engine/validation/exportBlockers';
import { createDefaultDesign } from '@/data/defaults';
import { builtinPhones } from '@/data/phones';
import { DEFAULT_DEVICE_GROUP } from '@/data/release/devices';
import { findMaterial } from '@/data/registry';
import type { Wasm } from '@/engine/geometry/manifold';

let wasm: Wasm;
beforeAll(async () => { wasm = await getWasm(); });
const PAIRS = [['tpu-95a', 'petg'], ['tpu-95a', 'abs'], ['petg', 'tpu-95a'], ['pla', 'tpu-85a'], ['pla', 'asa'], ['abs', 'pa']] as const;
const phones = builtinPhones.filter((p) => process.env.CONTOUR_FULL || DEFAULT_DEVICE_GROUP.get(p.id) === 'preview');
it.each(phones.map((p) => [p.id] as const))('%s', (id) => {
  const phone = builtinPhones.find((p) => p.id === id)!;
  const run = (body: string, components: Record<string, { materialId: string }>) => { const d = createDefaultDesign({ phoneId: id, materialId: body, assembly: { enabled: true, components } }); return generate(wasm, { design: d, phone, material: findMaterial(body), printer: null, fonts: {}, quality: 'preview' }); };
  const bad: string[] = [];
  for (const [body, part] of PAIRS) {
    const plain = run(body, {});
    const mixed = run(body, Object.fromEntries(plain.assembly!.components.slice(1).map((c) => [c.id, { materialId: part }])));
    const blocked = (r: typeof plain) => exportBlockers(r).join(' ');
    // what one material blocks anyway (a phone that a hard case cannot hold) is not the question here
    if (blocked(mixed) && !blocked(plain)) bad.push(`${body} + ${part}: ${blocked(mixed)}`);
    if (mixed.checks.find((c) => c.id === 'camera-contour')?.status === 'fail') bad.push(`${body} + ${part}: open contour`);
    if (mixed.assembly!.components.length !== plain.assembly!.components.length) bad.push(`${body} + ${part}: ${mixed.assembly!.components.length} parts instead of ${plain.assembly!.components.length}`);
  }
  expect(bad).toEqual([]);
}, 300_000);
