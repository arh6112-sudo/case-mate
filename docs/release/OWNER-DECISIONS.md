# Owner decision register

Status 2026-12-14. Sections:
- **A**: what the owner has already decided.
- **B**: proposals waiting for approval.
- **C**: configuration only the owner can do.
- **D**: legal information required.
- **E**: physical verification.

Where the code needed a value before a decision, it uses the most restrictive one; the item says which. Technical details such as storage, retries and file formats are handled by the development team and are not listed here.

Where things are changed:
- **`/admin`**: no new build needed. It holds the stage, per-feature approvals, phone groups, phone approvals, checkout and the campaign link.
- **`data/release/features.ts`**: one line per feature (its goal); needs a new build.
- **`commercial_policy`** (database): commercial rules.

## A. Already approved by the owner

| # | Decision | Where it lives |
|---|---|---|
| A1 | The scope, goals and prices of the plan "casevo final final.pdf" | `data/release/stages.ts`, `data/commerce/plans.ts` |
| A2 | **Separate parts (multipart)** (2026-12-14). These are the main case body, camera contours and flash contours, not the back ring grip of goal 6 ($22,000). The schedule: viewing at the public preview (stage 0): assembled and exploded view, colour and material per part, parts on/off. Manufacturing files at the official launch (stage 1): STL per part, multipart STL package, multipart 3MF. Part dimensions and attachment at goal 2 ($7,000). Viewing (`multipart.view`) is on by default in the preview and can be switched off in `/admin`. Files (`multipart.export`) and dimensions (`multipart.dimensions`) still need an administrator approval after their readiness review. The advanced engineering inspection tools stay unassigned. | `features.ts`; the server checks the approval before a package export |
| A3 | **The 2D engineering viewer is public from the preview** (2026-12-14). It covers 3D, 2D and split view, the Views and Dimensions buttons, orthographic views, dimension inspection, 2D↔3D sync and shared undo. A dimension can be edited directly when the parameter it drives is released. The goal-2 parameters stay locked one by one (see B3), not by hiding the viewer. Drawing **files** (PDF/SVG/DXF/PNG) are open in the preview under A4b. | `engineering.drawing-2d` stage 0; `dimensionLock()` |
| A4 | **One ZIP per case** (2026-12-14). It holds an STL per physical part, the complete multipart 3MF, component information and assembly instructions. It is locked in the preview and opens at the official launch, with the approval in A2. | `multipart.export`, export format `package` |
| A4b | **Free downloads in the preview** (2026-12-14, replaces "locked in the preview" in A2 and A4). Every implemented format is free for everyone, without an account, a payment or payment details, until the commercial launch. | `exportAccess` in the release state, `docs/EXPORTS.md`, `tests/preview-exports.test.ts` |
| A5 | Prices: no plan €1.99 per export; Standard €4.99/month, 20 exports; Pro €9.99/month, 40; Ultimate €14.99/month, unlimited; extra exports for Standard and Pro, €1.99 for 1 or €14.99 for 10. | `data/commerce/plans.ts`, Edge Function prices |
| A6 | Reaching a funding target never releases anything by itself. The stage is set by an administrator. | `release_state`, tests |

## B. Proposed, awaiting approval

**B1. Phone release groups** (editable per phone in `/admin` → Phones):

| Group | Count | Phones |
|---|---|---|
| Preview (stage 0) | 12 | iPhone 17 Pro Max, 17 Pro, 17, Air, 16 Pro Max, 16 Pro, 16, 15 Pro, 15, 14; Galaxy S26 Ultra, S25 Ultra |
| Launch (stage 1) | +20 = 32 | iPhone 16 Plus, 16e, 15 Pro Max, 15 Plus, 14 Pro Max, 14 Pro, 14 Plus, 13 Pro Max, 13 Pro, 13, 13 mini, 12 Pro Max, 12 Pro, 12, 12 mini, SE (3rd gen); Galaxy S26+, S26, S25+, S25 |
| Goal 2 ($7,000) | +20 | Galaxy S25 Edge, S25 FE, S26 FE, S24 Ultra, S24+, S24, S24 FE, S23 Ultra, S23+, S23; Pixel 10 Pro XL, 10 Pro, 10, 9 Pro XL, 9 Pro, 9, 9a; iPhone 11 Pro Max, 11 Pro, 11 |
| Goal 5 ($18,000) | +20 | Galaxy S23 FE, S22 Ultra, S22+, S22, A56, A36, A55, A35; Pixel 8 Pro, 8, 8a; Xiaomi 15 Ultra, 15, 14 Ultra, 14T Pro, 14T, 14; OnePlus 13, 13R, 12 |
| Goal 4 tablets | 0 | No tablet profiles exist (12 iPads and 15 Samsung tablets are not built) |

