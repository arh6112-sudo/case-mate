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

## Phase 2: to run against the integrated build
1. `next build`, then the full vitest suite, including `tests/qa-*.test.ts` (QA_REPORT=qa-phones-integrated.json).
2. `e2e/features.spec.ts` (all contract test ids) + `e2e/audit.spec.ts` (local). Compare `browser-audit-local.json` with this baseline.
3. Capture AFTER screenshots for the same phones (`docs/audit/screenshots/after/`).
4. Confirm that the TARGET tests pass, and that every remaining merged / thin case is reported as an error conflict with export blocked.
