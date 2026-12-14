'use client';
/**
 * Release UI: the Coming Soon window, locked groups, badges and the read-only notice for designs that use unreleased
 * features. All of it is driven by the registry (data/release) and the release state; nothing here decides availability.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Clock, Eye, LockKeyhole, X } from 'lucide-react';
import { FEATURES, feature, fundingFor, type FeatureDef } from '@/data/release/features';
import { formatUSD, STAGES, type StageId } from '@/data/release/stages';
import { upcoming } from '@/engine/release/eligibility';
import { localStore } from '@/services/projects';
import { useEditor } from '@/store/editor';
import { loadRelease, showComingSoon, useFeature, useRelease } from '@/store/release';
import { Badge, Button, IconButton, cx } from '@/components/glass-ui';

/** "Goal 2 · $7,000"; null when the plan does not schedule the feature. */
export function goalLabel(f: FeatureDef): string | null {
  const funding = fundingFor(f);
  if (f.stage === null) return null;
  return funding ? `Goal ${f.stage} · ${formatUSD(funding.amount)}` : 'Public preview';
}

export function ComingSoonBadge({ children = 'Coming soon' }: { children?: ReactNode }) {
  return <Badge tone="accent"><Clock size={11} aria-hidden />{children}</Badge>;
}

/** Shown until exports are released. */
export function PreviewBadge({ className }: { className?: string }) {
  const launched = useFeature('export.stl');
  if (launched) return null;
  return <span data-testid="preview-badge" title="Public preview: export and sharing open with the official launch" className={cx('shrink-0 whitespace-nowrap rounded-full bg-[var(--color-accent)]/15 px-2 py-0.5 text-[10.5px] font-semibold text-[var(--color-accent)]', className)}>Public preview</span>;
}

/** Modal shell: focus moves in, Tab stays in, Esc closes, focus returns. */
function Modal({ labelledBy, onClose, children }: { labelledBy: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); close.current(); }
      if (e.key !== 'Tab' || !ref.current) return;
      const els = [...ref.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled])')];
      if (!els.length) return;
      const i = els.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); els[els.length - 1].focus(); }
      else if (!e.shiftKey && i === els.length - 1) { e.preventDefault(); els[0].focus(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('keydown', onKey, true); before?.focus?.(); };
  }, []);
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/40 p-4" onClick={() => close.current()}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={labelledBy} onClick={(e) => e.stopPropagation()}
        className="glass-strong scroll-thin max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-[var(--radius-glass)] !bg-[var(--bg-1)] !outline-none">
        {children}
      </div>
    </div>
  );
}

function ComingSoonWindow({ id, onClose }: { id: string; onClose: () => void }) {
  const f = feature(id);
  const campaignUrl = useRelease((s) => s.state.campaignUrl);
  const goal = goalLabel(f);
  const stage = f.stage === null ? null : STAGES[f.stage];
  return (
    <Modal labelledBy="coming-soon-title" onClose={onClose}>
      {f.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={f.image} alt={`Concept illustration: ${f.name}`} className="w-full" />
      )}
      <div className="space-y-3 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1.5">
            <ComingSoonBadge>{goal ? 'Coming soon' : 'Not available'}</ComingSoonBadge>
            <h2 id="coming-soon-title" className="text-[19px] font-semibold tracking-tight">{f.name}</h2>
          </div>
          <IconButton label="Close" onClick={onClose}><X size={16} /></IconButton>
        </div>
        <p className="text-[13.5px] leading-relaxed ink-2">{f.description}</p>
        {stage && goal && <p className="text-[12.5px] ink-2"><b className="font-medium text-[var(--ink)]">{stage.title}</b> · {goal}</p>}
        {stage && stage.fundingTarget && <p className="text-[12.5px] leading-relaxed ink-2">Also in this goal: {stage.items.join(' · ')}</p>}
        {!goal && <p className="text-[12.5px] ink-2">This is not part of the current release.</p>}
        <div className="flex flex-wrap gap-2 pt-1">
          {goal && <Link href="/roadmap" onClick={onClose}><Button variant="primary" size="sm">See the roadmap</Button></Link>}
          {goal && campaignUrl && <a href={campaignUrl} target="_blank" rel="noopener noreferrer"><Button size="sm">Support the campaign</Button></a>}
          <Button size="sm" variant="ghost" onClick={onClose}>Keep designing</Button>
        </div>
      </div>
    </Modal>
  );
}

/** Mounted once in the root layout: loads the release state and shows the Coming Soon window. */
export function ReleaseHost() {
  const notice = useRelease((s) => s.notice);
  const showNotice = useRelease((s) => s.showNotice);
  const path = usePathname();
  useEffect(() => { void loadRelease(); }, []);
  useEffect(() => { showNotice(null); }, [path, showNotice]);
  return notice ? <ComingSoonWindow id={notice} onClose={() => showNotice(null)} /> : null;
}

