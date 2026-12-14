# Multipart cases

A case can be printed as separate parts: the main body plus camera contours, lens rings, flash and sensor contours, each
its own closed solid with its own colour and material. This document describes how that works, what is tested, and what
is not.

Status: built and tested digitally on branch `ws/multipart`. **No part has been printed.** Fit, hold and repeated
assembly are design-rule values until the procedure in "Physical testing" below has been carried out.

## Architecture

One geometry engine, one assembly definition:

```
design.assembly ─┐
                 ├─ engine/assembly/plan.ts      planAssembly(): which parts exist on THIS phone, their solids,
camera layout ───┤                               attachment, tolerance and the matching cuts in the body
                 │
engine/geometry/case.ts  buildCase()             splices the body cuts in place of the camera opening cut,
                 │                               skips the integrated lip a part replaces, adds the parts
                 │
engine/assembly/assemble.ts                      describeAssembly(): checks per part (solid, interference with
                 │                               the body / other parts / phone, optical clearance, ledge,
                 │                               build volume) → EngineResult.assembly
                 │                               assemblyExport(): manufacturing meshes → ExportMeshes.assembly
                 │
     ┌───────────┼──────────────┬──────────────────────────┬───────────────────────┐
 3D preview   exploded view   2D drawing                 engine/export/multipart.ts  services/multipartExport.ts
 (CaseScene)  (view-only      (dimensions.ts, category   3MF, plates                access + paywall + freshness
              z offsets)      "Separate parts")          engine/export/package.ts    + blockers, then download
                                                         the ZIP and its documents
```

* `design.assembly` absent or `enabled: false`: the case is exactly the one-piece case (tested: same volume and
  triangle count).
* `enabled: true`: `EngineResult.stats`, the ordinary checks and the ordinary STL describe the **main body only**.
  Every part is a separate `Part` (`componentId` set) and a separate colour group; nothing is merged.
* Parts are modelled in place in the case frame (`assembled` transform = identity). `print` is the rotation that lays a
  part on the bed (180° about x for parts inserted from inside; never a mirror). `explode` is a view-only offset.

### Which parts exist

Decided per phone from the camera layout, never from a fixed template:

| Part | id | When |
|---|---|---|
| Main body | `main-body` | always |
| Main camera contour | `main-contour` (`-2`, … if the contour falls into separate pieces, e.g. Pixel 7/8 camera bar) | the camera module / combined opening has room for a contour |
| Camera plate | `main-contour` (separate-lens mode) | the phone has a raised camera plate |
| Lens ring | `ring-lens-N` | separate-lens mode, lens on the plate, ≥ 3.0 mm to its neighbours |
| Flash contour | `contour-flash-N` | a flash outside the main contour, with room for a flange or keys |
| Secondary contour | `contour-lens-N` | lenses outside the main contour (e.g. Galaxy S25 Ultra sensor ring / flash / lens 4) |
| Sensor contour | `contour-<id>` | only when switched on (`enabled: true`); off by default |

Openings closer than 3.0 mm share one contour with separate openings (two walls, two gaps and a web do not fit). When a
part is not possible, it is listed in `assembly.unavailable` with the reason and the area stays in the body. Examples:
iPhone lenses 0.5 mm apart → no individual rings; iPhone 16 flash in separate-lens mode → no room for the keys of an
open contour → stays in the body.

### Attachment

| Method | Inserted | Held by | Bodies | Notes |
|---|---|---|---|---|
| `captured` (default) | from inside | inner flange (0.8 mm reach) in a recess on the inside of the back; the installed phone keeps it there | any | needs back ≥ 1.1 mm (flange ≥ 0.5 mm, ≥ 0.6 mm ledge left). Open (C / L-shaped) contours get two dovetail keys so they cannot slide. Prints flange-down. |
| `snap` | from outside | 0.3 mm bead that passes the opening of a flexible back | flexible only | never offered for rigid bodies (would crack) |
| `bonded` | from outside | outer lip + locating collar + adhesive | any | fallback; the guide warns that TPU / PETG bond poorly |

