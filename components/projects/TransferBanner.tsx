'use client';
/** After signing in: offer to copy designs from this browser into the account. Nothing is moved without asking. */
import { useCallback, useEffect, useState } from 'react';
import { CloudUpload, Loader2 } from 'lucide-react';
import { Button } from '@/components/glass-ui';
import { transferLocal } from '@/store/sync';
import { localItems } from './library';

export function TransferBanner({ onDone }: { onDone?: () => void }) {
  const [ids, setIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const refresh = useCallback(() => localItems(false).then((l) => setIds(l.map((i) => i.id))), []);
  useEffect(() => { void refresh(); }, [refresh]);
  const run = async () => {
    setBusy(true); setMsg(null); setDone(0);
    try {
      const r = await transferLocal(ids, setDone);
      setMsg(r.failed.length
        ? { ok: false, text: `${r.copied} copied. These could not be copied and stay in this browser: ${r.failed.join(', ')}.` }
        : { ok: true, text: `${r.copied} ${r.copied === 1 ? 'design is' : 'designs are'} now in your account. The originals are still in this browser.` });
    } catch (e) { setMsg({ ok: false, text: `${(e as Error).message} Your designs are still in this browser.` }); } finally { setBusy(false); await refresh(); onDone?.(); }
  };
  if (!ids.length && !msg) return null;
  const it = ids.length === 1 ? 'it' : 'them';
  return (
    <section data-testid="transfer-banner" className="glass mb-6 flex flex-wrap items-center gap-4 rounded-[24px] p-5">
      <CloudUpload size={20} aria-hidden className="text-[var(--color-accent)]" />
      <div className="min-w-[220px] flex-1">
        {ids.length > 0 && (
          <>
            <p className="text-[14.5px] font-semibold">{ids.length} {ids.length === 1 ? 'design is' : 'designs are'} only in this browser</p>
            <p className="mt-0.5 text-[13px] ink-2">Copy {it} to your account to open {it} on your other devices.</p>
          </>
        )}
        {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'text-[13px]' : 'text-[13px] text-[var(--color-bad)]'}>{msg.text}</p>}
      </div>
      {ids.length > 0 && <Button variant="primary" onClick={run} disabled={busy}>{busy ? <><Loader2 size={15} className="animate-spin" />{done} of {ids.length}</> : 'Copy to my account'}</Button>}
    </section>
  );
}
