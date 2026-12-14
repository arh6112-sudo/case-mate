# Launch readiness (14 December 2026)

Branch `integration/casevo-launch`: `release/casevo-preview` (7325dea) + `ws/multipart` (5f19e76), merged in 2e32cd8, plus the integration commits after it. How to deploy and go back: [DEPLOYMENT.md](DEPLOYMENT.md).

| Area | State |
| --- | --- |
| Public preview | **Ready.** Legal pages are drafts without business details. |
| Official launch ($5,000) | **Not ready.** 26 of 30 phones exportable; commercial setup, legal texts and test prints are missing. |
| Manufacturing | **Validated digitally only.** Nothing printed, no slicer check. |
| Commercial | **Built, tested with simulated services, switched off.** |

## Public preview readiness

Users can safely use the design-only platform.

- **Open:** 12 phones, 5 styles, PLA / PETG / TPU, 6 patterns as inlays, textures, colours, checks; 3D, 2D and split view; separate parts with exploded view and a colour and material per part; saved projects; light, dark and mobile.
- **Closed:** every download, sharing and purchases. Buttons, download code and the geometry worker each refuse. The Export page shows what the ZIP will contain with a locked button.
- **Cannot be unlocked** through browser storage, the address bar, imported projects or scripts (tested). Without a server answer the site stays in the preview.
- **2D dimensions:** none is editable in the preview, because every dimension the drawing can drive belongs to a later goal or an unscheduled feature. Each one says so (OWNER-DECISIONS B3).

## Official launch readiness

| $5,000 goal | State |
| --- | --- |
| 30+ phones | 32 selectable, **26 exportable**. The six Samsungs are measured from Samsung's 1:1 drawings and wait for the owner's approval after a test print (OWNER-DECISIONS E2) |
| Material choices | done. iPhone Air in PLA is refused: the lip would not hold the phone |
| Multicolour manufacturing | done: one ZIP per case with an STL per part, the complete 3MF, part information and an assembly guide. Needs the `multipart.export` approval |
| Textures | done |

## Manufacturing readiness

- 32 launch phones × 3 materials × one-piece / separate parts: every STL and 3MF in the package passes the independent mesh validator (`tests/package-launch-sweep.test.ts`). This sweep first found mesh errors in 18 of 96 combinations with separate parts; they are fixed, and a part that is not closed now stops the export without counting it.
- The camera openings of representative phones are checked in the browser and in the exported files.
- **Not done:** any print, any fit on a phone, opening the files in Bambu Studio, OrcaSlicer or PrusaSlicer. 13 phones hold only marginally in PLA (by calculation).

## Commercial readiness

| Part | Tested | Not tested |
| --- | --- | --- |
| Quotas, credits, package counting, retries, refunded reservations | database rules in a local Postgres (PGlite) | on a real Supabase project |
| Sign-in, plans, checkout, confirmation | in the browser with simulated Supabase and Stripe | real sign-in, real Stripe test-mode payment, real webhook |
| Administrator page | with a simulated server | on a real project |

Live payments are off. One package counts as one export (proposed, not approved).

## External blockers

- **Owner decisions:** limited / complete access, counting rules, quota reset, rewards (OWNER-DECISIONS B).
- **Accounts and credentials:** Supabase migrations 001 to 005 and Edge Functions, Stripe, e-mail sender, campaign link (C).
- **Legal:** business details, VAT, texts approved by a lawyer (D). The pages exist; that does not make the site compliant.
- **Physical:** test prints, six Samsung phones, part fit, slicer check (E).

## Tests run on the integrated code

| Suite | Result |
| --- | --- |
| Typecheck | clean |
| Unit tests (36 files) | 1298 passed, 0 failed, 3 skipped (optional fixture export) |
| Browser, public preview (production build) | 9 / 9 passed |
| Browser, launch stages and administrator page (simulated server) | 12 / 12 passed |
| Browser, payments (simulated Supabase and Stripe) | 3 / 3 passed |
| Browser, camera audit, features, separate parts (internal build) | 17 / 17 passed |
| Production build | succeeds (Next.js 15.5 static export) |

The two camera audit tests that failed before now pass. They were older than the camera engine and clicked shapes it had disabled; two real camera defects found on the way were fixed (docs/MULTIPART.md).

## Fixed on the way

- **React error #418** (hydration mismatch on a few percent of page loads, also on the previous live site). With an explicit `<head>` in the root layout, React 19.1 sometimes resumed hydrating `<body>` at `<meta charset>` inside `<head>`. The theme script now runs first in `<body>` and no `<head>` is rendered. 0 errors in 144 production page loads (light, dark, desktop, mobile, with and without a delayed script); before, 7 in 120. The browser tests no longer ignore this error.

## Known limits

- Files are built in the browser. Quotas and purchases are enforced on the server, but a technically skilled user can change the page's JavaScript on their own computer.
- Release changes reach open tabs on their next page load.
