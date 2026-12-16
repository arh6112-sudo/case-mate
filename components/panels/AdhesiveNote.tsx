'use client';
import { Droplet } from 'lucide-react';
import { adhesiveNotice } from '@/engine/assembly/adhesive';
import type { AssemblyComponent } from '@/types/assembly';

/** Says plainly, before anything is downloaded or printed, that this case cannot be put together without glue. */
export function AdhesiveNote({ components }: { components: readonly Pick<AssemblyComponent, 'name' | 'attachment'>[] | undefined }) {
  const n = adhesiveNotice(components);
  if (!n) return null;
  return (
    <div role="note" data-testid="adhesive-note" className="flex gap-2 rounded-2xl bg-[var(--color-warn)]/12 p-3 text-[12px] leading-snug">
      <Droplet size={14} className="mt-0.5 shrink-0 text-[var(--color-warn)]" aria-hidden />
      <p><b className="block font-semibold">{n.title}</b><span className="ink-2">{n.text}</span></p>
    </div>
  );
}
