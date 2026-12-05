# Export paywall: setup (Supabase + Stripe)

Every export except the project file (`.casestudio.json`) is paid. That covers STL, 3MF, OBJ, GLB, PNG render, calibration prints, and PDF / SVG / DXF / PNG drawings.

| Option | Price | What it unlocks |
| --- | --- | --- |
| This design | 1,50 € once | Every format, unlimited re-downloads, of one design (its `design.id`) **for one phone model**. If the user switches the design to another phone, they have to buy again. |
| Monthly | 10 € / month | Every design and every phone while the subscription is active |
| Yearly | 100 € / year | The same, billed yearly |

Flow:
1. The user clicks a format.
2. If they are not signed in, a sign-in wall opens: email + password, or a sign-in link.
3. If they have no access, the plans wall opens.
4. Choosing a plan opens Stripe Checkout.
5. Stripe redirects back to the same page. The site waits for the purchase to appear and then shows "Payment complete".
6. The user clicks the format again to download.

The code is in:
- `services/billing.ts`
- `store/paywall.ts`
- `components/billing/PaywallHost.tsx`
- `components/billing/BillingSection.tsx` (the account page section)

**The paywall stays OFF until `NEXT_PUBLIC_PAYWALL=on` is set at build time.** Without it, exports are free, exactly as before.

## 1. Supabase

1. Create the project. You already have the URL and the anon key.
2. **SQL editor:** run `supabase/migrations/001_projects.sql` (if you have not yet), then `002_billing.sql`, then `003_grants.sql` (table privileges: newer Supabase projects do not grant them automatically).
   - This creates `billing_customers` and `entitlements`.
   - Row-level security lets users read only their own rows.
   - No user can write them; only the webhook (service role) can.
3. **Authentication → Providers → Email:** enabled. With "Confirm email" on, new accounts must click the confirmation link before they can sign in.
4. **Authentication → URL configuration:**
   - Site URL: `https://case-mate.arh6112.workers.dev`, or your own domain.
   - Redirect URLs: add `https://case-mate.arh6112.workers.dev/**`. Sign-in links and email confirmations come back to the page the user was on.
5. **Emails:** set up custom SMTP (Authentication → Emails). Supabase's built-in mailer is limited to a few emails per hour, which is not enough for real users.

## 2. Stripe

1. Create a Stripe account and activate payments (business details, bank account). Use **test mode** first.
2. **Developers → API keys:** copy the secret key (`sk_test_…`, later `sk_live_…`).
3. **Settings → Billing → Customer portal:** activate it. Allow cancelling subscriptions and switching between the monthly and yearly plans.
4. **Tax:** prices are charged exactly as listed (1,50 € / 10 € / 100 €), and Stripe doesn't add VAT on top. Whether VAT is included in those prices, and how it's reported, is for you or your accountant to decide. Stripe Tax can calculate it if you enable it and add `automatic_tax` to `supabase/functions/create-checkout`.

## 3. Edge Functions

With the [Supabase CLI](https://supabase.com/docs/guides/cli) installed, run from the repository root:

```sh
supabase login
supabase link --project-ref <your-project-ref>

supabase secrets set STRIPE_SECRET_KEY=sk_test_... SITE_URL=https://case-mate.arh6112.workers.dev

supabase functions deploy create-checkout
supabase functions deploy billing-portal
supabase functions deploy stripe-webhook --no-verify-jwt   # Stripe signs its requests; it has no Supabase login
```

`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are provided to Edge Functions automatically.

## 4. Stripe webhook

1. Go to **Stripe → Developers → Webhooks → Add endpoint**.
2. Set the URL to `https://<your-project-ref>.supabase.co/functions/v1/stripe-webhook`.
3. Select these events:
   - `checkout.session.completed`
   - `checkout.session.async_payment_succeeded`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
4. Copy the signing secret (`whsec_…`), then run `supabase secrets set STRIPE_WEBHOOK_SECRET=whsec_...`.

## 5. Cloudflare build variables

Set these in Workers & Pages → your project → Settings → Variables (build), then redeploy:

```
NEXT_PUBLIC_SUPABASE_URL=https://<your-project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
NEXT_PUBLIC_PAYWALL=on
```

They are read when the site is built, so changing them needs a new deployment.

## 6. Test before going live (test mode)

1. Open the site and click **Export → STL**. The sign-in wall should appear. Create an account and confirm the email.
2. Choose **This design** and pay with the card `4242 4242 4242 4242` (any future date, any CVC).
   - You should come back to the studio and see "Payment complete".
   - Click STL again: it downloads.
   - In Supabase, `entitlements` now has a `design` row.
3. Switch the design to another phone and export. The plans wall should appear again.
4. Subscribe monthly with the test card. Any design now exports without a wall.
5. On the Account page, click **Manage subscription**, then cancel in the Stripe portal. Access stays until the end of the paid period, then exports are locked again.
6. When everything works, switch Stripe to live mode:
   - live secret key;
   - a new webhook endpoint with its own signing secret;
   - the same `supabase secrets set …`.

The automated browser test `e2e/paywall.spec.ts` checks this flow against simulated Supabase and Stripe responses (see its header for how to run it). It cannot check real payments or the webhook; steps 1–5 above do that.

## Limits

- **Files are built in the browser**, so the export check runs in the browser too.
  - Purchases and subscriptions can't be faked: only the Stripe webhook writes them.
  - A technically skilled user could still modify the page's JavaScript and skip the check.
  - Real enforcement would need the files to be generated on a server.
- **Single-design purchases follow the design's id.**
  - Designs saved before this change get a new id when first opened.
  - "Duplicate as new project" in version history creates a new id, so the copy needs its own purchase.
- **Legal:** before selling to consumers in the EU you need, among other things:
  - terms of sale and a privacy policy (link them in Stripe's Checkout settings);
  - an imprint (Impressum);
  - the consumer's consent to immediate delivery of digital content, which waives the 14-day withdrawal right.

  These are not implemented in the site. Check them with a lawyer or a service such as a legal-text generator.
