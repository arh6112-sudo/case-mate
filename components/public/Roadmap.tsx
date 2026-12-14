'use client';
/* eslint-disable @next/next/no-img-element */
import { Badge, Button } from '@/components/glass-ui';
import { REWARDS } from '@/data/commerce/rewards';
import { formatUSD, STAGES, type StageDef } from '@/data/release/stages';
import { useRelease } from '@/store/release';
import { PrintService } from './PrintService';
import { stageStatus, STATUS_LABEL, type StageStatus } from './status';

const TONE: Record<StageStatus, 'ok' | 'warn' | 'accent' | 'neutral'> = { available: 'ok', development: 'warn', funded: 'accent', soon: 'neutral' };

export function StageBadge({ stage }: { stage: StageDef }) {
  const status = useRelease((s) => stageStatus(stage, s.state));
  return <Badge tone={TONE[status]}>{STATUS_LABEL[status]}</Badge>;
}

export function Roadmap() {
  const campaignUrl = useRelease((s) => s.state.campaignUrl);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="max-w-2xl text-[14px] leading-relaxed ink-2">Reaching a goal does not release it at once. A feature becomes available when it is ready.</p>
        {campaignUrl && <a href={campaignUrl} target="_blank" rel="noopener noreferrer"><Button variant="primary">Support the campaign</Button></a>}
      </div>
      <ol className="space-y-5">
        {STAGES.map((s) => (
          <li key={s.id} id={s.slug} data-testid={`stage-${s.id}`} className="glass scroll-mt-28 overflow-hidden rounded-[28px]">
            <div className="grid gap-x-8 gap-y-5 p-6 sm:p-8 md:grid-cols-[1fr_1.1fr]">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-[13px] ink-2">
                  <span className="font-medium">{s.id === 0 ? 'Now' : `Goal ${s.id}`}</span>
                  {s.fundingTarget !== null && <span className="tabular-nums">{formatUSD(s.fundingTarget)}</span>}
                  <StageBadge stage={s} />
                </div>
                <h2 className="mt-2 text-[22px] font-semibold tracking-tight">{s.title}</h2>
                <p className="mt-1.5 text-[14.5px] leading-relaxed ink-2">{s.summary}</p>
              </div>
              <ul className="list-disc space-y-1.5 pl-5 text-[14px] leading-relaxed ink-2 marker:text-[var(--color-accent)] md:pt-7">{s.items.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
            {s.images.length > 0 && (
              <figure className="px-3 pb-3 sm:px-4 sm:pb-4">
                <div className={s.images.length > 1 ? 'grid gap-3 md:grid-cols-2' : undefined}>
                  {s.images.map((im) => <img key={im.src} src={im.src} alt={im.alt} width={im.width} height={im.height} loading="lazy" className="h-auto w-full rounded-[18px]" />)}
                </div>
                <figcaption className="px-2 pt-2 text-[12px] ink-2">{s.imageNote ?? 'Concept illustration.'}</figcaption>
              </figure>
            )}
          </li>
        ))}
      </ol>

      <section id="rewards" className="scroll-mt-28 pb-5 pt-10">
        <h2 className="text-2xl font-semibold tracking-tight">Backer rewards</h2>
        <p className="mt-2 max-w-2xl text-[14px] leading-relaxed ink-2">Planned for the campaign and not available yet. The final terms will be published with the campaign.</p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {REWARDS.map((r) => (
            <div key={r.euros} data-testid={`reward-${r.euros}`} className="glass rounded-[24px] p-5">
              <p className="text-[26px] font-semibold tracking-tight tabular-nums">€{r.euros}</p>
              <p className="mt-2 text-[14px] font-medium">{r.access}</p>
              <p className="mt-1 text-[13px] ink-2">{r.exportsPerMonth} exports per month</p>
              {r.alternative !== null && <p className="mt-2 text-[13px] ink-2">or {r.alternative}% off instead</p>}
            </div>
          ))}
        </div>
      </section>
      <PrintService />
    </div>
  );
}
