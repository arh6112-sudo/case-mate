'use client';
/**
 * Sign-in wall, plans wall and payment confirmation for paid exports (flow: store/paywall.ts).
 * Mounted once in the root layout; renders nothing while no export is waiting.
 */
import Link from 'next/link';
import { CHECKOUT_CONSENT } from '@/data/commerce/legal';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Loader2, X } from 'lucide-react';
import { Button, IconButton, cx } from '@/components/glass-ui';
import { buy, evaluatePaywall, finishPaywall, useCheckoutAvailable, usePaywall } from '@/store/paywall';
import { EXPORT_PACK, formatEuro, planById, SINGLE_EXPORT_CENTS, type ProductId, type SubscriptionPlan } from '@/data/commerce/plans';
import { AuthForm } from '@/components/account/AuthForm';
import { getSupabase } from '@/services/supabase';
import { currentUser, fetchExportStatus, paywallEnabled, purchaseArrived, takePendingPurchase, type ExportKind, type ExportStatus } from '@/services/billing';

const KIND_LABEL: Record<ExportKind, string> = {
  package: 'complete case package (ZIP)', part: 'replacement part', stl: 'STL', '3mf': '3MF', obj: 'OBJ', glb: 'GLB', png: 'PNG render', 'calibration-stl': 'calibration STL', 'calibration-3mf': 'calibration 3MF',
  'drawing-pdf': 'PDF drawing', 'drawing-svg': 'SVG drawing', 'drawing-dxf': 'DXF drawing', 'drawing-png': 'PNG drawing',
};

function Dialog({ title, onClose, children, wide, labelId }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; labelId: string }) {
  const ref = useRef<HTMLDivElement>(null);
  // callers pass a new onClose on every render: keep the latest in a ref so the effect below runs once.
  // Re-running it would move focus back to the dialog after every keystroke in its inputs.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/35 p-4 backdrop-blur-[2px]" onClick={onClose}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={labelId} onClick={(e) => e.stopPropagation()}
        className={cx('glass-strong flex max-h-[90dvh] w-full flex-col overflow-y-auto rounded-[var(--radius-glass)] outline-none', wide ? 'max-w-3xl' : 'max-w-md')}>
        <div className="flex items-start justify-between gap-3 px-6 pt-5">
          <h2 id={labelId} className="text-[18px] font-semibold tracking-tight">{title}</h2>
          <IconButton label="Close" onClick={onClose}><X size={16} /></IconButton>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Sign in or create an account to download (release setting "Downloading files asks for"). */
function AuthWall() {
  const kind = usePaywall((s) => s.kind);
  return (
    <Dialog title="Sign in to download" onClose={() => finishPaywall(null)} labelId="paywall-auth-title">
      <div data-testid="paywall-auth" className="space-y-4 px-6 pb-6 pt-2">
        <p className="text-[13px] leading-relaxed ink-2">
          Downloading {kind ? <>the <b className="text-[var(--ink)]">{KIND_LABEL[kind]}</b></> : 'files'} needs an account. Your file is ready and downloads as soon as you are signed in.
        </p>
        <AuthForm onSignedIn={() => void evaluatePaywall()} />
      </div>
    </Dialog>
  );
}

function PlanCard({ id, title, price, period, points, cta, busy, open, consent, onChoose }: {
  id: ProductId; title: string; price: number; period: string; points: string[]; cta: string; busy: ProductId | null; open: boolean; consent: boolean; onChoose: (p: ProductId) => void;
}) {
  return (
    <div data-testid={`plan-${id}`} className="field flex flex-col rounded-[22px] p-5">
      <h3 className="text-[14px] font-semibold">{title}</h3>
      <p className="mt-3 flex items-baseline gap-1"><span className="text-[28px] font-semibold tracking-tight tabular-nums">{formatEuro(price)}</span><span className="text-[12.5px] ink-3">{period}</span></p>
      <ul className="mt-3 flex-1 space-y-1.5 text-[12.5px] leading-snug ink-2">
        {points.map((x) => <li key={x} className="flex gap-2"><Check size={14} className="mt-0.5 shrink-0 text-[var(--color-ok)]" />{x}</li>)}
      </ul>
      <Button className="mt-4 w-full" disabled={!open || !consent || busy !== null} onClick={() => onChoose(id)}>
        {busy === id && <Loader2 size={15} className="animate-spin" />}{open ? cta : 'Available at launch'}
      </Button>
    </div>
  );
}

/** No export left: choose a plan, or buy exports. */
function PlansWall() {
  const error = usePaywall((s) => s.error);
  const open = useCheckoutAvailable();
  const [status, setStatus] = useState<ExportStatus | null>(null);
  const [busy, setBusy] = useState<ProductId | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => {
    void currentUser().then((u) => setEmail(u?.email ?? null));
    fetchExportStatus().then(setStatus, () => { /* the cards below work without it */ });
  }, []);

  const [consent, setConsent] = useState(false);
  const choose = async (product: ProductId) => {
    setBusy(product); setErr(null);
    try { await buy(product, consent); } catch (e) { setErr((e as Error).message); setBusy(null); }
  };
  const signOut = async () => { await getSupabase()?.auth.signOut(); usePaywall.getState().set({ stage: 'auth' }); };
  const subscribed = !!status && status.plan !== 'none' && status.plan !== 'reward';
  const packable = !!status && (EXPORT_PACK.plans as string[]).includes(status.plan);
  const card = { busy, open, consent, onChoose: choose };

  return (
    <Dialog wide title={subscribed ? 'No exports left this month' : 'Export your design'} onClose={() => finishPaywall(null)} labelId="paywall-plans-title">
      <div data-testid="paywall-plans" className="space-y-4 px-6 pb-6 pt-1">
        <p className="text-[13px] leading-relaxed ink-2">
          {subscribed && status?.included !== null && status ? `You have used ${status.used} of ${status.included} exports. They renew on ${new Date(status.periodEnd).toLocaleDateString()}.` : 'Buy one export, or choose a monthly plan.'}
          {!open && ' Purchases are not open yet.'}
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <PlanCard {...card} id="single" title="One export" price={SINGLE_EXPORT_CENTS} period="once" cta="Buy one export" points={['One export', 'No subscription needed']} />
          {packable && <PlanCard {...card} id="pack10" title={`${EXPORT_PACK.exports} exports`} price={EXPORT_PACK.cents} period="once" cta="Buy 10 exports" points={['For Standard and Pro', 'Used after your monthly exports']} />}
          {!subscribed && (['standard', 'pro', 'ultimate'] as SubscriptionPlan[]).map((id) => {
            const plan = planById(id);
            return <PlanCard {...card} key={id} id={id} title={plan.name} price={plan.monthly!} period="per month" cta="Subscribe" points={plan.points} />;
          })}
        </div>
        {open && (
          <label data-testid="checkout-consent" className="field flex items-start gap-2.5 rounded-2xl p-3 text-[12px] leading-relaxed ink-2">
            <input type="checkbox" className="mt-0.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>{CHECKOUT_CONSENT.text} <Link href="/legal/digital-delivery" className="underline underline-offset-2">Digital delivery</Link></span>
          </label>
        )}
        {(err || error) && <p role="alert" className="rounded-2xl bg-[var(--color-bad)]/10 p-3 text-[12.5px] text-[var(--color-bad)]">{err ?? error}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] ink-3">
          <span>Payment with Stripe. Subscriptions renew monthly until cancelled. <Link href="/legal/subscription" className="underline underline-offset-2">Terms</Link></span>
          {email && <span>Signed in as <b className="ink-2">{email}</b> · <button className="underline underline-offset-2 hover:text-[var(--ink)]" onClick={signOut}>Sign out</button></span>}
        </div>
      </div>
    </Dialog>
  );
}

