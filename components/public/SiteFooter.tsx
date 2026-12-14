import Link from 'next/link';
import { LEGAL_PAGES } from '@/data/commerce/legal';

const LINKS = [['/roadmap', 'Roadmap'], ['/pricing', 'Pricing'], ['/help', 'Help'], ['/account', 'Account']] as const;

export function SiteFooter() {
  return (
    <footer className="mx-auto mt-20 w-full max-w-6xl px-4 pb-10 text-[12.5px] ink-2">
      <div className="flex flex-wrap justify-between gap-x-10 gap-y-4 border-t border-[var(--hairline,rgba(127,127,127,.2))] pt-6">
        <p className="max-w-sm">CASEVO. Personalized, 3D-printable phone cases. CASEVO is not affiliated with the phone makers named here.</p>
        <nav aria-label="Footer" className="flex max-w-2xl flex-wrap gap-x-5 gap-y-2">
          {LINKS.map(([href, label]) => <Link key={href} href={href} className="hover:text-[var(--ink)]">{label}</Link>)}
          {LEGAL_PAGES.map((p) => <Link key={p.slug} href={`/legal/${p.slug}`} className="hover:text-[var(--ink)]">{p.title}</Link>)}
        </nav>
      </div>
    </footer>
  );
}
