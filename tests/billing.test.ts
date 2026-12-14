import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { activeSubscription, exportFeature, purchaseArrived, type AuthorizeStatus, type EntitlementRow, type ExportKind } from '@/services/billing';
import * as billing from '@/services/billing';
import { buy, checkoutAvailable, evaluatePaywall, finishPaywall, requestExportAccess, usePaywall } from '@/store/paywall';
import { useRelease } from '@/store/release';
import { useEditor } from '@/store/editor';
import { createDefaultDesign } from '@/data/defaults';
import { BASELINE, type ReleaseState } from '@/data/release/state';
import { isFeatureId } from '@/data/release/features';
import { STAGES } from '@/data/release/stages';
import { EXPORT_PACK, formatEuro, planById, PLANS, PRODUCT_CENTS } from '@/data/commerce/plans';
import { REWARDS } from '@/data/commerce/rewards';
import { stageStatus } from '@/components/public/status';
import { checkoutAllowed, CREDITS, planFor, SUBSCRIPTIONS } from '../supabase/functions/_shared/prices';

vi.mock('@/services/billing', async (load) => {
  const real = await load<typeof import('@/services/billing')>();
  return { ...real, paywallEnabled: vi.fn(() => false), currentUser: vi.fn(), authorizeExport: vi.fn(), completeExport: vi.fn(async () => true), cancelExport: vi.fn(async () => true), startCheckout: vi.fn(async () => undefined) };
});
const api = vi.mocked(billing);
const release = (p: Partial<ReleaseState>) => useRelease.setState({ state: { ...BASELINE, ...p }, notice: null });
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('prices', () => {
  it('match the plan, in cents', () => {
    expect(PLANS.map((p) => [p.id, p.monthly, p.exports, p.access])).toEqual([['none', null, 0, 'limited'], ['standard', 499, 20, 'limited'], ['pro', 999, 40, 'complete'], ['ultimate', 1499, null, 'complete']]);
    expect(PRODUCT_CENTS).toEqual({ standard: 499, pro: 999, ultimate: 1499, single: 199, pack10: 1499 });
    expect(formatEuro(499)).toBe('€4.99');
    expect(REWARDS.map((r) => [r.euros, r.exportsPerMonth, r.months, r.alternative])).toEqual([[29, 20, 3, 20], [49, 20, 6, 20], [79, 30, 12, 30], [119, 30, 18, 50], [189, 50, null, null]]);
  });
  it('the server charges the prices the site shows', () => {
    for (const [id, p] of Object.entries(SUBSCRIPTIONS)) expect(p.amount).toBe(planById(id as 'pro').monthly);
    for (const [id, p] of Object.entries(CREDITS)) expect(p.amount).toBe(PRODUCT_CENTS[id as 'single']);
    expect(CREDITS.pack10.exports).toBe(EXPORT_PACK.exports);
  });
  it('a subscription gets the plan that is billed, including ones sold before', () => {
    expect(planFor(999, 'month', 'standard')).toBe('pro');
    expect(planFor(1000, 'month', undefined)).toBe('monthly');
    expect(planFor(10000, 'year', undefined)).toBe('yearly');
    expect(planFor(1, 'month', 'nonsense')).toBeNull();
  });
});

describe('subscription rows', () => {
  const NOW = Date.parse('2026-12-05T12:00:00Z');
  const sub = (p: Partial<EntitlementRow>): EntitlementRow => ({ kind: 'subscription', design_id: null, phone_id: null, plan: 'pro', status: 'active', current_period_end: '2027-01-05T12:00:00Z', ...p });
  it('only active, unexpired ones count', () => {
    for (const status of ['canceled', 'past_due', 'unpaid', 'incomplete']) expect(activeSubscription([sub({ status })], NOW), status).toBeNull();
    expect(activeSubscription([sub({ current_period_end: '2026-12-01T00:00:00Z' })], NOW)).toBeNull();
    expect(activeSubscription([sub({ cancel_at_period_end: true })], NOW)).not.toBeNull();
  });
  it('a purchase is confirmed only once it arrived', () => {
    const s = { plan: 'pro' as const, included: 40, used: 40, credits: 2, periodEnd: '' };
    expect(purchaseArrived({ product: 'single', credits: 2, kind: null }, s)).toBe(false);
    expect(purchaseArrived({ product: 'single', credits: 1, kind: null }, s)).toBe(true);
    expect(purchaseArrived({ product: 'ultimate', credits: 0, kind: null }, s)).toBe(false);
    expect(purchaseArrived({ product: 'pro', credits: 0, kind: null }, s)).toBe(true);
  });
});

