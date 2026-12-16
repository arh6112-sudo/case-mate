# Multipart cases

A case can be printed as separate parts: the main body plus camera contours, lens rings, flash and sensor contours, each
its own closed solid with its own colour and material. This document describes how that works, what is tested, and what
is not.

Status: built and tested digitally. **No part has been printed.** Fit, hold and repeated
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
| Main camera contour | `main-contour` | the camera module / combined opening has room for a contour |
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

### Contours next to the edge of the case

A contour is always a closed ring of constant width around the opening. Where the camera sits close to the edge of the phone, the
rounded edge of the back is filled up to a full-thickness shoulder under the ring. If the ring or its pocket needs more room than
there is, the case grows locally past its outline: by up to 1.2 mm for the ring and 1.8 mm for the pocket of a separate part,
tapering back into the side wall. Phone dimensions are never changed. Beside a flash the ring stays closed at its base and is bevelled at 45°.

* `captured` needs the whole part to pass inside the side wall and the screen lip. On phones with the camera near the edge it does not
  fit (34 of 92 in hard materials), so the part goes in from outside: `snap` in a flexible body, `bonded` (glue) in a hard one.
* The check `camera-contour` measures the finished solids: a band 0.05 to 0.8 mm from the opening must be material all round (98 %).
  An open ring fails "Geometry valid" and blocks the export, even when the mesh is watertight.
* Until main dbf85c7 contours were cut off where the back starts to round over, and left out beside a flash. 41 phones had an open ring.
  Every combination of 92 phones, 6 styles, 7 materials and both constructions is listed in `docs/compatibility/camera-contours.csv`.

* A glued ring only needs its hidden collar to stay in place while the glue sets. Where the collar would push the case further out than the
  ring itself, it is left out. With hard materials a separate ring therefore widens the case as little as a
  one-piece rim: at most 0.65 mm with the standard walls and 0.85 mm with the thin Slim style.
* Whether glue is needed is decided in one place, `engine/assembly/adhesive.ts`, and shown in the Parts panel, the export window, the parts list,
  the assembly guide and the manifest. A joint without glue is being tested: [RING-JOINTS.md](RING-JOINTS.md).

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

`services/multipartAccess.ts` asks the release registry (`can()` in `store/release.ts`); there is no separate switch.

| Feature | Opens |
|---|---|
| `multipart.view` | public preview: parts, exploded view, colour and released material per part |
| `multipart.export` | goal 1 **and** administrator approval: ZIP package, multipart 3MF, STL per part |
| `multipart.dimensions` | goal 2 **and** administrator approval: height, width, clearance, attachment |

Every download checks, in this order: the feature, the design and the phone (`assertExportable`), the export permit on the
server (`package` = complete case, `part` = one component), that the geometry is current, the engine's export blockers,
and that every final mesh is closed. The permit is completed after the file was saved and cancelled on any error.
`components/export/PackageCard.tsx` registers the package builder for the export center.

## Export package (ZIP)

The construction is chosen with **One-piece case / Separate parts** in the export center, the Material tab and the parts panel. It is one
setting (`design.assembly.enabled`), from which the 3D view, the drawing and every file are made. The ZIP says which one it is:

```
CASEVO_..._One_Piece.zip              CASEVO_..._Separate_Parts.zip
  One_Piece_Case_TPU95A.stl             Printable_Parts_STL/01_Main_Case_Body_TPU95A.stl, 02_Main_Camera_Contour_PETG.stl ...
  One_Piece_Case_TPU95A.3mf             Printable_Parts_3MF/  the same parts, one 3MF each, with colour and material
  Component_Information.txt             Print_Plates/         extra: the parts laid out, never two materials on one plate
  Assembly_Guide.pdf                    Assembly_Reference/   all parts in place, to look at only
  manifest.json                         Component_Information.txt, Assembly_Guide.pdf, manifest.json
```

* Every part has its own file, also when all parts use one material.
* A package is complete or it is not written. If one part fails a check or does not fit the printer, the reason is shown.
* If a phone has no part that can be printed separately, "Separate parts" is refused with the reason. It never falls back to the whole case.
* Right before writing: the parts in final quality must be the parts of the 3D view, and every surface must be closed.
* `manifest.json` (`casevo-package/2`): construction and, per part, files, material, colour, quantity, print settings, assembly instructions and
  the transform from the file back to its place in the case.
* New kinds of parts (a backplate, an accessory) need a component in `planAssembly()`. Files, plates, documents and checks follow from the list.

**Why this changed (16 December 2026).** The owner received a ZIP with the whole case as one model and expected separate parts. The design was
still one-piece: the only switch was in a floating panel labelled "Separate parts" even when it was off, the export center did not show the
setting, and both constructions used the same title and the file name `01_Main_Case_Body.stl`. The toolbar button "Exploded view" also worked on a
one-piece case. It now pulls apart the exported parts; on a one-piece case it is called "Lift the phone out".

`tests/separate-parts-export.test.ts` reads the ZIP back: each part once, nothing of it in the body as well, and together the one-piece case.
`e2e/separate-parts.spec.ts` repeats the owner's path with clicks and also runs on the live site.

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

A rigid lip holds only by what it reaches beyond the fit gap. `mech-hold` refuses PLA export for iPhone Air and Galaxy S25
Edge. PLA, ABS and ASA cases have a lip on the top and bottom end only. Spring arms are an experimental option and are never added automatically.
Phones, numbers, cause and open points: [PLA-RETENTION.md](PLA-RETENTION.md).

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
* `tests/assembly-fixtures.test.ts`: test pieces, example packages and the attachment review, validated on every run. With
  `MULTIPART_FIXTURES=1` it writes them to `docs/audit/multipart`.
* `tests/spring-arms.test.ts`, `tests/drawing-edit-types.test.ts`, `tests/samsung-sheets.test.ts`: PLA arms, each kind of 2D edit,
  Samsung profiles against the drawings.

The 3MF files were opened and sliced in OrcaSlicer and PrusaSlicer on 2026-12-15, and opened in Bambu Studio ([SLICERS.md](SLICERS.md)); test kit: [SLICER-RESULTS.md](physical-testing/SLICER-RESULTS.md).
Not tested: anything physical.

Results on 2026-12-14: 1062 unit tests passed, 0 failed, 3 skipped (opt-in fixture writers). Browser: camera audit 3 of 3
on the default build, `multipart.spec` on the full-stage and the default build.

## Physical testing

Nothing has been printed yet. The kit is `docs/audit/multipart/CASEVO_Physical_Test_Kit.zip` (instructions, result table, all
samples); its instructions are [physical-testing/TESTING.md](physical-testing/TESTING.md). For the example packages in
`docs/audit/multipart/examples` there is a [slicer checklist](physical-testing/SLICER-CHECKLIST.md).

Change the clearances in `engine/assembly/tolerance.ts` only after a pair of materials has passed, with printer, filament brand and
date in the comment. Then print one full case per pair, with a flash photo against a dark surface. Until that passes, the
product must keep saying that the fit has not been physically tested.

## Limitations

* No physical print.
* Edge radii per part are not adjustable.
* Galaxy S26 Ultra: the outer ring column joins the main opening, so there is no separate secondary contour.
* Individual lens rings exist only where lenses are ≥ 3 mm apart (separate-lens mode).
* Snap and bonded joints are offered by rule; their retention is not quantified.
* The assembled 3MF places parts in contact where they bear on each other (flange on recess floor); printed in place
  they may fuse there.
* Parts inherit the camera protection height of the integrated lip they replace.
