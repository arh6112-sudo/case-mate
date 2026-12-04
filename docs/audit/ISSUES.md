# CaseStudio issue inventory: QA phase 1 baseline

Baseline: commit `52c1342` (contract checkpoint, functionally identical to `5bba21a`, the deployed build) on 2026-12-04.
Sources: independent mesh inspection of exported solids (`tests/qa-lib.ts`, `tests/qa-phones.test.ts`), the independent export validator (`scripts/validate-mesh.mjs`), a real-Chrome WebGL audit of the local static build and the live site (`e2e/audit.spec.ts`), and code review.
Machine-readable evidence: `docs/audit/qa-phones-baseline.json`, `docs/audit/browser-audit-local.json`, `docs/audit/browser-audit-live.json`, `docs/audit/baseline-camera-wall-repro.txt`. BEFORE screenshots are in `docs/audit/screenshots/before/`.

Severity levels: **P0** produces invalid or unsafe manufacturing geometry without telling the user. **P1** is a wrong or missing required behaviour, or misleading validation. **P2** is a minor or cosmetic problem, or test infrastructure.

Measurement method for camera openings: the exported solid (the same meshes STL/3MF are written from) is sliced at 12 heights, from the lowest point of the camera surround up to just under the phone's back. A point counts as *open* when it is outside the material at every height, which is a straight line of sight for the lens. Open regions are labelled at 0.05 mm resolution. A hardware component (profile lens / flash / sensor / mic) must lie fully inside an open region. Two components in the same region are a *merged opening*. Walls are measured between distinct open regions, with ±0.05 mm raster tolerance. QA threshold for thin walls: 0.8 mm, which is two 0.4 mm perimeters minus tolerance. This threshold is a manufacturing rule of thumb, not a strength proof.

---

## QA-001 (P0): Separate lens openings silently merge into one hole
- **Problem:** With *Separate lenses*, neighbouring lens, flash and sensor holes overlap and are cut as ONE opening. The UI and the validation still report the camera as OK.
- **Reproduce:** Studio → Phone *Pixel 9 Pro* → Camera → *Separate lenses* → Back view. Lenses, flash and sensor form one hole. The same happens for every Pixel 7–10 profile, Galaxy S23 FE and S26 Ultra. Raising *Clearance* or *Lens protector* makes more phones merge (see `baseline-camera-wall-repro.txt`).
- **Affected phones:** see "Sweep results" below (Google 20/26 separate cases; Samsung S23 FE, S26 Ultra; more with clearance or protector raised).
- **Materials / styles:** all (independent of material and style).
- **Root cause:** `engine/geometry/case.ts` (separate branch, ≈ L211–223) cuts `lensHolesCS()` from `engine/geometry/camera.ts`. That is `CrossSection.union` of circles grown by a fixed 0.6 mm (1.0 mm with a protector). Overlapping circles merge, and nothing checks the remaining wall. Ring-layout pockets (`lensHolesCS(..., clearance + protector)`) merge the same way. Back features are then added with `camHoleCS.add(featCS)`.
- **Proposed correction:** independent per-opening outlines (`engine/camera/layout.ts` per docs/CONTRACT.md), boundary-distance conflict detection, rejection of edits that introduce conflicts, and explicitly chosen combined openings only.
- **Regression test:** `tests/qa-phones.test.ts` › *TARGET: separate openings never merge silently*; `e2e/features.spec.ts` › *camera editing*.

## QA-002 (P0): Material between camera openings far below a printable wall, unreported
- **Problem:** Distinct openings are left with walls that are too thin to print (≈ 0–0.5 mm), and nothing warns about it.
- **Reproduce:** e.g. *iPhone 16* separate, wall between lens openings; *Galaxy S21/S22* separate, lens column. Full list in the JSON.
- **Root cause:** same as QA-001. There is no minimum-wall rule, and growth is fixed, not derived from nozzle, material or printer.
- **Correction:** minimum wall derived from nozzle × perimeters and material (contract `minWall`), checked between every pair of openings and surrounds.
- **Regression test:** `tests/qa-phones.test.ts` › *TARGET: material between distinct openings ≥ 0.8 mm unless reported*.

