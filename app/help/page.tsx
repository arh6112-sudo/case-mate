import type { Metadata } from 'next';
import Link from 'next/link';
import { PageShell } from '@/components/navigation/SiteNav';
import { HelpFaq } from '@/components/public/HelpFaq';

export const metadata: Metadata = { title: 'Help' };

export default function HelpPage() {
  return (
    <PageShell title="Help" subtitle="Designing, materials and the preview." actions={<Link href="/studio?tour" className="field inline-flex h-9 items-center rounded-full px-4 text-sm font-medium">Restart the guided tour</Link>}>
      <HelpFaq />
    </PageShell>
  );
}
