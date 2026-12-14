# Repository audit (10 December 2026)

Baseline: commit `2a8b376` (tag `checkpoint-pre-casevo`; with the uncommitted work that was present: ref `refs/checkpoints/pre-casevo`). Typecheck clean, 23 test files / 686 tests passing, live at case-mate.arh6112.workers.dev.

## What the code was

- **Product:** "CaseStudio", a browser-based parametric phone-case designer. Next.js 15 static export served by Cloudflare; geometry in a Web Worker (manifold-3d WASM); optional Supabase (accounts, cloud projects) and Stripe through Supabase Edge Functions.
- **Everything public at once:** 92 phone profiles (26 dimension-verified), 6 styles, 9 materials, 17 patterns in 4 geometry modes, text/image/shape/QR layers, accessories, an Engineering workspace (fit, construction, calibration, sections, heatmaps), a 2D drawing viewer, 9 file formats, version history, custom phones/printers/materials.
- **Paywall:** existed behind `NEXT_PUBLIC_PAYWALL=on` (off on the live site): €1.50 per design and phone, €10/month, €100/year. Entitlements written only by the Stripe webhook.
- **No notion of releases.** Nothing could be held back; the admin page was a local JSON editor for custom profiles in the browser.

## Gaps against the plan

| Area | Finding | Done |
| --- | --- | --- |
| Release control | None | Registry, eligibility rules, server state with audit and rollback, admin dashboard |
| Preview | Exports and sharing open to everyone | All downloads gated; Export shows the launch note |
| Future features | Text, images, engraving, accessories, thickness, edges, camera shapes, carbon fibre all public | Kept in code, locked, shown as Coming Soon |
| Unscheduled features | Engineering tools, 2D drawings, calibration, history, magnetic style, QR, custom phones public | Kept in code, hidden until the owner assigns a goal |
| Stored projects | Would silently lose locked settings | Open read-only; compatible copy on request; original kept |
| Pricing | Old prices and plans | Plan prices, quotas, extra exports, rewards (agent 4, see PAYMENTS.md) |
| Export counting | Per design entitlement | Server-side reservation per export, completed only when the file exists, cancelled on failure, idempotent |
| Pages | No pricing, roadmap, rewards, legal pages | Added; legal pages are marked drafts |
| Brand | CaseStudio everywhere | CASEVO in all visible text, page titles, file metadata. Internal keys (`casestudio.*` storage, worker name) unchanged so saved work survives |
| Phone geometry | Default rigid lip overstrained walls on many phones | Automatic rigid lip limited by wall strain (`engine/geometry/construction.ts`) |

## Kept unchanged on purpose

Engine safeguards (validation, export blockers, collision checks, camera clearance, material-dependent construction, PLA relief, TPU retention), the Liquid Glass design and studio layout, the Cloudflare architecture, storage keys and the project format.

## Pre-existing issue found

React error #418 (a recovered hydration mismatch) appears now and then on page load, also on the live site before these changes (2 of 8 loads of /help). The page renders correctly afterwards. Not fixed here; listed in LAUNCH-READINESS.md.

## Parallel work

Agent 3 verified the launch catalog geometry (tests/launch-*.test.ts, PHONE-GEOMETRY.md, the lip fix). Agent 4 built commerce and the public pages (data/commerce, 005_commerce.sql, Edge Functions, pricing/roadmap/legal/help/home, PAYMENTS.md). A separate session develops multi-part cases on branch `ws/multipart`; its feature ids are registered as internal and its `assembly` field is covered by the release check.
