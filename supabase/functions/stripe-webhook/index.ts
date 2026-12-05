// Stripe webhook → entitlements table. Deploy with --no-verify-jwt (Stripe does not send a Supabase JWT); every
// request is authenticated by its Stripe signature instead.
// Events: checkout.session.completed, checkout.session.async_payment_succeeded,
//         customer.subscription.created, customer.subscription.updated, customer.subscription.deleted
import Stripe from 'npm:stripe@17.7.0';
import { admin, env, stripe } from '../_shared/common.ts';

const cryptoProvider = Stripe.createSubtleCryptoProvider();

type Sub = Stripe.Subscription & { current_period_end?: number };
/** period end moved from the subscription to its items in newer Stripe API versions: read either */
const periodEnd = (sub: Sub) => {
  const t = sub.current_period_end ?? (sub.items?.data?.[0] as unknown as { current_period_end?: number } | undefined)?.current_period_end;
  return t ? new Date(t * 1000).toISOString() : null;
};

async function upsertSubscription(sub: Sub, fallbackUser?: string | null) {
  const userId = sub.metadata?.user_id || fallbackUser;
  if (!userId) throw new Error(`subscription ${sub.id} has no user_id`);
  const plan = sub.metadata?.plan === 'yearly' || sub.items?.data?.[0]?.price?.recurring?.interval === 'year' ? 'yearly' : 'monthly';
  const { error } = await admin().from('entitlements').upsert({
    user_id: userId, kind: 'subscription', plan, status: sub.status, current_period_end: periodEnd(sub),
    cancel_at_period_end: !!sub.cancel_at_period_end, stripe_subscription_id: sub.id, updated_at: new Date().toISOString(),
  }, { onConflict: 'stripe_subscription_id' });
  if (error) throw error;
}

async function grantDesign(session: Stripe.Checkout.Session) {
  const m = session.metadata ?? {};
  if (!m.user_id || !m.design_id || !m.phone_id) throw new Error(`session ${session.id} has incomplete metadata`);
  const { error } = await admin().from('entitlements').upsert({
    user_id: m.user_id, kind: 'design', design_id: m.design_id, phone_id: m.phone_id, design_name: m.design_name ?? null,
    status: 'active', stripe_session_id: session.id, updated_at: new Date().toISOString(),
  }, { onConflict: 'stripe_session_id' });
  if (error) throw error;
}

Deno.serve(async (req) => {
  const sig = req.headers.get('Stripe-Signature');
  if (!sig) return new Response('missing signature', { status: 400 });
  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = await stripe().webhooks.constructEventAsync(body, sig, env('STRIPE_WEBHOOK_SECRET'), undefined, cryptoProvider);
  } catch (e) {
    console.error('signature check failed', e);
    return new Response('bad signature', { status: 400 });
  }
  try {
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded': {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.mode === 'payment') {
          // card payments are 'paid' on completion; delayed methods (SEPA) arrive via async_payment_succeeded
          if (session.payment_status === 'paid') await grantDesign(session);
        } else if (session.mode === 'subscription' && session.subscription) {
          const sub = await stripe().subscriptions.retrieve(String(session.subscription));
          await upsertSubscription(sub as Sub, session.metadata?.user_id ?? session.client_reference_id);
        }
        break;
      }
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        await upsertSubscription(event.data.object as Sub);
        break;
      default:
        break;
    }
    return new Response(JSON.stringify({ received: true }), { headers: { 'Content-Type': 'application/json' } });
  } catch (e) {
    console.error(`handling ${event.type} failed`, e);
    // 500 → Stripe retries the event later
    return new Response('handler error', { status: 500 });
  }
});
