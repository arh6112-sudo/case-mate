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

1. **The design is plain JSON** (`types/design.ts`, zod-validated). Undo/redo, autosave, project files, cloud rows and worker messages all exchange this document. Saving, for guests and accounts, goes through `store/sync.ts` ([ACCOUNTS.md](ACCOUNTS.md)).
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

## Camera geometry, 2D engineering drawing and synchronisation (schema v3)

The shared interfaces and file ownership are in [CONTRACT.md](CONTRACT.md); the camera engine is described in [CAMERA-GEOMETRY.md](CAMERA-GEOMETRY.md) and the phone data policy in [PHONE-DATA.md](PHONE-DATA.md).

```
 phone profile ──► engine/camera/layout.ts ─────────────┬──► engine/geometry/case.ts (cuts exactly opening.outline)
 (hardware, ids)    resolveCameraLayout(design, …)       │      └─► EngineResult.parts ─► 3D viewport · STL/3MF
 design.params +    · CameraComponent  (hardware)        │                           └─► engine/drawing (projection,
 design.camera      · CameraOpening    (case cut)        │                               hidden lines, sections) ─► 2D
                    · CameraConflict / minWall / ranges  ├──► engine/validation/editGuard.ts (rejects edits that add conflicts)
                                                         ├──► camera editor + 2D dimension ranges (cameraFieldRange)
                                                         └──► checks 'camera' / 'camera-conflicts' ─► exportBlockers
```

- **Hardware vs. openings.** Phone hardware (`CameraComponent`, stable ids `module`, `lens-N`, `flash-N`, `sensor-N`, `mic-N`) comes only from the phone profile and is never changed by case editing. Case openings (`CameraOpening`) come from the global camera params plus per-opening overrides (`design.camera.openings[componentId]`, applied in `individual` mode) and intentional combined groups (`design.camera.combined`).
- **One geometry.** `opening.outline` is the exact polygon the engine cuts, so conflict analysis, the 3D model, the 2D drawing and the exports agree by construction. Openings are never merged implicitly; overlaps and walls thinner than `minWall` (two extrusion lines for the nozzle, more for flexible materials) are error conflicts.
- **Editing path.** Every single-value edit (camera editor, 2D dimension, panel inputs) goes through `store.setValue(path, value)`: schema validation (`engine/designPath.ts`), then `guardEdit` (no NEW error conflicts), then one undo step. Rejected edits keep the last valid design and return the reason and limit.
- **Freshness.** `designRevision` increments on every change; worker results are tagged with the revision they were built from and older results are ignored. The 2D drawing and STL/3MF export wait until `geometryRevision === designRevision`. Export is blocked while `exportBlockers(result)` (`engine/validation/exportBlockers.ts`) is non-empty.
- **2D drawing.** `engine/drawing/*` projects the printable manufacturing meshes in a worker (`workers/drawing.worker.ts`): feature and silhouette edges, hidden lines from a software depth buffer, plane sections with hatching, detail views, first/third-angle sheets, dimensions bound to design paths (driving) or derived (reference), and SVG / DXF / PDF / PNG writers at true scale. It holds no geometry of its own; label offsets and view settings live in `store/drawing.ts` and never affect the design.
- **Workspace view.** `store.workspaceView` = `3d | 2d | split`; one 3D viewport stays mounted, the drawing is lazily loaded.
