'use client';
/** "My phones" in the phone selector: open, rename, duplicate and delete, independently of saved designs (services/myPhones.ts). */
import { useCallback, useEffect, useState } from 'react';
import { Cloud, Copy, Monitor, Pencil, Trash2 } from 'lucide-react';
import { create } from 'zustand';
import { Button, cx } from '@/components/glass-ui';
import { ask } from '@/components/glass-ui/ask';
import { Note } from '@/components/panels/controls';
import { deleteMyPhone, listMyPhones, moveToAccount, saveMyPhone, type MyPhone, type MyPhones as List, type Place } from '@/services/myPhones';
import { useAuth } from '@/store/auth';
import { copyPhone, editPhone, openCustomPhone } from '@/store/customPhone';
import { useEditor } from '@/store/editor';
import type { PhoneProfile } from '@/types/profiles';

const EMPTY: List = { phones: [], target: 'browser', error: null };
/** held in memory only; emptied when another person signs in or out */
const useMyPhones = create<{ list: List; owner: string | null; loaded: boolean }>(() => ({ list: EMPTY, owner: null, loaded: false }));
let ticket = 0;
export async function refreshMyPhones(userId: string | null): Promise<void> {
  const t = ++ticket;
  if (useMyPhones.getState().owner !== userId) useMyPhones.setState({ list: EMPTY, owner: userId, loaded: false });
  const list = await listMyPhones(userId);
  if (t === ticket) useMyPhones.setState({ list, owner: userId, loaded: true });
}

/** Loads the list for whoever is signed in and reloads it when that changes or the window is used again. */
export function useMyPhoneList() {
  const status = useAuth((s) => s.status), userId = useAuth((s) => s.user?.id ?? null);
  useEffect(() => {
    if (status === 'loading') return;
    void refreshMyPhones(userId);
    const again = () => { if (userId && document.visibilityState === 'visible') void refreshMyPhones(userId); };
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, [status, userId]);
  const { list, loaded } = useMyPhones();
  return { ...list, loaded, userId };
}

export const placeText = (p: Place) => (p === 'account' ? 'in your account' : 'in this browser');

/** Saves the open phone and says where it went. */
export function SavePhoneButton({ phone, onResult }: { phone: PhoneProfile; onResult: (text: string) => void }) {
  const { target, userId, phones } = useMyPhoneList();
  const [busy, setBusy] = useState(false);
  const known = phones.find((x) => x.phone.id === phone.id);
  const save = async () => {
    setBusy(true);
    try {
      await saveMyPhone(phone, target, userId);
      // a copy a guest made earlier would otherwise stay behind as an older version
      if (target === 'account' && known?.place === 'browser') await deleteMyPhone(phone.id, 'browser');
      await refreshMyPhones(userId);
      onResult(`“${phone.model}” is saved under My phones ${placeText(target)}.`);
    } catch (e) { onResult((e as Error).message); } finally { setBusy(false); }
  };
  return <Button size="sm" data-testid="keep-phone" disabled={busy} onClick={save}>{known ? 'Update in My phones' : 'Save to My phones'}</Button>;
}

export function MyPhones({ current, onOpen }: { current: string; onOpen: () => void }) {
  const { phones, target, error, userId } = useMyPhoneList();
  const [notice, setNotice] = useState<string | null>(null);
  const run = useCallback(async (f: () => Promise<void>) => {
    try { await f(); setNotice(null); } catch (e) { setNotice((e as Error).message); }
    await refreshMyPhones(userId);
  }, [userId]);
  if (!phones.length && !error) return null;
  const rename = async (x: MyPhone) => {
    const model = (await ask({ title: 'Rename phone', confirm: 'Rename', input: { label: 'Name', value: x.phone.model, maxLength: 60 } }))?.trim();
    if (!model) return;
    await run(() => saveMyPhone({ ...x.phone, model }, x.place, userId));
    if (useEditor.getState().design.phoneId === x.phone.id) editPhone((p) => ({ ...p, model }));
  };
  const remove = async (x: MyPhone) => {
    if (await ask({ title: `Delete “${x.phone.model}”?`, body: 'Designs that use this phone keep it.', confirm: 'Delete', danger: true }) !== null) await run(() => deleteMyPhone(x.phone.id, x.place));
  };
  const local = phones.filter((x) => x.place === 'browser');
  const icon = 'rounded-lg p-1.5 ink-3 hover:text-[var(--ink)]';
  return (
    <div className="space-y-1.5" data-testid="my-phones">
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] ink-3">My phones</h3>
      {error && <Note tone="warn">{error}</Note>}
      {notice && <Note tone="warn">{notice}</Note>}
      {phones.map((x) => (
        <div key={`${x.place}:${x.phone.id}`} data-testid="my-phone" data-place={x.place} className={cx('field rounded-2xl px-3 py-2', x.phone.id === current && 'ring-1 ring-[var(--color-accent)]')}>
          <button type="button" className="block w-full min-w-0 text-left" onClick={() => { if (x.phone.id !== current) openCustomPhone(x.phone); onOpen(); }}>
            <span className="block truncate text-[13px] font-medium">{x.phone.brand} {x.phone.model}</span>
          </button>
          <div className="flex items-center justify-between gap-1">
            <span className="flex min-w-0 items-center gap-1 truncate text-[11.5px] tabular-nums ink-3" title={`Saved ${placeText(x.place)}`}>
              {x.place === 'account' ? <Cloud size={12} /> : <Monitor size={12} />}{x.phone.body.width} × {x.phone.body.height} × {x.phone.body.thickness} mm
            </span>
            <span className="flex shrink-0">
              <button type="button" aria-label={`Rename ${x.phone.model}`} title="Rename" className={icon} onClick={() => void rename(x)}><Pencil size={13} /></button>
              <button type="button" aria-label={`Duplicate ${x.phone.model}`} title="Duplicate" className={icon} onClick={() => void run(() => saveMyPhone(copyPhone(x.phone, `${x.phone.model} copy`.slice(0, 60)), x.place, userId))}><Copy size={13} /></button>
              <button type="button" aria-label={`Delete ${x.phone.model}`} title="Delete" className={icon} onClick={() => void remove(x)}><Trash2 size={13} /></button>
            </span>
          </div>
        </div>
      ))}
      {userId && target === 'account' && !error && local.length > 0 && (
        <Button size="sm" data-testid="move-phones" onClick={() => void run(async () => { for (const x of local) await moveToAccount(x.phone, userId); })}>
          <Cloud size={13} />Move {local.length === 1 ? 'the phone' : `${local.length} phones`} from this browser to my account
        </Button>
      )}
    </div>
  );
}
