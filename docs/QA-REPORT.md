# QA report

## Phase 1: baseline (commit 52c1342, functionally the deployed build)

Defect inventory: [audit/ISSUES.md](audit/ISSUES.md). How to run the suites: [../e2e/README.md](../e2e/README.md).

| Suite | Result on baseline |
| --- | --- |
| `tests/qa-export.test.ts` (independent STL/3MF validator) | 7/7 pass |
| `tests/qa-phones.test.ts` (368 cases) | INVARIANT watertight + hardware open: pass. INVARIANT material-independent openings: **fail** (24 cases). TARGET no silent merge: **fail** (22). TARGET min wall: **fail** (46). TARGET no unreported gaps: passes once `camera-shape` reviews count as reported (67 gaps, all flagged review) |
| `e2e/audit.spec.ts`, local | 3/3 ran. Findings recorded |
| `e2e/audit.spec.ts`, live | exports + flows ran; representative-phone test timed out on the live site (8 min budget) |
| `e2e/features.spec.ts` | Not run on the baseline: the features (2D viewer, camera editor, export gate) do not exist there. Phase 2 runs them on the integrated build |


## Phase 2: integrated build (main ba7d4d9 merged into ws/qa, static export on port 4320)

Status per issue: [audit/ISSUES.md](audit/ISSUES.md) (section "Phase 2"). Screenshots: [audit/VISUAL-REVIEW.md](audit/VISUAL-REVIEW.md). Samples: `audit/samples/`.

| Suite | Result |
| --- | --- |
| `e2e/features.spec.ts` (+ `after.spec.ts`) | **13/14 at QA phase 2; 14/14 after the lead fixed QA-020** (rerun on the integrated build, 2026-12-04). The QA-020 repair test now passes in Chrome |
| `e2e/after.spec.ts` | 2/2 pass: 20 AFTER screenshots (2.0 MB), drawing + manufacturing samples |
| `tests/qa-phones.test.ts` (368 cases) | 7/7 pass (`qa-phones-integrated.json`): 22 merged and 67 gap cases, all reported; 0 unreported thin walls; 0 covered hardware |
| `tests/qa-export.test.ts` | 7/7 pass, no unhandled Vitest errors |

**Verified in the browser:**
- Workspace: 3D/2D/split and divider resize.
- Views and dimensions:
  - All six orthographic views, the all-view sheet, section and detail.
  - Overall dimensions equal the mesh bbox.
- 2D camera-dimension edit:
  - It changes only that opening.
  - The drawing updates after geometryRevision catches up.
  - The edit survives undo/redo and reaches the downloaded STL (hole area measured independently).
- Rejection and read-only:
  - An invalid edit is rejected and the design is unchanged.
  - Reference dimensions are read-only.
  - 2D → shared selection works.
- Camera editor:
  - An individual-mode field edit leaves the other outlines identical.
  - Out-of-range input is clamped, and the store rejects conflicts.
- Persistence and export:
  - Camera overrides persist through an autosave reload and the project file.
  - Export is blocked on a critical conflict.
  - PDF/SVG/DXF/PNG file structure is correct.
- Display: light/dark paper; 520 px and 900 px layouts with no horizontal overflow; no page errors in the workspace test.

**Samples** (OnePlus 13, TPU 95A, separate, lens 1 +0.3 mm):
- STL 685 kB and 3MF 143 kB, both validator ok (1 body, 0 boundary/non-manifold edges).
- The lens-1 hole in the STL measures 154.01 mm² (expected 153.94).
- The PDF/SVG/DXF of the same design are included.
- The S25 Ultra could not be used: its default separate layout has error conflicts, so export is blocked.

**Not verified:** QA-007, QA-011 and QA-012 were not re-run. The live site was not re-audited. Console errors were checked only where the specs use `monitor`.
