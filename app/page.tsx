'use client';
import Link from 'next/link';
import { useMemo, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Box, Palette, Shapes, ShieldCheck } from 'lucide-react';
import { SiteNav } from '@/components/navigation/SiteNav';
import { HeroCase } from '@/components/landing/HeroCase';
import { PlanGrid } from '@/components/public/Pricing';
import { PreviewNote, RoadmapTeaser } from '@/components/public/HomeSections';
import { PrintService } from '@/components/public/PrintService';
import { SiteFooter } from '@/components/public/SiteFooter';
import { Button, spring } from '@/components/glass-ui';
import { createDefaultDesign } from '@/data/defaults';
import { caseStyles, defaultParams } from '@/data/case-styles';

const TODAY = [
  { icon: Box, title: 'See it in 3D', body: 'Turn your case, zoom in and watch every change.' },
  { icon: Shapes, title: 'Choose the style', body: 'Slim, rugged, bumper, lattice or designer, with patterns and textures.' },
  { icon: Palette, title: 'Make it yours', body: 'Pick the colours of the case, the buttons and the pattern.' },
  { icon: ShieldCheck, title: 'Made to be printed', body: 'The studio checks your design for common printing problems.' },
];

const MATERIALS = [
  { name: 'TPU', body: 'Soft and grippy. The everyday choice.' },
  { name: 'PETG', body: 'Tough and slightly flexible.' },
  { name: 'PLA', body: 'Rigid and easy to print. Great for decorative cases.' },
];

function SectionHead({ title, body, href, link }: { title: string; body?: string; href?: string; link?: string }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h2 className="text-3xl font-semibold tracking-tight sm:text-[40px] sm:leading-[1.1]">{title}</h2>
        {body && <p className="mt-3 max-w-xl text-[15.5px] leading-relaxed ink-2">{body}</p>}
      </div>
      {href && <Link href={href}><Button>{link}<ArrowRight size={15} /></Button></Link>}
    </div>
  );
}

const Block = ({ children }: { children: ReactNode }) => (
  <motion.section initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-60px' }} transition={spring} className="mx-auto max-w-6xl px-4 py-14">{children}</motion.section>
);

export default function Landing() {
  const hero = useMemo(() => {
    const s = caseStyles.find((c) => c.id === 'designer')!;
    const d = createDefaultDesign({ name: 'Showcase', style: 'designer', params: { ...defaultParams, ...s.defaults, pattern: 'hex' } });
    return { ...d, appearance: { ...d.appearance, primary: '#1d2129', accent: '#ff7a1a', finish: 'satin' as const } };
  }, []);

  return (
    <div className="min-h-dvh overflow-x-clip">
      <SiteNav />
      <main>
        <section className="relative mx-auto grid max-w-6xl items-center gap-6 px-4 pt-10 lg:min-h-[calc(100dvh-90px)] lg:grid-cols-[1fr_1.1fr] lg:pt-0">
          <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.05 }} className="relative z-10">
            <h1 className="text-[44px] font-semibold leading-[1.02] tracking-[-0.035em] sm:text-[64px]">Give your phone a better suit.</h1>
            <p className="mt-6 max-w-md text-[17px] leading-relaxed ink-2">CASEVO allows you to create personalized 3D-printable phone cases. Design your own in a few clicks, for yourself or as a gift.</p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/studio"><Button variant="primary" size="lg">Start designing <ArrowRight size={17} /></Button></Link>
              <Link href="/roadmap"><Button size="lg">What’s coming</Button></Link>
            </div>
            <PreviewNote />
          </motion.div>
          <motion.div initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ ...spring, delay: 0.15 }} className="relative h-[460px] sm:h-[600px] lg:h-[min(760px,88dvh)]">
            <div className="absolute inset-[12%] rounded-full bg-[var(--color-accent)]/20 blur-[90px]" aria-hidden />
            <HeroCase design={hero} />
          </motion.div>
        </section>

        <Block>
          <SectionHead title="Try it today" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {TODAY.map((p) => (
              <div key={p.title} className="glass rounded-[28px] p-6">
                <p.icon size={22} strokeWidth={1.6} className="text-[var(--color-accent)]" aria-hidden />
                <h3 className="mt-4 text-[17px] font-semibold tracking-tight">{p.title}</h3>
                <p className="mt-1.5 text-[14px] leading-relaxed ink-2">{p.body}</p>
              </div>
            ))}
          </div>
        </Block>

        <Block>
          <SectionHead title="Three materials" body="The material decides how your case is built: how it bends, how the buttons work and how the phone goes in." href="/materials" link="Compare" />
          <dl className="grid gap-4 sm:grid-cols-3">
            {MATERIALS.map((m) => (
              <div key={m.name} className="glass rounded-[28px] p-6"><dt className="text-[22px] font-semibold tracking-tight">{m.name}</dt><dd className="mt-1 text-[14px] leading-relaxed ink-2">{m.body}</dd></div>
            ))}
          </dl>
        </Block>

        <Block>
          <SectionHead title="What’s coming" body="The campaign adds new features goal by goal." href="/roadmap" link="See all ten goals" />
          <RoadmapTeaser />
        </Block>

        <Block>
          <SectionHead title="Simple prices" body="Designing and downloading are free during development. These prices are planned for later." href="/pricing" link="Compare plans" />
          <PlanGrid compact />
          <div className="mt-4"><PrintService /></div>
        </Block>

        <Block>
          <div className="glass-strong flex flex-col items-center gap-6 rounded-[36px] px-6 py-14 text-center">
            <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Design your first case</h2>
            <div className="flex flex-wrap justify-center gap-3">
              <Link href="/studio"><Button variant="primary" size="lg">Start designing <ArrowRight size={17} /></Button></Link>
              <Link href="/help"><Button size="lg">Get help</Button></Link>
            </div>
          </div>
        </Block>
      </main>
      <SiteFooter />
    </div>
  );
}
