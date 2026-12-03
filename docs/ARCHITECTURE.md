# Architecture

```
 UI (Next.js / React)                     Worker                         Engine (pure TS, also runs in Node tests)
 ─────────────────────                    ──────                         ─────────────────────────────────────────
 components/panels  ─┐                                                   engine/geometry/construction.ts  material → construction rules
 components/editor  ─┼─► store/editor.ts ─► hooks/useGeometry ─► workers/geometry.worker.ts ─► engine/pipeline.ts
 components/toolbar ─┘     (design JSON,       (debounced,          (Manifold WASM, fonts)        ├ geometry/case.ts       solid modelling
                            undo/redo)         stale results                                      ├ text/text.ts           opentype → polygons
                                               dropped)                                           ├ images/raster.ts       image → regions
                                                                                                   ├ validation/*.ts        checks + fixes
 engine/rendering/*  ◄── parts (typed arrays, transferred) ◄──────────────────────────────────────┘
 (visual only: PBR materials, layer-line shader, PNG/GLB bridge)          engine/export/*  STL · 3MF · OBJ · project
```

## Principles

1. **The design is plain JSON** (`types/design.ts`, zod-validated). Undo/redo, autosave, project files, cloud rows and worker messages all exchange this document. Nothing else is persisted.
2. **Rendering is separate from engineering geometry.** The viewport draws only what the engine returned. Visual finishes and simulated layer lines are rendering effects. Physical textures, patterns, text and images are boolean geometry and are exported. The only things drawn outside the engine are selection proxies and "visual"-mode layer previews, and those are never exported.
3. **Material decides construction.** `resolveConstruction()` derives flexible or rigid mode, button handling, lip style, relief position and clearance from the material profile unless the user overrides them. The same resolved construction drives geometry, helpers in the viewport and mechanical checks.
4. **Validation states its basis.** Each `Check` carries `basis: geometry | model | profile` so the UI never presents an estimate as a measurement.
5. **Expandable databases.** `data/phones`, `data/printers` and `data/materials` are typed with zod schemas (`types/profiles.ts`). `data/registry.ts` merges built-ins with validated custom entries (Admin page / custom printer form).

## Coordinates

Millimetres. Front frame: looking at the screen, +X right, +Y up, +Z out of the screen. The phone back sits at z = 0 and the case back extends to z = −back. Back-facing features (camera, layers) use a back frame (u, v) with x = −u, y = v. The viewport renders engine coordinates directly; layer proxies sit in a group rotated 180° about Y, so their local (x, y) equals (u, v).

## Responsiveness

All Manifold work happens in `workers/geometry.worker.ts`. `services/geometryClient.ts` tags requests and drops results superseded by a newer design, so dragging a slider never queues stale work. Preview quality is used while editing; final quality is regenerated for export.

## Adding things

- **Phone:** add a profile to `data/phones/<brand>.ts` (or Admin → Phones). Mark it `demonstration` until it has been measured and fit-tested.
- **Material / printer:** `data/materials`, `data/printers`, or Admin.
- **Case style:** extend `CASE_STYLES` in `types/design.ts`, add defaults in `data/case-styles`, and handle it in `engine/geometry/case.ts`. The parametric sweep test in `tests/geometry.test.ts` checks every style for watertightness.
- **Check:** add to `engine/validation/validate.ts` (geometry/manufacturing) or `mechanics.ts` (fit), optionally with `fixes` patches.

## CaseStudio 2.0 additions

| Module | Role |
| --- | --- |
| `types/design.ts` | Design schema **v2**. `version: 1` documents are migrated on parse: new fields (`fit`, pattern parameters, new layer types) take neutral defaults, so old projects regenerate identical geometry (tested). |
| `types/profiles.ts` | Verification levels `demonstration` / `dimension-verified` / `print-tested`; legacy `verified` reads as `dimension-verified`. Optional `variant`, `uncertainty`, `sources`, `backFeatures`, `custom`. |
| `engine/geometry/construction.ts` | Precision Fit: per-side X/Y/Z clearance, printer XY compensation, shrinkage override, screen-protector allowance (`Dimensions.cx/cy/cz/zCav`). |
| `engine/geometry/patterns.ts` | 16 procedural patterns as exact 2D regions; `network` patterns can be perforated. Field patterns (topographic, gyroid, Art Deco) are sampled on a grid, then traced; `cleanRegion` removes pinch points and slivers so the extruded result stays 2-manifold. |
| `engine/geometry/vector.ts` | Shape layers (10 kinds, filled or outlined) and QR codes (`qrcode-generator`, byte mode, quiet zone reserved). |
| `engine/calibration.ts` | Calibration coupons: the real case built at clearance variants, intersected with a region box, marked with engraved dots, laid out for printing. |
| `engine/cost.ts` | Material and cost estimate from solid volume × density; time-based costs only when the user enters a print time. |
| `engine/validation/phoneProfile.ts` | Plausibility checks for custom/imported phone profiles + measuring guide. |
| `engine/rendering/lighting.ts` | Lighting presets (all keep rim lights so dark cases stay visible). |
| `services/history.ts` | Persistent version history per project (auto snapshots, named versions, restore, duplicate, compare). |
| `services/calibrationLog.ts` | Calibration test records (local). |
| `components/panels/AdvancedPanels.tsx` | Camera, Printer, Precision Fit, Engineering inspection, Calibration and Cost panels. |
| `app/phones`, `app/phones/new` | Phone library and custom phone editor. |

View-only features (section planes and caps, measurements, heatmaps, lighting, orthographic camera) live entirely in `components/editor/CaseScene.tsx` and never touch the design or the exported mesh. Workspace mode (Basic / Engineering) only filters the visible categories; switching never changes the design.