**Update 2026-12-19: the owner released the files of the six Samsung phones (`APPROVED_DEVICES`), so all 32 are exportable; the test prints are still open. Before that:** 26 of the 32 launch phones (all iPhones) have dimension-verified profiles. The six Samsung phones (`samsung-galaxy-s26-ultra`, `-s25-ultra`, `-s26-plus`, `-s26`, `-s25-plus`, `-s25`) now have camera, button and port positions measured from Samsung's 1:1 accessory drawings ([SAMSUNG-MEASUREMENTS.md](../SAMSUNG-MEASUREMENTS.md)). Samsung prints no numbers for these features and no case has been tried on a phone, so they can be designed for, but cannot export until **you** approve each one in `/admin` → Phones (see the table in E2). Until 4 of them are approved, the launch has **26 exportable phones, 4 short of 30**. The verification bar was not lowered.

**B2. Preview contents.** Proposed: 12 phones, 5 styles (Slim, Rugged, Bumper, Lattice, Designer), PLA/PETG/TPU, 6 flush-inlay patterns (honeycomb, Voronoi, waves, ripple, topographic, diamond), 3 textures at their default depth, colours, simple checks, the 2D viewer (A3), the export center, and separate-part viewing (A2). Downloads are free (A4b). No sharing or purchases.

**B3. Dimensions in the public 2D viewer.** The rule used in this release: small corrections that make a case fit are open, and everything a funding goal promises stays closed, in the drawing exactly as in the panels.

| Dimension (2D) | Parameter | In the preview |
|---|---|---|
| Fit clearance X / Y / Z | `fit.clearance*` | **editable** |
| Camera and flash opening: diameter, width, height, offset, clearance | `camera.openings.*` | **editable** |
| Length and height of button and port openings | `openings.*` | **editable** |
| Removal relief: depth, margin, notch | `construction.relief.*` | **editable** |
| Case width / length, side wall | `params.wall` | locked until goal 2 |
| Case depth, back | `params.back` | locked until goal 2 |
| Height, width and clearance of separate parts | `assembly.components.*` | locked until goal 2 |
| Camera protection, surround width, screen lip | `camera.*`, `params.screenLip` | locked |

To decide: is this split right? The alternative is to open wall and back now. That would give away part of goal 2 ("wall thickness") in the panels as well, because one parameter has one lock.

**B4. Counting exports.** Each rule is configurable in `commercial_policy`:

| Question | Options | Proposed |
|---|---|---|
| Complete case package (ZIP) | `package_unit`: `per-package` = 1 export whatever the number of parts, or `per-part` | **per-package.** A body, main contour, secondary ring and flash contour = 4 STL + 3MF = **1 export**. |
| A single replacement part | `part_unit`: `charged` (1 export) or `free-after-package` (free when that case was exported as a package in the same quota period) | free-after-package (the database still starts with `charged` until you decide) |
| Downloading the same case again | `export_unit`: `per-file` (every download counts), `per-design` (repeats of the same design + phone in the period are free, whatever the format), `per-design-format` (free per format) | per-design |
| STL and 3MF of the same case | follows `export_unit`: one export under `per-design`, two under `per-file` / `per-design-format` | one export |

These rules always apply, whatever the policy:
- Failed exports, cancelled or abandoned exports, retries and duplicate requests never use a credit (reservation, then completion).
- Nothing is charged per physical part unless you choose `per-part`.

**B5. Quota reset and credits.** Proposed:
- Quotas reset with the subscription's billing period (`quota_reset = billing-period`; alternative: calendar month).
- Purchased extra exports do not expire (`credit_expiry_days = null`).
- Unused monthly exports do not carry over.
- Ultimate gets a fair-use cap (`unlimited_daily_cap`); a value is needed if you want one.

**B6. Limited versus complete access.** The plan says "limited features" (no plan, Standard) and "complete access" (Pro, Ultimate) without listing them. Until decided, every plan gets every released feature (`COMPLETE_ACCESS_FEATURES` is empty). A plan never unlocks an unreleased feature. The decision is which released features to reserve for Pro/Ultimate.

**B7. Crowdfunding rewards.** Which tier gives how many exports per month and for how long, what any discount applies to, and how backers redeem. Proposed: an administrator imports the reviewed backer list, then the backer signs in with the e-mail they backed with. Rewards stay off until `rewards_enabled` is set and each reward is reviewed.

**B8. Unscheduled features** (kept, internal until you give each a goal or date):
- Engineering workspace; sections, measuring, heatmaps.
- Calibration prints and export; the precision-fit, construction and per-lens camera panels (the fit corrections in B3 are open in the drawing).
- Custom phone editor and profile export; magnetic style; QR codes; version history; custom materials; cost estimate.
- Perforated patterns. (OBJ, GLB, PNG, project and drawing files are open in the preview, A4b.)
- Kept public as basic controls: corner reinforcement, side grip, bumper rim, lattice cell size, printer selection, project import.

