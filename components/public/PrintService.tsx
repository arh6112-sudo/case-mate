import { PackageCheck } from 'lucide-react';
import { Badge } from '@/components/glass-ui';

/** Information only: there is no ordering yet. */
export function PrintService() {
  return (
    <section data-testid="print-service" className="glass flex flex-wrap items-center gap-5 rounded-[28px] p-6 sm:p-8">
      <PackageCheck size={28} strokeWidth={1.5} className="shrink-0 text-[var(--color-accent)]" aria-hidden />
      <div className="min-w-0 flex-1 basis-64">
        <h2 className="text-[19px] font-semibold tracking-tight">No 3D printer? We print it.</h2>
        <p className="mt-1 text-[14px] leading-relaxed ink-2">Make your design, and we will turn it into a real case and send it to you.</p>
      </div>
      <Badge tone="accent">Coming soon</Badge>
    </section>
  );
}
