/**
 * "My phones": custom phone profiles kept independently of designs. Signed in: in the account (supabase/migrations/007),
 * private to the owner and the same on every device. Guests, or a site without that table: in this browser.
 * Account phones are never written to the browser, so nothing of them stays behind after signing out.
 */
import { getPhones, writeCustom } from '@/data/registry';
import { builtinPhones } from '@/data/phones';
import { phoneProfileSchema, type PhoneProfile } from '@/types/profiles';
import { missing } from './auth';
import { getSupabase } from './supabase';

export type Place = 'account' | 'browser';
export interface MyPhone { place: Place; phone: PhoneProfile; updatedAt: string | null }
export interface MyPhones { phones: MyPhone[]; /** where a new phone is saved */ target: Place; /** the account could not be reached */ error: string | null }

const own = () => getPhones().filter((p) => p.custom && !builtinPhones.some((b) => b.id === p.id));
export const browserPhones = own;
const writeOwn = (list: PhoneProfile[]) => { const r = writeCustom('phones', list); if (!r.ok) throw new Error('This browser could not store the phone.'); };
const clean = (p: PhoneProfile): PhoneProfile => ({ ...p, verification: 'demonstration', custom: true });
const FAILED = 'Your phones could not be loaded from your account. Please try again.';

/** table missing (42P01 / PGRST205) or closed by the rollback (42501): the site keeps phones in the browser */
const unavailable = (e: { code?: string }) => missing(e as never) || e.code === '42501';

export async function listMyPhones(userId: string | null): Promise<MyPhones> {
  const local: MyPhone[] = own().map((phone) => ({ place: 'browser', phone, updatedAt: null }));
  const sb = userId ? getSupabase() : null;
  if (!sb) return { phones: local, target: 'browser', error: null };
  try {
    const { data, error } = await sb.from('custom_phones').select('profile,updated_at').order('updated_at', { ascending: false }).limit(100);
    if (error) return unavailable(error) ? { phones: local, target: 'browser', error: null } : { phones: local, target: 'account', error: FAILED };
    const account = (data as { profile: unknown; updated_at: string }[]).flatMap((r): MyPhone[] => {
      const p = phoneProfileSchema.safeParse(r.profile);
      return p.success ? [{ place: 'account', phone: p.data, updatedAt: r.updated_at }] : [];
    });
    // a phone that is in both places is shown once, from the account
    return { phones: [...account, ...local.filter((l) => !account.some((a) => a.phone.id === l.phone.id))], target: 'account', error: null };
  } catch { return { phones: local, target: 'account', error: FAILED }; }
}

/** Saves a new phone, or replaces the one with the same id. Never falls back silently: the caller names the place. */
export async function saveMyPhone(phone: PhoneProfile, place: Place, userId: string | null): Promise<void> {
  const p = clean(phone);
  if (place === 'browser') { writeOwn([...own().filter((x) => x.id !== p.id), p]); return; }
  const sb = getSupabase();
  if (!sb || !userId) throw new Error('Sign in to save phones in your account.');
  const { error } = await sb.from('custom_phones').upsert({ user_id: userId, phone_key: p.id, name: `${p.brand} ${p.model}`.trim().slice(0, 120) || 'Phone', profile: p }, { onConflict: 'user_id,phone_key' });
  if (error) throw new Error(error.hint === 'phone-limit' ? 'You can keep up to 100 phones. Delete one first.' : 'The phone could not be saved to your account. Please try again.');
}

export async function deleteMyPhone(id: string, place: Place): Promise<void> {
  if (place === 'browser') { writeOwn(own().filter((p) => p.id !== id)); return; }
  const { error } = (await getSupabase()?.from('custom_phones').delete().eq('phone_key', id)) ?? { error: true };
  if (error) throw new Error('The phone could not be deleted. Please try again.');
}

/** A guest's phone moves into the account: stored there first, then removed from this browser. */
export async function moveToAccount(phone: PhoneProfile, userId: string): Promise<void> {
  await saveMyPhone(phone, 'account', userId);
  await deleteMyPhone(phone.id, 'browser');
}
