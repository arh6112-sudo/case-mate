# Downloads

Every file is built in the browser from the current design. Nothing is uploaded, so downloads work without an account and without a server.

**Policy (owner, 2026-12-14):** in the public preview every implemented format is free, for guests and for signed-in users. Nobody is asked for an account, a payment or payment details. `tests/preview-exports.test.ts` fails if that changes.

## Formats

| Format | Group | Contents | Code |
| --- | --- | --- | --- |
| ZIP, complete case | Printing | one STL per part, the print plate as 3MF, component information, assembly guide (PDF) | `services/multipartExport.ts`, `engine/export/package.ts` |
| 3MF | Printing | one-piece case: one object with one named part per filament colour ([SLICERS.md](SLICERS.md)) | `engine/export/threemf.ts` |
| STL | Printing | one-piece case, one closed solid in mm | `engine/export/stl.ts` |
| 3MF, parts laid out / assembled | Printing | separate parts with colour and material, on the plate or in place | `engine/export/multipart.ts` |
| STL per part | Printing | one part, turned for printing | `engine/export/multipart.ts` |
| OBJ + MTL (ZIP) | 3D models | final geometry with colours; separate parts also one by one | `engine/export/obj.ts` |
| GLB | 3D models | assembled case with materials, for viewing | `engine/export/glb.ts` |
| PDF, SVG, DXF, PNG | Drawings | dimensioned views; DXF is 1:1 in mm | `components/drawing/exportDrawing.ts`, `engine/drawing/export/` |
| PNG | Images | the 3D view as it is on screen | `engine/rendering/bridge.ts` |
| `.casevo.json` | Project | the editable design; can be opened again | `engine/export/project.ts` |

Implemented, but part of tools that are not released: calibration prints (STL, 3MF) and custom phone profiles (JSON).

Never implemented, and therefore not offered: **STEP**, text glTF, JPEG. STEP describes exact CAD surfaces. The engine calculates a triangle mesh, so a real STEP file needs a different geometry kernel; a renamed mesh would not be one.

## Why downloads did not work before

No exporter was missing. Three locks were stacked:

1. The release registry assigned downloads to goal 1 or to no goal, and the site is at stage 0.
2. The export permit was refused unless the payment system was switched on and confirmed.
3. Phones with estimated dimensions are blocked for printing files. **This is a safety rule and stays.**

Locks 1 and 2 are now open through the registry (`data/release/features.ts`) and the release setting `exportAccess`. No download goes around them. Two faults were corrected on the way: the OBJ of a case with separate parts contained only the main body, and the GLB depended on what was visible on screen.

## Order of every download

release gate and phone rule → wait for the geometry of the current design → manufacturing checks → build in final quality → check the finished file (`engine/export/verify.ts`) → permit → save.

One download runs at a time (`store/exports.ts`). A failure shows its reason and a button to try again. "Downloaded" appears only after the file was handed to the browser.

Printing files and OBJ stay blocked when a check fails (open mesh, part too thin, a material that cannot hold the phone, and so on), and for phones whose dimensions are estimates. Drawings, pictures, GLB and the project file stay available then.

## The setting `exportAccess`

Part of the release state (`data/release/state.ts`, table `release_state`, page `/admin`).

| Value | Downloads need |
| --- | --- |
| `open` (default) | nothing |
| `account` | a signed-in account, no payment |
| `metered` | a plan or purchase, checked by the server (`docs/PAYMENTS.md`) |

Reaching goal 1, or switching checkout on, does not change it. For the commercial launch an administrator has to choose `metered` on purpose.

## Checks

- `tests/preview-exports.test.ts`, `package-export`, `export`, `qa-export`, `drawing-export`
- `e2e/exports.spec.ts`: downloads every format in a real browser and opens it without the product's code. STL and 3MF go through `scripts/validate-mesh.mjs`. The files stay in `test-results/exports/`.
- Not checked: opening the files in slicers or CAD programs, and test prints.
