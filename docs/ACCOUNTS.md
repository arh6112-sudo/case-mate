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

Nothing here has been applied to the live project. Do it in this order, **before** the new website goes live.

1. **Back up**: Dashboard → Database → Backups, or export the `projects` table.
2. **Migration**: SQL Editor → paste `supabase/migrations/006_accounts.sql` → Run. It needs 001, adds tables and columns, deletes nothing, and can be run again. The current website keeps working with it. 004 and 005 are not needed.
3. **Addresses**: Authentication → URL Configuration. Site URL: the website's address. Redirect URLs: `https://<website>/account`, and `http://localhost:3000/account` for development.
4. **Sign-in**: Authentication → Sign In / Providers → Email: on, "Confirm email" on, "Secure email change" on, minimum password length **8** (the website asks for 8; the server currently accepts 6).
5. **Email delivery**: Authentication → Emails → SMTP Settings: connect a mail provider. Supabase's own mailer sends only about two emails an hour for the whole site, so sign-ups fail without this.
6. **Email texts**: Authentication → Emails → Templates, paste the files from `supabase/templates/`: `confirm-signup` (Confirm signup), `magic-link` (Magic Link), `reset-password` (Reset Password), `change-email` (Change Email Address).
7. **Check** with two accounts: sign up, confirm, save a design, reset the password, and make sure neither account sees the other's designs.

**If 006 is not applied**, accounts still work: saving, My Designs, conflict detection and copying from the browser use the tables 001 and 003. Missing until then: profile name, list of downloads, account deletion and private picture files (the picture is stored in the project row).

**Undo**: redeploy the previous website. It works with the new tables. Do not drop the new columns, they hold data.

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

## Still to decide or do (owner)

- Privacy policy: legal bases, storage periods, processors (Supabase, mail provider), and what happens to payment records when an account is deleted. The texts on the site are drafts.
- Whether downloads should need an account later (`exportAccess`, `docs/EXPORTS.md`).
- Accounts that are never confirmed or no longer used stay until somebody deletes them.
