# Visual review: before (baseline 52c1342) vs after (integrated main ba7d4d9, merged into ws/qa)

All screenshots were captured in real Chrome with SwiftShader WebGL at 1440×900. Locations: `screenshots/before/local/` (phase 1, `e2e/audit.spec.ts`) and `screenshots/after/` (phase 2, `e2e/after.spec.ts`). The state behind each AFTER camera shot is in `samples/after-camera-state.json`, read from `window.__casestudio`.

## Android layouts that overlapped on the baseline

| Phone (separate lenses) | Before | After | Verdict |
| --- | --- | --- | --- |
| Pixel 9 Pro | `before/local/google-pixel-9-pro-separate.jpg`: lenses, flash and sensor cut as ONE hole, camera check "pass" | `after/google-pixel-9-pro-separate.jpg`: five separate openings (`cam:lens-1..3`, `flash-1`, `sensor-1`). Errors are shown in the panel, under Needs attention and in the status bar: lens 1/2 overlap 0.20 mm, lens 2/3 wall 0.30 mm < 0.90 mm. Checks `camera` and `camera-conflicts` fail, so export is blocked | **Conflict-reported**, not corrected. The overlap is still drawn in 3D (red markers) |
| Galaxy S23 FE | `before/local/samsung-galaxy-s23-fe-separate.jpg`: lens chain merged, no warning | `after/samsung-galaxy-s23-fe-separate.jpg`: lens 1/2 and 2/3 overlap 0.20 mm, reported as errors; export blocked | **Conflict-reported** |
| Galaxy S26 Ultra | `before/local/samsung-galaxy-s26-ultra-separate.jpg`: 0.05 mm walls, unreported | `after/samsung-galaxy-s26-ultra-separate.jpg`: lens 1/2 and 2/3 walls of 0.05 mm, reported as errors; export blocked | **Conflict-reported** |

Not one of the three default separate layouts is *corrected*: the user has to combine openings, or shrink one in individual mode. On the S25 Ultra that repair is impossible from the UI (QA-020). *Update: QA-020 is fixed. The field now allows 13.60–14.70 mm on the S25 Ultra lens 1, so the wall can be repaired by shrinking it (see after/camera-collision-warning.jpg, re-captured).*

## Camera editing

- `after/camera-properties-individual.jpg`: individual mode on the S25 Ultra with Lens 1 selected and the camera-detail view. It shows per-opening clearance, the nearest opening, centre distance, separating material vs the required minimum, and an explanation of the minimum.
- `after/camera-collision-warning.jpg`: the conflict UI (red wall values, warning card, "2 camera conflict(s) … export stays blocked"). Typing 40 mm into the diameter field is **clamped** to the allowed range, so no new collision is produced. The warning shown is the default S25 Ultra conflict (0.80 mm < 0.90 mm), and the range reads "allowed 14.70 – 14.70" (QA-020).
- `after/material-tpu-95a.jpg`, `after/material-pla.jpg`: the same design in TPU 95A (flexible mode) and PLA (rigid). Construction tags change; the camera layout does not.

## 2D technical drawing (new; no before)

These shots use the edited OnePlus 13 design (lens 1 +0.3 mm, individual).

| Shot | What it shows |
| --- | --- |
| `drawing-front/back/left/right/top/bottom.jpg` | Each orthographic view, labelled, with dimensions. Back view: ⌀14.00 for lens 1 (13.70 + 0.3), the other lenses at ⌀13.70 |
| `drawing-all-views.jpg` | All-view sheet, first-angle projection |
| `drawing-dimension-edit.jpg` | Inline input on the driving dimension `cam:lens-1:diameter` |
| `drawing-section.jpg`, `drawing-camera-detail.jpg` | Section view and camera detail B (1.5:1) next to the back view |
| `drawing-export-menu.jpg`, `export-panel.jpg` | Drawing export (PDF/SVG/DXF/PNG, scale) and the manufacturing Export panel |
| `split-view.jpg` | 3D and drawing side by side, resizable divider |

Visual notes (P2, cosmetic):
- On the back view the lens ⌀ callouts stack on the left side (⌀14.00 and ⌀13.70 sit close together). They are legible but dense.
- In the 2D workspace the Phone list panel stays open beside the drawing and takes about 20 % of the width.

## Sizes
20 AFTER JPEGs, about 2.0 MB in total (limit 6 MB).
