'use client';
import Link from 'next/link';
import { Check } from 'lucide-react';
import { Badge, Button, cx } from '@/components/glass-ui';
import { EXPORT_PACK, formatEuro, PLANS, SINGLE_EXPORT_CENTS } from '@/data/commerce/plans';
import { useCheckoutAvailable } from '@/store/paywall';
import { useFeature, useRelease } from '@/store/release';

/** The four plans. `compact`: names and prices only (home page). */
export function PlanGrid({ compact }: { compact?: boolean }) {
  return (
    <div className={cx('grid gap-4 lg:grid-cols-4', compact ? 'grid-cols-2' : 'sm:grid-cols-2')}>
      {PLANS.map((p) => (
        <div key={p.id} data-testid={`price-${p.id}`} className="glass flex flex-col rounded-[24px] p-5 sm:p-6">
          <h3 className="text-[15px] font-semibold">{p.name}</h3>
          <p className="mt-3 flex flex-wrap items-baseline gap-x-1.5">
            <span className="text-[26px] font-semibold tracking-tight tabular-nums sm:text-[30px]">{formatEuro(p.monthly ?? SINGLE_EXPORT_CENTS)}</span>
            <span className="text-[12.5px] ink-2">{p.monthly === null ? 'per export' : 'per month'}</span>
          </p>
          {!compact && (
            <ul className="mt-4 space-y-2 text-[13.5px] leading-snug ink-2">
              {p.points.map((x) => <li key={x} className="flex gap-2"><Check size={15} className="mt-0.5 shrink-0 text-[var(--color-ok)]" aria-hidden />{x}</li>)}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}

export function PricingPage() {
  const open = useCheckoutAvailable();
  const launched = useFeature('export.stl');
  const free = useRelease((s) => s.state.exportAccess !== 'metered');
  return (
    <div className="space-y-6">
      {free && (
        <section data-testid="pricing-free" className="glass rounded-[24px] p-6">
          <h2 className="text-[19px] font-semibold tracking-tight">Everything is free right now</h2>
          <p className="mt-2 max-w-2xl text-[14px] leading-relaxed ink-2">CASEVO is still in development. Until the launch, you can design cases and download the files as often as you like, without paying. The prices below are planned for later.</p>
        </section>
      )}
      <p data-testid="pricing-status" className="flex flex-wrap items-center gap-3 text-[14.5px] ink-2">
        {open ? <><Badge tone="ok">Open</Badge>Choose a plan when you export your design.</>
          : <><Badge tone="accent">Upcoming prices</Badge>{launched ? 'Purchases are not open yet.' : 'Designing is free. Purchases open with the official launch.'}</>}
      </p>
      <PlanGrid />
      <section className="glass rounded-[24px] p-6">
        <h2 className="text-[17px] font-semibold">Need more exports?</h2>
        <p className="mt-2 text-[14px] leading-relaxed ink-2">After the monthly limit, Standard and Pro can add one export for {formatEuro(SINGLE_EXPORT_CENTS)} or {EXPORT_PACK.exports} exports for {formatEuro(EXPORT_PACK.cents)}.</p>
      </section>
      <div className="flex flex-wrap gap-3">
        <Link href="/studio"><Button variant="primary" size="lg">Start designing</Button></Link>
        <Link href="/roadmap#rewards"><Button size="lg">Backer rewards</Button></Link>
      </div>
      <p className="text-[12.5px] ink-2">Prices in euro. Unlimited exports are subject to fair use and availability.</p>
    </div>
  );
}