## QA-003 (P0): Phone profiles with physically overlapping camera hardware
- **Problem:** Several Android profiles place hardware discs on top of each other or touching. No case can then have independent openings.
- **Examples:** the `pixelVisor()` template (`data/phones/android.ts`) used on the 72 mm wide Pixel 9 Pro / 10 / 10 Pro puts lens 3 (r 6) and the flash (r 2) 7 mm apart, an overlap of about 1 mm. Pixel visor lenses sit at a 13 mm pitch with 12–13 mm diameter, so they nearly touch. S23 FE rings use `sRings(13.5, 12.5)`, which leaves 1.0 mm between ring discs.
- **Root cause:** generic brand templates scaled to body width, not model-specific layouts.
- **Correction:** model-specific layouts (phone-data workstream). The engine must report `hardware-overlap` instead of silently merging.
- **Regression test:** phone-data workstream audit test (`tests/phones-audit.test.ts` / `tests/camera-hardware.test.ts`); `tests/qa-phones.test.ts`.

## QA-004 (P1): Camera validation cannot detect any of the above
- **Problem:** The `camera` check compares only the global `cameraClearance` with profile and printer tolerance. It never inspects the cut geometry and can only return `pass` or `review`, never `fail`.
- **Root cause:** `engine/validation/validate.ts` ≈ L90–100.
- **Correction:** derive the check from the camera layout conflicts (contract `camera-conflicts`, `CameraLayoutResult.valid`).
- **Regression test:** `tests/qa-phones.test.ts` (engine must report every merged / thin case).

## QA-005 (P1): Export is never blocked, even with failed checks
- **Problem:** The Export panel says "You can still export, but review them first" and enables STL/3MF with failed geometry checks.
- **Root cause:** `components/panels/CategoryPanels.tsx` `ExportPanel`.
- **Correction:** block STL/3MF while critical failures exist (`export-blocked` test id), and wait for current geometry before exporting.
- **Regression test:** `e2e/features.spec.ts` › *export is blocked while a critical camera conflict exists*.

## QA-006 (P1): No per-opening camera control; enlarging one enlarges all
- **Problem:** Clearance, ring width, protection and the lens-protector allowance are global. "Enlarging a hole" enlarges every hole and moves the merge threshold for all of them. Users cannot fix one tight pair.
- **Root cause:** `types/design.ts` v2 had only global camera params. Engine growth is applied uniformly.
- **Correction:** schema v3 `design.camera.openings` (contract), individual mode, valid ranges from `cameraFieldRange`.
- **Regression test:** `e2e/features.spec.ts` › *individual mode: enlarging one opening leaves the others unchanged*.

## QA-007 (P1): Ring-layout "single" opening is the lens-cluster bounding box
- **Problem:** For `layout: 'rings'` phones (Galaxy S Ultra column), the single opening is the bounding box of the lens cluster plus clearance. Back features are cut only when more than 0.5 mm² of them lies outside it, with no wall check, which leaves slivers between the box and the flash or laser-AF holes. On the S26 Ultra the flash lies partly under the pill lip.
- **Root cause:** `engine/geometry/case.ts` `islandClear` + `featCS.subtract(camHoleCS.offset(0.05))` heuristic (≈ L186–236).
- **Correction:** layout-derived outlines with surround-overlap and keep-out checks (contract `surround-overlap`, `keepout`).
- **Regression test:** `tests/qa-phones.test.ts` (wall + unintended-gap targets); camera regression tests of the geometry workstream.

