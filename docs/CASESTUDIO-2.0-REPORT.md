# CaseStudio 2.0: completion report

Branch `casestudio-2.0`. Statuses follow §57 of the specification. **Nothing in this run was physically printed or fit-tested.** "Automatically tested" means Vitest geometry/unit tests (Node, the same engine code the browser worker runs) and/or the Playwright visual review.

Test results: see [Test and build results](#test-and-build-results) at the end.

## Status by requirement

| § | Requirement | Status | Notes / source |
| --- | --- | --- | --- |
| 2 | Audit, baseline tests, checkpoint | Implemented | Baseline: typecheck clean, 123/123 tests. Checkpoint commit `4efe975` on branch `casestudio-2.0`. |
| 3 | Preserve existing functionality | Implemented and automatically tested | All baseline tests still run; v1 projects migrate to identical geometry (`tests/v2.test.ts`). |
| 4 | Liquid-glass design | Partially implemented | Refined glass tokens, edge reflection, stage glow, reduced-motion support (`app/globals.css`). No full visual redesign of every page. |
| 5 | Studio workspace | Implemented but requires manual testing | Grouped scrollable rail, Basic/Engineering modes, resizable panel, numeric inputs + reset, collapsible sections, status bar without overflow + details, version history. Searchable options exist for phones and fonts only. |
| 6 | Responsive design | Partially implemented | Existing bottom-sheet layout kept; new toolbar scrolls horizontally. Not re-tested on real touch devices. |
| 7 | Premium rendering | Partially implemented | 6 lighting presets, exposure, rim lights (dark cases visible), 7 visual finishes incl. silk/metallic/marble/translucent, layer-line shader. No per-material (TPU/PETG/CF) rendering presets; no SSAO post-processing. |
| 8 | Viewport interaction | Partially implemented | Added left/right/top/bottom/iso presets, orthographic camera, grid, transparent phone, section view, measure. No transform gizmos, multi-selection or orientation cube. |
| 9 | Phone database | Partially implemented, automatically tested | 92 phones. 26 iPhones rebuilt from Apple's official dimensional drawings and marked dimension-verified (sources linked per profile; corner/edge radii estimated). 63 Android + 3 iPhone 11 profiles stay demonstration: official body sizes, corrected camera structure (ring vs island layouts, periscope/flash/laser openings), estimated positions. Engine now supports ring-style cameras and cuts flash/sensor/outside-lens openings. All 92 pass plausibility checks and build watertight in TPU and PLA. Nothing print-tested. |
| 10 | Custom phone wizard | Implemented but requires manual testing | `/phones/new`: duplicate/blank, body, camera, lenses, buttons, ports, measuring guide, plausibility checks (tested), live drawings + 3D, save/import/export. No speaker/sensor/custom-opening editors beyond bottom openings and back features in the schema. |
| 11 | Material-aware construction | Implemented and automatically tested (pre-existing) | Unchanged rules; still re-derived on material change. |
| 12 | Construction mechanisms (two-piece, sliding, snap-fit) | Not implemented | Only flexible single-piece and rigid open-frame exist. |
| 13 | Precision Fit | Implemented and automatically tested | X/Y/Z per side, printer compensation, shrinkage override, protector allowances, per-side vs total display (`FitPanel`, `construction.ts`). Requires physical validation. |
| 14 | Calibration generator | Implemented and automatically tested; requires physical validation | 5 coupon regions, 2–6 variants, dot marks, 3MF/STL, records, apply offset (`engine/calibration.ts`). Snap-fit, sliding, texture and text coupons not implemented. |
| 15 | Camera geometry | Partially implemented | Pre-existing shapes/lens holes; added lens-protector allowance. No custom outlines or flash/sensor openings in geometry. |
| 16 | Parametric styles | Implemented (pre-existing) | Six styles preserved; definitions remain data-driven. |
| 17 | Pattern generator | Implemented and automatically tested | 16 patterns; engrave/emboss/inlay/perforate; scale, line, rotation, depth, border, seed. Patterns on the back only, not sides. |
| 18 | Colours and filament | Partially implemented | Finishes extended. No palettes/recent colours/filament-specific swatches beyond the existing set. |
| 19 | Typography | Implemented (pre-existing) | No custom TTF/OTF upload or path text added. |
| 20 | Image customisation | Implemented (pre-existing) | No vector tracing UI or manual region editing added. |
| 21 | Shapes, icons, drawing | Partially implemented | 10 parametric shapes (tested). No icon library, freehand drawing or vector pen. |
| 22 | Professional object editing | Partially implemented | Existing duplicate/order/lock/visibility/undo. No multi-select, grouping, align/distribute or booleans between layers. |
| 23 | QR codes | Implemented and automatically tested | Link/text/contact/Wi-Fi, ECC, quiet zone, invert, module-size check with fixes, digital decode test (jsQR). Physical scanning untested. |
| 24 | 3D model import | Not implemented | |
| 25 | Modular accessories | Partially implemented, automatically tested | Lanyard tab (flat, support-free loop) and wrist-strap slots with collision check against camera/openings (`case.ts`, Accessories panel). No kickstand, card holder, finger grip, sliding cover or inserts; no strength claims. Magnet ring recess pre-existing. |
| 26 | Engineering inspection | Partially implemented | Section planes with caps, point-to-point measurement, overall dimensions, overhang and phone-gap heatmaps (labelled approximate). No surface-to-surface/wall-thickness measurement or wall-thickness heatmap; annotations are per session. |
| 27 | Printer database | Partially implemented (pre-existing) | 9 printers kept; no new printers added (no specs invented). |
| 28 | Personal printer management | Partially implemented (pre-existing) | Custom printers; no multiple configurations per printer. |
| 29 | Material library / filament inventory | Not implemented (beyond pre-existing library) | |
| 30 | Printability validation | Implemented and automatically tested | Added QR module checks and verification-aware profile check to the existing suite. |
| 31 | Orientation / manufacturing prep | Partially implemented | Export → Print preparation: recommended back-down orientation, build-volume fit, support hint, generic layer height, line width, wall count, infill and temperatures (labelled generic). Orientation cannot be changed and is not written into exports. |
| 32 | Consumption and cost | Implemented and automatically tested | Solid-model or slicer mass, filament length, electricity/machine only with entered time, labour, failure allowance (`engine/cost.ts`). |
| 33 | Export engine | Implemented and automatically tested (pre-existing + calibration) | Visualisation exports labelled; STL colour limitation stated. |
| 34 | Slicer integration | Not implemented | Standard files only; no G-code, no direct printing (by design). |
| 35 | Project management / history | Partially implemented | Persistent version history (named, auto, restore, duplicate, compare). No folders/favourites. |
| 36 | Templates | Implemented (pre-existing) | No new categories. |
| 37 | AI assistant | Not implemented | No credentials; nothing simulated. |
| 38–40 | Community, verified printing, marketplace | Not implemented | |
| 41 | Account / cloud sync | Implemented but requires external configuration (pre-existing) | Supabase projects table only; history and calibration records stay local. |
| 42 | Admin | Partially implemented (pre-existing) | Local only; no server-side authorisation. |
| 43 | Pages | Partially implemented | Added Phone Library and Custom Phone pages. |
| 44 | Help and onboarding | Implemented but requires manual testing | Skippable 7-step first-run guide that opens each panel (reopen via Help → Restart the guided tour), 8 new help topics. Help is not full-text searchable. |
| 45–47 | Architecture, geometry, performance | Implemented | Modular engine; Manifold kept (no second kernel); worker + stale-result dropping; calibration also in the worker. Topographic/Art Deco take 4–7 s. |
| 48 | Security | Partially implemented | Zod validation of profiles/records/projects, size limit on profile import; no new server surface. No dependency audit run. |
| 49 | Accessibility | Partially implemented | Labels on new controls, keyboard-resizable panel, dialog with Escape, reduced motion. No audit. |
| 50 | Visual testing | Implemented but requires manual testing | Playwright suite updated for the new panels and Engineering mode. |
| 51–52 | Functional and geometry regression tests | Partially implemented | Engine-level tests for all new geometry; no browser E2E for downloads. |
| 53 | Physical validation | Not done | Procedure documented in [PHYSICAL-VALIDATION.md](PHYSICAL-VALIDATION.md). |

## Exact blockers

- **Physical verification:** needs real phones, printers and filaments. All profiles stay *demonstration*.
- **AI assistant, marketplace, community:** no provider credentials or authorisation; not started rather than simulated.
- **Cloud history / calibration sync:** needs Supabase tables beyond `projects` (not created).

## Dependencies added

- `qrcode-generator` 1.4.4 (MIT): QR encoding.
- `jsqr` 1.4.0 (Apache-2.0): decode test of the generated QR preview.

## Test and build results

(filled in below after the final run)
