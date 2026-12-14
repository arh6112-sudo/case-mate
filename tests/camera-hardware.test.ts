/**
 * Camera HARDWARE regression (phone data, not case geometry): every profile describes physically possible hardware
 * with stable component ids, honest provenance, and the architecture fixtures cover every supported layout.
 */
import { describe, expect, it } from 'vitest';
import { builtinPhones } from '@/data/phones';
import { CAMERA_FIXTURES, CUSTOM_FIXTURE, type CameraArchitecture } from '@/data/phones/fixtures';
import { hardwareErrors, hardwareParts, MIN_HARDWARE_GAP, validatePhoneProfile } from '@/engine/validation/phoneProfile';
import type { PhoneProfile } from '@/types/profiles';

const gap = (p: PhoneProfile, a: string, b: string) => {
  const parts = hardwareParts(p);
  const x = parts.find((h) => h.id === a)!, y = parts.find((h) => h.id === b)!;
  return Math.hypot(x.u - y.u, x.v - y.v) - (x.d + y.d) / 2;
};

describe('camera hardware plausibility', () => {
  it.each(builtinPhones.map((p) => [p.id, p] as const))('%s: no overlapping, touching, off-back or straddling hardware', (_, p) => {
    expect(hardwareErrors(p)).toEqual([]);
  });

  it('every pair of separate parts keeps the minimum physical gap', () => {
    for (const p of builtinPhones) {
      const parts = hardwareParts(p);
      for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++)
        expect(gap(p, parts[i].id, parts[j].id), `${p.id} ${parts[i].id}/${parts[j].id}`).toBeGreaterThanOrEqual(MIN_HARDWARE_GAP - 1e-6);
    }
  });

  it('Pixel 9 Pro / 10 Pro / 10: the third lens no longer overlaps the flash or sensor', () => {
    for (const id of ['google-pixel-9-pro', 'google-pixel-10-pro', 'google-pixel-10', 'google-pixel-9-pro-xl', 'google-pixel-10-pro-xl']) {
      const p = builtinPhones.find((x) => x.id === id)!;
      expect(gap(p, 'lens-3', 'flash-1'), id).toBeGreaterThan(1);
      expect(gap(p, 'lens-3', 'sensor-1'), id).toBeGreaterThan(1);
    }
  });

  it('every phone describes its flash (iPhone 11 family used to have none)', () => {
    for (const p of builtinPhones) expect(hardwareParts(p).some((h) => h.kind === 'flash'), p.id).toBe(true);
  });
});

describe('detects impossible hardware', () => {
  const base = builtinPhones.find((x) => x.id === 'samsung-galaxy-s26')!;
  const lenses = base.camera.lenses!;
  it('overlapping lenses', () => {
    const p = { ...base, camera: { ...base.camera, lenses: [lenses[0], { ...lenses[1], v: lenses[0].v - 5 }, lenses[2]] } };
    expect(hardwareErrors(p).some((e) => /lens-1 and lens-2 overlap/.test(e))).toBe(true);
  });
  it('a flash straddling the island edge', () => {
    const f = base.backFeatures!.find((x) => x.kind === 'flash')!;
    const edgeU = base.camera.u + base.camera.width / 2;
    const p = { ...base, backFeatures: [{ ...f, u: edgeU }] };
    expect(hardwareErrors(p).some((e) => /flash-1 straddles/.test(e))).toBe(true);
  });
  it('an outside lens overlapping the island, and a part off the back', () => {
    const p = { ...base, backFeatures: [{ kind: 'lens' as const, u: base.camera.u, v: base.camera.v, d: 8 }, { kind: 'sensor' as const, u: base.body.width / 2 - 0.5, v: 0, d: 3 }] };
    const errs = hardwareErrors(p);
    expect(errs.some((e) => /listed as an outside lens but overlaps the camera island/.test(e))).toBe(true);
    expect(errs.some((e) => /sensor-1 runs off the flat back/.test(e))).toBe(true);
  });
  it('custom profiles go through the same checks', () => {
    const r = validatePhoneProfile({ ...CUSTOM_FIXTURE, backFeatures: [...CUSTOM_FIXTURE.backFeatures!, { kind: 'flash', u: CUSTOM_FIXTURE.backFeatures![0].u, v: CUSTOM_FIXTURE.backFeatures![0].v, d: 4 }] });
    expect(r.errors.some((e) => /overlap/.test(e))).toBe(true);
  });
});

