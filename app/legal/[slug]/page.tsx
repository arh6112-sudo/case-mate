import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageShell } from '@/components/navigation/SiteNav';
import { BUSINESS } from '@/data/commerce/business';
import { LEGAL_PAGES } from '@/data/commerce/legal';

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => LEGAL_PAGES.map(({ slug }) => ({ slug }));
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return { title: LEGAL_PAGES.find((p) => p.slug === slug)?.title, robots: { index: false, follow: true } };
}

const LABEL: Record<keyof typeof BUSINESS, string> = {
  legalName: 'Name', address: 'Address', representative: 'Represented by', email: 'Email', phone: 'Phone', register: 'Register entry', vatId: 'VAT ID',
};

export default async function LegalPage({ params }: Props) {
  const { slug } = await params;
  const page = LEGAL_PAGES.find((p) => p.slug === slug);
  if (!page) notFound();
  return (
    <PageShell title={page.title} subtitle={page.intro}>
      <div className="max-w-2xl space-y-6">
        {page.missing.length > 0 && (
          <div role="note" data-testid="legal-draft" className="rounded-[20px] bg-[var(--color-warn)]/12 p-5 text-[13.5px] leading-relaxed">
            <p className="font-semibold">Draft. The operator still has to add, before launch:</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 ink-2">{page.missing.map((m) => <li key={m}>{m}</li>)}</ul>
          </div>
        )}
        {page.business && (
          <dl className="glass grid gap-x-6 gap-y-3 rounded-[24px] p-6 text-[14px] sm:grid-cols-[10rem_1fr]">
            {(Object.keys(LABEL) as (keyof typeof BUSINESS)[]).map((k) => (
              <div key={k} className="contents">
                <dt className="ink-2">{LABEL[k]}</dt>
                <dd className={BUSINESS[k] ? 'whitespace-pre-line' : 'ink-2 italic'}>{BUSINESS[k] ?? 'To be added before launch'}</dd>
              </div>
            ))}
          </dl>
        )}
        {page.sections.map((s) => (
          <section key={s.heading} className="glass rounded-[24px] p-6">
            <h2 className="text-[17px] font-semibold">{s.heading}</h2>
            <div className="mt-2 space-y-1.5 text-[14px] leading-relaxed ink-2">{s.text.map((t) => <p key={t}>{t}</p>)}</div>
          </section>
        ))}
      </div>
    </PageShell>
  );
}
