/**
 * Phone database regression: every profile passes the plausibility checks, verification levels are honest,
 * and procedural patterns stay watertight on phones of very different sizes (edge-coincidence regressions).
 */
import { describe, expect, it } from 'vitest';
import { generate } from '@/engine/pipeline';
import { builtinPhones } from '@/data/phones';
import { validatePhoneProfile } from '@/engine/validation/phoneProfile';
import { PATTERN_INFO, FIELD_PATTERNS } from '@/engine/geometry/patterns';
import { createDefaultDesign } from '@/data/defaults';
import { input, wasmP } from './helpers';

describe('phone database', () => {
  it.each(builtinPhones.map((p) => [p.id, p] as const))('%s passes the plausibility checks', (_, p) => {
    expect(validatePhoneProfile(p).errors).toEqual([]);
  });

  it('dimension-verified profiles cite their source; nothing claims to be print-tested', () => {
    for (const p of builtinPhones) {
      expect(p.verification).not.toBe('print-tested');
      if (p.verification === 'dimension-verified') expect(p.sources?.[0], p.id).toMatch(/^https:\/\/developer\.apple\.com\//);
    }
    expect(builtinPhones.filter((p) => p.verification === 'dimension-verified').length).toBe(26);
  });

  it('flash and outside lenses get their own openings (S26 Ultra periscope, iPhone 17 flash)', async () => {
    const wasm = await wasmP;
    for (const phoneId of ['samsung-galaxy-s26-ultra', 'apple-iphone-17']) {
      const withF = generate(wasm, input({ phoneId }));
      const phone = builtinPhones.find((p) => p.id === phoneId)!;
      const without = generate(wasm, { ...input({ phoneId }), phone: { ...phone, backFeatures: [] } });
      expect(withF.stats.volume, phoneId).toBeLessThan(without.stats.volume - 5);
      expect(withF.checks.find((c) => c.id === 'watertight')?.status).toBe('pass');
    }
  });
});

describe('patterns across phone sizes', () => {
  const phones = ['apple-iphone-17-pro-max', 'apple-iphone-13-mini', 'samsung-galaxy-s26-ultra', 'oneplus-13'];
  const ids = (Object.keys(PATTERN_INFO) as (keyof typeof PATTERN_INFO)[]).filter((id) => !FIELD_PATTERNS.has(id));
  it.each(phones)('%s: every pattern engraves watertight, single-body geometry', async (phoneId) => {
    const wasm = await wasmP;
    const d = createDefaultDesign();
    const bad: string[] = [];
    for (const id of ids) {
      const r = generate(wasm, input({ phoneId, params: { ...d.params, pattern: id, patternMode: 'engrave' } }));
      if (r.checks.find((c) => c.id === 'watertight')?.status !== 'pass' || r.stats.bodies !== 1) bad.push(id);
    }
    expect(bad).toEqual([]);
  }, 300000);
});
