'use client';
/** Studio: where the open design is saved, and everything that can be done with it as a project. */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, ChevronDown, CircleUserRound, Cloud, CloudOff, Copy, FilePlus2, FolderOpen, HardDrive, Loader2, PencilLine, Save, SaveAll, Trash2, TriangleAlert } from 'lucide-react';
import { cx } from '@/components/glass-ui';
import { ask } from '@/components/glass-ui/ask';
import { deleteOpen, newDesign, rename, saveAs, useSync, type SyncStatus } from '@/store/sync';
import { useAuth } from '@/store/auth';
import { confirmReplace } from './confirmReplace';
import { useEditor } from '@/store/editor';

const TEXT: Record<SyncStatus, string> = {
  idle: 'Not saved yet', saving: 'Saving...', saved: 'All changes saved.', offline: 'Offline — changes saved locally.',
  signin: 'Synchronization required.', conflict: 'Synchronization required.', error: 'Save failed — retry.', readonly: 'View only',
};

export function SaveStatus({ onRetry }: { onRetry: () => void }) {
  const { status, place, message } = useSync();
  const Icon = status === 'saving' ? Loader2 : status === 'saved' ? Check : status === 'offline' ? CloudOff : status === 'error' || status === 'conflict' || status === 'signin' ? TriangleAlert : place === 'account' ? Cloud : HardDrive;
  const where = place === 'account' ? 'This design is saved in your account.' : 'This design is saved in this browser.';
  const body = <><Icon size={13} aria-hidden className={status === 'saving' ? 'animate-spin' : undefined} /><span className="max-lg:sr-only">{TEXT[status]}</span></>;
  const warn = status === 'error' || status === 'conflict' || status === 'signin';
  const look = cx('flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-1 text-[11.5px]', warn ? 'text-[var(--color-bad)]' : 'ink-3');
  return (
    <span role="status" aria-live="polite" data-testid="save-status" data-status={status} data-place={place} className="shrink-0">
      {status === 'error' || status === 'offline' ? <button type="button" title={message ?? undefined} onClick={onRetry} className={cx(look, 'underline-offset-2 hover:underline')}>{body}</button>
        : status === 'signin' ? <Link href="/account" title="Your session has ended. Sign in to save to your account." className={cx(look, 'underline underline-offset-2')}>{body}</Link>
          : <span title={message ?? (status === 'idle' ? 'Your design is saved with the first change.' : where)} className={look}>{body}</span>}
    </span>
  );
}

export function ProjectMenu({ onSave, onToast }: { onSave: () => void; onToast: (text: string) => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const name = useEditor((s) => s.design.name);
  const projectId = useEditor((s) => s.projectId);
  const readOnly = useEditor((s) => !!s.releaseReview);
  const place = useSync((s) => s.place);
  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[role=menuitem]:not([disabled])')?.focus();
    const out = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', out);
    return () => window.removeEventListener('pointerdown', out);
  }, [open]);

  const copyAs = async (title: string, value: string) => {
    const n = await ask({ title, confirm: 'Save', input: { label: 'Name', value } });
    if (n === null) return;
    onToast(await saveAs(n) ? `“${n.trim()}” is saved as a separate design and open now.` : useSync.getState().message ?? 'The copy could not be saved yet. It is kept in this browser.');
  };
  const account = useAuth((s) => s.status);
  const items: { label: string; icon: typeof Save; run: () => void | Promise<void>; off?: boolean; danger?: boolean; hint?: string }[] = [
    { label: 'New design', icon: FilePlus2, run: async () => { if (!(await confirmReplace())) return; newDesign(); onToast('New design started.'); } },
    { label: 'Open…', icon: FolderOpen, run: () => router.push('/projects') },
    { label: 'Save', icon: Save, run: onSave, off: readOnly, hint: 'Ctrl+S' },
    { label: 'Save as…', icon: SaveAll, run: () => copyAs('Save as', name), off: readOnly },
    { label: 'Duplicate', icon: Copy, run: () => copyAs('Duplicate this design', `${name} copy`), off: readOnly },
    { label: 'Rename…', icon: PencilLine, off: readOnly, run: async () => { const n = await ask({ title: 'Rename', confirm: 'Rename', input: { label: 'Name', value: name } }); if (n !== null) rename(n); } },
    { label: 'Delete…', icon: Trash2, off: !projectId, danger: true, run: async () => {
      if (await ask({ title: `Delete “${name}”?`, body: `It is removed from ${place === 'account' ? 'your account, on all your devices' : 'this browser'}. This cannot be undone.`, confirm: 'Delete', danger: true }) === null) return;
      try { await deleteOpen(); onToast('The design was deleted.'); } catch (e) { onToast((e as Error).message); }
    } },
    ...(account === 'guest' || account === 'user' ? [{ label: account === 'user' ? 'My account' : 'Sign in or sign up', icon: CircleUserRound, run: () => router.push('/account') }] : []),
  ];
  return (
    <div ref={root} className="relative shrink-0" onKeyDown={(e) => {
      if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); root.current?.querySelector<HTMLElement>('button')?.focus(); }
      if (open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        const els = [...root.current!.querySelectorAll<HTMLElement>('[role=menuitem]:not([disabled])')];
        els[(els.indexOf(document.activeElement as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1) + els.length) % els.length]?.focus();
      }
    }}>
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label="Project menu" title="Project menu" data-testid="project-menu" onClick={() => setOpen(!open)}
        className="inline-flex h-8 w-7 items-center justify-center rounded-lg ink-2 hover:bg-[var(--field)]"><ChevronDown size={16} /></button>
      {open && (
        <div role="menu" aria-label="Project" className="glass-strong absolute left-0 top-10 z-50 w-52 rounded-[20px] !bg-[var(--bg-1)] p-1.5">
          {items.map(({ label, icon: Icon, run, off, danger, hint }) => (
            <button key={label} type="button" role="menuitem" disabled={off} onClick={() => { setOpen(false); void run(); }}
              className={cx('flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13.5px] hover:bg-[var(--field)] focus-visible:bg-[var(--field)] disabled:opacity-40', danger && 'text-[var(--color-bad)]')}>
              <Icon size={15} strokeWidth={1.7} aria-hidden /><span className="flex-1">{label}</span>{hint && <span className="text-[11px] ink-3">{hint}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

