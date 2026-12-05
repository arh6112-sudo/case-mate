// POST { plan: 'design' | 'monthly' | 'yearly', designId?, phoneId?, designName?, returnPath? } → { url }
// Creates a Stripe Checkout session for the signed-in user. Prices are defined here (EUR, incl. VAT as configured in
// Stripe). Access is granted only by the stripe-webhook function once Stripe confirms the payment.
import { customerFor, env, json, preflight, requestUser, safePath, stripe } from '../_shared/common.ts';

const PRICES = {
  design: { amount: 150, name: 'CaseStudio: single design export' },
  monthly: { amount: 1000, name: 'CaseStudio Pro (monthly)', interval: 'month' as const },
  yearly: { amount: 10000, name: 'CaseStudio Pro (yearly)', interval: 'year' as const },
};

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const user = await requestUser(req);
    if (!user) return json({ error: 'Please sign in first.' }, 401);
    const body = await req.json().catch(() => ({}));
    const plan = body.plan as keyof typeof PRICES;
    if (!(plan in PRICES)) return json({ error: 'Unknown plan.' }, 400);

    const site = env('SITE_URL').replace(/\/$/, '');
    const path = safePath(body.returnPath);
    const customer = await customerFor(user);
    const s = stripe();

    if (plan === 'design') {
      const designId = typeof body.designId === 'string' ? body.designId.slice(0, 80) : '';
      const phoneId = typeof body.phoneId === 'string' ? body.phoneId.slice(0, 80) : '';
      const designName = typeof body.designName === 'string' ? body.designName.slice(0, 120) : 'Case design';
      if (!designId || !phoneId) return json({ error: 'Missing design.' }, 400);
      const metadata = { user_id: user.id, kind: 'design', design_id: designId, phone_id: phoneId, design_name: designName };
      const session = await s.checkout.sessions.create({
        mode: 'payment',
        customer,
        client_reference_id: user.id,
        line_items: [{ quantity: 1, price_data: { currency: 'eur', unit_amount: PRICES.design.amount, product_data: { name: PRICES.design.name, description: `${designName} (${phoneId})` } } }],
        metadata,
        payment_intent_data: { metadata },
        success_url: `${site}${path}?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${site}${path}?checkout=cancel`,
      });
      return json({ url: session.url });
    }

    const p = PRICES[plan];
    const session = await s.checkout.sessions.create({
      mode: 'subscription',
      customer,
      client_reference_id: user.id,
      line_items: [{ quantity: 1, price_data: { currency: 'eur', unit_amount: p.amount, recurring: { interval: p.interval }, product_data: { name: p.name } } }],
      metadata: { user_id: user.id, kind: 'subscription', plan },
      subscription_data: { metadata: { user_id: user.id, plan } },
      success_url: `${site}${path}?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${site}${path}?checkout=cancel`,
    });
    return json({ url: session.url });
  } catch (e) {
    console.error(e);
    return json({ error: 'Checkout could not be started. Please try again.' }, 500);
  }
});

