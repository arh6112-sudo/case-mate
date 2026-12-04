/**
 * Every camera architecture fixture (data/phones/fixtures.ts): the default single opening is valid and watertight;
 * separate openings are either valid and watertight or reported unavailable (never silently merged); and enlarging
 * one opening in individual mode never changes the others.
 */
import { describe, expect, it } from 'vitest';
import { CAMERA_FIXTURES, CUSTOM_FIXTURE } from '@/data/phones/fixtures';
import { exportBlockers, generate } from '@/engine/pipeline';
import { cameraModeAvailability, resolveCameraLayout, withField } from '@/engine/camera/layout';
import { createDefaultDesign } from '@/data/defaults';
import type { PhoneProfile } from '@/types/profiles';
import type { Design } from '@/types/design';
import { input, wasmP } from './helpers';

const fixtures: { architecture: string; profile: PhoneProfile }[] = [...CAMERA_FIXTURES, { architecture: 'custom', profile: CUSTOM_FIXTURE }];
const solid = (r: ReturnType<typeof generate>) => ['watertight', 'self-intersection', 'disconnected'].every((id) => r.checks.find((c) => c.id === id)?.status === 'pass');

describe('camera architecture fixtures', () => {
  it('build valid, watertight cases in both opening modes or report the mode unavailable', async () => {
    const wasm = await wasmP;
    const bad: string[] = [];
    for (const f of fixtures) {
      for (const mode of ['single', 'separate'] as const) {
        const d0 = createDefaultDesign({ phoneId: f.profile.id });
        const d: Design = { ...d0, params: { ...d0.params, cameraOpening: mode } };
        const inp = { ...input(d), phone: f.profile };
        const r = generate(wasm, inp);
        const tag = `${f.architecture} (${f.profile.id}) ${mode}`;
        if (!solid(r)) bad.push(`${tag}: not watertight`);
        if (mode === 'single' && !r.camera!.valid) bad.push(`${tag}: ${r.camera!.conflicts.find((c) => c.severity === 'error')?.message}`);
        if (mode === 'separate') {
          const avail = cameraModeAvailability(d, f.profile, inp.material, inp.printer).separate.available;
          if (avail !== r.camera!.valid) bad.push(`${tag}: availability disagrees with layout`);
          if (!r.camera!.valid && !exportBlockers(r).length) bad.push(`${tag}: invalid but exportable`);
        }
      }
    }
    expect(bad).toEqual([]);
  }, 300000);

  it('editing one opening in individual mode leaves every other opening unchanged', () => {
    for (const f of fixtures) {
      const d0 = createDefaultDesign({ phoneId: f.profile.id });
      const d: Design = { ...d0, params: { ...d0.params, cameraOpening: 'separate' } };
      const inp = input(d);
      const l0 = resolveCameraLayout(d, f.profile, inp.material, null);
      const target = l0.openings[0];
      const l1 = resolveCameraLayout(withField(d, target.id, 'clearance', target.clearance + 0.1), f.profile, inp.material, null);
      for (const o of l0.openings.slice(1)) expect(l1.openings.find((x) => x.id === o.id)!.outline, `${f.architecture} ${o.id}`).toEqual(o.outline);
      expect(l1.components).toEqual(l0.components);
    }
  });
});
