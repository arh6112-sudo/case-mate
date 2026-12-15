import type { Metadata } from 'next';
import { PageShell } from '@/components/navigation/SiteNav';
import { PricingPage } from '@/components/public/Pricing';

export const metadata: Metadata = { title: 'Pricing', description: 'CASEVO is free during development. Planned prices: pay per export, Standard, Pro and Ultimate.' };

export default function Page() {
  return <PageShell title="Pricing" subtitle="Free during development. Planned prices for later."><PricingPage /></PageShell>;
}
