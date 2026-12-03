'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { Check } from 'lucide-react';
import { PageShell } from '@/components/navigation/SiteNav';
import { Badge, Button, spring } from '@/components/glass-ui';
import { getPrinters } from '@/data/registry';
import { builtinPrinters } from '@/data/printers';
import type { PrinterProfile } from '@/types/profiles';
import { currentDesign, modifyAndOpen } from '@/store/openInStudio';

export default function PrintersPage() {
  const router = useRouter();
  const [printers, setPrinters] = useState<PrinterProfile[]>(builtinPrinters);
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => { setPrinters(getPrinters()); setSelected(currentDesign().design.printerId); }, []);
  const brands = [...new Set(printers.map((p) => p.brand))];
  const use = (id: string | null) => { modifyAndOpen((d) => ({ ...d, printerId: id })); router.push('/studio'); };

  return (
    <PageShell title="Printer library" subtitle="Printer selection is optional. A profile adds build-volume, nozzle and multicolour checks; material construction rules apply either way."
      actions={<Button onClick={() => use(null)}>Design without a printer</Button>}>
      <div className="space-y-10">
        {brands.map((brand) => (
          <section key={brand}>
            <h2 className="mb-3 text-[13px] font-semibold uppercase tracking-[0.08em] ink-3">{brand}</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {printers.filter((p) => p.brand === brand).map((p, i) => (
                <motion.div key={p.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: i * 0.03 }} className="glass flex flex-col rounded-[24px] p-5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-[17px] font-semibold">{p.model}</h3>
                    {p.verification === 'demonstration' ? <Badge>spec sheet</Badge> : <Badge tone="ok">verified</Badge>}
                  </div>
                  <dl className="mt-4 grid grid-cols-2 gap-y-1.5 text-[12.5px]">
                    <dt className="ink-3">Build volume</dt><dd className="text-right tabular-nums">{p.buildVolume.join(' × ')}</dd>
                    <dt className="ink-3">Nozzle</dt><dd className="text-right">{p.nozzle} mm · {p.extruder}</dd>
                    <dt className="ink-3">Max temps</dt><dd className="text-right">{p.maxNozzleTemp} / {p.maxBedTemp} °C</dd>
                    <dt className="ink-3">Enclosed</dt><dd className="text-right">{p.enclosed ? 'Yes' : 'No'}</dd>
                    <dt className="ink-3">Multicolour</dt><dd className="text-right">{p.multicolor.supported ? `${p.multicolor.maxColors}${p.multicolor.system ? ` · ${p.multicolor.system}` : ''}` : 'No'}</dd>
                    <dt className="ink-3">Accuracy</dt><dd className="text-right">±{p.accuracy} mm</dd>
                  </dl>
                  <div className="mt-3 flex flex-wrap gap-1">{p.materials.map((m) => <Badge key={m}>{m}</Badge>)}</div>
                  <p className="mt-3 text-[11.5px] ink-3">{p.slicers.join(' · ')}</p>
                  <Button className="mt-4" variant={selected === p.id ? 'primary' : 'soft'} onClick={() => use(p.id)}>
                    {selected === p.id ? <><Check size={14} />Selected</> : 'Use this printer'}
                  </Button>
                </motion.div>
              ))}
            </div>
          </section>
        ))}
        <p className="text-[12.5px] ink-3">Missing your machine? Add a custom printer in the studio under Material, or manage profiles in the Admin page.</p>
      </div>
    </PageShell>
  );
}
