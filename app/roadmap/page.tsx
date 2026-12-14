import type { Metadata } from 'next';
import { PageShell } from '@/components/navigation/SiteNav';
import { Roadmap } from '@/components/public/Roadmap';

export const metadata: Metadata = { title: 'Roadmap', description: 'The CASEVO crowdfunding goals and what each one unlocks.' };

export default function Page() {
  return <PageShell title="Roadmap" subtitle="Ten goals. Each one adds something new to the studio."><Roadmap /></PageShell>;
}