/** The export is released, but cannot happen right now. */
function Unavailable() {
  const error = usePaywall((s) => s.error);
  return (
    <Dialog title="Export not available" onClose={() => finishPaywall(null)} labelId="paywall-unavailable-title">
      <div data-testid="paywall-unavailable" className="space-y-4 px-6 pb-6 pt-2 text-[13px] leading-relaxed ink-2">
        <p role="alert">{error}</p>
        <Button className="w-full" onClick={() => finishPaywall(null)}>Close</Button>
      </div>
    </Dialog>
  );
}

/** After returning from Stripe: wait for the webhook to record the purchase. */
function Confirming() {
  const stage = usePaywall((s) => s.stage);
  const kind = usePaywall((s) => s.kind);
  const close = () => usePaywall.getState().set({ stage: null });
  return (
    <Dialog title={stage === 'done' ? 'Payment complete' : 'Confirming your payment…'} onClose={close} labelId="paywall-confirm-title">
      <div data-testid="paywall-confirm" className="space-y-4 px-6 pb-6 pt-2 text-[13px] leading-relaxed ink-2">
        {stage === 'confirming' && <p className="flex items-center gap-2"><Loader2 size={16} className="animate-spin" />Stripe is confirming the payment. This usually takes a few seconds.</p>}
        {stage === 'done' && <p>Thank you! You can export now. Click {kind ? <b className="text-[var(--ink)]">{KIND_LABEL[kind]}</b> : 'the format'} again to download it.</p>}
        <Button variant={stage === 'done' ? 'primary' : 'soft'} className="w-full" onClick={close}>{stage === 'done' ? 'Continue' : 'Close'}</Button>
      </div>
    </Dialog>
  );
}

export function PaywallHost() {
  const stage = usePaywall((s) => s.stage);

  // back from Stripe Checkout: confirm the purchase, then tell the user to export
  useEffect(() => {
    if (!paywallEnabled()) return;
    const q = new URLSearchParams(location.search);
    const status = q.get('checkout');
    if (!status) return;
    q.delete('checkout'); q.delete('session_id');
    history.replaceState(null, '', `${location.pathname}${q.toString() ? `?${q}` : ''}${location.hash}`);
    const pending = takePendingPurchase();
    if (status !== 'success') return;
    const st = usePaywall.getState();
    st.set({ stage: 'confirming', kind: pending?.kind ?? null });
    let live = true;
    const started = Date.now();
    const poll = async () => {
      if (!live) return;
      try {
        const status = await fetchExportStatus();
        if (!live) return;
        if (status && purchaseArrived(pending, status)) { usePaywall.getState().set({ stage: 'done' }); return; }
      } catch { /* keep polling */ }
      if (Date.now() - started < 60_000) setTimeout(poll, 2000);
      else usePaywall.getState().set({ stage: 'unavailable', error: 'We have not received the payment confirmation yet. If you were charged, it will appear in a few minutes; reload the page then.' });
    };
    void poll();
    return () => { live = false; };
  }, []);

  // a sign-in link (or another tab) signing the user in while the wall is open continues the flow
  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return;
    const { data } = sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_IN' && usePaywall.getState().stage === 'auth') void evaluatePaywall(); });
    return () => data.subscription.unsubscribe();
  }, []);

  if (stage === 'auth') return <AuthWall />;
  if (stage === 'plans') return <PlansWall />;
  if (stage === 'unavailable') return <Unavailable />;
  if (stage === 'confirming' || stage === 'done') return <Confirming />;
  return null;
}
