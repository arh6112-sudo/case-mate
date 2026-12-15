import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | null | undefined;

/** What an email link (confirmation, password reset, sign-in) brought back in the address bar. */
export interface LinkResult { recovery: boolean; error: string | null }
let linkResult: LinkResult = { recovery: false, error: null };
/** Read once, before the client removes it from the URL. */
export const takeLinkResult = (): LinkResult => { const r = linkResult; linkResult = { recovery: false, error: null }; return r; };

function readLink(): LinkResult {
  if (typeof location === 'undefined') return { recovery: false, error: null };
  const q = new URLSearchParams(location.hash.replace(/^#/, ''));
  const error = q.get('error_code') ?? q.get('error');
  if (error) history.replaceState(null, '', `${location.pathname}${location.search}`);
  return {
    recovery: q.get('type') === 'recovery' && q.has('access_token'),
    // the text in the URL is never shown: anyone can write a link
    error: error ? (error === 'otp_expired' ? 'This link has expired or was already used. Please request a new one.' : 'This link did not work. Please request a new one.') : null,
  };
}

/** Returns a Supabase client when NEXT_PUBLIC_SUPABASE_URL / _ANON_KEY are configured, otherwise null (local mode). */
export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (url && key) linkResult = readLink();
  client = url && key ? createClient(url, key) : null;
  return client;
}

export const isCloudConfigured = () => getSupabase() !== null;