/** One quiet row for controls that are not released yet. Renders only the locked, publicly announced features. */
export function LockedGroup({ ids, title }: { ids: string[]; title?: string }) {
  const state = useRelease((s) => s.state);
  const locked = upcoming(FEATURES, state).filter((f) => ids.includes(f.id));
  if (!locked.length) return null;
  return (
    <button type="button" data-testid="locked-group" onClick={() => showComingSoon(locked[0].id)}
      className="field flex w-full items-center gap-3 rounded-2xl p-3 text-left">
      <LockKeyhole size={15} className="shrink-0 ink-3" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-[12.5px] font-medium">{title && locked.length === ids.length ? title : locked.map((f) => f.name).join(', ')}</span>
        <span className="block text-[11px] ink-3">Coming soon · {goalLabel(locked[0])}</span>
      </span>
    </button>
  );
}

/** Studio panel: everything that is announced, grouped by goal. */
export function UpcomingPanel() {
  const state = useRelease((s) => s.state);
  const list = upcoming(FEATURES, state);
  const stages = [...new Set(list.map((f) => f.stage as StageId))].sort((a, b) => a - b);
  return (
    <div className="space-y-5" data-testid="upcoming-panel">
      <p className="text-[12.5px] leading-relaxed ink-2">These features arrive as the campaign reaches its goals and they are ready.</p>
      {stages.map((s) => (
        <section key={s} className="space-y-1.5">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] ink-3">{STAGES[s].fundingTarget ? `${formatUSD(STAGES[s].fundingTarget!)} · ` : ''}{STAGES[s].title}</h3>
          {list.filter((f) => f.stage === s).map((f) => (
            <button key={f.id} onClick={() => showComingSoon(f.id)} className="field flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[13px]">
              <span>{f.name}</span><LockKeyhole size={13} className="shrink-0 ink-3" aria-hidden />
            </button>
          ))}
        </section>
      ))}
      <Link href="/roadmap" className="inline-block text-[12.5px] font-medium text-[var(--color-accent)]">Open the roadmap</Link>
    </div>
  );
}

/** Body of a page whose feature is not available. */
export function LockedNotice({ id, children }: { id: string; children?: ReactNode }) {
  const f = feature(id);
  const goal = goalLabel(f);
  return (
    <div data-testid="locked-page" className="glass mx-auto flex max-w-xl flex-col items-center gap-4 rounded-[28px] p-10 text-center">
      <LockKeyhole size={26} className="ink-3" aria-hidden />
      <h2 className="text-[20px] font-semibold tracking-tight">{goal ? `${f.name}: coming soon` : 'Not available'}</h2>
      <p className="text-[14px] leading-relaxed ink-2">{children ?? (goal ? `${f.description} Planned for ${goal}.` : 'This page is not part of the current release.')}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Link href="/studio"><Button variant="primary">Open the studio</Button></Link>
        {goal && <Link href="/roadmap"><Button>See the roadmap</Button></Link>}
      </div>
    </div>
  );
}

/**
 * Shown when the open design uses unreleased features. Nothing is changed unless the user asks for a copy, and an
 * original that only exists as the autosaved draft is stored as a project before the copy replaces the draft.
 */
export function ReleaseReview() {
  const review = useEditor((s) => s.releaseReview);
  const continueWithCopy = useEditor((s) => s.continueWithCopy);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setOpen(!!review); setError(null); }, [review]);
  if (!review) return null;
  const copy = async () => {
    const { design, projectId } = useEditor.getState();
    try {
      // keep the original: as it is open now, unless exactly this version is already stored
      const stored = projectId ? await localStore.get(projectId).catch(() => null) : null;
      if (!stored || JSON.stringify(stored) !== JSON.stringify(design)) await localStore.save(design, null);
    } catch (e) {
      setError(`Your original design could not be stored (${(e as Error).message}), so nothing was changed.`);
      return;
    }
    continueWithCopy();
  };
  if (!open) {
    return (
      <button onClick={() => setOpen(true)} data-testid="readonly-banner" className="glass-strong absolute left-1/2 top-[76px] z-30 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-[12.5px] font-medium">
        <Eye size={14} aria-hidden />View only
      </button>
    );
  }
  return (
    <Modal labelledBy="review-title" onClose={() => setOpen(false)}>
      <div className="space-y-3 p-5" data-testid="release-review">
        <h2 id="review-title" className="text-[18px] font-semibold tracking-tight">This design uses features that aren’t released yet</h2>
        <ul className="list-disc space-y-0.5 pl-4 text-[13px] ink-2">{review.violations.map((v) => <li key={v.featureId}>It uses {v.detail}.</li>)}</ul>
        <p className="text-[13px] leading-relaxed ink-2">You can look at it, or keep working on a copy with these settings reset. The original stays in your projects, unchanged.</p>
        {error && <p role="alert" className="text-[12.5px] text-[var(--color-bad)]">{error}</p>}
        <div className="flex flex-wrap gap-2 pt-1">
          <Button variant="primary" size="sm" onClick={copy}>Edit a copy</Button>
          <Button size="sm" onClick={() => setOpen(false)}>View only</Button>
        </div>
      </div>
    </Modal>
  );
}
