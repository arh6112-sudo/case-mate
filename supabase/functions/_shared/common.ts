// Shared helpers for the CaseStudio billing Edge Functions (Deno runtime).
import Stripe from 'npm:stripe@17.7.0';
import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2.49.4';

export const env = (k: string): string => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`Missing secret ${k}`);
  return v;
};

export const stripe = () => new Stripe(env('STRIPE_SECRET_KEY'), { httpClient: Stripe.createFetchHttpClient() });

/** service-role client: bypasses RLS, used only on the server */
export const admin = (): SupabaseClient => createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

/** CORS for calls from the site (SITE_URL); preflight handled by `preflight` */
export const cors = (): Record<string, string> => ({
  'Access-Control-Allow-Origin': Deno.env.get('SITE_URL') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
});
export const preflight = (req: Request) => (req.method === 'OPTIONS' ? new Response('ok', { headers: cors() }) : null);
export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors(), 'Content-Type': 'application/json' } });

/** The signed-in user from the request's Authorization header, or null. */
export async function requestUser(req: Request): Promise<User | null> {
  const auth = req.headers.get('Authorization');
  if (!auth) return null;
  const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data } = await sb.auth.getUser();
  return data.user ?? null;
}

/** Stripe customer for this user (created and stored on first use). */
export async function customerFor(user: User): Promise<string> {
  const db = admin();
  const { data } = await db.from('billing_customers').select('stripe_customer_id').eq('user_id', user.id).maybeSingle();
  if (data?.stripe_customer_id) return data.stripe_customer_id;
  const c = await stripe().customers.create({ email: user.email ?? undefined, metadata: { user_id: user.id } });
  const { error } = await db.from('billing_customers').insert({ user_id: user.id, stripe_customer_id: c.id });
  if (error) {
    // a concurrent request created one first: use that one
    const again = await db.from('billing_customers').select('stripe_customer_id').eq('user_id', user.id).maybeSingle();
    if (again.data?.stripe_customer_id) return again.data.stripe_customer_id;
    throw error;
  }
  return c.id;
}

/** Only same-site relative paths are accepted as return targets (no open redirects). */
export function safePath(p: unknown): string {
  return typeof p === 'string' && /^\/[A-Za-z0-9/_-]*$/.test(p) ? p : '/studio';
}
