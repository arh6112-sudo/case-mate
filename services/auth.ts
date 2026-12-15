/**
 * Accounts through Supabase Auth: email and password, email confirmation, password reset, sign-in links. Passwords only
 * ever go to Supabase Auth; nothing here stores them. Setup: docs/ACCOUNTS.md.
 */
import type { AuthError, User } from '@supabase/supabase-js';
import { getSupabase } from './supabase';

export interface AccountUser { id: string; email: string | null; /** address waiting for confirmation after a change */ newEmail: string | null; createdAt: string }
export const toAccountUser = (u: User): AccountUser => ({ id: u.id, email: u.email ?? null, newEmail: u.new_email ?? null, createdAt: u.created_at });

export const MIN_PASSWORD = 8;

export class AccountError extends Error { constructor(message: string, public code: string) { super(message); this.name = 'AccountError'; } }

const TEXT: Record<string, string> = {
  invalid_credentials: 'The email address or the password is not correct.',
  email_not_confirmed: 'Please confirm your email address first. The link is in the email we sent you.',
  weak_password: `Please choose a stronger password with at least ${MIN_PASSWORD} characters.`,
  same_password: 'The new password must be different from the old one.',
  email_exists: 'This address cannot be used. Please try a different one.',
  email_address_invalid: 'Please enter a valid email address.',
  over_email_send_rate_limit: 'Too many emails were requested. Please wait a few minutes and try again.',
  over_request_rate_limit: 'Too many attempts. Please wait a few minutes and try again.',
  signup_disabled: 'New accounts are closed at the moment.',
  session_not_found: 'Your session has ended. Please sign in again.',
  reauthenticate: 'Please enter your password again to confirm it is you.',
  'active-subscription': 'A subscription is still active. Cancel it first, then delete the account.',
  offline: 'No connection. Please check your internet connection and try again.',
};
const known = (code: string, fallback?: string) => new AccountError(TEXT[code] ?? fallback ?? 'This did not work. Please try again.', code);

function fail(e: AuthError | { message: string; code?: string; status?: number; name?: string }): never {
  if (e.name === 'AuthRetryableFetchError' || /fetch|network/i.test(e.message)) throw known('offline');
  throw known(e.code ?? 'failed');
}

function sb() {
  const c = getSupabase();
  if (!c) throw known('failed', 'Accounts are not set up on this site yet.');
  return c;
}

/** All email links come back to the account page. This address must be on the redirect list in Supabase. */
const redirect = () => `${location.origin}/account`;

/**
 * 'confirm': an email with a confirmation link was sent. The answer is the same when the address already has an account
 * (Supabase does not reveal that, and neither does the page).
 */
export async function signUp(email: string, password: string): Promise<'signed-in' | 'confirm'> {
  const { data, error } = await sb().auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: redirect() } });
  if (error) { if (error.code === 'user_already_exists') return 'confirm'; fail(error); }
  return data.session ? 'signed-in' : 'confirm';
}

export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await sb().auth.signInWithPassword({ email: email.trim(), password });
  if (error) fail(error);
}

export async function sendSignInLink(email: string): Promise<void> {
  const { error } = await sb().auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirect() } });
  if (error) fail(error);
}

export async function resendConfirmation(email: string): Promise<void> {
  const { error } = await sb().auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: redirect() } });
  if (error) fail(error);
}

/** Never says whether the address has an account. */
export async function requestPasswordReset(email: string): Promise<void> {
  const { error } = await sb().auth.resetPasswordForEmail(email.trim(), { redirectTo: redirect() });
  if (error) fail(error);
}

/** Sets a new password and signs the account out everywhere else. `current` is checked first, except after a reset link. */
export async function changePassword(next: string, current: string | null, email: string | null): Promise<void> {
  if (next.length < MIN_PASSWORD) throw known('weak_password');
  if (current !== null) {
    if (!email) throw known('failed');
    await signIn(email, current);
  }
  const { error } = await sb().auth.updateUser({ password: next });
  if (error) fail(error);
  await sb().auth.signOut({ scope: 'others' }).catch(() => { /* the password is changed either way */ });
}

/** Supabase sends confirmation emails; the address changes once they are confirmed. */
export async function changeEmail(email: string): Promise<void> {
  const { error } = await sb().auth.updateUser({ email: email.trim() }, { emailRedirectTo: redirect() });
  if (error) fail(error);
}

/** This device only; a lost connection still signs out here. */
export async function endSession(): Promise<void> {
  await sb().auth.signOut({ scope: 'local' });
}

// ---------------------------------------------------------------- profile
export async function fetchDisplayName(userId: string): Promise<string | null> {
  const { data, error } = await sb().from('profiles').select('display_name').eq('user_id', userId).maybeSingle();
  if (error) throw new AccountError(missing(error) ? 'Profiles are not set up on this site yet.' : 'Your profile could not be loaded.', missing(error) ? 'unavailable' : 'failed');
  return (data?.display_name as string | null | undefined) ?? null;
}

export async function saveDisplayName(userId: string, name: string): Promise<string | null> {
  const display_name = name.trim().slice(0, 80) || null;
  const { error } = await sb().from('profiles').upsert({ user_id: userId, display_name });
  if (error) throw new AccountError(missing(error) ? 'Profiles are not set up on this site yet.' : 'Your profile could not be saved. Please try again.', missing(error) ? 'unavailable' : 'failed');
  return display_name;
}

/** The table or function is not there: migration 006 has not been applied. */
export const missing = (e: { code?: string }) => ['42P01', 'PGRST205', 'PGRST202', '42703', 'PGRST204', '42883'].includes(e.code ?? '');

// ---------------------------------------------------------------- deleting the account
const BUCKET = 'project-assets';

/** Removes the stored pictures, then the account with all projects. `password` proves that the owner is at the keyboard. */
export async function deleteAccount(user: AccountUser, password: string, onDeleted: () => void): Promise<void> {
  if (!user.email) throw known('failed');
  await signIn(user.email, password);
  const c = sb();
  for (let round = 0; round < 60; round++) {
    const { data: folders, error } = await c.storage.from(BUCKET).list(user.id, { limit: 100 });
    if (error || !folders?.length) break;
    const paths: string[] = [];
    for (const f of folders) {
      const { data: files } = await c.storage.from(BUCKET).list(`${user.id}/${f.name}`, { limit: 100 });
      paths.push(...(files ?? []).map((x) => `${user.id}/${f.name}/${x.name}`));
    }
    if (!paths.length || (await c.storage.from(BUCKET).remove(paths)).error) break;
  }
  const { error } = await c.rpc('delete_own_account');
  if (error) {
    if (missing(error)) throw known('failed', 'Deleting accounts is not set up on this site yet.');
    throw known(error.hint && TEXT[error.hint] ? error.hint : 'failed', 'The account could not be deleted. Nothing was changed. Please try again.');
  }
  onDeleted();
  await c.auth.signOut({ scope: 'local' }).catch(() => { /* the session is gone with the account */ });
}
