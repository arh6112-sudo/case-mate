# Development contract: camera geometry, 2D engineering viewer and synchronisation

This contract was agreed before the parallel workstreams started (checkpoint tag `checkpoint-before-geometry-2d-viewer`).
It fixes the shared data structures and who owns which files. To change a shared interface, the owner proposes it and the lead integrates it.

## Single sources of truth

| Concern | Authority | Notes |
| --- | --- | --- |
| Project state | `store/editor.ts` → `design` (schema `types/design.ts`, **v3**) | One design document. Undo/redo, autosave, files, worker all use it. |
| Single-value edits | `store.setValue(path, value, coalesceKey?)` → `EditResult` | Uses `engine/designPath.ts` (schema-validated) + `engine/validation/editGuard.ts` (rejects edits that introduce camera conflicts). 2D dimension edits, camera controls and panel inputs all use it. |
| Camera openings | `engine/camera/layout.ts` → `resolveCameraLayout()` | Pure TS. `opening.outline` is the exact polygon cut by `engine/geometry/case.ts`. |
| Manufacturing geometry | `engine/pipeline.ts` (`generate`, `exportMeshes`) in the worker | The 2D drawing projects `EngineResult.parts` meshes; it never builds its own model. |
| Selection | `store.selection` (`Selection` in `types/design.ts`, incl. `{kind:'feature', id}`) | Shared by 3D, 2D and properties panel. Feature ids per `types/drawing.ts`. |
| Staleness | `store.designRevision` / `store.geometryRevision` | Geometry is stale while `geometryRevision < designRevision`. Outdated worker results are ignored. |

## Shared types (lead-owned, change by agreement)

- `types/design.ts`: `design.camera = { adjust: 'global' | 'individual', openings: Record<componentId, CameraOpeningOverride>, combined: string[][] }`; `Selection` feature kind.
- `types/camera.ts`: `CameraComponent` (hardware), `CameraOpening` (case cut), `CameraConflict`, `CameraLayoutResult`, `ValueRange`, `CameraOpeningField`.
- `types/drawing.ts`: `ViewId`, `ProjectionConvention`, `FeatureInfo`, `DimensionDef` (driving/reference + `DimensionBinding {path, scale, offset, range, changes}`), `EditResult`.
- `types/engine.ts`: `EngineResult.camera?: CameraLayoutResult`, `EngineResult.features?: FeatureBox[]`.

Component ids: `module`, `lens-1..n` (profile order of `camera.lenses`), then back features in profile order: `lens-k` for outside lenses continuing the lens numbering, `flash-1..`, `sensor-1..`, `mic-1..`. Opening ids: `cam:<componentId>`, or `cam:combined-<n>` for an intentional combined opening (n = index in `design.camera.combined`, 1-based).

Engine functions (owner: geometry):

```ts
cameraComponents(phone): CameraComponent[]
resolveCameraLayout(design, phone, material, printer): CameraLayoutResult
cameraFieldRange(design, phone, material, printer, openingId, field): ValueRange
cameraShapeAvailability(design, phone, material, printer): Record<CameraShape, { available: boolean; reason?: string }>
```

## Ownership

| Workstream | Owns (exclusive write) |
| --- | --- |
| Lead | `types/design.ts`, `types/camera.ts`, `types/drawing.ts`, `engine/designPath.ts`, `engine/validation/editGuard.ts`, `store/editor.ts`, `hooks/useGeometry.ts`, `services/geometryClient.ts`, `README.md`, `docs/ARCHITECTURE.md`, `docs/CONTRACT.md`, final report |
| 1 Geometry & mechanics | `engine/camera/**`, `engine/geometry/**`, `engine/pipeline.ts`, `engine/validation/validate.ts`, `engine/validation/mechanics.ts`, `types/engine.ts` (additive), `workers/geometry.worker.ts`, `tests/camera*.test.ts`, `tests/geometry.test.ts`, `tests/construction.test.ts`, `tests/features.test.ts`, `tests/export.test.ts` |
| 2 Phone data | `data/phones/**`, `types/profiles.ts` (additive, coordinated with 1), `engine/validation/phoneProfile.ts`, `app/phones/**`, `tests/phones.test.ts`, `docs/PHONE-DATA.md` |
| 3 2D viewer | `engine/drawing/**`, `components/drawing/**`, `store/drawing.ts`, `workers/drawing.worker.ts`, `services/drawingClient.ts`, `tests/drawing*.test.ts` |
| 4 UI / 3D | `components/editor/**`, `components/toolbar/**`, `components/panels/**`, `components/glass-ui/**`, `components/navigation/**`, `app/studio/**`, `app/globals.css`, `engine/rendering/**`, `hooks/useKeyboardShortcuts.ts` |
| 5 QA | `visual/**`, `e2e/**`, `tests/qa*.test.ts`, `scripts/validate-*.mjs`, `docs/audit/**`, `docs/QA-REPORT.md` |

Integration points between workstreams:

- 3 → 4: `components/drawing/DrawingWorkspace.tsx` exports `DrawingWorkspace()` (self-contained, reads the stores). 4 mounts it for `workspaceView === '2d' | 'split'` and adds the 3D/2D/Split selector.
- 1 → 3/4: `EngineResult.camera` and `EngineResult.features` are populated by the pipeline; the camera layout can also be computed synchronously with `resolveCameraLayout` for instant UI feedback.
- 1 ↔ 2: lens / back-feature `id` and `protrusion` fields are optional profile additions; ids default to the ordering rule above.

## Test ids (stable selectors for browser tests)

| Element | `data-testid` |
| --- | --- |
| Workspace selector buttons | `workspace-view-3d`, `workspace-view-2d`, `workspace-view-split` |
| Split divider | `split-divider` |
| 2D workspace root | `drawing-workspace` (attribute `data-geometry-revision` = geometry revision drawn) |
| 2D toolbar | `drawing-views-button`, `drawing-dimensions-button`, `drawing-section-button`, `drawing-measure-button`, `drawing-settings-button`, `drawing-export-button`, `drawing-fit-button`, `drawing-zoom-in`, `drawing-zoom-out` |
| View menu entries | `drawing-view-<front|back|left|right|top|bottom|iso|all|section|detail>` |
| A drawn view | `drawing-view-panel-<viewId>` |
| Dimension annotation | `dim-<dimensionId>` with `data-role="driving|reference"` and `data-value` (mm) |
| Inline dimension editor | `dim-input`; error message `dim-error` |
| Camera opening (properties panel row) | `camera-opening-<openingId>` |
| Camera adjust mode | `camera-adjust-global`, `camera-adjust-individual` |
| Camera opening numeric inputs | `camera-field-<field>` (field from `CameraOpeningField`) |
| Camera conflict message | `camera-conflict` |
| Export buttons | `export-stl`, `export-3mf`; blocked notice `export-blocked` |

The store is exposed as `window.__casestudio` when the studio URL has `?debug` (existing behaviour).
