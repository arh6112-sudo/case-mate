# Accounts and cloud projects

People can design and download without an account. With one, their designs save online by themselves and open on every device. Accounts are free; nothing here charges or limits anything.

## How it works

| Part | Where |
| --- | --- |
| Sign up, sign in, email confirmation, password reset, email and password change, account deletion | `services/auth.ts` (Supabase Auth; the site never stores a password) |
| Who is signed in | `store/auth.ts` |
| Saving | `store/sync.ts`, one engine for guests and accounts |
| Projects in the account | `services/cloudProjects.ts`, tables `projects`, `profiles`, `export_history`, private bucket `project-assets` |
| Projects and draft in the browser | `services/projects.ts` |
| Pages | `/account`, `/projects` (My Designs), project menu in the studio |

**Saving.** A change is stored in the browser after 0.4 s and in the account after 1.5 s, at the latest after 10 s. The status in the studio reads "Saving...", "All changes saved.", "Offline — changes saved locally.", "Synchronization required." or "Save failed — retry.". "Saved" appears only after the server has confirmed.

**Two devices.** Every save names the revision it started from. If the account holds a newer one, nothing is overwritten: the user keeps both, opens the newer one, or replaces it.

**Designs from the browser.** After signing in, the site offers to copy them. The originals stay in the browser, and repeating the copy does not create duplicates.

**Signing out** closes the account's design and removes it from this browser. If the last changes could not be saved, the site asks first. If a session ends by itself, unsaved work is kept in the browser until the same person signs in again.

**Isolation.** The database decides, with row-level security: each account reaches only its own rows and files. Pictures are private and shown through links that expire after one hour.

**2D view, 3D view, parts and downloads** all read and change the same design (`store/editor.ts`), so an edit in the 2D view is saved, drawn, and exported like any other.

## Setting up Supabase (owner)

State on 2026-12-15: migration 006 is applied to the live project. Email delivery (step 5) is still open.