## QA-008 (P1): Unintended through-gaps next to the camera pocket, material-dependent
- **Problem:** In separate mode, where the pocket is deeper than the back and the raised surround plate is clipped at the flat-back boundary, small through-openings appear at the island edge. They contain no hardware: they are holes into the pocket, visible from outside. Their size changes with the material, e.g. *iPhone 16* separate: 24.6 mm² (TPU 95A) vs 15.0 mm² (PLA).
- **Root cause (likely):** `case.ts` separate branch: `pocket` is cut through, but the surround is `surroundOutline ∩ lipClip`. Where the clip removes plate over the pocket, the pocket opens to the outside. The `cameraClippedArea` warning reports area but does not prevent it. The material dependence comes through `B` / edge sizes from `resolveConstruction`.
- **Correction:** never cut a pocket where it cannot be covered; report as an `edge` conflict, or reduce the pocket to the hardware with a keep-out.
- **Regression test:** `tests/qa-phones.test.ts` › *TARGET: no unintended through-gaps* and *INVARIANT: changing the material does not move camera openings*.

## QA-009 (P1): Triangle and other shapes over-extend and are trimmed; incompatible shapes stay selectable
- **Problem:** The triangle is the minimum-area triangle around the island (2× the area, apex down), so it almost always runs past the flat back and is trimmed. Shapes that collide with outside features (S Ultra periscope, flash) or run off the back stay selectable, and the only feedback is a `review` check.
- **Root cause:** `engine/geometry/camera.ts` `cameraOutline('triangle')`. There is no compatibility model.
- **Correction:** `cameraShapeAvailability()` (contract) disables incompatible shapes with reasons.
- **Regression test:** geometry workstream shape × phone matrix; `e2e/audit.spec.ts` records every shape per phone.

## QA-010 (P2): Vitest reports an unhandled "Timeout calling onTaskUpdate" error
- **Problem:** The full `vitest run` ends with 1 unhandled error although all tests pass. Long synchronous geometry sweeps block the worker RPC.
- **Root cause:** `tests/geometry.test.ts` sweeps run 35–57 s synchronously inside one test.
- **Correction:** split sweeps per phone group (`it.each`), or yield between cases (`await new Promise(setImmediate)`).
- **Regression test:** full `vitest run` exits without unhandled errors.

## QA-011 (P1): Valid-looking settings produce non-manifold geometry that can still be exported
- **Reproduce:** Galaxy S25 Ultra or Motorola Edge 50 Ultra → Camera → *Separate lenses* → clearance 3.0 mm and lens protector 1.0 mm. The `watertight` check fails ("2 non-manifold edges near (24.3, 40.7, -4.4)") and export stays enabled (QA-005).
- **Root cause (likely):** pocket, lens holes and surround prisms with coincident walls once the merged holes reach the pocket outline (`case.ts` separate branch).
- **Correction:** the layout rewrite plus the export gate. These settings must be either rejected as a conflict or produce a manifold solid.
- **Regression test:** `e2e/audit.spec.ts` records it (`separateEnlarged`). Add to the geometry workstream's camera matrix.

## QA-012 (P2): Downloaded files are always named `untitled-case.*`
- The project name defaults to "Untitled case", so every export in the audit was saved as `untitled-case.stl` / `.3mf`. Suggestion: include the phone model in the default name.

## Sweep results (baseline, `docs/audit/qa-phones-baseline.json`, 92 phones × TPU/PLA × single/separate = 368 cases)
| Measure | Cases |
| --- | --- |
| Watertight / single body / no self-intersection | 368 / 368 pass |
| Hardware covered or obstructed by case material | 0 |
| Separate mode: components sharing ONE opening (merged) | 22, all unreported: S23 FE, Pixel 7/7 Pro/8/8 Pro/9/9 Pro/9 Pro XL/10/10 Pro/10 Pro XL |
| Wall between distinct openings < 0.8 mm, unreported | 46: iPhone 16/16 Plus/17 (0.5), 12 Pro (0.25), S26 Ultra (0.05), S21/S22/S24–S26 FE/A35/A54/A55 (0.3), Pixel 7a/8a/9a (0.3), Xiaomi 13/14, Redmi Note 14 Pro (0.7), OnePlus 13s (0.55) |
| Unintended through-gaps next to the pocket | 67. All carry the engine's `camera-shape` review ("… mm² of the camera pocket is left open"), but they are still exported (QA-008) |
| Material changes camera openings (IoU TPU vs PLA < 0.97) | 24, all in separate mode (iPhone 12–17, Air, S21/S22): the pocket gap differs by material |
| Engine `camera` check reporting any of the above | 0 of 368 (QA-004) |

