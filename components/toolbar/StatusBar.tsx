'use client';
import { Ruler, Weight, Triangle, ShieldCheck, Cpu } from 'lucide-react';
import { useEditor } from '@/store/editor';
import { findMaterial, findPhone, findPrinter } from '@/data/registry';
import { Badge, StatusDot, cx } from '@/components/glass-ui';

export function StatusBar({ className }: { className?: string }) {
  const g = useEditor((s) => s.geometry);
  const design = useEditor((s) => s.design);
  const setCategory = useEditor((s) => s.setCategory);
  const phone = findPhone(design.phoneId);
  const material = findMaterial(design.materialId);
  const printer = findPrinter(design.printerId);
  const checks = g?.checks ?? [];
  const fails = checks.filter((c) => c.status === 'fail').length;
  const reviews = checks.filter((c) => c.status === 'review').length;
  const size = g ? g.stats.bbox.max.map((v, i) => v - g.stats.bbox.min[i]) : null;
  const overall = fails ? 'fail' : reviews ? 'review' : 'pass';
  const label = !g ? 'Analysing' : fails ? `${fails} issue${fails > 1 ? 's' : ''}` : reviews ? `${reviews} to review` : 'All checks passed';

  return (
    <footer className={cx('glass scroll-thin flex h-10 items-center gap-4 overflow-x-auto whitespace-nowrap rounded-full px-4 text-[12px] ink-2', className)}>
      <button onClick={() => setCategory('check')} className="flex items-center gap-1.5 font-medium text-[var(--ink)]">
        <StatusDot status={g ? overall : 'info'} />
        {label}
      </button>
      {size && <span className="flex items-center gap-1.5"><Ruler size={12} />{size.map((v) => v.toFixed(1)).join(' × ')} mm</span>}
      {g && <span className="flex items-center gap-1.5"><Weight size={12} />{g.stats.massGrams.toFixed(1)} g</span>}
      {g && <span className="hidden items-center gap-1.5 md:flex"><Triangle size={12} />{g.stats.triangles.toLocaleString()} tris</span>}
      <span className="flex items-center gap-1.5"><ShieldCheck size={12} />{material.name} · {g?.construction.mode ?? (material.flexibility === 'flexible' ? 'flexible' : 'rigid')} construction</span>
      <span className="hidden items-center gap-1.5 lg:flex"><Cpu size={12} />{printer ? `${printer.brand} ${printer.model} · ${printer.nozzle} mm nozzle` : 'No printer selected'}</span>
      <span className="ml-auto hidden lg:flex">{phone.verification === 'verified' ? <Badge tone="ok">Verified profile</Badge> : <Badge tone="warn">Demonstration profile</Badge>}</span>
      {g && <span className="hidden ink-3 xl:inline">{g.stats.timeMs.toFixed(0)} ms</span>}
    </footer>
  );
}