Auto order: flexible body `captured → snap → bonded`, rigid body `captured → bonded`. An explicitly chosen method that
does not fit makes the part unavailable with the reason; the Parts panel then undoes the edit.

Why inside: a pocket opened from outside leaves a ledge of the body printed over air on the bed face. A recess opened
towards the phone prints without supports, and the phone itself is the retainer.

### Tolerances (`engine/assembly/tolerance.ts`)

Separate from the phone-to-case fit (`design.fit`), and never applied to phone hardware:

* assembly clearance per side: rigid pair 0.15 mm, any flexible part 0.08 mm (override 0–0.5 mm per part)
* + printer compensation (`design.fit.printerCompensation`)
* + shrinkage difference (only when the body shrinks more than the part)
* axial gap behind a captured flange: 0.1 mm; snap interference 0.3 mm (intended)

The resulting radial gap is cut into the body; the part keeps its nominal size. All values are starting points, not
measured values.

### Customisation

Per part (`design.assembly.components[id]`): `color`, `materialId`, `enabled`, and (internal stage) `height`,
`width`, `clearance`, `method`. Changing one part never changes another part; width and clearance regenerate the
matching pocket in the body. Edge radii per part are **not** adjustable yet.

Invalid edits: `store/assembly.ts › editComponent` applies the change, waits for the regenerated geometry and, if the
edited part (or another existing part) disappears or fails a check, puts the previous value back and shows why
(`rejectEdit`). Switching a part off on purpose is accepted.

## Release integration

`services/multipartAccess.ts` is fail-closed. Until the release-management feature registry is wired in with
`setMultipartGate(fn)`, the stage comes from `NEXT_PUBLIC_MULTIPART`:

| Value | Shows |
|---|---|
| unset / `off` | nothing (default) |
| `view` | Parts panel, exploded view, colour and material per part (public preview) |
| `export` | + STL / 3MF / ZIP downloads (planned for the official launch) |
| `full` | + dimensional controls (internal) |

Feature ids for the registry: `multipart.view`, `multipart.export`, `multipart.dimensions`. `exportMultipart()` checks
the gate itself before it does anything (tested: no geometry is requested when locked), then the export paywall
(`requestExportAccess('stl' | '3mf')`), then that the geometry is current, then the engine's export blockers and every
part's own checks. The stage decision for launch belongs to the owner (docs/release/OWNER-DECISIONS.md, item 10, on
the release branch).

At merge with release management:

1. `setMultipartGate((f) => can(f))`, `can` from `@/store/release`.
2. `registerPackageBuilder(packageBuilder({ current: () => waitForCurrentGeometry() }))` from `services/multipartExport.ts`.
3. In `services/multipartExport.ts`: `exportGeometry(design, 'multipart.export')` and
   `saveBlob(data, name, type, 'multipart.export')` are already passed; remove the casts once the types accept them.
4. `requestExportAccess('package', { parts })` may return a permit (`complete` / `cancel`) or a boolean; both work.
5. Files both branches changed, to merge by hand: `components/panels/controls.tsx`, `components/glass-ui/index.tsx`,
   `components/drawing/DrawingWorkspace.tsx`, `e2e/audit.spec.ts`.

## Export package (ZIP)

A complete case is always exported as one ZIP, `CASEVO_<Brand>_<Model>_<Project>.zip`. The list of files comes from the
parts that exist on that design; nothing empty is written. A one-piece case gives one STL.