**B9. Pattern and personalization modes.**
- Until goal 5, patterns, texts and pictures are flush inlays only.
- The ordinary diamond pattern (launch) and the premium diamond effect (goal 9) are two features.
- Carbon fibre is locked until goal 9.
- Decorative shapes are at goal 5.

**B10. Physical case ordering** ("we print it for you"). It is shown as information only, with no ordering, price or shipping. Needed: whether to offer it, the price, shipping countries and the fulfilment partner.

**B11. Funding currency.** The goals are in USD, prices and rewards in EUR, as in the plan.

**B12. iPhone Air in PLA.** PLA cannot bend enough on this thin phone: the lip ends 0.03 mm short of the phone, so nothing would hold it. The studio now reports this and refuses the export (`mech-hold`); TPU and PETG are fine. The same applies to the Galaxy S25 Edge (goal 2). Option: also hide PLA for these phones. All other phones keep at least 0.15 mm of lip on the phone in PLA (by calculation) since the lip sits on the two straight ends only. Flexing spring arms exist as an experimental setting; they are never chosen automatically and are locked in the preview.

## C. External configuration required (owner credentials)

| Item | What to do | Status |
|---|---|---|
| Supabase project | Create; run migrations 001–005; add administrator user ids to `release_admins`; deploy Edge Functions `create-checkout`, `stripe-webhook`, `billing-portal` | not done |
| Stripe | Account and business verification; webhook endpoint and secret; Customer Portal with cancellation; tax settings | not done; **test mode only until approved** |
| Payment activation | 1. Approve B4–B6. 2. `commercial_policy.confirmed = true`. 3. Set the stage to 1. 4. Approve `commerce.subscriptions` and turn checkout on in `/admin`. 5. Build with `NEXT_PUBLIC_PAYWALL=on`. Each step is reversible. | off |
| Auth e-mail | SMTP sender and domain (templates are in `supabase/templates/`) | not done |
| Campaign URL | Set in `/admin` once the campaign page exists | empty |

Details: [docs/PAYMENTS.md](../PAYMENTS.md), [DEPLOYMENT.md](DEPLOYMENT.md).

## D. Legal information required

The pages under `/legal/*` (imprint, privacy, terms, subscription, cancellation and refunds, digital delivery, crowdfunding, account data, contact) are drafts. They are marked as drafts and set to `noindex`, and they are not legal advice. Pages existing does not make the site compliant. Each page lists what is missing. Needed before selling:

- **Business details** (`data/commerce/business.ts`, all empty): legal name, form, address, representative, register entry, VAT id, contact e-mail and phone. Nothing was invented.
- **VAT**: registration, OSS for EU consumers, whether prices include VAT, Stripe Tax or equivalent.
- **Digital content**: approve the consent wording (`CHECKOUT_CONSENT` in `data/commerce/legal.ts`). The checkbox is in the plans dialog, the server refuses checkout without it, and the version is stored on the Stripe session. Also needed: contract confirmation e-mail, withdrawal information and model form.
- **Subscriptions**: renewal and cancellation terms (cancellation through the Stripe Customer Portal from the account page), refund rules. Refunds are manual in Stripe; the webhook does not process them.
- **Privacy policy** with processors (Supabase, Stripe, Cloudflare, e-mail provider). Users can delete their account on `/account` (after migration 006, [../ACCOUNTS.md](../ACCOUNTS.md)); every design can be downloaded as a project file. Storage periods, and what happens to payment records when an account is deleted, must be decided.
- **Crowdfunding**: platform terms, reward delivery, what happens if a goal is not reached.

## E. Physical verification required

| # | What | Blocks |
|---|---|---|
| E1 | Test prints of one-piece cases per material (PLA, PETG, TPU) on representative phones | any claim of fit |
| E2 | **Files released by the owner on 2026-12-19, before the test prints; the prints are still open.** One test print on each of the six Samsung launch phones. The drawing data is complete. Check first: S25 Ultra, corner fit (radius corrected from 9 to 5.2 mm); S26 Ultra, the 4.44 mm camera ring height; S25, S25+, S26, S26+, hold in PLA (0.11 to 0.12 mm overlap) | 30+ exportable phones |
| E3 | Multipart fit coupons and full assemblies per material pair (docs/MULTIPART.md › Physical testing) | multipart export approval (A2) |
| E4 | Opening exported STL / 3MF / ZIP in Bambu Studio, OrcaSlicer and PrusaSlicer | launch export approval |
| E5 | Hold in PLA on the phones with a marginal lip | selling PLA cases for them |
