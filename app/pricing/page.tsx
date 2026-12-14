import type { Metadata } from 'next';
import { PageShell } from '@/components/navigation/SiteNav';
import { PricingPage } from '@/components/public/Pricing';

export const metadata: Metadata = { title: 'Pricing', description: 'CASEVO plans: pay per export, Standard, Pro and Ultimate.' };

export default function Page() {
  return <PageShell title="Pricing" subtitle="Pay per export, or choose a monthly plan."><PricingPage /></PageShell>;
}
