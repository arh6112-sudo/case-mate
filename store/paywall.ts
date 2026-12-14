/**
 * Export permission. Every export builds and validates its file first and then awaits `requestExportAccess(kind)` before it
 * saves anything. Not released yet → Coming Soon window; released → what the release state's `exportAccess` asks for:
 * nothing ('open'), a signed-in account ('account'), or a plan / purchase reserved on the server ('metered'). Resolves with a permit, or null when the export may not happen.
 * Call permit.complete() once the file exists, permit.cancel() when it could not be produced: only completed exports count.
 */
import { create } from 'zustand';
import type { ProductId } from '@/data/commerce/plans';
import type { ReleaseState } from '@/data/release/state';
import { isAvailable } from '@/engine/release/eligibility';
import {
  authorizeExport, cancelExport, completeExport, currentUser, exportFeature, fetchExportStatus, paywallEnabled, startCheckout,
  type ExportKind, type ExportRequest,
} from '@/services/billing';
import { isCloudConfigured } from '@/services/supabase';
import { useEditor } from './editor';
import { can, releaseState, showComingSoon, useRelease } from './release';

export interface ExportPermit { complete(): Promise<void>; cancel(): Promise<void> }

export type PaywallStage = 'checking' | 'auth' | 'plans' | 'unavailable' | 'confirming' | 'done' | null;

interface PaywallState {
  stage: PaywallStage;
  kind: ExportKind | null;
  error: string | null;
  request: ExportRequest | null;
  resolve: ((permit: ExportPermit | null) => void) | null;
  set: (p: Partial<Omit<PaywallState, 'set'>>) => void;
}

export const usePaywall = create<PaywallState>((set) => ({ stage: null, kind: null, error: null, request: null, resolve: null, set: (p) => set(p) }));

const FREE: ExportPermit = { complete: async () => {}, cancel: async () => {} };

function permitFor(id: string): ExportPermit {
  let settled = false;
  const once = (fn: (id: string) => Promise<unknown>) => async () => {
    if (settled) return;
    settled = true;
    // a lost reply must not break a download that already happened: try twice, then let the reservation expire
    try { await fn(id); } catch { await fn(id).catch(() => {}); }
  };
  return { complete: once(completeExport), cancel: once(cancelExport) };
}

/** Finish the pending request (null = no export). */
export function finishPaywall(permit: ExportPermit | null) {
  const { resolve, set } = usePaywall.getState();
  set({ stage: null, resolve: null, error: null, request: null });
  resolve?.(permit);
}

/** Why an export is refused although the feature is released; the dialog stays until the user closes it. */
function refuse(message: string) {
  const { resolve, set } = usePaywall.getState();
  set({ stage: 'unavailable', error: message, resolve: null, request: null });
  resolve?.(null);
}

/** a request whose answer never arrived keeps its id, so trying again cannot reserve a second export */
let unanswered: ExportRequest | null = null;
/** request being decided: signing in triggers this from two places at once */
let deciding: string | null = null;

/** (Re-)evaluate the open request: permit, sign-in wall, plans wall or an explanation. */
export async function evaluatePaywall() {
  const { request } = usePaywall.getState();
  if (!request || deciding === request.id) return;
  deciding = request.id;
  const current = () => usePaywall.getState().request?.id === request.id;
  try {
    const user = await currentUser();
    if (!current()) return;
    if (!user) { usePaywall.getState().set({ stage: 'auth', error: null }); return; }
    if (releaseState().exportAccess === 'account') { finishPaywall(FREE); return; }
    unanswered = request;
    const status = await authorizeExport(request);
    unanswered = null;
    if (!current()) { if (status === 'ok') void permitFor(request.id).cancel(); return; }
    if (status === 'ok') finishPaywall(permitFor(request.id));
    else if (status === 'signed-out') usePaywall.getState().set({ stage: 'auth', error: null });
    else if (status === 'no-access' || status === 'quota-exhausted') usePaywall.getState().set({ stage: 'plans', error: null });
    else if (status === 'rate-limited') refuse('You have reached today’s export limit. Please try again tomorrow.');
    else if (status === 'finished') refuse('This export was already used. Please start it again.');
    else refuse('Exports are not open yet. Your design is saved and stays editable.');
  } catch (e) {
    if (current()) refuse((e as Error).message);
  } finally {
    if (deciding === request.id) deciding = null;
  }
}

/** Await before building any file for download. */
export function requestExportAccess(kind: ExportKind, opts: { parts?: number } = {}): Promise<ExportPermit | null> {
  const featureId = exportFeature(kind);
  if (!can(featureId)) { showComingSoon(featureId); return Promise.resolve(null); }
  const { internal, exportAccess } = releaseState();
  if (internal || exportAccess === 'open') return Promise.resolve(FREE);
  finishPaywall(null); // a newer request replaces an open one
  if (exportAccess === 'metered' ? !paywallEnabled() : !isCloudConfigured()) {
    usePaywall.getState().set({ stage: 'unavailable', kind, error: 'Exports need a CASEVO account, and accounts are not set up on this site yet. Your design is saved.' });
    return Promise.resolve(null);
  }
  const { id: designId = '', phoneId } = useEditor.getState().design;
  const again = unanswered && unanswered.designId === designId && unanswered.phoneId === phoneId && unanswered.format === kind ? unanswered.id : null;
  return new Promise((resolve) => {
    usePaywall.getState().set({ stage: 'checking', kind, error: null, resolve, request: { id: again ?? crypto.randomUUID(), designId, phoneId, format: kind, parts: opts.parts } });
    void evaluatePaywall();
  });
}

// ---------------------------------------------------------------- purchases
const checkoutOpen = (st: ReleaseState) => isAvailable('commerce.subscriptions', st) && st.checkoutEnabled && paywallEnabled();
/** May anything be bought? The server checks again (Edge Function create-checkout). */
export const checkoutAvailable = () => checkoutOpen(releaseState());
export const useCheckoutAvailable = () => useRelease((s) => checkoutOpen(s.state));

/** Leaves for Stripe Checkout. */
export async function buy(product: ProductId, consent = false) {
  if (!checkoutAvailable()) throw new Error('Purchases open with the official launch.');
  if (!consent) throw new Error('Please confirm the immediate delivery first.');
  const status = await fetchExportStatus();
  await startCheckout({ product, credits: status?.credits ?? 0, kind: usePaywall.getState().kind });
}
