// POST { product: 'standard' | 'pro' | 'ultimate' | 'single' | 'pack10', returnPath?, consent } → { url }
// consent: version of the immediate-delivery consent the buyer ticked (data/commerce/legal.ts); stored on the session.
// Creates a Stripe Checkout session for the signed-in user. Refused until the release state allows checkout.
// Access is granted only by the stripe-webhook function once Stripe confirms the payment.
import { admin, customerFor, env, json, preflight, requestUser, safePath, stripe } from '../_shared/common.ts';
import { checkoutAllowed, CREDITS, SUBSCRIPTIONS, type CreditId, type SubscriptionId } from '../_shared/prices.ts';

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const user = await requestUser(req);
    if (!user) return json({ error: 'Please sign in first.' }, 401);

    const db = admin();
    const [release, policy] = await Promise.all([
      db.from('release_state').select('config').eq('id', 1).maybeSingle(),
      db.from('commercial_policy').select('confirmed').eq('id', 1).maybeSingle(),
    ]);
    if (release.error || policy.error || !checkoutAllowed(release.data?.config ?? null, policy.data?.confirmed === true)) {
      return json({ error: 'Purchases open with the official launch.' }, 403);
    }

    const body = await req.json().catch(() => ({}));
    const product = String(body.product ?? '');
    const isSub = Object.hasOwn(SUBSCRIPTIONS, product), isCredit = Object.hasOwn(CREDITS, product);
    if (!isSub && !isCredit) return json({ error: 'Unknown product.' }, 400);
    const consent = typeof body.consent === 'string' && /^[a-z0-9.-]{1,40}$/.test(body.consent) ? body.consent : null;
    if (!consent) return json({ error: 'Please confirm the immediate delivery first.' }, 400);

    const { data: subs, error } = await db.from('entitlements').select('plan, status, current_period_end').eq('user_id', user.id).eq('kind', 'subscription').in('status', ['active', 'trialing', 'past_due']);
    if (error) throw error;
    const active = (subs ?? []).filter((s) => !s.current_period_end || Date.parse(s.current_period_end) > Date.now());
    if (isSub && active.length) return json({ error: 'You already have a subscription. Change it from your account.' }, 409);
    if (product === 'pack10' && !active.some((s) => s.plan === 'standard' || s.plan === 'pro')) return json({ error: 'The 10-export pack is for Standard and Pro subscribers.' }, 403);

    const site = env('SITE_URL').replace(/\/$/, '');
    const path = safePath(body.returnPath);
    const metadata = { user_id: user.id, kind: isSub ? 'subscription' : 'credits', product, consent_version: consent, consent_at: new Date().toISOString() };
    const common = {
      customer: await customerFor(user),
      client_reference_id: user.id,
      metadata,
      success_url: `${site}${path}?checkout=success`,
      cancel_url: `${site}${path}?checkout=cancel`,
    };
    const session = isSub
      ? await stripe().checkout.sessions.create({
        ...common, mode: 'subscription',
        line_items: [{ quantity: 1, price_data: { currency: 'eur', unit_amount: SUBSCRIPTIONS[product as SubscriptionId].amount, recurring: { interval: 'month' }, product_data: { name: SUBSCRIPTIONS[product as SubscriptionId].name } } }],
        subscription_data: { metadata: { user_id: user.id, plan: product } },
      })
      : await stripe().checkout.sessions.create({
        ...common, mode: 'payment',
        line_items: [{ quantity: 1, price_data: { currency: 'eur', unit_amount: CREDITS[product as CreditId].amount, product_data: { name: CREDITS[product as CreditId].name } } }],
        payment_intent_data: { metadata },
      });
    return json({ url: session.url });
  } catch (e) {
    console.error(e);
    return json({ error: 'Checkout could not be started. Please try again.' }, 500);
  }
});
