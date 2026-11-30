'use client';
import Link from 'next/link';
import { useMemo } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Smartphone, FlaskConical, Printer, PenTool, ShieldCheck, Download, Layers } from 'lucide-react';
import { SiteNav } from '@/components/navigation/SiteNav';
import { HeroCase } from '@/components/landing/HeroCase';
import { Button, spring } from '@/components/glass-ui';
import { createDefaultDesign, createTextLayer } from '@/data/defaults';
import { caseStyles, defaultParams } from '@/data/case-styles';

const PRINCIPLES = [
  { icon: Smartphone, title: 'The phone sets the dimensions', body: 'Every model has its own dimensional profile: body, corner radii, camera island, buttons, ports and tolerances. Switch phones and the case is rebuilt from those numbers.' },
  { icon: FlaskConical, title: 'The material sets the construction', body: 'Flexible TPU gets closed button covers and a continuous retaining lip. Rigid PLA automatically gets open button sections, an interrupted lip and a removal notch, so it can actually go on and come off.' },
  { icon: Printer, title: 'The printer sets the limits', body: 'Nozzle size, build volume, enclosure and multicolour capability feed the same validation, from minimum text stroke to whether the part fits on the plate.' },
  { icon: PenTool, title: 'You set the design', body: 'Colours per part, printable textures, engraved or embossed text and artwork, all edited directly on the rotating 3D case.' },
];

const FEATURES = [
  { icon: Layers, title: 'Real geometry', body: 'Textures, text and images are boolean geometry, not decals. What you see in print preview is what gets exported.' },
  { icon: ShieldCheck, title: 'Printability checks', body: 'Watertightness, wall thickness, feature size, overhangs, insertion, removal and retention, re-checked on every change.' },
  { icon: Download, title: 'Slicer-ready files', body: '3MF with one object per filament colour, STL, OBJ, GLB, PNG renders and re-editable project files.' },
];

export default function Landing() {
  const hero = useMemo(() => {
    const s = caseStyles.find((c) => c.id === 'designer')!;
    const d = createDefaultDesign({ name: 'Showcase', style: 'designer', params: { ...defaultParams, ...s.defaults }, layers: [createTextLayer({ text: 'CASESTUDIO', size: 5.5, position: [0, -52], mode: 'engrave' })] });
    return { ...d, appearance: { ...d.appearance, primary: '#1d2129', accent: '#ff7a1a', finish: 'satin' as const } };
  }, []);

  return (
    <div className="min-h-dvh overflow-x-hidden">
      <SiteNav />
      <section className="relative mx-auto grid max-w-6xl items-center gap-6 px-4 pt-10 lg:min-h-[calc(100dvh-90px)] lg:grid-cols-[1fr_1.1fr] lg:pt-0">
        <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.05 }} className="relative z-10">
          <p className="mb-4 text-[13px] font-medium tracking-wide text-[var(--color-accent)]">Parametric · Material-aware · Print-ready</p>
          <h1 className="text-[44px] font-semibold leading-[1.02] tracking-[-0.035em] sm:text-[64px]">Design the case.<br /><span className="ink-3">Print the real thing.</span></h1>
          <p className="mt-6 max-w-md text-[17px] leading-relaxed ink-2">Shape, colour and engrave a phone case in real-time 3D, then export geometry that fits your phone, suits your filament and prints on your machine.</p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <Link href="/studio"><Button variant="primary" size="lg">Start designing <ArrowRight size={17} /></Button></Link>
            <Link href="/templates"><Button size="lg">Browse templates</Button></Link>
          </div>
        </motion.div>
        <motion.div initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ ...spring, delay: 0.15 }} className="relative h-[460px] sm:h-[600px] lg:h-[min(760px,88dvh)]">
          <div className="absolute inset-[12%] rounded-full bg-[var(--color-accent)]/20 blur-[90px]" aria-hidden />
          <HeroCase design={hero} />
        </motion.div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-24">
        <motion.h2 initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-80px' }} transition={spring}
          className="max-w-2xl text-3xl font-semibold tracking-tight sm:text-[42px] sm:leading-[1.1]">
          A case that looks right on screen isn't automatically printable. CaseStudio keeps the two apart.
        </motion.h2>
        <div className="mt-14 grid gap-4 sm:grid-cols-2">
          {PRINCIPLES.map((p, i) => (
            <motion.div key={p.title} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-60px' }} transition={{ ...spring, delay: i * 0.06 }}
              className="glass rounded-[28px] p-7">
              <p.icon size={22} strokeWidth={1.6} className="text-[var(--color-accent)]" />
              <h3 className="mt-5 text-[19px] font-semibold tracking-tight">{p.title}</h3>
              <p className="mt-2 text-[14.5px] leading-relaxed ink-2">{p.body}</p>
            </motion.div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-24">
        <div className="grid gap-4 md:grid-cols-3">
          {FEATURES.map((f, i) => (
            <motion.div key={f.title} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ ...spring, delay: i * 0.06 }} className="p-2">
              <f.icon size={20} strokeWidth={1.6} className="ink-2" />
              <h3 className="mt-4 text-[17px] font-semibold">{f.title}</h3>
              <p className="mt-1.5 text-[14px] leading-relaxed ink-2">{f.body}</p>
            </motion.div>
          ))}
        </div>
        <motion.div initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={spring}
          className="glass-strong mt-20 flex flex-col items-center gap-6 rounded-[36px] px-6 py-16 text-center">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Your phone. Your filament. Your case.</h2>
          <p className="max-w-lg text-[15px] ink-2">Pick a phone, pick a material, and the studio builds a case you can slice in Bambu Studio, OrcaSlicer, PrusaSlicer or Cura.</p>
          <Link href="/studio"><Button variant="primary" size="lg">Start designing <ArrowRight size={17} /></Button></Link>
        </motion.div>
        <footer className="mt-16 flex flex-wrap justify-between gap-4 text-[12.5px] ink-3">
          <span>CaseStudio. Demonstration phone profiles are labelled and have not been fit-tested.</span>
          <span className="flex gap-4"><Link href="/help">Help</Link><Link href="/admin">Admin</Link><Link href="/account">Account</Link></span>
        </footer>
      </section>
    </div>
  );
}
