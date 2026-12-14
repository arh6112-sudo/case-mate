# Launch readiness (14 December 2026)

Branch `release/casevo-preview`, uncommitted, **not deployed**. Pushing to `main` deploys to Cloudflare; review first.

## Public preview (stage 0): ready for review

| Check | Result |
| --- | --- |
| Studio: 12 phones, 5 styles, PLA/PETG/TPU, 6 patterns as inlays, 3 textures, colours, finishes, checks | works (e2e `preview.spec.ts`) |
| 3D rotate / zoom / views, undo / redo, autosave, saved projects, light / dark, mobile | works |
| Exports (STL, 3MF, OBJ, GLB, PNG, project, drawings, calibration, phone profile), sharing, checkout | none possible: buttons absent, routes locked, every download function and the worker refuse (unit + e2e) |
| Script, storage, URL and shortcut attempts to unlock features | refused (unit + e2e) |
| Old projects with locked features | open read-only, original unchanged, compatible copy on request (unit + e2e) |
| Preview indicator | shown in navigation, studio top bar, mobile studio |
| Server unreachable or invalid | stays in the preview (e2e) |

**Before going public:** the legal pages are drafts without business details (OWNER-DECISIONS 20); the home and pricing pages say "public preview" and "upcoming prices".

## Official launch (stage 1): not ready, by design

Blocked until all of these are done:

1. Owner decisions 1–3 and 14–17 (catalog, what one export is, quotas, limited access, rewards).
2. 30 exportable phones: 26 verified today (OWNER-DECISIONS 2).
3. Supabase migrations 004 + 005, Edge Functions, Stripe account and products, SMTP, `NEXT_PUBLIC_PAYWALL=on`, administrator account ([PAYMENTS.md](../PAYMENTS.md)).
4. `commercial_policy.confirmed = true`, `commerce.subscriptions` approved, checkout switched on, stage 1 set in `/admin`.
5. Legal texts, VAT, EU consent step for immediate digital delivery (not built).
6. No phone has been print-tested. A test print per material family before selling is recommended.

## Tests run

| Suite | Result |
| --- | --- |
| Typecheck | clean |
| Vitest, internal stage (all engine and feature tests) + release tests | 27 files, 905 tests passed (baseline: 23 files, 686) |
| `tests/release.test.ts` | every stage 0–10: earlier available, later locked, unimplemented never, funding alone opens nothing, approvals required, devices per group, compatible copies, kill switch; stage 0 and 1 in detail; store, download, worker and geometry-client gates |
| `tests/launch-catalog.test.ts`, `tests/launch-geometry.test.ts` | launch phones × materials × styles, patterns, textures: valid geometry, export blockers intact |
| `tests/sql.test.ts` (pglite) | release state: admin-only writes, revision check, append-only audit, rollback; commerce: quotas, credits, idempotency, expiry |
| e2e `preview.spec.ts` (production build, no override) | 7 / 7 passed |
| e2e `launch.spec.ts` + `paywall.spec.ts` (build with mocked server) | 13 / 13 passed: fail-closed, STL/3MF only, permit counted on success and returned on failure, unverified phones blocked, goals 2–3 with approvals, admin access, save with reason and revision, rollback |
| e2e `features.spec.ts` + `audit.spec.ts` (internal build) | 14 / 16 passed. The 2 failures (`representative phones`, `downloaded STL / 3MF`) fail the same way on the baseline: camera-shape conflicts on the test phones since the S25/S26 Ultra camera corrections. The drawing dark-mode test now waits for the theme instead of a fixed 500 ms (it took 400–490 ms). |

Commands: [README.md](README.md) and the headers of the spec files.

## Known issues

- React error #418 (hydration mismatch, a few percent of production page loads, also on the live site before CASEVO): **fixed**. Cause: the root layout rendered an explicit `<head>` (only for the theme script). React 19.1 hydrates `<head>` as a scoped singleton; when hydration paused for a late chunk, the body cursor could resume on `<meta charSet>` inside `<head>`, so `<body>`'s first element did not match. Found with an instrumented react-dom build (the failing fiber was `div.min-h-dvh`, the DOM node `<meta charset>`). The theme script now runs first in `<body>`, no `<head>` element is rendered. Production build, 144 loads (9 pages, light/dark, 1280 px/390 px, with and without a 400 ms delayed chunk): 0 hydration errors (before: 7/120 without delay, 3/60 with). The browser tests no longer filter #418.
- The two audit e2e tests above (pre-existing).
- Release changes reach open tabs on their next page load.
