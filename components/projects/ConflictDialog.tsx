'use client';
/** The open project was changed or deleted somewhere else: the user decides, nothing is overwritten on its own. */
import { useEffect, useState } from 'react';
import { CloudAlert } from 'lucide-react';
import { Button } from '@/components/glass-ui';
import { Modal } from '@/components/glass-ui/Modal';
import { resolveConflict, useSync } from '@/store/sync';
import { useEditor } from '@/store/editor';

export function ConflictDialog() {
  const conflict = useSync((s) => s.conflict);
  const name = useEditor((s) => s.design.name);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const kind = conflict?.kind ?? null;
  useEffect(() => { setOpen(kind !== null); setError(null); }, [kind]);
  if (!conflict) return null;
  const choose = async (c: 'copy' | 'theirs' | 'mine') => {
    setBusy(true); setError(null);
    try { await resolveConflict(c); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  if (!open) {
    return (
      <button onClick={() => setOpen(true)} data-testid="conflict-banner" className="glass-strong absolute left-1/2 top-[76px] z-30 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-[12.5px] font-medium">
        <CloudAlert size={14} aria-hidden />Synchronization required. Choose a version
      </button>
    );
  }
  const deleted = conflict.kind === 'deleted';
  return (
    <Modal labelledBy="conflict-title" onClose={() => setOpen(false)}>
      <div className="space-y-4 p-6" data-testid="conflict-dialog">
        <h2 id="conflict-title" className="text-[18px] font-semibold tracking-tight">{deleted ? 'This design was deleted on another device' : 'This design was changed on another device'}</h2>
        <p className="text-[13.5px] leading-relaxed ink-2">
          {deleted ? `“${name}” is no longer in your account. You can keep the version that is open here.`
            : `Your account has a newer version of “${name}”${conflict.updatedAt ? `, saved ${new Date(conflict.updatedAt).toLocaleString()}` : ''}. Your changes here are not in it. They are kept in this browser until you choose.`}
        </p>
        <div className="space-y-2">
          <Button variant="primary" className="w-full" disabled={busy} onClick={() => choose('copy')}>{deleted ? 'Save it as a new design' : 'Keep both: save mine as a new design'}</Button>
          <Button className="w-full" disabled={busy} onClick={() => choose('theirs')}>{deleted ? 'Discard it' : 'Open the newer version, discard my changes'}</Button>
          {!deleted && <Button className="w-full" disabled={busy} onClick={() => choose('mine')}>Replace it with my version</Button>}
        </div>
        {error && <p role="alert" className="text-[12.5px] text-[var(--color-bad)]">{error}</p>}
      </div>
    </Modal>
  );
}
