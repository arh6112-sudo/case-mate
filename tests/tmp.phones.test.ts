import { it } from 'vitest';
import { generate } from '@/engine/pipeline';
import { builtinPhones } from '@/data/phones';
import { validatePhoneProfile } from '@/engine/validation/phoneProfile';
import { createDefaultDesign } from '@/data/defaults';
import { input, wasmP } from './helpers';
it('apple', async () => {
  const wasm = await wasmP;
  for (const p of builtinPhones.filter((x) => x.brand === 'Apple')) {
    const v = validatePhoneProfile(p);
    const out: string[] = [];
    for (const [mat, opening] of [['tpu-95a', 'single'], ['pla', 'separate']] as const) {
      const d = createDefaultDesign({ phoneId: p.id, materialId: mat });
      const r = generate(wasm, input({ ...d, params: { ...d.params, cameraOpening: opening } }));
      const w = r.checks.find((c) => c.id === 'watertight');
      const fails = r.checks.filter((c) => c.status === 'fail').map((c) => c.id);
      out.push(`${mat}/${opening}: ${w?.status} bodies=${r.stats.bodies} fails=[${fails.join(',')}]`);
    }
    console.log(p.id.padEnd(28), v.errors.length ? 'ERR ' + v.errors.join(' | ') : 'ok', v.warnings.length ? 'W:' + v.warnings.length : '', '|', out.join(' | '));
  }
}, 900000);
