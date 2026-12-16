/** Individual lens rings glued into the camera plate: the plate and its pocket stay closed around every ring. */
import { describe, expect, it } from 'vitest';
import { generate } from '@/engine/pipeline';
import { createDefaultDesign } from '@/data/defaults';
import { phoneProfileSchema, type PhoneProfile } from '@/types/profiles';
import { input, wasmP } from './helpers';

const PARTS = { enabled: true, components: {} };
const check = async (phoneId: string, materialId: string, phone?: PhoneProfile) => {
  const d = createDefaultDesign({ phoneId, materialId, assembly: PARTS, ...(phone ? { phone } : {}) });
  const i = input({ ...d, params: { ...d.params, cameraOpening: 'separate' } });
  const r = generate(await wasmP, phone ? { ...i, phone } : i);
  expect(r.assembly!.components.filter((c) => c.type === 'camera-ring').length).toBeGreaterThan(0);
  for (const id of ['camera-contour', 'assembly', 'watertight']) { const c = r.checks.find((x) => x.id === id)!; expect(c.status, c.detail).toBe('pass'); }
};
describe('lens rings', () => {
  it.each(['pla', 'tpu-95a'])('phone without an island, %s: the collar fills its hole down to the phone', (m) => {
    const phone = phoneProfileSchema.parse({ id: 'custom-rings', brand: 'Custom', model: 'Rings', year: 2026, verification: 'demonstration', custom: true, sourceNote: 'test',
      body: { width: 74, height: 155, thickness: 8.2, cornerRadius: 10, edgeRadius: 1.6 },
      camera: { u: -10, v: 58, width: 34, height: 14, cornerRadius: 7, bump: 1.6, layout: 'rings', lenses: [{ u: -20, v: 58, d: 14 }, { u: 0, v: 58, d: 13 }] },
      buttons: [], bottom: [{ id: 'usb', kind: 'usb-c', x: 0, width: 9.2, height: 3.6 }], tolerance: 0.15 });
    return check(phone.id, m, phone);
  }, 60000);
  it.each(['oneplus-12', 'oneplus-12r', 'apple-iphone-11-pro'])('%s in PLA: no notch in the pocket wall below a ring', (p) => check(p, 'pla'), 60000);
});
