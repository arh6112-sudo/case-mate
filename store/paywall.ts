/**
 * Export paywall flow. `requestExportAccess(kind)` is awaited by every export button before any file is built:
 * paywall off → true at once; signed in with access → true; otherwise the sign-in wall and/or the plans wall open
 * (components/billing/PaywallHost.tsx) and the promise resolves when the user gets access (true) or closes it (false).
 * Choosing a plan redirects to Stripe; after paying, the user returns to the same page and the host confirms it.
 */
import { create } from 'zustand';
import { useEditor } from './editor';
import { currentUser, fetchEntitlements, hasExportAccess, paywallEnabled, type ExportKind } from '@/services/billing';

export type PaywallStage = 'checking' | 'auth' | 'plans' | 'confirming' | 'done' | null;

interface PaywallState {
  stage: PaywallStage;
  kind: ExportKind | null;
  error: string | null;
  resolve: ((ok: boolean) => void) | null;
  set: (p: Partial<Omit<PaywallState, 'set'>>) => void;
}

export const usePaywall = create<PaywallState>((set) => ({ stage: null, kind: null, error: null, resolve: null, set: (p) => set(p) }));

/** Finish the pending request (true = export may proceed). */
export function finishPaywall(ok: boolean) {
  const { resolve } = usePaywall.getState();
  usePaywall.getState().set({ stage: null, resolve: null, error: null });
  resolve?.(ok);
}

/** Re-evaluate the open request: sign-in wall, plans wall or done. */
export async function evaluatePaywall() {
  const st = usePaywall.getState();
  try {
    const user = await currentUser();
    if (!user) { st.set({ stage: 'auth', error: null }); return; }
    const rows = await fetchEntitlements();
    if (hasExportAccess(rows, useEditor.getState().design)) { finishPaywall(true); return; }
    usePaywall.getState().set({ stage: 'plans', error: null });
  } catch (e) {
    usePaywall.getState().set({ stage: 'plans', error: (e as Error).message });
  }
}

/** Await before building any paywalled export. */
export function requestExportAccess(kind: ExportKind): Promise<boolean> {
  if (!paywallEnabled()) return Promise.resolve(true);
  const prev = usePaywall.getState().resolve;
  prev?.(false);
  return new Promise<boolean>((resolve) => {
    usePaywall.getState().set({ stage: 'checking', kind, error: null, resolve });
    void evaluatePaywall();
  });
}
