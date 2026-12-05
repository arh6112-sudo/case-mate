// POST { returnPath? } → { url } of the Stripe customer portal (change plan, cancel, invoices, payment method).
import { customerFor, env, json, preflight, requestUser, safePath, stripe } from '../_shared/common.ts';

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const user = await requestUser(req);
    if (!user) return json({ error: 'Please sign in first.' }, 401);
    const body = await req.json().catch(() => ({}));
    const portal = await stripe().billingPortal.sessions.create({
      customer: await customerFor(user),
      return_url: `${env('SITE_URL').replace(/\/$/, '')}${safePath(body.returnPath ?? '/account')}`,
    });
    return json({ url: portal.url });
  } catch (e) {
    console.error(e);
    return json({ error: 'The billing portal could not be opened.' }, 500);
  }
});
