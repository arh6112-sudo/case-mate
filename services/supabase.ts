import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | null | undefined;

/** What an email link (confirmation, password reset, sign-in) brought back in the address bar. */
export interface LinkResult { recovery: boolean; error: string | null; /** an address change needs a link from each of the two inboxes; this was the first */ half: boolean }
const NO_LINK: LinkResult = { recovery: false, error: null, half: false };
let linkResult = NO_LINK;
/** Read once, before the client removes it from the URL. */
export const takeLinkResult = (): LinkResult => { const r = linkResult; linkResult = NO_LINK; return r; };

function readLink(): LinkResult {
  if (typeof location === 'undefined') return NO_LINK;
  const q = new URLSearchParams(location.hash.replace(/^#/, ''));
  const error = q.get('error_code') ?? q.get('error');
  const half = !error && q.has('message') && !q.has('access_token');
  if (error || half) history.replaceState(null, '', `${location.pathname}${location.search}`);
  return {
    recovery: q.get('type') === 'recovery' && q.has('access_token'),
    // the text in the URL is never shown: anyone can write a link
    error: error ? (error === 'otp_expired' ? 'This link has expired or was already used. Please request a new one.' : 'This link did not work. Please request a new one.') : null,
    half,
  };
}

/** Returns a Supabase client when NEXT_PUBLIC_SUPABASE_URL / _ANON_KEY are configured, otherwise null (local mode). */
export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (url && key) linkResult = readLink();
  client = url && key ? createClient(url, key, { global: { fetch: send } }) : null;
  return client;
}

/** The note about a finished download is sent to the end, also when the page is left right after it. */
const send: typeof fetch = (url, init) => fetch(url, init?.method === 'POST' && String(url).includes('/export_history') ? { ...init, keepalive: true } : init);

export const isCloudConfigured = () => getSupabase() !== null;
