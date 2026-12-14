/**
 * The complete-case package through the real release gate, permit and download code (only the server, the worker and the
 * browser's file saving are replaced).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { createDefaultDesign } from '@/data/defaults';
import { BASELINE, type ReleaseState } from '@/data/release/state';
import type { Design } from '@/types/design';

const h = vi.hoisted(() => ({
  authorizeExport: vi.fn(), completeExport: vi.fn(async () => {}), cancelExport: vi.fn(async () => {}),
  exportGeometry: vi.fn(), saved: [] as { name: string; data: Uint8Array; feature: string }[],
}));
vi.mock('@/services/billing', async (orig) => ({
  ...(await orig<typeof import('@/services/billing')>()), paywallEnabled: () => true, currentUser: async () => ({ id: 'u1' }),
  authorizeExport: h.authorizeExport, completeExport: h.completeExport, cancelExport: h.cancelExport,
}));
vi.mock('@/services/geometryClient', async (orig) => ({ ...(await orig<typeof import('@/services/geometryClient')>()), exportGeometry: h.exportGeometry }));
vi.mock('@/services/download', async (orig) => ({
  ...(await orig<typeof import('@/services/download')>()),
  saveBlob: (data: Uint8Array, name: string, _t: string, feature: string) => { h.saved.push({ name, data, feature }); },
}));

import { exportMeshes, generate } from '@/engine/pipeline';
import { input, wasmP } from './helpers';
import { packageBuilder, exportMultipart } from '@/services/multipartExport';
import { exportDesign } from '@/services/download';
import { useEditor } from '@/store/editor';
import { useRelease } from '@/store/release';
import { findPhone } from '@/data/registry';
import { deviceExportProblem } from '@/engine/release/eligibility';

const release = (p: Partial<ReleaseState>) => useRelease.setState({ state: { ...BASELINE, ...p } });
/** paid downloads: the strictest permit path; the free preview is tested in tests/preview-exports.test.ts and below */
const launch = () => release({ stage: 1, exportAccess: 'metered' });
const multi = (over: Partial<Design> = {}) => createDefaultDesign({ phoneId: 'apple-iphone-16-pro', assembly: { enabled: true, components: { 'main-contour': { color: '#ff3300' } } }, ...over });

async function setup(d: Design) {
  const wasm = await wasmP;
  const g = generate(wasm, input(d, 'preview'));
  useEditor.setState({ design: d, geometry: g });
  h.exportGeometry.mockImplementation(async (x: Design, f: string) => { expect(f).toBe('multipart.export'); return exportMeshes(wasm, input(x, 'final')); });
  return { g, b: packageBuilder({ current: async () => g }) };
}

beforeEach(() => {
  vi.clearAllMocks(); h.saved.length = 0;
  h.authorizeExport.mockResolvedValue('ok');
});

describe('complete case package (ZIP)', () => {
  it('in the preview: the complete ZIP without an account or a payment', async () => {
    const d = multi(); const { g, b } = await setup(d); release({});
    expect(await b.download(d)).toBeGreaterThan(1000);
    expect(h.authorizeExport).not.toHaveBeenCalled(); expect(h.completeExport).not.toHaveBeenCalled();
    expect(h.saved).toHaveLength(1);
    expect(Object.keys(unzipSync(h.saved[0].data)).sort()).toEqual(b.plan(d, g).files.map((f) => f.name).sort());
  }, 240000);

  it('is blocked while the feature is switched off: no permit, no geometry, no file', async () => {
    const d = multi(); const { b } = await setup(d);
    release({ stage: 1, disabledFeatures: ['multipart.export'] });
    await expect(b.download(d)).rejects.toThrow(/not available/);
    await expect(exportMultipart(d, { kind: 'stl', componentId: 'main-contour' }, { current: async () => null })).rejects.toThrow(/not available/);
    expect(h.authorizeExport).not.toHaveBeenCalled(); expect(h.exportGeometry).not.toHaveBeenCalled(); expect(h.saved).toEqual([]);
  }, 240000);

  it('at launch: one permit, one ZIP with exactly the announced files, counted once', async () => {
    const d = multi(); const { g, b } = await setup(d); launch();
    const plan = b.plan(d, g);
    expect(plan.ready, plan.problems.join(' ')).toBe(true);
    expect(await b.download(d)).toBeGreaterThan(1000);
    expect(h.authorizeExport).toHaveBeenCalledTimes(1);
    expect(h.authorizeExport.mock.calls[0][0]).toMatchObject({ format: 'package', parts: plan.parts.length, phoneId: d.phoneId });
    expect(h.completeExport).toHaveBeenCalledTimes(1); expect(h.cancelExport).not.toHaveBeenCalled();
    expect(h.saved).toHaveLength(1);
    expect(h.saved[0]).toMatchObject({ name: plan.archive, feature: 'multipart.export' });
    const zip = unzipSync(h.saved[0].data);
    expect(Object.keys(zip).sort()).toEqual(plan.files.map((f) => f.name).sort());
    expect(Object.keys(zip).filter((n) => n.endsWith('.stl'))).toHaveLength(g.assembly!.components.filter((c) => c.exportable).length);
    expect(strFromU8(zip['Component_Information.txt']).toLowerCase()).toContain('#ff3300'); // the latest colour
  }, 240000);

  it('the case is built before anyone is asked to sign in or pay: a failed build never reaches the permit', async () => {
    const d = multi(); const { b } = await setup(d); launch();
    h.exportGeometry.mockRejectedValue(new Error('worker crashed'));
    await expect(b.download(d)).rejects.toThrow('worker crashed');
    expect(h.authorizeExport).not.toHaveBeenCalled(); expect(h.completeExport).not.toHaveBeenCalled(); expect(h.saved).toEqual([]);
  }, 240000);

  it('phones with estimated dimensions and locked part dimensions are refused before a permit is requested', async () => {
    launch();
    const phone = 'samsung-galaxy-s25-ultra';
    if (deviceExportProblem(findPhone(phone), useRelease.getState().state)) {
      const d = multi({ phoneId: phone }); const { b } = await setup(d);
      await expect(b.download(d)).rejects.toThrow(/files for printing are not released/);
    }
    const d2 = multi({ assembly: { enabled: true, components: { 'main-contour': { height: 2 } } } }); const { b: b2 } = await setup(d2);
    await expect(b2.download(d2)).rejects.toThrow();
    expect(h.authorizeExport).not.toHaveBeenCalled(); expect(h.saved).toEqual([]);
  }, 240000);

  it('a single part uses the part permit; a one-piece STL of a multipart case is refused', async () => {
    const d = multi(); const { g } = await setup(d); launch();
    await exportMultipart(d, { kind: 'stl', componentId: 'main-contour' }, { current: async () => g });
    expect(h.authorizeExport.mock.calls[0][0]).toMatchObject({ format: 'part', parts: 1 });
    await expect(exportDesign(d, 'stl', async () => g)).rejects.toThrow(/separate parts/);
  }, 240000);
});