describe('component ids and per-component data', () => {
  it('ids follow the contract ordering rule and are explicit on every built-in profile', () => {
    for (const p of builtinPhones) {
      const parts = hardwareParts(p);
      const nLens = parts.filter((h) => h.kind === 'lens').length;
      expect(parts.filter((h) => h.kind === 'lens').map((h) => h.id), p.id).toEqual(Array.from({ length: nLens }, (_, i) => `lens-${i + 1}`));
      for (const kind of ['flash', 'sensor', 'microphone'] as const) {
        const prefix = kind === 'microphone' ? 'mic' : kind;
        const ofKind = parts.filter((h) => h.kind === kind);
        expect(ofKind.map((h) => h.id), `${p.id} ${kind}`).toEqual(ofKind.map((_, i) => `${prefix}-${i + 1}`));
      }
      // explicit ids in the data (so reordering a profile later cannot silently re-key user overrides)
      for (const l of p.camera.lenses ?? []) expect(l.id, p.id).toBeTruthy();
      for (const f of p.backFeatures ?? []) expect(f.id, p.id).toBeTruthy();
    }
  });

  it('protrusion: lenses stand at the bump height; windows beside the island are flush', () => {
    for (const p of builtinPhones) {
      for (const h of hardwareParts(p)) {
        expect(h.protrusion, `${p.id} ${h.id}`).toBeGreaterThanOrEqual(0);
        expect(h.protrusion, `${p.id} ${h.id}`).toBeLessThanOrEqual(p.camera.bump + 1e-9);
        // drawing-derived cameras carry measured per-ring heights (e.g. S25 Ultra side rings 1.55 mm vs 2.45 mm column)
        if (h.kind === 'lens' && !CAMERA_FROM_DRAWING.includes(p.id)) expect(h.protrusion, `${p.id} ${h.id}`).toBe(p.camera.bump);
      }
    }
    const s26 = builtinPhones.find((x) => x.id === 'samsung-galaxy-s26')!;
    expect(hardwareParts(s26).find((h) => h.id === 'flash-1')!.protrusion).toBe(0);
  });
});

/** Android profiles whose camera group is taken from a manufacturer drawing (docs/PHONE-DATA.md). */
const CAMERA_FROM_DRAWING = ['samsung-galaxy-s25', 'samsung-galaxy-s25-plus', 'samsung-galaxy-s25-ultra', 'samsung-galaxy-s26', 'samsung-galaxy-s26-plus', 'samsung-galaxy-s26-ultra'];
/** The same phones: keys and bottom openings measured from the same 1:1 sheets (docs/SAMSUNG-MEASUREMENTS.md). */
const PORTS_FROM_DRAWING = CAMERA_FROM_DRAWING;

describe('provenance', () => {
  it('every built-in profile states where each data group comes from, without upgrading anything', () => {
    for (const p of builtinPhones) {
      expect(p.dataStatus, p.id).toBeDefined();
      if (p.verification === 'dimension-verified') {
        expect(p.dataStatus, p.id).toEqual({ body: 'official-drawing', camera: 'official-drawing', buttons: 'official-drawing', ports: 'official-drawing' });
        expect(p.groupSources?.camera?.[0], p.id).toMatch(/^https:\/\/developer\.apple\.com\//);
      } else {
        expect(p.verification, p.id).toBe('demonstration');
        // camera may come from a manufacturer drawing (named exceptions); everything else stays estimated / published
        expect(p.dataStatus!.camera, p.id).toBe(CAMERA_FROM_DRAWING.includes(p.id) ? 'official-drawing' : 'estimated');
        if (CAMERA_FROM_DRAWING.includes(p.id)) expect(p.sourceNote, p.id).toMatch(/accessory drawing/);
        expect(Object.values(p.dataStatus!).includes('measured'), p.id).toBe(false);
        expect(p.dataStatus!.body, p.id).not.toBe('official-drawing');
        expect([p.dataStatus!.buttons, p.dataStatus!.ports], p.id).toEqual(PORTS_FROM_DRAWING.includes(p.id) ? ['official-drawing', 'official-drawing'] : ['estimated', 'estimated']);
        if (PORTS_FROM_DRAWING.includes(p.id)) expect(p.groupSources?.ports?.[0], p.id).toMatch(/Samsung .*p\. \d.*Bottom view/);
      }
    }
    expect(builtinPhones.filter((p) => p.verification === 'dimension-verified').length).toBe(26);
  });
});

describe('camera architecture fixtures', () => {
  const required: CameraArchitecture[] = ['vertical-ring-column', 'horizontal-row', 'triangular', 'rectangular-island', 'square-island', 'full-width-bar',
    'horizontal-visor', 'vertical-pill', 'circular-module', 'asymmetric', 'separated-groups', 'flash-outside', 'sensor-openings', 'single-lens', 'edge-contour', 'custom'];
  it('covers every architecture with a valid profile', () => {
    const got = new Set(CAMERA_FIXTURES.map((f) => f.architecture));
    for (const a of required) expect(got.has(a), a).toBe(true);
    for (const f of CAMERA_FIXTURES) expect(validatePhoneProfile(f.profile).errors, f.architecture).toEqual([]);
  });
  it('fixtures really have the property they stand for', () => {
    const fx = (a: CameraArchitecture) => CAMERA_FIXTURES.find((f) => f.architecture === a)!.profile;
    expect(fx('vertical-ring-column').camera.layout).toBe('rings');
    expect(hardwareParts(fx('separated-groups')).some((h) => h.kind === 'lens' && !h.primary)).toBe(true);
    expect(hardwareParts(fx('sensor-openings')).some((h) => h.kind === 'sensor')).toBe(true);
    expect(hardwareParts(fx('single-lens')).filter((h) => h.kind === 'lens').length).toBe(1);
    const bar = fx('full-width-bar');
    expect(bar.camera.width).toBeGreaterThan(bar.body.width - 2);
    const edge = fx('edge-contour');
    expect(Math.abs(edge.camera.u) + edge.camera.width / 2).toBeGreaterThan(edge.body.width / 2 - 1);
    expect(fx('custom').custom).toBe(true);
  });
});
