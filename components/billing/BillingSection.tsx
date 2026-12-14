'use client';
/** Account page: current plan, purchased designs and the Stripe customer portal. */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CreditCard, Loader2 } from 'lucide-react';
import { Badge, Button } from '@/components/glass-ui';
import { useCheckoutAvailable } from '@/store/paywall';
import { useRelease } from '@/store/release';
import { activeSubscription, fetchEntitlements, fetchExportStatus, openBillingPortal, paywallEnabled, type EntitlementRow, type ExportStatus } from '@/services/billing';

export function BillingSection() {
  const [rows, setRows] = useState<EntitlementRow[] | null>(null);
  const [status, setStatus] = useState<ExportStatus | null>(null);
  const open = useCheckoutAvailable();
  // plans are only part of the page when downloads are sold (release setting)
  const sold = useRelease((s) => s.state.exportAccess === 'metered') && paywallEnabled();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!sold) return;
    fetchEntitlements().then(setRows, (e: Error) => setErr(e.message));
    fetchExportStatus().then(setStatus, () => { /* shown as unknown */ });
  }, [sold]);
  if (!sold) return null;

  const sub = rows ? activeSubscription(rows) : null;
  const designs = rows?.filter((r) => r.kind === 'design' && r.status === 'active') ?? [];
  const until = sub?.current_period_end ? new Date(sub.current_period_end).toLocaleDateString() : null;
  const portal = async () => { setBusy(true); setErr(null); try { await openBillingPortal(); } catch (e) { setErr((e as Error).message); setBusy(false); } };

  return (
    <section data-testid="billing-section" className="glass space-y-4 rounded-[24px] p-6 md:col-span-2">
      <div className="flex items-center justify-between">
        <h2 className="text-[17px] font-semibold">Plan and purchases</h2>
        {rows && (sub ? <Badge tone="ok">{sub.plan ? sub.plan[0].toUpperCase() + sub.plan.slice(1) : ''}</Badge> : <Badge>No subscription</Badge>)}
      </div>
      {!rows && !err && <p className="flex items-center gap-2 text-[13px] ink-2"><Loader2 size={15} className="animate-spin" />Loading…</p>}
      {rows && (
        <div className="space-y-2 text-[13px] leading-relaxed ink-2">
          {sub && until && <p>{sub.cancel_at_period_end ? 'Ends' : 'Renews'} on <b className="text-[var(--ink)]">{until}</b>.</p>}
          {status && status.plan !== 'none' && <p>{status.included === null ? 'Unlimited exports.' : `${status.used} of ${status.included} monthly exports used.`}</p>}
          {status && <p>{status.credits} purchased export{status.credits === 1 ? '' : 's'} left.</p>}
          {!sub && <p>{open ? 'Choose a plan when you export.' : 'Subscriptions open with the official launch.'} <Link href="/pricing" className="underline underline-offset-2">See prices</Link></p>}
          {designs.length > 0 && <p>{`${designs.length} earlier design purchase${designs.length > 1 ? 's' : ''}, still valid.`}</p>}
        </div>
      )}
      {sub && <Button onClick={portal} disabled={busy}>{busy ? <Loader2 size={15} className="animate-spin" /> : <CreditCard size={15} />}Manage subscription and invoices</Button>}
      {err && <p role="alert" className="text-[12.5px] text-[var(--color-bad)]">{err}</p>}
    </section>
  );
}
