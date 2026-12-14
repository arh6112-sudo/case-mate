/**
 * Stale per-opening camera adjustments (user report 2026-12-04/05, Galaxy S26 Ultra): adjustments are keyed by
 * component id ("lens-4"), which means different hardware on another phone or after a profile correction. A leftover
 * lens-4 diameter of 18.5 mm (the old periscope ring) produced an oversized opening overlapping the pill and the flash.
 */
import { describe, expect, it } from 'vitest';
import { builtinPhones } from '@/data/phones';
import { createDefaultDesign } from '@/data/defaults';
import { cameraHardwareSignature, reconcileCameraDesign, resolveCameraLayout } from '@/engine/camera/layout';
import { findMaterial } from '@/data/registry';
import { useEditor } from '@/store/editor';
import type { Design } from '@/types/design';
import type { PhoneProfile } from '@/types/profiles';

const s26 = builtinPhones.find((p) => p.id === 'samsung-galaxy-s26-ultra')!;
const s25 = builtinPhones.find((p) => p.id === 'samsung-galaxy-s25-ultra')!;
const withOverride = (phoneId: string, hw?: string): Design => {
  const d = createDefaultDesign({ phoneId, materialId: 'pla' });
  return { ...d, camera: { adjust: 'individual', openings: { 'lens-4': { diameter: 18.5 } }, combined: [], ...(hw ? { hw } : {}) } };
};
const lens4 = (d: Design, phone: PhoneProfile) => resolveCameraLayout(d, phone, findMaterial('pla'), null).openings.find((o) => o.id === 'cam:lens-4')!;

describe('stale camera adjustments', () => {
  it('an adjustment signed for other hardware is ignored by the layout', () => {
    // the S25 Ultra keeps lens 4 in its own opening (on the measured S26 Ultra it joins the single module opening)
    const fresh = lens4(createDefaultDesign({ phoneId: s25.id, materialId: 'pla' }), s25);
    const stale = withOverride(s25.id, cameraHardwareSignature(s26));
    expect(lens4(stale, s25).width).toBeCloseTo(fresh.width, 6);
    // signed for this phone: applied
    expect(lens4(withOverride(s25.id, cameraHardwareSignature(s25)), s25).width).toBeCloseTo(18.5, 1);
  });

  it('loading a saved design drops unsigned or mismatched adjustments; editing stamps them', () => {
    expect(reconcileCameraDesign(withOverride(s26.id), s26, 'drop').camera.openings).toEqual({});
    expect(reconcileCameraDesign(withOverride(s26.id, 'other'), s26, 'stamp').camera.openings).toEqual({});
    expect(reconcileCameraDesign(withOverride(s26.id), s26, 'stamp').camera.hw).toBe(cameraHardwareSignature(s26));
  });

  it('switching phone in the editor starts from the global camera settings', () => {
    const st = useEditor.getState();
    st.load(createDefaultDesign({ phoneId: s25.id }));
    expect(st.setValue('camera.adjust', 'individual').ok).toBe(true);
    useEditor.getState().update((d) => ({ ...d, camera: { ...d.camera, openings: { 'lens-4': { clearance: 0.3 } } } }));
    expect(useEditor.getState().design.camera.hw).toBe(cameraHardwareSignature(s25));
    useEditor.getState().update((d) => ({ ...d, phoneId: s26.id }));
    expect(useEditor.getState().design.camera.openings).toEqual({});
    expect(useEditor.getState().design.camera.adjust).toBe('global');
  });

  it('a profile correction (changed hardware) invalidates the signature', () => {
    const moved: PhoneProfile = { ...s26, camera: { ...s26.camera, lenses: s26.camera.lenses?.map((l, i) => (i === 0 ? { ...l, d: l.d + 1 } : l)) } } as PhoneProfile;
    expect(cameraHardwareSignature(moved)).not.toBe(cameraHardwareSignature(s26));
  });
});