| File | Content |
|---|---|
| `01_Main_Case_Body.stl` | body with the pockets, without the separate contours |
| `02_…stl`, `03_…stl` | one file per separate part, in print orientation, on z = 0, mm |
| `Complete_Print_Plate.3mf` (`_1`, `_2` … when one bed is not enough) | all parts as named objects with material and display colour, 6 mm apart, inside the bed (printer bed, or 220 × 220 mm) |
| `Assembled_Reference.3mf` | two or more parts only: the parts in place |
| `Component_Information.txt` | phone, project, and per part: name, colour, material, size, mass, attachment, warnings |
| `Assembly_Guide.pdf` | exploded view, parts table, print advice, assembly order, what is untested |
| `manifest.json` | format `casevo-package/1`, ids, sizes, tolerances, `physicallyTested: false` |

The export stops if the body fails its checks or a part is larger than the bed. A part that fails its own checks is left
out and listed in `leftOut`. Right before writing, every part is checked the way a strict file reader sees it; if a
surface is not closed, nothing is saved and the export permit is cancelled. The files are built from newly generated final-quality meshes of the current design.
3MF colours do not assign extruders; that is done in the slicer.

## Editing in the 2D drawing

The 2D viewer is public and unchanged. Part dimensions (contour width and height, clearance, pocket width and length)
are editable in the drawing when `multipart.dimensions` is allowed. A pocket dimension edits the clearance of its part,
so body and part are regenerated together. Case edits go through the store, part edits through `editComponent`; both
refuse an invalid value, say why and keep the last valid design. Phone hardware is never editable.

## Camera corrections

Cause of the two failing browser audit tests: they were written before the camera layout engine. They clicked shapes
the engine had disabled and exported designs it had refused. Unavailable at 0.6 mm clearance:

| Phone | Option | Reason |
|---|---|---|
| Galaxy S25 Ultra | triangle; separate lenses | hits lens 4; 0.70 mm wall between lenses |
| Galaxy S26 Ultra | separate lenses | 0.10 mm wall between lenses |
| Galaxy S23 FE | triangle; separate lenses | hits the flash; openings overlap by 0.20 mm |
| Pixel 9 Pro, Pixel 8 | separate lenses | openings overlap |
| OnePlus 13 | hexagon | 0.03 mm to the flash |

The tests now require that a disabled option gives its reason, that an offered one generates without failures, and that
a conflicting design cannot be exported. Real defects fixed in `engine/camera/layout.ts`:

* D1: at large clearances the single opening could cut through the side wall.
* D2: which features belong to the opening changed while the clearance slider moved.
* An outer lens less than 1 mm from the single opening now joins it (Galaxy S26 Ultra lens 4).
* Sliders refuse edits that create a new conflict and say why (`guardEdit`).

## Retention in rigid materials

A rigid lip holds only by what it reaches beyond the fit gap. Calculated for PLA with the wall-strain limit in the
release branch's `construction.ts`: iPhone Air −0.03 mm and Galaxy S25 Edge −0.01 mm. The check `mech-hold` refuses
export of both. Between 0 and 0.15 mm it reports "marginal": iPhone 12 family and SE 3, Galaxy S25 / S25+ / S25 FE, S26 /
S26+ / S26 FE, A36, A56 (0.11 to 0.13 mm). These need a printed sample. The 0.15 mm limit is a design rule.
Without that strain limit (this branch alone) the lip is longer, the two combinations fail the insertion-strain check
instead, and that check does not block export. The block therefore takes effect after the merge.

## Tests

* `tests/assembly.test.ts` — every built-in phone (TPU body): valid parts, stable ids, opening ids, no lens in a flash
  or sensor contour, optical clearance, ≥ 0.6 mm ledge; **mechanics on the solids**: no shared volume with the phone /
  other parts, free insertion path (12 mm travel along the insertion direction, against body + other parts), seated
  (cannot be pushed through), located (0.5 mm sideways hits the case). Rigid bodies and separate-lens mode on six
  phones incl. Galaxy S26 Ultra and S25 Ultra. Edits: colour / material / height independence, width and clearance regenerate the
  pocket, impossible method rejected, thin back falls back to glue, switched off = one-piece case, 2D dimensions.
