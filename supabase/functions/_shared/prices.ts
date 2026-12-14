// Authoritative prices (euro cents). Must match data/commerce/plans.ts (checked by tests/billing.test.ts). No imports.
export const SUBSCRIPTIONS = {
  standard: { amount: 499, name: 'CASEVO Standard (monthly)' },
  pro: { amount: 999, name: 'CASEVO Pro (monthly)' },
  ultimate: { amount: 1499, name: 'CASEVO Ultimate (monthly)' },
} as const;
export const CREDITS = {
  single: { amount: 199, exports: 1, name: 'CASEVO: one export' },
  pack10: { amount: 1499, exports: 10, name: 'CASEVO: ten additional exports' },
} as const;
export type SubscriptionId = keyof typeof SUBSCRIPTIONS;
export type CreditId = keyof typeof CREDITS;

/** Plan of a subscription, from what is actually billed; the checkout metadata is only the fallback. */
export function planFor(amount: number | null | undefined, interval: string | undefined, metadataPlan: string | undefined): string | null {
  if (interval === 'month') for (const [id, p] of Object.entries(SUBSCRIPTIONS)) if (p.amount === amount) return id;
  if (interval === 'month' && amount === 1000) return 'monthly'; // plans sold before CASEVO
  if (interval === 'year' && amount === 10000) return 'yearly';
  return metadataPlan && (metadataPlan in SUBSCRIPTIONS || metadataPlan === 'monthly' || metadataPlan === 'yearly') ? metadataPlan : null;
}

/** May live checkout be used? Mirrors the app's rule, decided here from the server's own release state. */
export function checkoutAllowed(config: { stage?: number; checkoutEnabled?: boolean; approvedFeatures?: string[]; disabledFeatures?: string[] } | null, policyConfirmed: boolean): boolean {
  const id = 'commerce.subscriptions';
  return !!config && policyConfirmed && (config.stage ?? 0) >= 1 && config.checkoutEnabled === true && !!config.approvedFeatures?.includes(id) && !config.disabledFeatures?.includes(id);
}
