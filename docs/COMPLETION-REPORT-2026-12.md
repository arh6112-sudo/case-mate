# Completion report: camera geometry correction, QA and the 2D engineering viewer (2026-12-04)

Scope: the two specifications "CaseStudio: parallel multi-agent development" and "CaseStudio: geometry correction, complete QA and interactive 2D engineering viewer".
Checkpoint before the work: tag `checkpoint-before-geometry-2d-viewer` (5bba21a). On 2026-12-04 the owner asked for it to go live: `main` (1952bf0) was pushed and Cloudflare rebuilt https://case-mate.arh6112.workers.dev from it.

Status words used below:
- **Implemented:** the code exists and is wired into the app.
- **Tested:** automated tests cover it and pass.
- **Browser-verified:** checked in real Chrome against the production build.
- **Physically unverified:** nobody has printed it and tried it on a phone.

No physical fit has been tested for any part of this work.

## 1. Results

| Gate | Result |
| --- | --- |
| TypeScript (`tsc --noEmit`) | pass, 0 errors |
| Unit / geometry suite (`vitest run`) | **633 / 633 pass** (20 files). The baseline's unhandled Vitest "Timeout calling onTaskUpdate" error no longer appears |
| Production build (`next build`, static export for Cloudflare) | pass, 16 static pages |
| Browser feature suite (`e2e/features.spec.ts` + `after.spec.ts`, real Chrome + WebGL) | 14 / 14 (QA phase 2 had 13 / 14; the failure was QA-020, now fixed) |
| All-phone mesh sweep (`tests/qa-phones.test.ts`, 92 phones × TPU/PLA × single/separate = 368 cases) | see the table below |

| Sweep metric (exported mesh, measured independently of the engine) | Baseline | Now |
| --- | --- | --- |
| Separate openings merged **without a report** | 22 | **0** (22 still merge; each is an error conflict and export is blocked) |
| Walls between openings < 0.8 mm **without a report** | 46 | **0** |
| Unintended through-gaps **without a report** | 67 | **0** (67 remain, reported as a `camera-shape` review) |
| Lens / flash / sensor covered or obstructed | 0 | 0 |

## 2. Implemented and tested

**P0: camera geometry** (`engine/camera/layout.ts`, `geom2d.ts`; docs/CAMERA-GEOMETRY.md)

Root cause of the Android interference:
- In separate mode, lens holes were grown by a fixed amount and joined with an unchecked union, so neighbouring holes merged or left sub-printable walls without any report.
- Flash and back features were merged into the camera hole.
- Ring phones used the bounding box of the lens cluster.
- Some phone profiles had overlapping hardware.

