/**
 * The released configuration must be printable everywhere: the thickness, camera and construction controls are locked, so
 * a user cannot repair a bad default.
 */
import { describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { exportBlockers, exportMeshes, generate } from '@/engine/pipeline';
import { analyzeMechanics } from '@/engine/validation/mechanics';
import { resolveConstruction } from '@/engine/geometry/construction';
import { checkWatertight } from '@/engine/geometry/mesh';
import { parseBinarySTL, toBinarySTL } from '@/engine/export/stl';
import { to3MF } from '@/engine/export/threemf';
import { PREVIEW_PATTERNS, designViolations, patternFeature, shellDefaults } from '@/engine/release/eligibility';
import { BASELINE } from '@/data/release/state';
import { DEFAULT_DEVICE_GROUP } from '@/data/release/devices';
import { builtinMaterials } from '@/data/materials';
import { caseStyles, defaultParams } from '@/data/case-styles';
import { createDefaultDesign } from '@/data/defaults';
import { PATTERNS, type CaseParams, type CaseStyleId, type Design } from '@/types/design';
import { input, wasmP } from './helpers';

const LAUNCH = [...DEFAULT_DEVICE_GROUP].filter(([, g]) => g === 'preview' || g === 'launch').map(([id]) => id);
const MATERIALS = ['tpu-95a', 'petg', 'pla'];
const STYLES: CaseStyleId[] = ['slim', 'rugged', 'bumper', 'lattice', 'designer'];
const LAUNCH_PATTERNS = PATTERNS.filter((p) => p !== 'none' && patternFeature(p) !== 'effects.carbon-fiber');

/** Not buildable by physics, so the studio must refuse it: the lip PLA can stand on the iPhone Air does not reach the phone. */
const NO_HOLD = new Set(['apple-iphone-air/pla']);
const expectPrintable = (wasm: Wasm, d: Design) => {
  const found = problems(wasm, d);
  if (!NO_HOLD.has(`${d.phoneId}/${d.materialId}`)) { expect(found).toEqual([]); return; }
  expect(found.length).toBeGreaterThan(0);
  for (const p of found) expect(p).toContain('The phone would not be held'); // and nothing else is wrong
};

/** A design exactly as the released studio produces it. */
function released(phoneId: string, materialId: string, style: CaseStyleId = 'slim', params: Partial<CaseParams> = {}): Design {
  const d = createDefaultDesign({ phoneId, materialId, style });
  return { ...d, params: { ...defaultParams, ...caseStyles.find((s) => s.id === style)!.defaults, ...shellDefaults(style, materialId), ...params } };
}

type Wasm = Awaited<typeof wasmP>;
/** problems of a released design, or [] */
function problems(wasm: Wasm, d: Design): string[] {
  const tag = `${d.phoneId}/${d.materialId}/${d.style}/${d.params.pattern}/${d.params.texture}`;
  const r = generate(wasm, input(d));
  const out = [...exportBlockers(r), ...r.checks.filter((c) => c.status === 'fail').map((c) => `${c.id}: ${c.detail}`)];
  if (r.checks.find((c) => c.id === 'watertight')?.status !== 'pass') out.push('not watertight');
  for (const c of r.camera?.conflicts ?? []) out.push(`camera: ${c.message}`);
  const minWall = builtinMaterials.find((m) => m.id === d.materialId)!.minWall;
  if (d.params.wall < minWall) out.push(`wall ${d.params.wall} < ${minWall}`);
  if (d.style !== 'bumper' && !r.camera?.openings.length) out.push('no camera opening');
  if (r.checks.find((c) => c.id === 'camera')?.detail.includes('not protected')) out.push('lenses not protected');
  const rigid = !d.materialId.startsWith('tpu');
  if (r.construction.mode !== (rigid ? 'rigid' : 'flexible')) out.push(`mode ${r.construction.mode}`);
  if (rigid ? r.construction.relief === 'none' || !r.construction.reliefSpans.length : r.construction.lip !== 'continuous') out.push(`lip ${r.construction.lip}, relief ${r.construction.relief}`);
  return out.map((x) => `${tag}: ${x}`);
}

describe('released defaults', () => {
  it.each(LAUNCH)('%s: printable in TPU, PETG and PLA (iPhone Air: not PLA)', async (id) => {
    const wasm = await wasmP;
    for (const m of MATERIALS) {
      const d = released(id, m);
      expect(designViolations(d, { ...BASELINE, stage: 1 })).toEqual([]);
      expectPrintable(wasm, d);
    }
  });

  it.each(['apple-iphone-17-pro', 'apple-iphone-air', 'apple-iphone-se-3', 'samsung-galaxy-s25-ultra', 'samsung-galaxy-s26'])('%s: every released style', async (id) => {
    const wasm = await wasmP;
    for (const s of STYLES) for (const m of MATERIALS) expectPrintable(wasm, released(id, m, s));
  });

  it('textures are printable on thin and thick backs', async () => {
    const wasm = await wasmP;
    for (const id of ['apple-iphone-16', 'samsung-galaxy-s25-ultra'])
      for (const s of ['slim', 'rugged'] as const)
        for (const texture of ['ribs', 'dots', 'knurl'] as const) expect(problems(wasm, released(id, 'tpu-95a', s, { texture }))).toEqual([]);
  });

  it('other released materials are printable too', async () => {
    const wasm = await wasmP;
    for (const m of ['tpu-85a']) for (const s of STYLES) expect(problems(wasm, released('apple-iphone-15', m, s))).toEqual([]);
  });
});

describe('rigid lip', () => {
  it('is reduced, not removed, where the full overhang would overstrain the walls', () => {
    const dims = (id: string, m: string, s: CaseStyleId = 'slim') => { const i = input(released(id, m, s)); return resolveConstruction(i.design, i.phone, i.material).dims.lipOverhang; };
    for (const id of LAUNCH) for (const s of STYLES) for (const m of ['petg', 'pla']) expect(dims(id, m, s), `${id} ${m} ${s}`).toBeGreaterThanOrEqual(0.2);
    expect(dims('apple-iphone-17-pro', 'pla')).toBe(0.5); // where it fits, the material limit still applies
    // iPhone Air: reduced so that the thin walls stay within the strain limit, and refused because what is left would not hold
    expect(dims('apple-iphone-air', 'pla')).toBeLessThan(0.5);
    const i = input(released('apple-iphone-air', 'pla', 'slim'));
    const { resolved, dims: d } = resolveConstruction(i.design, i.phone, i.material);
    const status = (id: string) => analyzeMechanics(i.design, i.phone, i.material, i.printer, d, resolved).checks.find((c) => c.id === id)?.status;
    expect(status('mech-insertion')).not.toBe('fail');
    expect(status('mech-hold')).toBe('fail');
  });
});

describe('released back patterns, as flush inlays', () => {
  it('cover the patterns named in the plan', () => {
    for (const p of PREVIEW_PATTERNS) expect(LAUNCH_PATTERNS).toContain(p);
    expect(LAUNCH_PATTERNS).not.toContain('carbon');
  });

  it.each(LAUNCH_PATTERNS.flatMap((p) => ['apple-iphone-17-pro', 'samsung-galaxy-s25-ultra'].map((id) => [p, id] as const)))('%s on %s: own 3MF object, valid solid', async (pattern, id) => {
    const wasm = await wasmP;
    const d = released(id, 'tpu-95a', 'slim', { pattern, patternMode: 'inlay' });
    // only the pattern gets the accent colour, so the second object is the inlay and nothing else
    d.appearance = { ...d.appearance, accentTargets: { camera: false, buttons: false, bumpers: false, pattern: true } };
    expect(problems(wasm, d)).toEqual([]);
    const m = exportMeshes(wasm, input(d, 'final'));
    expect(checkWatertight(m.combined).ok).toBe(true);
    expect(m.groups.map((g) => g.color.toLowerCase()).sort()).toEqual([d.appearance.primary, d.appearance.accent].sort());
    for (const g of m.groups) {
      expect(g.mesh.indices.length).toBeGreaterThan(300);
      expect(checkWatertight(g.mesh).ok, g.name).toBe(true);
    }
    const model = strFromU8(unzipSync(to3MF(m, { title: 't' }))['3D/3dmodel.model']);
    expect((model.match(/<object [^>]*><mesh>/g) ?? []).length).toBe(2);
    expect(parseBinarySTL(toBinarySTL(m.combined, 't')).triangles).toBe(m.combined.indices.length / 3);
    // without the pattern there is nothing in the accent colour, so the second object above is the inlay
    // flush: the inlay never sticks out of the back
    const plain = exportMeshes(wasm, input({ ...d, params: { ...d.params, pattern: 'none' } }, 'preview'));
    expect(plain.groups).toHaveLength(1);
    const minZ = (p: Float32Array) => { let z = Infinity; for (let i = 2; i < p.length; i += 3) z = Math.min(z, p[i]); return z; };
    expect(minZ(m.combined.positions)).toBeCloseTo(minZ(plain.combined.positions), 2);
  });

  it('are printable in rigid materials', async () => {
    const wasm = await wasmP;
    for (const pattern of PREVIEW_PATTERNS) expect(problems(wasm, released('apple-iphone-15', 'pla', 'slim', { pattern, patternMode: 'inlay' }))).toEqual([]);
  });
});