describe('export permission', () => {
  const KINDS: ExportKind[] = ['package', 'part', 'stl', '3mf', 'obj', 'glb', 'png', 'calibration-stl', 'calibration-3mf', 'drawing-pdf', 'drawing-svg', 'drawing-dxf', 'drawing-png'];
  beforeEach(() => {
    vi.clearAllMocks();
    useEditor.getState().load(createDefaultDesign());
    usePaywall.getState().set({ stage: null, kind: null, error: null, request: null, resolve: null });
    api.paywallEnabled.mockReturnValue(true);
    api.currentUser.mockResolvedValue({ id: 'u', email: null });
    api.authorizeExport.mockResolvedValue('ok');
  });
  afterEach(() => release({}));

  it('every format belongs to a registered feature', () => {
    for (const k of KINDS) expect(isFeatureId(exportFeature(k)), k).toBe(true);
    expect([exportFeature('3mf'), exportFeature('glb'), exportFeature('drawing-dxf'), exportFeature('calibration-stl')]).toEqual(['export.3mf', 'export.visual', 'export.drawing', 'export.calibration']);
  });

  it('public preview: every format is Coming Soon, without asking the server', async () => {
    release({});
    for (const k of KINDS) {
      expect(await requestExportAccess(k), k).toBeNull();
      expect(useRelease.getState().notice).toBe(exportFeature(k));
    }
    expect(api.currentUser).not.toHaveBeenCalled();
  });

  it('launch: STL is authorized by the server; the permit settles exactly once', async () => {
    release({ stage: 1 });
    expect(await requestExportAccess('obj')).toBeNull();
    const permit = await requestExportAccess('stl');
    expect(permit).not.toBeNull();
    await permit!.complete();
    await permit!.complete();
    await permit!.cancel();
    expect(api.completeExport).toHaveBeenCalledTimes(1);
    expect(api.cancelExport).not.toHaveBeenCalled();
  });

  it('the multipart package: one request with its part count, only at launch after approval', async () => {
    expect(exportFeature('package')).toBe('multipart.export');
    expect(exportFeature('part')).toBe('multipart.export');
    release({ stage: 0, approvedFeatures: ['multipart.view', 'multipart.export'] });
    expect(await requestExportAccess('package', { parts: 4 })).toBeNull();
    release({ stage: 1, approvedFeatures: ['multipart.view'] });
    expect(await requestExportAccess('package', { parts: 4 })).toBeNull();
    expect(api.authorizeExport).not.toHaveBeenCalled();
    release({ stage: 1, approvedFeatures: ['multipart.view', 'multipart.export'] });
    const permit = await requestExportAccess('package', { parts: 4 });
    expect(permit).not.toBeNull();
    expect(api.authorizeExport).toHaveBeenCalledTimes(1);
    expect(api.authorizeExport.mock.calls[0][0]).toMatchObject({ format: 'package', parts: 4 });
    await permit!.cancel(); // the package could not be built: nothing is used
    await permit!.complete();
    expect(api.cancelExport).toHaveBeenCalledTimes(1);
    expect(api.completeExport).not.toHaveBeenCalled();
  });

  it('fails closed without accounts, and says so', async () => {
    release({ stage: 1 });
    api.paywallEnabled.mockReturnValue(false);
    expect(await requestExportAccess('stl')).toBeNull();
    expect(usePaywall.getState()).toMatchObject({ stage: 'unavailable', error: expect.stringContaining('account') });
  });

  it.each(['not-released', 'policy-unconfirmed', 'invalid', 'rate-limited', 'finished'] as AuthorizeStatus[])('server says %s: no export, an explanation', async (status) => {
    release({ stage: 1 });
    api.authorizeExport.mockResolvedValue(status);
    expect(await requestExportAccess('stl')).toBeNull();
    expect(usePaywall.getState().stage).toBe('unavailable');
  });

  it('an unanswered request is retried under the same id', async () => {
    release({ stage: 1 });
    api.authorizeExport.mockRejectedValueOnce(new Error('offline'));
    expect(await requestExportAccess('stl')).toBeNull();
    expect(usePaywall.getState().error).toBe('offline');
    await requestExportAccess('stl');
    const [a, b] = api.authorizeExport.mock.calls.map((c) => c[0].id);
    expect(b).toBe(a);
    await requestExportAccess('stl');
    expect(api.authorizeExport.mock.calls[2][0].id).not.toBe(a);
  });

  it('signed out: sign-in wall; signing in continues once, even when triggered twice', async () => {
    release({ stage: 1 });
    api.currentUser.mockResolvedValueOnce(null);
    const p = requestExportAccess('3mf');
    await tick();
    expect(usePaywall.getState().stage).toBe('auth');
    await Promise.all([evaluatePaywall(), evaluatePaywall()]);
    expect(await p).not.toBeNull();
    expect(api.authorizeExport).toHaveBeenCalledTimes(1);
    expect(api.cancelExport).not.toHaveBeenCalled();
  });

  it('no export left: plans; closing them cancels', async () => {
    release({ stage: 1 });
    api.authorizeExport.mockResolvedValue('quota-exhausted');
    const p = requestExportAccess('stl');
    await tick();
    expect(usePaywall.getState().stage).toBe('plans');
    finishPaywall(null);
    expect(await p).toBeNull();
  });

  it('a newer request replaces an open one', async () => {
    release({ stage: 1 });
    api.authorizeExport.mockResolvedValueOnce('no-access');
    const first = requestExportAccess('stl');
    await tick();
    const second = requestExportAccess('3mf');
    expect(await first).toBeNull();
    expect(await second).not.toBeNull();
  });

  it('the internal QA build exports freely', async () => {
    release({ stage: 10, internal: true });
    expect(await requestExportAccess('drawing-pdf')).not.toBeNull();
    expect(api.authorizeExport).not.toHaveBeenCalled();
  });

  it('purchases need the stage, the switch, the approval and a configured server', async () => {
    const open: Partial<ReleaseState> = { stage: 1, checkoutEnabled: true, approvedFeatures: ['commerce.subscriptions'] };
    release(open);
    expect(checkoutAvailable()).toBe(true);
    for (const p of [{ stage: 0 }, { checkoutEnabled: false }, { approvedFeatures: [] }, { disabledFeatures: ['commerce.subscriptions'] }]) {
      release({ ...open, ...p });
      expect(checkoutAvailable(), JSON.stringify(p)).toBe(false);
      expect(checkoutAllowed({ ...open, ...p }, true), JSON.stringify(p)).toBe(false);
      await expect(buy('pro', true)).rejects.toThrow(/official launch/);
    }
    release(open);
    await expect(buy('pro')).rejects.toThrow(/immediate delivery/); // no purchase without the consent
    expect(api.startCheckout).not.toHaveBeenCalled();
    api.paywallEnabled.mockReturnValue(false);
    expect(checkoutAvailable()).toBe(false);
    expect([checkoutAllowed(open, true), checkoutAllowed(open, false), checkoutAllowed(null, true)]).toEqual([true, false, false]);
  });
});

describe('roadmap status', () => {
  const at = (id: number, p: Partial<ReleaseState>) => stageStatus(STAGES[id], { ...BASELINE, ...p });
  it('funding alone never reads as available', () => {
    expect(at(1, {})).toBe('soon');
    expect(at(2, { fundingReached: [1, 2] })).toBe('funded');
    expect(at(1, { stage: 1 })).toBe('development'); // multipart files await approval
    expect(at(1, { stage: 1, approvedFeatures: ['multipart.view', 'multipart.export'] })).toBe('available');
    expect(at(4, { stage: 4 })).toBe('development');
    expect(at(0, {})).toBe('available');
  });
});

it('every design gets a stable id that survives edits; loaded designs without one get one', () => {
  const st = useEditor.getState();
  st.load(createDefaultDesign());
  const id = useEditor.getState().design.id;
  expect(id).toBeTruthy();
  useEditor.getState().update((d) => ({ ...d, name: 'Renamed' }));
  expect(useEditor.getState().design.id).toBe(id);
  const { id: _drop, ...legacy } = createDefaultDesign();
  st.load(legacy);
  expect(useEditor.getState().design.id).toBeTruthy();
});
