import { describe, expect, it } from 'vitest';
import { activeSubscription, hasExportAccess, paywallEnabled, PLAN_PRICES, type EntitlementRow } from '@/services/billing';
import { requestExportAccess } from '@/store/paywall';
import { useEditor } from '@/store/editor';
import { createDefaultDesign } from '@/data/defaults';

const NOW = Date.parse('2026-12-05T12:00:00Z');
const sub = (p: Partial<EntitlementRow>): EntitlementRow => ({ kind: 'subscription', design_id: null, phone_id: null, plan: 'monthly', status: 'active', current_period_end: '2027-01-05T12:00:00Z', ...p });
const buy = (p: Partial<EntitlementRow>): EntitlementRow => ({ kind: 'design', design_id: 'd1', phone_id: 'samsung-galaxy-s26-ultra', plan: null, status: 'active', current_period_end: null, ...p });
const design = { id: 'd1', phoneId: 'samsung-galaxy-s26-ultra' };

describe('export access rules', () => {
  it('prices: 1,50 € per design, 10 € monthly, 100 € yearly', () => {
    expect(PLAN_PRICES).toEqual({ design: 150, monthly: 1000, yearly: 10000 });
  });

  it('no rows: no access', () => {
    expect(hasExportAccess([], design, NOW)).toBe(false);
  });

  it('an active, unexpired subscription unlocks every design and phone', () => {
    expect(hasExportAccess([sub({})], { id: 'other', phoneId: 'apple-iphone-17' }, NOW)).toBe(true);
    expect(hasExportAccess([sub({ status: 'trialing', plan: 'yearly' })], design, NOW)).toBe(true);
  });

  it('cancelled, unpaid or expired subscriptions do not', () => {
    for (const status of ['canceled', 'past_due', 'unpaid', 'incomplete', 'incomplete_expired']) expect(hasExportAccess([sub({ status })], design, NOW), status).toBe(false);
    expect(hasExportAccess([sub({ current_period_end: '2026-12-01T00:00:00Z' })], design, NOW)).toBe(false);
    // cancelled at period end but still inside the paid period: still active
    expect(activeSubscription([sub({ cancel_at_period_end: true })], NOW)).not.toBeNull();
  });

  it('a single-design purchase unlocks that design for that phone only', () => {
    expect(hasExportAccess([buy({})], design, NOW)).toBe(true);
    expect(hasExportAccess([buy({})], { id: 'd2', phoneId: design.phoneId }, NOW)).toBe(false);
    expect(hasExportAccess([buy({})], { id: 'd1', phoneId: 'samsung-galaxy-s25-ultra' }, NOW)).toBe(false);
    expect(hasExportAccess([buy({})], { id: undefined, phoneId: design.phoneId }, NOW)).toBe(false);
    expect(hasExportAccess([buy({ status: 'refunded' })], design, NOW)).toBe(false);
  });

  it('the paywall is off unless NEXT_PUBLIC_PAYWALL=on and Supabase is configured; then exports pass straight through', async () => {
    expect(paywallEnabled()).toBe(false);
    await expect(requestExportAccess('stl')).resolves.toBe(true);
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
});
