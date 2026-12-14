'use client';
/* eslint-disable @next/next/no-img-element */
import Link from 'next/link';
import { formatUSD, STAGES } from '@/data/release/stages';
import { useFeature, useRelease } from '@/store/release';
import { StageBadge } from './Roadmap';

/** One line under the hero: what works today. */
export function PreviewNote() {
  const launched = useFeature('export.stl');
  return (
    <p data-testid="preview-note" className="mt-5 max-w-md text-[13.5px] leading-relaxed ink-2">
      {launched ? 'Free to design. Export your case when you are happy with it.' : 'Public preview: designing is free. Exporting and sharing open with the official launch.'}
    </p>
  );
}

/** The next three goals with a picture. */
export function RoadmapTeaser() {
  const stage = useRelease((s) => s.state.stage);
  const next = STAGES.filter((s) => s.id > stage && s.images.length > 0).slice(0, 3);
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {next.map((s) => (
        <Link key={s.id} href={`/roadmap#${s.slug}`} className="glass block overflow-hidden rounded-[28px]">
          <img src={s.images[0].src} alt={`Concept: ${s.images[0].alt}`} width={s.images[0].width} height={s.images[0].height} loading="lazy" className="aspect-[16/10] w-full object-cover" />
          <div className="p-6">
            <div className="flex flex-wrap items-center gap-2 text-[12.5px] ink-2">
              <span>Goal {s.id}{s.fundingTarget !== null && ` · ${formatUSD(s.fundingTarget)}`}</span><StageBadge stage={s} />
            </div>
            <h3 className="mt-2 text-[18px] font-semibold tracking-tight">{s.title}</h3>
            <p className="mt-1 text-[14px] leading-relaxed ink-2">{s.summary}</p>
          </div>
        </Link>
      ))}
    </div>
  );
}
