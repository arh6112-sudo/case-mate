import { describe, expect, it } from 'vitest';
import { getPhones } from '@/data/registry';
import { SAMSUNG_GUIDES } from '@/data/phones/samsung-guides';
import { phoneProfileSchema } from '@/types/profiles';
import { guideRecommendation, magnetGuideWarnings, magnetRecessRadii } from '@/engine/validation/magnetGuide';
import { validatePhoneProfile } from '@/engine/validation/phoneProfile';

const phones = getPhones();
const byId = (id: string) => phones.find((p) => p.id === id)!;
const guided = Object.keys(SAMSUNG_GUIDES);

describe('Samsung accessory reference guides', () => {
  it('covers exactly the nine models with a supplied drawing', () => {
    expect(guided.sort()).toEqual([
      'samsung-galaxy-s25', 'samsung-galaxy-s25-edge', 'samsung-galaxy-s25-fe', 'samsung-galaxy-s25-plus', 'samsung-galaxy-s25-ultra',
      'samsung-galaxy-s26', 'samsung-galaxy-s26-fe', 'samsung-galaxy-s26-plus', 'samsung-galaxy-s26-ultra',
    ]);
    expect(phones.filter((p) => p.accessoryGuide).map((p) => p.id).sort()).toEqual(guided);
  });

  // printed values: [nfc fromTop, nfc fromRight, coil fromTop, coil fromRight, d_shift, θ_tilt]
  const printed: Record<string, number[]> = {
    'samsung-galaxy-s25': [37.0, 25.0, 76.47, 35.23, 3, 10],
    'samsung-galaxy-s25-plus': [41.85, 23.07, 82.23, 37.89, 3, 0],
    'samsung-galaxy-s25-ultra': [42.0, 22.0, 84.41, 38.82, 3, 8],
    'samsung-galaxy-s25-edge': [36.0, 25.0, 82.12, 37.79, 3, 0],
    'samsung-galaxy-s25-fe': [45.0, 23.0, 82.68, 38.33, 2, 0],
    'samsung-galaxy-s26': [33.5, 26.5, 80.88, 35.84, 6.1, 0],
    'samsung-galaxy-s26-plus': [44.95, 23.55, 82.2, 37.9, 3, 0],
    'samsung-galaxy-s26-ultra': [42.0, 22.0, 86.29, 39.03, 4.5, 0],
    'samsung-galaxy-s26-fe': [45.15, 23.15, 82.83, 38.48, 2, 0],
  };
  it.each(Object.entries(printed))('%s carries the printed values', (id, [nt, nr, ct, cr, shift, tilt]) => {
    const g = byId(id).accessoryGuide!;
    expect([g.nfc.fromTop, g.nfc.fromRight, g.coil.fromTop, g.coil.fromRight, g.magnet.shift, g.magnet.tilt]).toEqual([nt, nr, ct, cr, shift, tilt]);
    expect(g.coil.d).toBe(42);
    expect(byId(id).magnetCenter).toEqual([0, -shift]);
  });

  it.each(guided)('%s: the drawing agrees with the profile body (coil centre = body centre shifted by d_shift)', (id) => {
    const p = byId(id), g = p.accessoryGuide!;
    // the sheets state ±0.05 mm; allow 0.06 for the 0.1 mm rounding of published body sizes
    expect(Math.abs(g.coil.u)).toBeLessThanOrEqual(0.06);
    expect(Math.abs(g.coil.v + g.magnet.shift)).toBeLessThanOrEqual(0.06);
  });

  it.each(guided)('%s: profile parses and validates with the guide attached', (id) => {
    const p = byId(id);
    expect(phoneProfileSchema.parse(p).accessoryGuide).toEqual(p.accessoryGuide);
    const v = validatePhoneProfile(p);
    expect(v.errors).toEqual([]);
    expect(v.warnings.filter((w) => /magnet ring/.test(w))).toEqual([]);
  });

  it('records the magnet and shield sheets', () => {
    const s25 = byId('samsung-galaxy-s25').accessoryGuide!.magnet;
    expect([s25.a.rIn, s25.a.rOut, s25.b.rIn, s25.b.rOut, s25.a.thickness, s25.b.thickness, s25.stack]).toEqual([23.5, 27.55, 23.5, 27.05, 0.7, 0.35, 0.95]);
    expect(s25.shield).toMatchObject({ material: 'SPCC', rIn: 23.0, rOut: 27.55, width: 4.55, thickness: 0.5, slit: 22.5 });
    expect([s25.coverThickness.max, s25.magnetToSurface.max, s25.airGap, s25.totalThickness, s25.a.grade]).toEqual([2.15, 0.8, 0.05, 2.2, 'N35SH']);
    expect(byId('samsung-galaxy-s25-plus').accessoryGuide!.magnet.a.grade).toBe('N45SH');
    const fe = byId('samsung-galaxy-s25-fe').accessoryGuide!.magnet;
    expect([fe.coverThickness.max, fe.magnetToSurface.max, fe.totalThickness]).toEqual([2.05, 0.75, 2.1]);

    const s26 = byId('samsung-galaxy-s26').accessoryGuide!.magnet;
    expect([s26.a.rIn, s26.a.rOut, s26.a.angle, s26.b.angle, s26.stack, s26.innerPlusAir]).toEqual([23.3, 27.35, 21.5, 22.5, 0.75, 0.35]);
    expect(s26.coverThickness).toEqual({ min: 1.5, max: 1.9 });
    expect(s26.magnetToSurface).toEqual({ min: 0.4, max: 0.8 });
    expect(s26.shield).toMatchObject({ material: 'SPCC (EGI)', rIn: 23.2, rOut: 27.35, width: 4.15, thickness: 0.3 });
    expect(s26.zones).toEqual({ 'W_m,1': 0.9, 'W_m,2': 1.75, 'W_m,3': 1.4, 'W_m,4': 1.25, 'W_m,5': 1.0, 'W_m,6': 3.05, 'θ_d,A': 22.5 });
    const s26fe = byId('samsung-galaxy-s26-fe').accessoryGuide!.magnet;
    expect([s26fe.coverThickness.min, s26fe.magnetToSurface.min, s26fe.magnetToSurface.max, s26fe.b.angle, s26fe.zones['θ_d,A']]).toEqual([1.6, 0.5, 0.7, 8.4, 22.8]);
    expect(s26fe.silicone).toEqual({ coverThickness: 1.9, magnetToSurface: 0.7, thicknessA: 0.85, thicknessB: 0.5, stack: 0.9 });
  });

  it('widths on the sheets add up (consistency of the transcription)', () => {
    for (const id of guided) {
      const m = byId(id).accessoryGuide!.magnet;
      expect(m.a.rOut - m.a.rIn).toBeCloseTo(m.a.width, 6);
      expect(m.b.rOut - m.b.rIn).toBeCloseTo(m.b.width, 6);
      expect(m.shield.rOut - m.shield.rIn).toBeCloseTo(m.shield.width, 6);
      expect(m.zones['W_m,1'] + (m.zones['W_m,nz'] ?? m.zones['W_m,1']) + m.zones['W_m,2']).toBeCloseTo(m.b.width, 6);
    }
  });

  it('Galaxy S25 Ultra camera follows the drawing: ring column, then laser-AF ring, flash, periscope ring', () => {
    const p = byId('samsung-galaxy-s25-ultra');
    const W = 77.6, H = 162.8;
    const at = (x: number, y: number) => ({ u: +(x - W / 2).toFixed(2), v: +(H / 2 - y).toFixed(2) });
    expect(p.camera.layout).toBe('rings');
    expect(p.camera.bump).toBe(2.45);
    expect(p.camera.lenses).toEqual([14.18, 32.43, 50.68].map((y, i) => ({ id: `lens-${i + 1}`, ...at(14.18, y), d: 16.35, protrusion: 2.45 })));
    const f = Object.fromEntries((p.backFeatures ?? []).map((b) => [b.id, b]));
    expect(f['sensor-1']).toMatchObject({ kind: 'sensor', ...at(30.98, 14.18), d: 9.72, protrusion: 1.55 });
    expect(f['flash-1']).toMatchObject({ kind: 'flash', ...at(30.98, 23.3), d: 3.9, protrusion: 0 });
    expect(f['lens-4']).toMatchObject({ kind: 'lens', ...at(30.98, 32.43), d: 9.72, protrusion: 1.55 });
    expect(p.dataStatus?.camera).toBe('official-drawing');
    expect(validatePhoneProfile(p).errors).toEqual([]);
  });

  it('sizes the recess from the guide envelope; generic ring otherwise', () => {
    expect(magnetRecessRadii(byId('samsung-galaxy-s25'))).toEqual({ rIn: 22.85, rOut: 27.7, guided: true });
    expect(magnetRecessRadii(byId('samsung-galaxy-s26-ultra'))).toEqual({ rIn: 23.05, rOut: 27.5, guided: true });
    expect(magnetRecessRadii(byId('google-pixel-10'))).toEqual({ rIn: 22.5, rOut: 28.5, guided: false });
  });

  it.each(guided)('%s: the recommended back / recess satisfies every guide check', (id) => {
    const p = byId(id), m = p.accessoryGuide!.magnet;
    const r = guideRecommendation(m);
    expect(r.depth).toBeLessThanOrEqual(1.5); // slider range
    expect(magnetGuideWarnings(p, r.back, r.depth)).toEqual([]);
  });

  it('warns when the floor, back or depth leave the guide', () => {
    const p = byId('samsung-galaxy-s25');
    // magnetic style defaults: back 2.0, recess 0.8 → floor 1.2 (> 0.8), depth below the 0.95 stack
    const w = magnetGuideWarnings(p, 2.0, 0.8);
    expect(w.some((s) => /d_z,1/.test(s))).toBe(true);
    expect(w.some((s) => /at most 0\.80 mm \(d_z,2\)/.test(s))).toBe(true);
    expect(w.some((s) => /T_tt 0\.95/.test(s))).toBe(true);
    expect(magnetGuideWarnings(byId('samsung-galaxy-s26'), 1.7, 1.4)).toEqual([expect.stringMatching(/at least 0\.40 mm/)]);
    expect(magnetGuideWarnings(byId('google-pixel-10'), 2.0, 0.8)).toEqual([]);
  });
});