The mesh measurement agrees with the engine where the engine does measure: iPhone 16 Pro separate, engine 84 mm² open pocket vs QA 84.1 mm².

## Browser audit (real Chrome + WebGL via SwiftShader)
- **Local build** (`browser-audit-local.json`): 3/3 audit tests ran. 11 representative phones (Samsung, Google, Xiaomi, OnePlus, Motorola, Sony, Apple) were picked through the phone picker. Camera *Separate lenses* and all 7 shapes were driven through the real controls; clearance/protector and PLA were also set. Every downloaded STL and 3MF passes the independent validator. Mesh inspection of the DOWNLOADED STL confirms QA-001 (Pixel 9 Pro: lens-1..3 + flash + sensor in one opening; S23 FE lenses merged) while the UI shows `camera: pass`. Undo/redo (keyboard), text layer, autosave reload, dark, 520 px and 900 px layouts work. No console errors, page errors or WebGL errors. The `ERR_ABORTED` chunk requests are prefetches cancelled by test navigation, not app errors.
- **Live site** (`browser-audit-live.json`, https://case-mate.arh6112.workers.dev): exports and flows match the local build. The same merged openings appear in downloaded files (Pixel 9 Pro, S23 FE) and all files validate. The long representative-phone test exceeded its 8-minute budget on the live site (network + software WebGL), so per-phone live rows are incomplete; the local run covers them. `ERR_NETWORK_IO_SUSPENDED` resource errors during one page reload were network suspension on the test machine, not reproducible app errors.
- **Screenshots:** `docs/audit/screenshots/before/local/*` (single, separate, separate-enlarged, triangle and circle per Android representative; dark, mobile, tablet). Key examples: `google-pixel-9-pro-separate.jpg` (merged lens chain, no warning) and `samsung-galaxy-s26-ultra-separate-enlarged.jpg` (merged lens slot; the periscope hole cuts the surround).

## Integration findings (lead, after merging all workstreams)

| Id | Problem | Root cause | Severity | Files | Resolution | Regression test |
| --- | --- | --- | --- | --- | --- | --- |
| INT-1 | A trimmed circular module opening could overlap a separate flash opening (Sony Xperia 1 VI, circle shape, 3 mm clearance) while the layout reported only a keep-out warning → merged hole exportable. | The opening-pair check used the analytic circle–circle shortcut with the circle's nominal centre/diameter, although the circle had been trimmed at the back edge (its cut outline differs). | P0 | engine/camera/layout.ts | Analytic shortcut only for untrimmed circles; otherwise exact polygon separation. | tests/camera-matrix.test.ts (all phones × shapes × modes × limits; independent brute-force wall measurement) |
| INT-2 | Full Vitest run ended with "Timeout calling onTaskUpdate" (pre-existing since baseline). | Single tests ran 1–3 min of synchronous WASM work; the worker could not answer the runner's RPC. | P2 (infra) | vitest.config.ts, tests/setup.ts, tests/geometry.test.ts, tests/qa-phones.test.ts, tests/camera-matrix.test.ts | Per-phone test cases, event-loop yield after each test and inside the QA sweep. | full `vitest run` reports 0 errors |
| QA-MAT-1 | Separate mode: TPU vs PLA exported camera-region masks differ (IoU 0.91–0.97, 24 island phones). Present on the baseline too. | Not an opening change: hardware openings are identical (layout-level test). The raised camera plate is clipped to the case's outer outline, which grows with the material's fit clearance, so the uncovered pocket strip at the back edge differs (e.g. iPhone Air 32 mm² TPU vs 6 mm² PLA). The engine reports it as a 'camera-shape' review. | P2 (accepted, reported) | engine/geometry/case.ts | Accepted as physically consistent; QA invariant narrowed to allow the difference only when the engine reports the uncovered pocket. Improvement option: clip the plate to a material-independent boundary. | tests/qa-phones.test.ts (material invariant), tests/camera-matrix.test.ts (exact opening equality) |

---

# Phase 2: resolution status on the integrated build (main `ba7d4d9`, merged into ws/qa)

Evidence: `e2e/features.spec.ts` (14 tests), `e2e/after.spec.ts`, `tests/qa-phones.test.ts` → `qa-phones-integrated.json`, `tests/qa-export.test.ts`, `samples/`, `VISUAL-REVIEW.md`. "Fixed" is claimed only where a test or a measurement verifies it.

| Id | Status | Evidence |
| --- | --- | --- |
| QA-001 silent merge | **Partially fixed.** Never silent any more, but not corrected | Sweep: 22 separate cases still merge in the exported mesh, 0 unreported (each is an error conflict with export blocked). Browser: Pixel 9 Pro, S23 FE and S26 Ultra show errors and block export (`after-camera-state.json`). At default settings 82 of 92 phones have an error conflict in separate mode, so for them "separate lenses" is not exportable without a manual repair or combine |
| QA-002 thin walls | **Fixed (reported + blocked)** | Sweep: 0 unreported walls < 0.8 mm. Engine minimum 0.90 mm (TPU 95A, 0.4 mm nozzle) |
| QA-003 overlapping hardware | **Partially fixed** | Reported as `opening-overlap` errors (Pixel 9 Pro 0.20 mm, S23 FE 0.20 mm). The profiles themselves are unchanged in these cases |
| QA-004 validation blind | **Fixed** | `camera` / `camera-conflicts` checks fail on every merged or thin case (sweep `engineReports…` columns, browser state) |
| QA-005 export never blocked | **Fixed** | features › *export is blocked while a critical camera conflict exists*: pass. STL/3MF buttons are disabled with `export-blocked` |
| QA-006 no per-opening control | **Fixed, with QA-020 caveat** | features › *individual mode …*: iPhone 16 Pro lens 1 17.40 → 17.70 mm, every other outline identical. The 2D dimension edit (+0.4 mm) reaches the downloaded STL |
| QA-007 ring single = bbox | Not re-verified in phase 2 | — |
| QA-008 unintended gaps | **Open (reported)** | Sweep: 67 gaps, all reported as `camera-shape` review; still exportable (review, not error) |
| QA-009 incompatible shapes | **Fixed (UI)** | Incompatible shapes are dimmed with a reason (`after/google-pixel-9-pro-separate.jpg`) |
| QA-010 Vitest RPC timeout | Fixed by lead (INT-2). The QA sweep ran without the error | vitest log |
| QA-011 non-manifold export | **Fixed (lead re-check)** | The repro settings (separate, clearance 3.0 mm, lens protector 1.0 mm) now give `watertight` pass on the S25 Ultra and Edge 50 Ultra. The layout is invalid there, so export is blocked anyway (2 blockers). Regression: `tests/camera-matrix.test.ts` › *QA-011 regression* |
| QA-012 `untitled-case.*` | **Fixed (lead)** | While the project has the default name, files are named `<phone>-<material>-case.*` (`services/download.ts` › `fileBase`), including drawing, GLB, PNG and calibration exports. Test: `tests/v2.test.ts` › *export file names* |

## New product defects (phase 2)

### QA-020 (P1): A design with a pre-existing camera conflict cannot be repaired from the opening fields
- **Reproduce:** Galaxy S25 Ultra → Camera → Separate lenses → Individual → Lens 1. The field shows *allowed 14.70 – 14.70 mm*, so neither larger nor smaller is possible. The default layout has a 0.80 mm wall (min 0.90) to Lens 2, and the conflict message suggests "make one of them smaller". Same on Pixel 8 (*allowed 13.20 – 13.20*, lens 1/2 overlap 0.70 mm).
- **Expected:** values that reduce or remove the conflict (smaller diameter or clearance) are allowed. The store already accepts this: `setValue('camera.openings.lens-1.diameter', 13.7)` → `{ok:true}`.
- **Actual:** the range is pinned to the current value and the Slider clamps every input to it.
- **Root cause:** `engine/camera/layout.ts` `cameraFieldRange` (≈ L549): `if (!valid(cur)) return { min: cur, max: cur }`. It should search for the side on which the error count/severity decreases. `components/panels/CameraEditor.tsx` FieldControl then clamps to that range.
- **Test:** features › *S25 Ultra default separate layout: reported conflicts can be repaired by editing the opening* (currently **fails**).

### QA-021 (P2): The one-click "Combine" suggestion can create a new conflict
- **Reproduce:** S25 Ultra separate, combine Lens 1 + Lens 2 (the button offered by the conflict card). The result is *Only 0.80 mm of material between Lens 3 and Combined opening 1*; export stays blocked.
- **Expected:** a suggested repair resolves the conflict, or is offered only when it does. **Actual:** the conflict moves to the neighbouring lens. Reported correctly as an error, so it is not unsafe.

### QA-022 (P2): Contract test ids `drawing-view-panel-*` are not rendered
- docs/CONTRACT.md lists per-view panel ids, but views can only be identified by the `data-view` attribute on dimensions and by the SVG view labels. The tests use those instead.


### Lead resolution of phase 2 defects (2026-12-04)
- **QA-020: fixed.** If an opening is already in conflict, `cameraFieldRange` now returns every value that makes it no worse. That means no new error conflict (the same rule as `editGuard`) and a worst shortfall that does not grow. So the repairing direction stays reachable and the worsening direction stays locked. Tests: `tests/camera-matrix.test.ts` › *openings in conflict keep a usable range …* (all phones) and › *QA-020 repro: Galaxy S25 Ultra lens 1 …*. To be confirmed in the browser by features › *S25 Ultra default separate layout …*.
- **QA-021: fixed.** The new `combineGroups()` in `engine/camera/layout.ts` keeps adding to the combined group any independent opening that the merged cut-out would itself overlap or leave too thin a wall to. The Combine button uses it. Test: `tests/camera-matrix.test.ts` › *combineGroups (QA-021)*. With the closure disabled the test fails on the S25/S26 family (0.80 mm to Lens 3); with it, the test passes.
- **QA-022: fixed.** `DrawingCanvas` renders an invisible, non-interactive `<rect data-testid="drawing-view-panel-<viewId>">` for each placed view. Its bounds are those of the projected geometry.
- **Not fixed:** the stacked ⌀ callouts on the back view, and the Phone list panel staying open in 2D (cosmetic, P2).
### Visual notes (P2)
Stacked ⌀ callouts on the back view, and the Phone list panel staying open in 2D (see VISUAL-REVIEW.md).

## Spec fixes made in phase 2 (test bugs, not product)
Dimension `<g>` wrappers have `pointer-events: none` strokes, so tests click the label box. The PDF MediaBox regex now accepts A3 landscape 1190.55 × 841.89. The theme check reads the paper colour from the canvas wrapper. Camera fields are reached as `[data-testid=camera-field-*] input:visible`. The selection assertion is read before Escape (Escape clears the selection by design). The S25 Ultra is not used for the enlarge test (QA-020); the iPhone 16 Pro is.