1. **Back up**: Dashboard → Database → Backups, or export the `projects` table.
2. **Migration**: SQL Editor → paste `supabase/migrations/006_accounts.sql` → Run. It needs 001, adds tables and columns, deletes nothing, and can be run again. The current website keeps working with it. 004 and 005 are not needed.
3. **Addresses**: Authentication → URL Configuration. Site URL: the website's address. Redirect URLs: `https://<website>/account`, and `http://localhost:3000/account` for development.
4. **Sign-in**: Authentication → Sign In / Providers → Email: on, "Confirm email" on, "Secure email change" on, minimum password length **8** (the website asks for 8; the server currently accepts 6).
5. **Email delivery**: see [Emails through Resend](#emails-through-resend). Supabase's own mailer sends only about two emails an hour for the whole site, so sign-ups fail without this.
6. **Email texts**: Authentication → Emails → Templates, paste the files from `supabase/templates/`: `confirm-signup` (Confirm signup), `magic-link` (Magic Link), `reset-password` (Reset Password), `change-email` (Change Email Address).
7. **Check** with two accounts: sign up, confirm, save a design, reset the password, and make sure neither account sees the other's designs.

**If 006 is not applied**, accounts still work: saving, My Designs, conflict detection and copying from the browser use the tables 001 and 003. Missing until then: profile name, list of downloads, account deletion and private picture files (the picture is stored in the project row).

**Undo**: redeploy the previous website. It works with the new tables. If the rules themselves have to go, run `supabase/rollback/006_accounts_rollback.sql`: it removes the triggers, checks, functions and file rules, and keeps every table, column, row and picture.

### What migration 006 changes

| Change | Who may do what |
| --- | --- |
| `profiles` (new): the name typed on the account page | each account reads and writes its own row |
| `export_history` (new): the last 200 downloads | each account adds, reads and deletes its own rows; nobody edits them |
| `projects`: new columns for revision, phone, material, version and picture, filled by a trigger | unchanged: only its own rows. The owner of a row and the revision cannot be set from outside |
| `project-assets` (new, private bucket): pictures of designs | only files in the own folder, for own designs |
| `delete_own_account()` (new function) | signed-in users, for themselves only; refused while files are left or a subscription is active |

Existing accounts and designs stay as they are. Old rows get their new columns from the saved design.

## Emails through Resend

You need a domain of your own. The current address (`…workers.dev`) belongs to Cloudflare, so emails cannot be sent from it.

1. **Domain.** [Resend → Domains](https://resend.com/domains) → Add Domain. A subdomain such as `mail.<your-domain>` keeps the reputation of the main domain separate. Choose the EU region. Leave click and open tracking **off**: tracking rewrites the links, and confirmation links must not be changed.
2. **DNS.** If the domain is at Cloudflare, "Sign in to Cloudflare" in Resend adds the records. Otherwise add them by hand. Copy the values from Resend; they differ for every domain.

   | Type | Name | Value | Purpose |
   | --- | --- | --- | --- |
   | MX | `send` (with a subdomain: `send.mail`) | `feedback-smtp.<region>.amazonses.com`, priority 10 | bounces |
   | TXT | `send` (`send.mail`) | the SPF value shown by Resend | SPF |
   | TXT | `resend._domainkey` (`resend._domainkey.mail`) | the long key shown by Resend | DKIM |
   | TXT | `_dmarc` | `v=DMARC1; p=none;` | DMARC, change to `p=quarantine` once emails arrive reliably |

   At Cloudflare, use "DNS only". Wait until Resend shows **Verified**.
3. **Key.** Resend → API Keys → Create, permission "Sending access", only for this domain. It is a password: paste it into Supabase only.
4. **Supabase** → Authentication → Emails → SMTP Settings → enable custom SMTP.

   | Field | Value |
   | --- | --- |
   | Sender email | `accounts@mail.<your-domain>` |
   | Sender name | `CASEVO` |
   | Host | `smtp.resend.com` |
   | Port | `465` |
   | Username | `resend` |
   | Password | the API key |

5. **Limit.** Supabase → Authentication → Rate Limits: with custom SMTP it starts at 30 emails an hour. Raise it to what you expect. Resend's free plan sends 100 a day and 3,000 a month.
6. **Check.** Register with an address outside your domain, confirm, and reset the password. If nothing arrives, look at Resend → Emails and Supabase → Logs → Auth.

Keep "Confirm email" switched on.

## My phones (migration 007)

Custom phones are saved in the account once `007_custom_phones.sql` is applied. Without it the website works and keeps phones in the browser. It creates one new table and changes nothing that exists; designs already carry their custom phone and do not need it.

1. Supabase → SQL Editor → paste `supabase/migrations/007_custom_phones.sql` → Run. It can be run again.
2. Check: Table Editor shows `custom_phones` with "RLS enabled" and four policies.
3. Try it: sign in, Studio → Phone → Create custom phone → Save to My phones. The message must say "in your account". Sign in on a second device and open the phone there. A second account must not see it.

A person who saved phones as a guest is offered to move them to the account after signing in. Account phones are never stored in the browser. Deleting the account deletes them. Limits: 100 phones per account, 100 KB per phone.

**Undo**: run `supabase/rollback/007_custom_phones_rollback.sql`. The website goes back to phones in the browser; the stored phones stay in the table, and 007 can be applied again.

Tests: `tests/custom-phones-sql.test.ts` (isolation, limits, deletion, rollback in a real Postgres) and "my phones" in `e2e/accounts.spec.ts`.

## Cloudflare

The website stays a static export; there is no server code. Build command `npm run build`, output `out/`, configuration `wrangler.jsonc`. A push to `main` deploys.

| Variable (build) | Value | |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL | public |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon / publishable key | public; row-level security protects the data |
| `NEXT_PUBLIC_PAYWALL` | leave empty | downloads are free |
| `NEXT_PUBLIC_RELEASE_STAGE` | leave empty | the release state decides |

Without the first two, the site runs without accounts and saves in the browser. The **service_role key, database password, SMTP password and Stripe keys are secret**: never in a `NEXT_PUBLIC_` variable, in Cloudflare build variables of this site, or in Git.

## Limits

500 projects per account, 6 MB per design, 512 KB per picture, the newest 200 downloads in the list.

## Tests

- `tests/accounts-sql.test.ts`: migration 006 in a real Postgres: isolation, revisions, limits, deletion, applying it to old data
- `tests/cloud-sync.test.ts`: saving, offline, conflicts, copying, sign-out, with 006 and without it
- `e2e/accounts.spec.ts`: the same in a browser, with sign-up and email links. `e2e/supabase-stub.mjs` stands in for Supabase: the database and its rules are real, mail delivery and the sign-in server are imitated

## Checked on 15 December 2026

**On the live Supabase project, in Chrome and Firefox, with three test accounts and outside mailboxes:**

- Registration, confirmation, resent confirmation (the earlier link stops working), password reset, used links, wrong password, unconfirmed sign-in, sign-out, staying signed in, two devices
- Password change: the old password is refused and other devices are signed out
- A guest design copied into the account, edited, and opened in the other browser with the same phone, sizes, text, uploaded picture, material, printer and colours
- Rename, duplicate, delete, download, profile name, list of downloads
- Isolation with migration 006: another account cannot read, list, rename, delete or attach to a design, nor reach its picture; visitors cannot read anything
- Deleting an account removes it with its designs

**On a local copy of Supabase** (real sign-in server, PostgREST and Postgres; only the file storage is imitated): migration 006 on a database with old data, applying it twice, and the rollback. Confirmation and reset links that were left until they expired, the new link after that, and registering an address twice.

**Not tested:** emails through Resend, and expired links on the live project (there only used and replaced links were opened).

## Still to decide or do (owner)

- Privacy policy: legal bases, storage periods, processors (Supabase, mail provider), and what happens to payment records when an account is deleted. The texts on the site are drafts.
- Whether downloads should need an account later (`exportAccess`, `docs/EXPORTS.md`).
- Accounts that are never confirmed or no longer used stay until somebody deletes them.