* `tests/drawing-sync.test.ts`: 2D edits change the geometry and the exported files; invalid edits are refused.
* `tests/assembly-materials.test.ts`: PLA, PETG and TPU bodies on four phones.
* `tests/lip-retention.test.ts`: the retention rule above.
* `tests/package-launch-sweep.test.ts`: the ZIP of all 32 preview and launch phones in TPU, PETG and PLA, with and
  without separate parts. It covers a defect found on 2026-12-14: 18 of 96 multipart bodies had sliver triangles, two
  of them open edges, because the final clean-up ran at 0.1 µm instead of the 5 µm used for one-piece cases.
* `tests/camera-matrix-exhaustive.test.ts`: every shape, mode and clearance on every phone.
* `tests/assembly-export.test.ts` — five phones: every part STL, every plate of the separate 3MF (no overlaps, inside
  the bed, on z = 0), assembled 3MF (volume = sum of parts) and the ZIP, all checked by the independent validator
  `scripts/validate-mesh.mjs` (now resolves 3MF components). Export locked by the stage gate; failing geometry refused.
* `tests/assembly-fixtures.test.ts` — internal fit coupons (validated on every run); with `MULTIPART_FIXTURES=1` writes
  `docs/audit/multipart/*.zip` and `docs/audit/multipart/coupons/*.stl`.

Not tested: opening the files in a slicer (Bambu Studio / PrusaSlicer / Orca are not installed on the development
machine), and anything physical.

Results on 2026-12-14: 1062 unit tests passed, 0 failed, 3 skipped (opt-in fixture writers). Browser: camera audit 3 of 3
on the default build, `multipart.spec` on the full-stage and the default build.

## Physical testing

Nothing below has been done yet. Record every print in `docs/PHYSICAL-VALIDATION.md`.

1. **Coupons first.** Print `docs/audit/multipart/coupons/*` (pocket + part at 0.10 / 0.15 / 0.25 mm) on the target
   printer. 0.2 mm layers, 0.4 mm nozzle, no supports, part flange-down, coupon outer face down.
2. For each pair below, record: insertion force (by hand: none / light / firm / forced), whether the flange seats
   flush, play when seated (feeler gauge), whether the keys engage, removal without damage, after 10 insert/remove
   cycles: cracks, whitening, wear.
   * PLA body + PLA contour (rigid pair, `captured`)
   * TPU 95A body + PLA contour (flexible body, `captured`; then `snap`)
   * PETG body + PETG contour (rigid pair; `captured`; then `bonded` with the adhesive you would recommend)
3. Pick the clearance per pair that seats by hand without play. Only then change the defaults in
   `engine/assembly/tolerance.ts`, with the printer, material brand and date in the comment.
4. Print one full case per pair (Galaxy S26 Ultra and iPhone 16 Pro), assemble with the guide, install the phone.
   Check: nothing covers a lens or the flash; a flash photo against a dark surface shows no reflection from the
   contour; the part does not move when the phone is in; phone removal does not pull the part out.
5. Multi-material in place (`Assembled_Reference.3mf`): print once per printer family that will be recommended; note purge
   settings and whether the parts separate after printing. The side walls have the radial clearance, but a captured
   flange rests on its recess floor (zero gap), so in-place printing will most likely fuse that face: until tested,
   recommend printing parts separately and assembling them.

Until step 4 passes for a pair, the product must keep saying that the fit has not been physically tested (the Parts
panel, the guide and the manifest already do).

## Limitations

* No physical print, no slicer check.
* Edge radii per part are not adjustable.
* Galaxy S26 Ultra: the outer ring column joins the main opening, so there is no separate secondary contour.
* Individual lens rings exist only where lenses are ≥ 3 mm apart (separate-lens mode).
* Snap and bonded joints are offered by rule; their retention is not quantified.
* The assembled 3MF places parts in contact where they bear on each other (flange on recess floor); printed in place
  they may fuse there.
* Parts inherit the camera protection height of the integrated lip they replace.
