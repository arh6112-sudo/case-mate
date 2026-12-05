/**
 * Export paywall: accounts (Supabase Auth), entitlements (Supabase table written only by the Stripe webhook) and
 * Stripe Checkout (Supabase Edge Functions). See docs/PAYMENTS.md for setup.
 *
 * The paywall is active only when Supabase is configured AND NEXT_PUBLIC_PAYWALL=on, so it can be switched on once
 * the Edge Functions and Stripe are ready. While it is off, exports behave as before.
 *
 * Note: files are built in the browser, so this check runs client-side. Access rights themselves cannot be forged
 * (only the webhook writes them), but a technically skilled user could patch the page's JavaScript to skip the check.
 */
import type { Design } from '@/types/design';
import { getSupabase } from './supabase';

export type Plan = 'design' | 'monthly' | 'yearly';

/** prices in euro cents; the Edge Function create-checkout holds the authoritative copy */
export const PLAN_PRICES: Record<Plan, number> = { design: 150, monthly: 1000, yearly: 10000 };

export const formatEuro = (cents: number) =>
  new Intl.NumberFormat(typeof navigator !== 'undefined' ? navigator.language : 'en', { style: 'currency', currency: 'EUR', minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);

export interface EntitlementRow {
  kind: 'design' | 'subscription';
  design_id: string | null;
  phone_id: string | null;
  plan: 'monthly' | 'yearly' | null;
  status: string;
  current_period_end: string | null;
  cancel_at_period_end?: boolean;
}

/** Formats behind the paywall (everything except the project file). */
export type ExportKind = 'stl' | '3mf' | 'obj' | 'glb' | 'png' | 'calibration-stl' | 'calibration-3mf' | 'drawing-pdf' | 'drawing-svg' | 'drawing-dxf' | 'drawing-png';

export const paywallEnabled = () => process.env.NEXT_PUBLIC_PAYWALL === 'on' && getSupabase() !== null;

const SUB_OK = new Set(['active', 'trialing']);

/** The active subscription among the rows, if any. */
export function activeSubscription(rows: EntitlementRow[], now = Date.now()): EntitlementRow | null {
  return rows.find((r) => r.kind === 'subscription' && SUB_OK.has(r.status) && (!r.current_period_end || Date.parse(r.current_period_end) > now)) ?? null;
}

/** May this design be exported? An active subscription, or a purchase of this design for its current phone model. */
export function hasExportAccess(rows: EntitlementRow[], design: Pick<Design, 'id' | 'phoneId'>, now = Date.now()): boolean {
  if (activeSubscription(rows, now)) return true;
  return !!design.id && rows.some((r) => r.kind === 'design' && r.status === 'active' && r.design_id === design.id && r.phone_id === design.phoneId);
}

/** Entitlement rows of the signed-in user (RLS returns only their own). */
export async function fetchEntitlements(): Promise<EntitlementRow[]> {
  const sb = getSupabase();
  if (!sb) return [];
  const { data, error } = await sb.from('entitlements').select('kind, design_id, phone_id, plan, status, current_period_end, cancel_at_period_end');
  if (error) throw new Error(`Could not check your purchases: ${error.message}`);
  return (data ?? []) as EntitlementRow[];
}

export async function currentUser(): Promise<{ id: string; email: string | null } | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  const u = data.session?.user;
  return u ? { id: u.id, email: u.email ?? null } : null;
}

const PENDING_KEY = 'casestudio.pendingExport';
export interface PendingExport { kind: ExportKind; designId?: string; plan: Plan; at: number }
export function savePendingExport(p: PendingExport) { try { sessionStorage.setItem(PENDING_KEY, JSON.stringify(p)); } catch { /* private mode */ } }
export function takePendingExport(): PendingExport | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    sessionStorage.removeItem(PENDING_KEY);
    return raw ? (JSON.parse(raw) as PendingExport) : null;
  } catch { return null; }
}

async function invoke(fn: string, body: Record<string, unknown>): Promise<string> {
  const sb = getSupabase();
  if (!sb) throw new Error('Accounts are not configured on this site.');
  const { data, error } = await sb.functions.invoke(fn, { body });
  if (error) {
    // the function returns { error } with a readable message
    const ctx = (error as { context?: Response }).context;
    const msg = ctx && typeof ctx.json === 'function' ? await ctx.json().then((j: { error?: string }) => j.error).catch(() => null) : null;
    throw new Error(msg ?? 'The payment service could not be reached. Please try again.');
  }
  if (!data?.url) throw new Error('The payment service did not return a checkout page.');
  return data.url as string;
}

/** Redirects to Stripe Checkout for the plan. */
export async function startCheckout(plan: Plan, design: Pick<Design, 'id' | 'phoneId' | 'name'>, kind: ExportKind) {
  savePendingExport({ kind, designId: design.id, plan, at: Date.now() });
  const url = await invoke('create-checkout', { plan, designId: design.id, phoneId: design.phoneId, designName: design.name, returnPath: location.pathname });
  location.assign(url);
}

/** Redirects to the Stripe customer portal (manage or cancel the subscription). */
export async function openBillingPortal() {
  location.assign(await invoke('billing-portal', { returnPath: location.pathname }));
}
