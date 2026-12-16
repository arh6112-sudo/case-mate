'use client';
import Link from 'next/link';
import { PenLine } from 'lucide-react';
import { PageShell } from '@/components/navigation/SiteNav';
import { Button, StatusDot } from '@/components/glass-ui';
import { Viewport } from '@/components/editor/Viewport';
import { ExportPanel } from '@/components/export/ExportPanel';
import { ConstructionSummary } from '@/components/panels/controls';
import { useGeometry } from '@/hooks/useGeometry';
import { useAutosave } from '@/hooks/useAutosave';
import { useEditor } from '@/store/editor';
import { findPrinter, phoneOf } from '@/data/registry';
import { caseSummary } from '@/services/caseSummary';

export default function ExportCenter() {
  return <ExportCenterContent />;
}

function ExportCenterContent() {
  useAutosave();
  useGeometry();
  const design = useEditor((s) => s.design);
  const g = useEditor((s) => s.geometry);
  const phone = phoneOf(design);
  const summary = caseSummary(design, g);
  const printer = findPrinter(design.printerId);
  const size = g ? g.stats.bbox.max.map((v, i) => (v - g.stats.bbox.min[i]).toFixed(1)).join(' × ') : '…';
  const counts = { fail: 0, review: 0, pass: 0, info: 0 };
  g?.checks.forEach((c) => counts[c.status]++);

  return (
    <PageShell title="Export center" subtitle="Printing files, 3D models, drawings and pictures of your case, always made from the latest version of your design."
      actions={<Link href="/studio"><Button><PenLine size={15} />Back to studio</Button></Link>}>
      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <div className="space-y-4">
          <div className="glass relative h-[420px] overflow-hidden rounded-[28px]"><Viewport /></div>
          <div className="glass grid gap-x-6 gap-y-2 rounded-[24px] p-5 text-[13px] sm:grid-cols-2">
            <span className="ink-3">Design</span><span className="font-medium">{design.name}</span>
            <span className="ink-3">Phone</span><span>{phone.brand} {phone.model} {phone.verification === 'demonstration' && <span className="text-[var(--color-warn)]">(demonstration profile)</span>}</span>
            <span className="ink-3">Material</span><span data-testid="summary-materials">{summary.materials} · {g?.construction.mode ?? '…'} construction</span>
            <span className="ink-3">Printed as</span><span data-testid="summary-printed-as">{summary.printedAs}</span>
            <span className="ink-3">Printer</span><span>{printer ? `${printer.brand} ${printer.model}` : 'None selected'}</span>
            <span className="ink-3">Size</span><span className="tabular-nums">{size} mm</span>
            <span className="ink-3">Estimated mass</span><span data-testid="summary-mass">{g ? `${g.stats.massGrams.toFixed(1)} g` : '…'}</span>
            <span className="ink-3">Checks</span>
            <span className="flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-1"><StatusDot status="pass" />{counts.pass}</span>
              <span className="flex items-center gap-1"><StatusDot status="review" />{counts.review}</span>
              <span className="flex items-center gap-1"><StatusDot status="fail" />{counts.fail}</span>
            </span>
          </div>
          <div className="glass rounded-[24px] p-5"><ConstructionSummary /></div>
        </div>
        <div className="glass rounded-[28px] p-5"><ExportPanel /></div>
      </div>
    </PageShell>
  );
}
