/**
 * Plans and prices of the crowdfunding plan (page 2). Euro cents. The Edge Functions keep their own authoritative copy
 * (supabase/functions/_shared/prices.ts); tests/billing.test.ts asserts that both agree.
 */
export type PlanId = 'none' | 'standard' | 'pro' | 'ultimate';
export type SubscriptionPlan = Exclude<PlanId, 'none'>;
/** things that can be bought: a subscription, one export, or ten exports */
export type ProductId = SubscriptionPlan | 'single' | 'pack10';

export interface PlanDef {
  id: PlanId;
  name: string;
  /** cents per month; null = no recurring price */
  monthly: number | null;
  /** included exports per month; null = unlimited */
  exports: number | null;
  access: 'limited' | 'complete';
  points: string[];
}

export const PLANS: readonly PlanDef[] = [
  { id: 'none', name: 'No subscription', monthly: null, exports: 0, access: 'limited', points: ['Pay per export', 'Limited feature access', 'No monthly cost'] },
  { id: 'standard', name: 'Standard', monthly: 499, exports: 20, access: 'limited', points: ['20 exports per month', 'Limited feature access'] },
  { id: 'pro', name: 'Pro', monthly: 999, exports: 40, access: 'complete', points: ['40 exports per month', 'Complete access to released features'] },
  { id: 'ultimate', name: 'Ultimate', monthly: 1499, exports: null, access: 'complete', points: ['Unlimited exports (fair use)', 'Complete access to released features'] },
];
export const planById = (id: PlanId): PlanDef => PLANS.find((p) => p.id === id)!;

export const SINGLE_EXPORT_CENTS = 199;
/** additional exports for Standard and Pro after the monthly limit */
export const EXPORT_PACK = { exports: 10, cents: 1499, plans: ['standard', 'pro'] as SubscriptionPlan[] };

export const PRODUCT_CENTS: Record<ProductId, number> = { standard: 499, pro: 999, ultimate: 1499, single: SINGLE_EXPORT_CENTS, pack10: EXPORT_PACK.cents };

/** Feature ids reserved for plans with complete access. Empty: which features "limited access" leaves out is an open owner decision. */
export const COMPLETE_ACCESS_FEATURES: readonly string[] = [];

/** Fixed locale, so prerendered pages and the browser agree. */
export const formatEuro = (cents: number) =>
  new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR', minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
