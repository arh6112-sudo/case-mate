'use client';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import { PageShell } from '@/components/navigation/SiteNav';
import { Badge, spring } from '@/components/glass-ui';
import { templates } from '@/data/templates';
import { caseStyles } from '@/data/case-styles';
import { findMaterial } from '@/data/registry';
import { openInStudio } from '@/store/openInStudio';
import { currentDesign } from '@/store/openInStudio';
import { useRelease } from '@/store/release';
import { designViolations } from '@/engine/release/eligibility';

function Swatch({ primary, accent, pattern }: { primary: string; accent: string; pattern: string }) {
  return (
    <svg viewBox="0 0 120 200" className="h-44 drop-shadow-xl" aria-hidden>
      <defs>
        <pattern id={`p-${primary}-${pattern}`} width="16" height="16" patternUnits="userSpaceOnUse">
          {pattern === 'hex' && <path d="M8 1l6 3.5v7L8 15l-6-3.5v-7z" fill="none" stroke={accent} strokeWidth="1.2" />}
          {pattern === 'diamond' && <path d="M8 1l7 7-7 7-7-7z" fill="none" stroke={accent} strokeWidth="1.2" />}
        </pattern>
      </defs>
      <rect x="6" y="6" width="108" height="188" rx="22" fill={primary} />
      {pattern !== 'none' && <rect x="16" y="60" width="88" height="124" rx="10" fill={`url(#p-${primary}-${pattern})`} />}
      <rect x="16" y="16" width="44" height="44" rx="12" fill="none" stroke={accent} strokeWidth="3" />
      <rect x="6" y="6" width="108" height="188" rx="22" fill="none" stroke="rgba(255,255,255,0.15)" />
    </svg>
  );
}

export default function TemplatesPage() {
  const router = useRouter();
  const open = (build: () => ReturnType<(typeof templates)[number]['build']>) => {
    const { design: current } = currentDesign();
    const d = build();
    openInStudio({ ...d, phoneId: current.phoneId }); // keep the user's phone
    router.push('/studio');
  };
  const release = useRelease((s) => s.state);
  const available = templates.filter((t) => !designViolations(t.build(), release).length);
  return (
    <PageShell title="Templates" subtitle="Ready-made starting points. Each one opens fully editable, on the phone you already picked.">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {available.map((t, i) => {
          const d = t.build();
          const style = caseStyles.find((s) => s.id === d.style);
          return (
            <motion.button key={t.id} onClick={() => open(t.build)} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: i * 0.04 }}
              className="glass group flex flex-col overflow-hidden rounded-[28px] text-left transition-transform hover:-translate-y-1">
              <div className="grid h-56 place-items-center bg-[var(--field)]"><Swatch primary={d.appearance.primary} accent={d.appearance.accent} pattern={d.params.pattern} /></div>
              <div className="flex flex-1 flex-col gap-2 p-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-[17px] font-semibold">{t.name}</h3>
                  <ArrowRight size={16} className="opacity-0 transition-opacity group-hover:opacity-60" />
                </div>
                <p className="text-[13px] leading-relaxed ink-2">{t.description}</p>
                <div className="mt-auto flex flex-wrap gap-1.5 pt-2">
                  <Badge>{style?.name}</Badge>
                  <Badge tone={findMaterial(d.materialId).flexibility === 'flexible' ? 'ok' : 'accent'}>{findMaterial(d.materialId).name}</Badge>
                  {d.printerId && <Badge>multicolour</Badge>}
                </div>
              </div>
            </motion.button>
          );
        })}
      </div>
    </PageShell>
  );
}
