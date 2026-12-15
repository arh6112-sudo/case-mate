# Release management

CASEVO opens features in the order of the crowdfunding plan ("casevo final final.pdf"). This folder documents how that works and what is open now.

| Document | Content |
| --- | --- |
| [AUDIT.md](AUDIT.md) | Repository audit: what existed, what changed, why |
| [FEATURE-INVENTORY.md](FEATURE-INVENTORY.md) | Every feature with goal, status, sources, routes, tests (generated) |
| [MATRIX.md](MATRIX.md) | Launch versus future features, and what was done with each |
| [PHONE-GEOMETRY.md](PHONE-GEOMETRY.md) | Phone catalog, verification level, the 30-phone goal |
| [LAUNCH-READINESS.md](LAUNCH-READINESS.md) | What is ready, what blocks the preview and the launch, test results |
| [OWNER-DECISIONS.md](OWNER-DECISIONS.md) | Questions only the owner can answer |
| [DEPLOYMENT.md](DEPLOYMENT.md) | How to deploy the preview and the launch, and how to go back |
| [../ACCOUNTS.md](../ACCOUNTS.md) | Accounts and cloud projects: how they work, Supabase and Cloudflare setup |
| [../EXPORTS.md](../EXPORTS.md) | Every download format, its checks and its status |
| [../PAYMENTS.md](../PAYMENTS.md) | Accounts, export quotas, Stripe and backer rewards |
| screenshots/before, screenshots/after | The site before (live site, 10 Dec 2026) and after these changes |

## How a feature becomes available

A feature is available only if all of these hold (`engine/release/eligibility.ts`, `availability()`):

1. It is implemented (`readiness` is not `not-implemented`).
2. It is not switched off (`disabledFeatures`).
3. Everything it depends on is available.
4. Its goal is at or below the **authorized stage**. Features the plan does not schedule (`stage: null`) are never public.
5. If it needs individual approval (all features of goal 2 and later, and subscriptions), an administrator approved it.

Reaching a funding goal is recorded separately (`fundingReached`). It changes the roadmap, never the app.

## Where the rules are enforced

| Layer | What it does |
| --- | --- |
| `data/release/features.ts` | The registry: one entry per feature, the only place that names its goal |
| `store/editor.ts` | Every design change passes `designViolations()`; a change that would use a locked feature is refused and the Coming Soon window opens. Locked parameters follow the style and material defaults. Locked workspaces, views and panels cannot be opened. |
| `services/download.ts`, `services/geometryClient.ts`, `workers/geometry.worker.ts` | Every file download, every export mesh and every export message checks the format, the design and the phone |
| `store/paywall.ts` + `authorize_export` (005) | The server reserves each export; files count only when they were produced |
| `supabase/migrations/004_release.sql` | The release state: readable by everyone, written only by listed administrators, through functions that need a reason and the current revision, with an append-only audit trail that is also the rollback source |
| UI (`components/release`) | Locked controls are hidden or shown as a single Coming Soon card; nothing locked appears clickable as if it worked |

Projects that use locked features (saved earlier, imported, from a template, or after a rollback) open **read-only**. The original is never changed: the user can look at it or continue with a compatible copy, and the original is stored as a project before the copy replaces the draft.

## Changing the release

1. Add yourself as an administrator once (Supabase SQL editor): `insert into public.release_admins (user_id) select id from auth.users where email = '…';`
2. Sign in on `/account`, open `/admin`.
3. Change the stage, approvals, switched-off features, phone groups or checkout, enter a reason, save. Visitors get the new state on their next page load.
4. To undo, open History, enter a reason and roll back to an earlier revision.

Without a server (or when it does not answer within 3 seconds, or answers with something invalid) the site shows the public preview.

## Build-time override (staging only)

`NEXT_PUBLIC_RELEASE_STAGE=0…10` builds a site fixed to that stage (without individual approvals); `internal` unlocks everything implemented (QA, unit tests). **Leave it unset in production.** The production build is checked for this in `e2e/preview.spec.ts`.

## Honest limits

- The studio runs in the browser. Someone who modifies the JavaScript can draw locked geometry **on their own screen**. What they cannot do without the server is get an export counted as authorized: STL and 3MF require `authorize_export`, which checks stage, phone and quota on the server. The browser cannot be trusted for anything beyond that.
- Before goal 1 there is no export at all, so nothing can leak from the preview except what a user rebuilds from the public source code.
- The release state is cached per page load; a rollback reaches open tabs at their next load (open designs then switch to read-only).
