'use client';
/** Account page: current plan, purchased designs and the Stripe customer portal. */
import { useEffect, useState } from 'react';
import { CreditCard, Loader2 } from 'lucide-react';
import { Badge, Button } from '@/components/glass-ui';
import { activeSubscription, fetchEntitlements, formatEuro, openBillingPortal, paywallEnabled, PLAN_PRICES, type EntitlementRow } from '@/services/billing';

export function BillingSection() {
  const [rows, setRows] = useState<EntitlementRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (paywallEnabled()) fetchEntitlements().then(setRows, (e: Error) => setErr(e.message)); }, []);
  if (!paywallEnabled()) return null;

  const sub = rows ? activeSubscription(rows) : null;
  const designs = rows?.filter((r) => r.kind === 'design' && r.status === 'active') ?? [];
  const until = sub?.current_period_end ? new Date(sub.current_period_end).toLocaleDateString() : null;
  const portal = async () => { setBusy(true); setErr(null); try { await openBillingPortal(); } catch (e) { setErr((e as Error).message); setBusy(false); } };

  return (
    <section data-testid="billing-section" className="glass space-y-4 rounded-[24px] p-6 md:col-span-2">
      <div className="flex items-center justify-between">
        <h2 className="text-[17px] font-semibold">Plan and purchases</h2>
        {rows && (sub ? <Badge tone="ok">{sub.plan === 'yearly' ? 'Yearly' : 'Monthly'} subscription</Badge> : <Badge>No subscription</Badge>)}
      </div>
      {!rows && !err && <p className="flex items-center gap-2 text-[13px] ink-2"><Loader2 size={15} className="animate-spin" />Loading…</p>}
      {rows && (
        <div className="space-y-2 text-[13px] leading-relaxed ink-2">
          {sub
            ? <p>Unlimited exports for every design. {until && (sub.cancel_at_period_end ? <>Ends on <b className="text-[var(--ink)]">{until}</b>.</> : <>Renews on <b className="text-[var(--ink)]">{until}</b> ({formatEuro(sub.plan === 'yearly' ? PLAN_PRICES.yearly : PLAN_PRICES.monthly)}).</>)}</p>
            : <p>Exports are unlocked per design ({formatEuro(PLAN_PRICES.design)}), or for every design with a subscription ({formatEuro(PLAN_PRICES.monthly)} per month or {formatEuro(PLAN_PRICES.yearly)} per year). Choose when you export.</p>}
          <p>{designs.length === 0 ? 'No single designs purchased.' : `${designs.length} single design${designs.length > 1 ? 's' : ''} purchased.`}</p>
        </div>
      )}
      <Button onClick={portal} disabled={busy}>{busy ? <Loader2 size={15} className="animate-spin" /> : <CreditCard size={15} />}Manage subscription and invoices</Button>
      {err && <p role="alert" className="text-[12.5px] text-[var(--color-bad)]">{err}</p>}
    </section>
  );
}
