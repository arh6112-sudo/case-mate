'use client';
/** One design in the library, as a card or a row. */
import { useEffect, useRef, useState } from 'react';
import { Cloud, Copy, HardDrive, Loader2, MoreHorizontal, PencilLine, Trash2 } from 'lucide-react';
import { cx } from '@/components/glass-ui';
import type { LibraryItem } from './library';

export interface CardActions { open: (i: LibraryItem) => void; rename: (i: LibraryItem) => void; duplicate: (i: LibraryItem) => void; remove: (i: LibraryItem) => void }

function Picture({ item, className }: { item: LibraryItem; className: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className={cx('grid place-items-center overflow-hidden bg-[var(--field)]', className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {item.thumbnail && !broken ? <img src={item.thumbnail} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-cover" />
        : <span aria-hidden className="h-3/5 rounded-[22%/12%] border-2 border-[var(--ink-3)] opacity-40" style={{ aspectRatio: '1 / 2' }} />}
    </span>
  );
}

function Menu({ item, on }: { item: LibraryItem; on: CardActions }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
    const out = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', out);
    return () => window.removeEventListener('pointerdown', out);
  }, [open]);
  const entries = [{ label: 'Rename', icon: PencilLine, run: on.rename }, { label: 'Duplicate', icon: Copy, run: on.duplicate }, { label: 'Delete', icon: Trash2, run: on.remove }];
  return (
    <div ref={root} className="relative" onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={`More for ${item.name}`} onClick={() => setOpen(!open)} className="inline-flex h-9 w-9 items-center justify-center rounded-full ink-2 hover:bg-[var(--field)]"><MoreHorizontal size={17} /></button>
      {open && (
        <div role="menu" className="glass-strong absolute bottom-10 right-0 z-30 w-40 rounded-[18px] !bg-[var(--bg-1)] p-1.5">
          {entries.map(({ label, icon: Icon, run }) => (
            <button key={label} role="menuitem" type="button" onClick={() => { setOpen(false); run(item); }} className={cx('flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[13px] hover:bg-[var(--field)]', label === 'Delete' && 'text-[var(--color-bad)]')}><Icon size={14} aria-hidden />{label}</button>
          ))}
        </div>
      )}
    </div>
  );
}

export function DesignCard({ item, view, busy, on }: { item: LibraryItem; view: 'grid' | 'list'; busy: boolean; on: CardActions }) {
  const Place = item.place === 'account' ? Cloud : HardDrive;
  const about = [item.phone, item.material].filter(Boolean).join(' · ');
  const when = <span className="flex items-center gap-1 text-[11.5px] ink-3"><Place size={11} aria-label={item.place === 'account' ? 'In your account' : 'In this browser'} /><time dateTime={item.updatedAt}>{new Date(item.updatedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time></span>;
  const spinner = busy && <Loader2 size={15} className="shrink-0 animate-spin" />;
  if (view === 'list') {
    return (
      <li data-testid="design-card" data-place={item.place} className="glass relative flex items-center gap-3 rounded-[20px] p-2.5 focus-within:z-20 has-[[role=menu]]:z-20">
        <button type="button" onClick={() => on.open(item)} disabled={busy} className="flex min-w-0 flex-1 items-center gap-4 text-left">
          <Picture item={item} className="h-14 w-[74px] shrink-0 rounded-xl" />
          <span className="min-w-0 flex-1"><span className="block truncate text-[14.5px] font-semibold">{item.name}</span><span className="block truncate text-[12.5px] ink-3">{about}</span></span>
          <span className="hidden sm:block">{when}</span>{spinner}
        </button>
        <Menu item={item} on={on} />
      </li>
    );
  }
  return (
    <li data-testid="design-card" data-place={item.place} className="glass relative rounded-[24px] focus-within:z-20 has-[[role=menu]]:z-20">
      <button type="button" onClick={() => on.open(item)} disabled={busy} className="block w-full overflow-hidden rounded-[24px] text-left">
        <Picture item={item} className="aspect-[4/3] w-full" />
        <span className="block p-4 pr-12">
          <span className="flex items-center gap-2 text-[14.5px] font-semibold"><span className="truncate">{item.name}</span>{spinner}</span>
          <span className="mb-2 mt-0.5 block truncate text-[12.5px] ink-3">{about}</span>{when}
        </span>
      </button>
      <div className="absolute bottom-3 right-2"><Menu item={item} on={on} /></div>
    </li>
  );
}
