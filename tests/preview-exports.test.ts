/**
 * Owner decision 2026-12-14: downloads are free during the public preview, without an account, a payment or payment
 * details, until the owner starts the commercial launch. This file fails if a change locks them again or puts a sign-in or
 * a payment in front of them. If the owner changes the policy, change it in data/release/state.ts (exportAccess) and here.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as billing from '@/services/billing';
import type { ExportKind } from '@/services/billing';
import { createDefaultDesign } from '@/data/defaults';
import { BASELINE, buildOverride, releaseStateSchema, type ReleaseState } from '@/data/release/state';
import { feature } from '@/data/release/features';
import { isAvailable } from '@/engine/release/eligibility';
import { fileBase, FORMAT_FEATURE } from '@/services/download';
import { requestExportAccess, usePaywall } from '@/store/paywall';
import { useEditor } from '@/store/editor';
import { useRelease } from '@/store/release';

vi.mock('@/services/billing', async (load) => ({
  ...(await load<typeof import('@/services/billing')>()),
  paywallEnabled: vi.fn(() => false), currentUser: vi.fn(async () => null), authorizeExport: vi.fn(async () => 'no-access'), completeExport: vi.fn(), cancelExport: vi.fn(), startCheckout: vi.fn(), fetchExportStatus: vi.fn(async () => null),
}));
const api = vi.mocked(billing);
const KINDS: ExportKind[] = ['package', 'part', 'stl', '3mf', 'obj', 'glb', 'png', 'drawing-pdf', 'drawing-svg', 'drawing-dxf', 'drawing-png'];
const release = (p: Partial<ReleaseState>) => useRelease.setState({ state: { ...BASELINE, ...p }, notice: null });

beforeEach(() => {
  vi.clearAllMocks();
  release({});
  useEditor.getState().load(createDefaultDesign());
  usePaywall.getState().set({ stage: null, kind: null, error: null, request: null, resolve: null });
});

/** The download is granted at once: nobody is asked for anything and no server is contacted. */
async function expectFree(label: string) {
  for (const k of KINDS) {
    const permit = await requestExportAccess(k);
    expect(permit, `${label}: ${k} must be free`).not.toBeNull();
    await permit!.complete();
    expect(usePaywall.getState().stage, `${label}: ${k} must not open a sign-in or payment window`).toBeNull();
    expect(useRelease.getState().notice, `${label}: ${k} must not be announced as coming soon`).toBeNull();
  }
  for (const f of ['currentUser', 'authorizeExport', 'completeExport', 'startCheckout', 'fetchExportStatus'] as const) expect(api[f], `${label}: ${f}`).not.toHaveBeenCalled();
}

describe('downloads in the public preview', () => {
  it('the website starts in the preview with every implemented format open', () => {
    expect(BASELINE).toMatchObject({ stage: 0, exportAccess: 'open', checkoutEnabled: false });
    for (const id of new Set([...Object.values(FORMAT_FEATURE), 'export.drawing', 'multipart.export'])) {
      expect(feature(id), id).toMatchObject({ stage: 0, readiness: 'ready', visibility: 'public' });
      expect(isAvailable(id, BASELINE), id).toBe(true);
    }
  });
  it('a signed-out visitor gets every format without an account, a payment or payment details', () => expectFree('preview'));
  it('also when the payment system is configured on the server', async () => { api.paywallEnabled.mockReturnValue(true); await expectFree('payments configured'); });
  it('reaching goal 1 or switching checkout on does not start charging for downloads by itself', async () => {
    api.paywallEnabled.mockReturnValue(true);
    for (const p of [{ stage: 1 }, { stage: 1, checkoutEnabled: true, approvedFeatures: ['commerce.subscriptions'] }] as Partial<ReleaseState>[]) { release(p); await expectFree(JSON.stringify(p)); }
  });
  it('a stored release state from before this decision keeps downloads free', async () => {
    const { exportAccess: _new, internal: _i, ...old } = BASELINE;
    expect(releaseStateSchema.parse(old).exportAccess).toBe('open');
    for (const stage of ['0', '1']) expect(buildOverride(stage)?.exportAccess).toBe('open');
  });
  it('an administrator can still close a format', async () => {
    release({ disabledFeatures: ['export.stl'] });
    expect(await requestExportAccess('stl')).toBeNull();
    expect(await requestExportAccess('3mf')).not.toBeNull();
  });
});

it('file names keep accented letters readable and contain nothing unsafe', () => {
  const name = (n: string) => fileBase({ name: n, phoneId: 'apple-iphone-16', materialId: 'pla' });
  expect(name('Öffnung / Größe: é')).toBe('offnung-grosse-e');
  expect(name('../../etc/passwd')).toBe('etc-passwd');
  expect(name('日本')).toBe('apple-iphone-16-pla-case'); // nothing usable left: phone and material
});

describe('paid downloads (chosen by the owner, never by default)', () => {
  it('without a working payment system they are closed, not free and not charged', async () => {
    release({ exportAccess: 'metered' });
    api.paywallEnabled.mockReturnValue(false);
    expect(await requestExportAccess('stl')).toBeNull();
    expect(usePaywall.getState().stage).toBe('unavailable');
    expect(api.authorizeExport).not.toHaveBeenCalled();
  });
});
