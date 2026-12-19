# Launch readiness (15 December 2026)

Describes the version with accounts, free downloads and the 2D editor. Pushing to `main` deploys it. How to deploy and go back: [DEPLOYMENT.md](DEPLOYMENT.md).
Added to the live version: the 2D editor, free downloads, a new lip for PLA, ABS and ASA (on the two straight ends only; calculated, not printed), corrected camera height of the Galaxy S26 and S26+, and cleaner meshes. The commercial system is developed on `ws/commercial` and is not part of it.

| Area | State |
| --- | --- |
| Public preview | **Ready.** Legal pages are drafts without business details. |
| Official launch ($5,000) | **Not ready.** 26 of 30 phones exportable; commercial setup, legal texts and test prints are missing. |
| Manufacturing | **Validated digitally only.** Files open and slice in three slicers; nothing printed. |
| Commercial | **Built, tested with simulated services, switched off.** |

## Public preview readiness

Users can design a case and download it free of charge, without an account.

- **Open:** 12 phones, 5 styles, PLA / PETG / TPU, 6 patterns as inlays, textures, colours, checks; 3D, 2D and split view; separate parts with exploded view and a colour and material per part; saved projects; light, dark and mobile.
- **Downloads:** free in every implemented format ([EXPORTS.md](../EXPORTS.md)). Printing files stay blocked for phones with estimated dimensions and when a check fails.
- **Closed:** sharing and purchases. No page asks for a payment.
- **Cannot be unlocked** through browser storage, the address bar, imported projects or scripts (tested). Without a server answer the site stays in the preview.
- **2D editor:** fit clearance, camera and flash openings, button and port openings and removal relief can be edited in the drawing. The 3D model, the checks and the files follow. Wall, back and part sizes stay locked until goal 2 (OWNER-DECISIONS B3).

## Official launch readiness

| $5,000 goal | State |
| --- | --- |
| 30+ phones | 32 selectable, **all exportable**. The six Samsungs are measured from Samsung's 1:1 drawings and were released by the owner on 2026-12-19, before a test print (OWNER-DECISIONS E2) |
| Material choices | done. iPhone Air in PLA is refused: the lip would not hold the phone |
| Multicolour manufacturing | done: one ZIP per case with an STL per part, the complete 3MF, part information and an assembly guide. Needs the `multipart.export` approval |
| Textures | done |

## Manufacturing readiness

- 32 launch phones × 3 materials × one-piece / separate parts: every STL and 3MF in the package passes the independent mesh validator (`tests/package-launch-sweep.test.ts`). This sweep first found mesh errors in 18 of 96 combinations with separate parts; they are fixed, and a part that is not closed now stops the export without counting it.
- The camera openings of representative phones are checked in the browser and in the exported files.
- The files open and slice in PrusaSlicer, OrcaSlicer and Bambu Studio: [SLICERS.md](../SLICERS.md), [SLICER-RESULTS.md](../physical-testing/SLICER-RESULTS.md). Cura is not tested.
- **Not done:** any print, any fit on a phone. The hold in PLA is calculated only.

## Commercial readiness

| Part | Tested | Not tested |
| --- | --- | --- |
| Quotas, credits, package counting, retries, refunded reservations | database rules in a local Postgres (PGlite) | on a real Supabase project |
| Sign-in, projects | on the live Supabase project with real emails ([ACCOUNTS.md](../ACCOUNTS.md)) | emails through Resend |
| Plans, checkout, confirmation | in the browser with simulated Supabase and Stripe | real Stripe test-mode payment, real webhook |
| Administrator page | with a simulated server | on a real project |

Live payments are off. One package counts as one export (proposed, not approved).

## External blockers

- **Owner decisions:** limited / complete access, counting rules, quota reset, rewards (OWNER-DECISIONS B).
- **Accounts and credentials:** email delivery through Resend (docs/ACCOUNTS.md; migration 006 is applied), migrations 004 and 005 for paid features and Edge Functions, Stripe, e-mail sender, campaign link (C).
- **Legal:** business details, VAT, texts approved by a lawyer (D). The pages exist; that does not make the site compliant.
- **Physical:** test prints, six Samsung phones, part fit (E).

## Tests of the version on main (91f2732, 15 December 2026)

| Suite | Result |
| --- | --- |
| Typecheck, production build | clean |
| Unit tests (on c245bc8; after it only one style class, examples and documents changed) | 1621 passed, 0 failed, 4 skipped |
| Accounts, with a real local Supabase (imitated file storage) | Firefox 9 / 9, WebKit 9 / 9, Edge 9 / 9, Chrome 8 / 9 |
| Downloads, public preview, failed scripts | Firefox, WebKit, Edge and Chrome 19 / 19 each |
| Phone size in Chrome | downloads and failed scripts 9 / 9, accounts 7 / 9 |
| Launch stages, payments (simulated services), features, separate parts (Chrome, on c245bc8) | 12 / 12, 3 / 3, 13 / 13, 1 / 1 |
| Live site after the deployment | pages, guest STL and 3MF, sign-in, saving, second browser, separate accounts: passed in Chrome, Firefox or WebKit |

- Chrome 8 / 9: the note under "Recent downloads" was lost when the page was left right after a download (the file was not). Fixed after 91f2732.
- Phone size 7 / 9: two mistakes in the tests (a hidden button, an export sheet left open). Both functions work at phone size on the live site.
- Not tested: a real iPhone or Android phone, emails through Resend. Phone size in WebKit gives no useful result on the test computer, which draws about 2 frames a second there.

## Fixed on the way

- **React error #418** (hydration mismatch on a few percent of page loads, also on the previous live site). With an explicit `<head>` in the root layout, React 19.1 sometimes resumed hydrating `<body>` at `<meta charset>` inside `<head>`. The theme script now runs first in `<body>` and no `<head>` is rendered. 0 errors in 144 production page loads (light, dark, desktop, mobile, with and without a delayed script); before, 7 in 120. The browser tests no longer ignore this error.

## Known limits

- Files are built in the browser. Quotas and purchases are enforced on the server, but a technically skilled user can change the page's JavaScript on their own computer.
- Release changes reach open tabs on their next page load.
- A change made in the last second before a reload can be lost in Firefox when the computer is heavily overloaded: what the old page stored arrives after the new page has read it. Seen in 1 of 49 runs of the account test and reproduced with artificial load; not seen in 40 quick reloads at normal load. People with an account are asked by the browser before they leave with unsaved changes. A first attempt, not finished, is on the local branch `ws/draft-before-reload`.
