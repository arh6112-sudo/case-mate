# Exports and payments: setup (Supabase + Stripe)

| Option | Price | Exports |
| --- | --- | --- |
| One export | €1.99 | 1 |
| Standard | €4.99 / month | 20 per month, limited feature access |
| Pro | €9.99 / month | 40 per month, complete access |
| Ultimate | €14.99 / month | unlimited (fair use), complete access |
| 10 more exports (Standard / Pro) | €14.99 | 10 |

Prices are in `data/commerce/plans.ts` (site) and `supabase/functions/_shared/prices.ts` (what is charged). A test checks that they agree.

## How an export is authorized

1. The release state must include the export (stage 1 or higher). Otherwise the site shows Coming Soon.
2. The user signs in.
3. The database function `authorize_export` reserves one export: from the monthly quota first, then from purchased exports. Repeating a request is never counted twice.
4. The file is built in the browser. Success completes the reservation; failure cancels it. An abandoned one expires after 15 minutes.

## The complete case package (ZIP)

Owner decision of 2026-12-14: exporting a case downloads one ZIP with an STL per physical part, the complete 3MF, the part information and an assembly guide.

- The feature id is `multipart.export`. It needs stage 1 and an administrator approval; switching off `multipart.view` closes it too. The browser, the geometry worker and `authorize_export` each check this.
- A single component is requested as `part`, a multipart 3MF as `package`. Once the package is open, the plain STL and 3MF buttons disappear: they would contain the main body only.
- `requestExportAccess('package', { parts })` makes one reservation for the whole package. If building the ZIP fails, the reservation is cancelled and nothing is counted. A retry or a double click reuses the same request.

The counting rules are settings in the database. The defaults are **proposed and not approved yet** (OWNER-DECISIONS.md, section B).

| Setting | Values | Default |
| --- | --- | --- |
| `package_unit` | `per-package`: the ZIP is one export, however many parts it has · `per-part` | `per-package` |
| `part_unit` | `charged`: a single replacement part is one export · `free-after-package` | `charged` |
| `export_unit` | `per-file`, `per-design`, `per-design-format`: whether repeat downloads count again | see `005_commerce.sql` |

If accounts are not set up (`NEXT_PUBLIC_PAYWALL` is not `on`), exports stay closed.

## What must be switched on

Selling needs all of these. Each one is off by default.

| Switch | Where |
| --- | --- |
| Stage 1 or higher | Admin page, release state |
| `commerce.subscriptions` approved | Admin page, release state |
| Checkout enabled | Admin page, release state |
| Commercial policy confirmed | SQL, below |
| `NEXT_PUBLIC_PAYWALL=on` | Cloudflare build variables |

Exporting needs the first, the fourth and the fifth.

**Commercial policy.** The plan leaves some rules open, so the owner has to decide them first:

```sql
update public.commercial_policy set
  export_unit = 'per-file',        -- or 'per-design': STL + 3MF of one design and phone count once per period
  quota_reset = 'billing-period',  -- or 'calendar-month'
  credit_expiry_days = null,       -- or a number of days
  unlimited_daily_cap = null,      -- abuse limit for Ultimate, exports per day
  confirmed = true
where id = 1;
```

Backer rewards also need `rewards_enabled = true`. Each row in `reward_entitlements` has to be approved by an administrator (`review_reward`).

## 1. Supabase

1. Create the project. You already have the URL and the anon key.
2. **SQL editor:** run the files in `supabase/migrations` in order, 001 to 005. Run only those that are new.
   - 004 holds the release state, 005 the quotas, purchased exports and rewards.
   - Users can read only their own rows and cannot write any of them.
3. **Authentication → Providers → Email:** enabled. With "Confirm email" on, new accounts must click the confirmation link before they can sign in.
4. **Authentication → URL configuration:**
   - Site URL: `https://case-mate.arh6112.workers.dev`, or your own domain.
   - Redirect URLs: add `https://case-mate.arh6112.workers.dev/**`. Sign-in links and email confirmations come back to the page the user was on.
5. **Emails:** set up custom SMTP (Authentication → Emails). Supabase's built-in mailer is limited to a few emails per hour, which is not enough for real users.

## 2. Stripe

1. Create a Stripe account and activate payments (business details, bank account). Use **test mode** first.
2. **Developers → API keys:** copy the secret key (`sk_test_…`, later `sk_live_…`).
3. **Settings → Billing → Customer portal:** activate it. Allow cancelling. Switching plans in the portal needs Stripe products at exactly the prices above; the webhook reads the plan from the billed amount.
4. **Tax:** prices are charged exactly as listed above, and Stripe doesn't add VAT on top. Whether VAT is included in those prices, and how it's reported, is for you or your accountant to decide. Stripe Tax can calculate it if you enable it and add `automatic_tax` to `supabase/functions/create-checkout`.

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

Leave `NEXT_PUBLIC_RELEASE_STAGE` unset in production. These are read when the site is built, so changing them needs a new deployment.

## 6. Test before going live (Stripe test mode)

1. On a staging project, switch everything above on.
2. Export an STL: sign in, buy one export with the card `4242 4242 4242 4242`, return to the studio and export.
3. Export again: the plans should appear.
4. Subscribe to Standard. Check the count on the Account page.
5. Cancel in the Stripe portal. Access stays until the end of the paid period.
6. In Stripe, resend the webhook event for the purchase. The export count must not change.

Automated: `tests/sql.test.ts` (database rules), `tests/billing.test.ts` (prices and flow), `e2e/paywall.spec.ts` (browser, with Stripe and Supabase simulated).

## Limits

- **Files are built in the browser.** Quotas and purchases cannot be faked, but a technically skilled user could change the page's JavaScript and skip the check. Closing that gap would need files to be generated on a server.
- **Earlier purchases stay valid:** single designs (for that design and phone), and the old monthly and yearly plans (unlimited).
- **Refunds are manual.** After refunding in Stripe, set the row in `export_credits` to `refunded`.
- **Limited feature access** has no effect yet: `COMPLETE_ACCESS_FEATURES` is empty until the owner decides what it leaves out.
- **Legal:** the pages under `/legal` are drafts. Selling to consumers in the EU also needs a checkout step with consent to immediate delivery. This is not implemented; have it checked by a lawyer.
