/**
 * Commerce client: accounts (Supabase Auth), export authorization (database functions, supabase/migrations/005_commerce.sql)
 * and Stripe Checkout (Edge Functions). See docs/PAYMENTS.md.
 *
 * Note: files are built in the browser. Quotas and purchases cannot be forged (only the database and the Stripe webhook
 * write them), but a technically skilled user could patch the page's JavaScript to skip the check.
 */
import type { ProductId } from '@/data/commerce/plans';
import { getSupabase } from './supabase';
import { CHECKOUT_CONSENT } from '@/data/commerce/legal';

export { formatEuro } from '@/data/commerce/plans';

/**
 * Export formats that need permission. 'package': the complete multipart ZIP (an STL per part, the 3MF, component
 * information, assembly guide). 'part': one replacement part of a multipart case.
 */
export type ExportKind = 'package' | 'part' | 'stl' | '3mf' | 'obj' | 'glb' | 'png' | 'calibration-stl' | 'calibration-3mf' | 'drawing-pdf' | 'drawing-svg' | 'drawing-dxf' | 'drawing-png';

/** The registry feature (data/release/features.ts) an export belongs to. */
export function exportFeature(kind: ExportKind): string {
  if (kind === 'package' || kind === 'part') return 'multipart.export';
  if (kind === 'stl' || kind === '3mf') return `export.${kind}`;
  if (kind.startsWith('drawing-')) return 'export.drawing';
  return kind.startsWith('calibration-') ? 'export.calibration' : 'export.visual';
}

/** Accounts, quotas and payments are set up for this build. */
export const paywallEnabled = () => process.env.NEXT_PUBLIC_PAYWALL === 'on' && getSupabase() !== null;

export interface EntitlementRow {
  kind: 'design' | 'subscription';
  design_id: string | null;
  phone_id: string | null;
  /** monthly / yearly: sold before CASEVO, still honoured */
  plan: 'standard' | 'pro' | 'ultimate' | 'monthly' | 'yearly' | null;
  status: string;
  current_period_end: string | null;
  cancel_at_period_end?: boolean;
}

const SUB_OK = new Set(['active', 'trialing']);

/** The active subscription among the rows, if any. */
export function activeSubscription(rows: EntitlementRow[], now = Date.now()): EntitlementRow | null {
  return rows.find((r) => r.kind === 'subscription' && SUB_OK.has(r.status) && (!r.current_period_end || Date.parse(r.current_period_end) > now)) ?? null;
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

// ---------------------------------------------------------------- export authorization (server decides)
/** parts: physical parts in a package (the server counts them only if the owner chose per-part counting) */
export interface ExportRequest { id: string; designId: string; phoneId: string; format: ExportKind; parts?: number }
export type AuthorizeStatus = 'ok' | 'signed-out' | 'invalid' | 'not-released' | 'policy-unconfirmed' | 'finished' | 'rate-limited' | 'no-access' | 'quota-exhausted';
export interface ExportStatus { plan: 'none' | 'standard' | 'pro' | 'ultimate' | 'legacy' | 'reward'; included: number | null; used: number; credits: number; periodEnd: string }

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const sb = getSupabase();
  if (!sb) throw new Error('Accounts are not configured on this site.');
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error('The export service could not be reached. Please try again.');
  return data as T;
}

/** Reserves one export. Repeating the same request id is safe: it is never counted twice. */
export const authorizeExport = (r: ExportRequest) =>
  rpc<{ status: AuthorizeStatus } | null>('authorize_export', { p_request_id: r.id, p_design_id: r.designId, p_phone_id: r.phoneId, p_format: r.format, p_parts: r.parts ?? 1 }).then((x) => x?.status ?? 'invalid');
export const completeExport = (id: string) => rpc<boolean>('complete_export', { p_request_id: id });
export const cancelExport = (id: string) => rpc<boolean>('cancel_export', { p_request_id: id });
export const fetchExportStatus = () => rpc<ExportStatus | null>('export_status');

// ---------------------------------------------------------------- checkout
const PENDING_KEY = 'casestudio.pendingExport';
/** what was being bought when the user left for Stripe; `credits` = balance before the purchase */
export interface PendingPurchase { product: ProductId; credits: number; kind: ExportKind | null }
export function takePendingPurchase(): PendingPurchase | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    sessionStorage.removeItem(PENDING_KEY);
    return raw ? (JSON.parse(raw) as PendingPurchase) : null;
  } catch { return null; }
}

/** Has the purchase arrived? */
export function purchaseArrived(p: PendingPurchase | null, s: ExportStatus): boolean {
  if (p?.product === 'single' || p?.product === 'pack10') return s.credits > p.credits;
  return p ? s.plan === p.product : s.plan !== 'none' || s.credits > 0;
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

/** Redirects to Stripe Checkout. Use buy() from store/paywall.ts, which first checks that purchases are open. */
export async function startCheckout(p: PendingPurchase) {
  const url = await invoke('create-checkout', { product: p.product, returnPath: location.pathname, consent: CHECKOUT_CONSENT.version });
  try { sessionStorage.setItem(PENDING_KEY, JSON.stringify(p)); } catch { /* private mode */ }
  location.assign(url);
}

/** Redirects to the Stripe customer portal (manage or cancel the subscription). */
export async function openBillingPortal() {
  location.assign(await invoke('billing-portal', { returnPath: location.pathname }));
}
