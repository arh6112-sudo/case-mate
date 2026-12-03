'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { PageShell } from '@/components/navigation/SiteNav';
import { Badge, Button, spring } from '@/components/glass-ui';
import { getMaterials } from '@/data/registry';
import { builtinMaterials } from '@/data/materials';
import type { MaterialProfile } from '@/types/profiles';
import { modifyAndOpen } from '@/store/openInStudio';

const RULES: { feature: string; flexible: string; rigid: string }[] = [
  { feature: 'Button handling', flexible: 'Closed flexible covers', rigid: 'Open button sections' },
  { feature: 'Retaining lip', flexible: 'Continuous', rigid: 'Interrupted at the relief' },
  { feature: 'Removal relief', flexible: 'Optional', rigid: 'Required: volume side by default' },
  { feature: 'Removal notch', flexible: 'Optional', rigid: 'Recommended' },
  { feature: 'Lip overhang', flexible: 'Up to user setting', rigid: 'Capped by the material limit' },
];

export default function MaterialsPage() {
  const router = useRouter();
  const [materials, setMaterials] = useState<MaterialProfile[]>(builtinMaterials);
  useEffect(() => setMaterials(getMaterials()), []);
  const tone = { flexible: 'ok', 'semi-rigid': 'warn', rigid: 'accent' } as const;
  return (
    <PageShell title="Material library" subtitle="Material is not just a colour. It decides how the case is built, how tight it fits and how small a detail can be.">
      <div className="glass mb-10 overflow-x-auto rounded-[24px] p-2">
        <table className="w-full min-w-[520px] text-left text-[13px]">
          <thead><tr className="ink-3"><th className="p-3 font-medium">Construction feature</th><th className="p-3 font-medium">Flexible (TPU)</th><th className="p-3 font-medium">Rigid / semi-rigid (PLA, PETG, ABS, ASA, PA)</th></tr></thead>
          <tbody>
            {RULES.map((r) => <tr key={r.feature} className="border-t border-[var(--field-hover)]"><td className="p-3 font-medium">{r.feature}</td><td className="p-3 ink-2">{r.flexible}</td><td className="p-3 ink-2">{r.rigid}</td></tr>)}
          </tbody>
        </table>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {materials.map((m, i) => (
          <motion.div key={m.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: i * 0.03 }} className="glass flex flex-col rounded-[24px] p-6">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[19px] font-semibold">{m.name}</h3>
              <Badge tone={tone[m.flexibility]}>{m.flexibility}</Badge>
            </div>
            {m.grade && <p className="text-[12px] ink-3">{m.grade}</p>}
            <p className="mt-3 text-[13.5px] leading-relaxed ink-2">{m.description}</p>
            <dl className="mt-4 grid grid-cols-2 gap-y-1.5 text-[12.5px] sm:grid-cols-4">
              <dt className="ink-3">Fit clearance</dt><dd>{m.fitClearance} mm</dd>
              <dt className="ink-3">Min wall</dt><dd>{m.minWall} mm</dd>
              <dt className="ink-3">Nozzle</dt><dd>{m.nozzleTemp[0]}–{m.nozzleTemp[1]} °C</dd>
              <dt className="ink-3">Bed</dt><dd>{m.bedTemp[0]}–{m.bedTemp[1]} °C</dd>
              <dt className="ink-3">Heat deflection</dt><dd>~{m.heatDeflection} °C</dd>
              <dt className="ink-3">Shrinkage</dt><dd>{m.shrinkage}%</dd>
              <dt className="ink-3">Max lip</dt><dd>{m.maxLipOverhang} mm</dd>
              <dt className="ink-3">Enclosure</dt><dd>{m.requiresEnclosure ? 'Required' : 'No'}</dd>
            </dl>
            <p className="mt-3 text-[11.5px] ink-3">Values are indicative ({m.verification === 'demonstration' ? 'generic datasheet ranges, not a specific brand' : 'verified'}). Check your filament brand's datasheet.</p>
            <Button className="mt-4 self-start" onClick={() => { modifyAndOpen((d) => ({ ...d, materialId: m.id })); router.push('/studio'); }}>Design with {m.name}</Button>
          </motion.div>
        ))}
      </div>
    </PageShell>
  );
}