What was done:
- One layout resolver now produces the exact outline that is cut for each hardware component.
- It reports these conflicts: opening overlap, minimum wall (max of two extrusion lines and half the material's minimum wall; 0.90 mm with a 0.4 mm nozzle), surround overlap, edge, keep-out, enclosure and hardware overlap.
- Shapes and modes that cannot be built are disabled with a reason, and export is blocked on error conflicts.
- The matrix test covers every phone × every shape × single/separate × clearance 0.2/3 × ring 0.8/4 × TPU/PLA × no printer / 0.6 mm nozzle.
  - It measures walls by brute force, independently of the engine's distance code.
  - It found one more engine defect, INT-1: a trimmed circle could overlap the flash and was reported only as a warning. That is now fixed.

**P0: no invalid committed geometry**
- Every single-value edit goes through `store.setValue`. That path is schema-validated, and `editGuard` rejects edits that introduce a new error conflict; the previous valid design is kept.
- An opening that is already in conflict can be edited towards a repair but not made worse (QA-020).
- "Combine" offers absorb any neighbour the merged cut would conflict with, so the suggested fix actually removes the conflict (QA-021).

**P1: 2D engineering viewer** (`engine/drawing/**`, `components/drawing/**`)
- **Workspace:**
  - 3D / 2D / Split selector with a resizable divider.
  - Views menu: front, back, left, right, top, bottom, iso, all, section, detail.
  - First- and third-angle projection.
- **Drawing content:**
  - Drawn from the printable meshes, the same ones STL/3MF are written from.
  - Hidden lines, hatched sections and detail views.
  - A3/A4 sheets with title block, projection symbol and a 50 mm scale-check bar.
- **Dimensions:**
  - The Dimensions toggle distinguishes driving from reference dimensions.
  - Driving dimensions are edited by clicking them. The edit goes through the same validated path as the panels, takes one undo step, and only changes the dimension it belongs to.
  - Browser-verified: an edit reaches the downloaded STL; the hole area was measured independently.
- **Synchronisation:**
  - Selection is shared between 2D, 3D and the properties panel.
  - Stale drawings are dimmed until the geometry revision catches up.
- **Exports:** PDF, SVG, DXF and PNG.

**P1: manufacturing consistency and material construction**
- STL/3MF export waits for the geometry that matches the current design revision, so there is no stale export.
- Export is blocked on critical errors: not watertight, self-intersection, camera, camera conflicts, floor.
- PLA/rigid removal features and TPU retention come from the existing material-dependent construction. They were not changed in this run beyond the camera cut.

**P1: UI**
- Camera editor with global and individual adjust modes, a conflict card, and one-click Combine.
- Collapsible panels and the workspace selector.
- Before/after screenshots and the review are in docs/audit/VISUAL-REVIEW.md.

**Also fixed in this run:**
- QA-010: removed the Vitest RPC timeout.
- QA-011: the non-manifold separate-mode settings now give a watertight solid and are blocked from export anyway because the layout is invalid.
- QA-012: export file names default to `<phone>-<material>-case.*`.
- QA-022: added the `drawing-view-panel-*` test ids from the contract.

## 3. Partially implemented or still open

- **Separate lens openings are not exportable by default on 82 of 92 phones.**
  - At default settings their lenses sit too close for a 0.90 mm wall.
  - This is reported, never silent. The user must reduce clearance, shrink an opening, or combine openings.
  - An automatic "make it valid" correction is not implemented.
- **QA-001 / QA-003 (merged openings, overlapping profile hardware) are reported but not corrected.** Profiles still affected include the Pixel 9 Pro, S23 FE and S26 Ultra.
- **QA-008: unintended gaps.** In separate mode the uncovered strip of camera pocket at the back edge is reported as a review, not an error, so such designs can still be exported. The size of that strip depends on the material (QA-MAT-1); the openings themselves do not.
- **QA-007 (ring "single" opening) was not re-verified in the browser** after the rewrite. The layout code replaces the old bounding-box heuristic and is covered by the unit matrix.
- **2D drawing:**
  - Hidden lines come from a sampled depth buffer, so very short hidden segments can be missing.
  - Button and port dimensions are read-only reference dimensions.
  - ⌀ callouts on the back view can stack closely, and the Phone list panel stays open in 2D (both cosmetic).
- **P2 (remaining CaseStudio 2.0 items):** not worked on in this run. The 2.0 status remains as in docs/CASESTUDIO-2.0-REPORT.md.
- **Live site:** the browser feature suite (14 tests) was run against the deployed site after the push, and all 14 pass. The older phase-1 audit (`-g audit`) was not re-run against it.

## 4. Externally blocked

- **Android camera, button and port positions are estimates.** Manufacturers publish no dimensioned drawings, so they cannot be verified without measuring real phones (see docs/PHONE-DATA.md). The iPhone 12–17 family uses Apple's dimensional drawings.
- **Production deployment:** done on the owner's request (see the top of this report).

## 5. Physically unverified: what to print and check

Nothing in this report has been checked on a printed part. Before trusting the geometry:

1. **Camera fit.** Print the camera calibration coupon (Calibrate panel) for each phone you sell, in TPU and in PLA. Check that every lens, flash and sensor is fully clear, including at wide-angle field of view, and that the walls between openings print as continuous walls.
2. **Separate-opening walls.** Print one phone whose separate layout is valid at 0.90 mm walls with a 0.4 mm nozzle. Confirm that the walls survive removal and handling.
3. **PDF scale.** Print the drawing PDF at 100 % and measure the 50 mm scale bar. Measure one overall dimension on a printed case against the drawing.
4. **DXF.** Open the DXF in your CAD tool and confirm it is 1:1 in millimetres.
5. **Material behaviour.** Check PLA removal slots and TPU retention on real phones (docs/PHYSICAL-VALIDATION.md).

## 6. Deliverables

| Deliverable | Location |
| --- | --- |
| Issue audit, root causes, resolution status | docs/audit/ISSUES.md |
| QA report | docs/QA-REPORT.md |
| Visual review, before/after screenshots | docs/audit/VISUAL-REVIEW.md, docs/audit/screenshots/{before,after} |
| Sample STL / 3MF with validator results | docs/audit/samples/oneplus-13-edited.{stl,3mf}(.validator.json) |
| Sample PDF / SVG / DXF / PNG | docs/audit/samples/ (OnePlus 13, Pixel 8), docs/audit/drawings/ (S25 Ultra A3) |
| Sweep data | docs/audit/qa-phones-baseline.json, qa-phones-latest.json |
| Architecture, contract, camera, phone data docs | docs/ARCHITECTURE.md, docs/CONTRACT.md, docs/CAMERA-GEOMETRY.md, docs/PHONE-DATA.md |
| README (features, honest status) | README.md |
| Independent mesh validator | scripts/validate-mesh.mjs |
| Tests | tests/camera-*.test.ts, tests/drawing-*.test.ts, tests/qa-*.test.ts, e2e/*.spec.ts |

Modified or added files since the checkpoint (excluding screenshots and samples), by area:

- **Shared types and state:**
  - `types/{design,camera,drawing,engine,profiles}.ts`
  - `engine/designPath.ts`
  - `engine/validation/{editGuard,exportBlockers,validate,phoneProfile}.ts`
  - `store/{editor,drawing}.ts`
  - `hooks/{useGeometry,useKeyboardShortcuts}.ts`
- **Camera and geometry:**
  - `engine/camera/{layout,geom2d}.ts`
  - `engine/geometry/{case,features}.ts`
  - `engine/pipeline.ts`
- **Drawing:**
  - `engine/drawing/**`
  - `workers/drawing.worker.ts`
  - `services/drawingClient.ts`
  - `components/drawing/**`
- **UI:**
  - `components/editor/{StudioShell,CaseScene,Viewport}.tsx`
  - `components/navigation/TopBar.tsx`
  - `components/toolbar/ViewToolbar.tsx`
  - `components/panels/{CameraEditor,PropertiesPanel,CategoryPanels,AdvancedPanels,controls}.tsx`
  - `components/panels/{cameraUi,exportGuard}.ts`
  - `services/download.ts`
- **Data:**
  - `data/defaults.ts`
  - `data/phones/{apple,android,helpers,fixtures}.ts`
  - `app/phones/new/page.tsx`
- **Tests and QA:**
  - `tests/**`
  - `e2e/**`
  - `scripts/validate-mesh.mjs`
  - `vitest.config.ts`
- **Docs:** `docs/**`, `README.md`

## 7. Final verification run

Run on the final tree (2026-12-04, after the QA-011 and QA-012 changes):

- `tsc --noEmit`: 0 errors.
- `vitest run`: **20 files, 633 / 633 tests pass**, with no unhandled errors.
- `next build`: success (static export).
- Playwright `--project=local -g "workspace|camera editing"` against that build: **14 / 14 pass** in 3.6 min.
- The all-phone sweep inside the Vitest run: 0 unreported merges, 0 unreported thin walls, 0 unreported gaps, 0 covered lenses.

Not re-run on the final tree: the broader browser audit (`-g audit`, phase 1) and the live-site audit.
