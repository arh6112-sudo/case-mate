# Camera geometry

## Root cause of the Android camera-hole interference (before this change)

The baseline is in `docs/audit/baseline-camera-wall-repro.txt`. Several causes combined:

1. **Implicit merging.** `case.ts` joined every lens hole with `CrossSection.union` (separate mode). It also merged flash and sensor holes into the camera hole whenever any part of them stuck out. Overlapping holes therefore became one malformed hole without any warning.
2. **No separating-wall check.** In separate mode each lens hole was grown by a fixed +0.6 mm (+1.0 mm with a lens protector). Nothing compared the material left between holes with anything printable. Raising the clearance or the protector setting grew every hole at once, so a neighbour visibly "changed" when one setting changed.
3. **Bounding box for ring phones.** On ring-layout phones (S-Ultra), the fitted opening was the lens cluster's bounding box. It swallowed or nicked the flash and laser-AF sensor that sit between the rings.
4. **Flash under the lip.** Back features were cut only if they lay "outside" the opening, with no check against the opening or the raised lip. A flash could end up partly under the pill lip (S26).
5. **Over-large triangle.** The triangle shape was the minimal triangle around the bounding rectangle (2× its area), so it always over-extended.
6. **Profile data.** Some profiles have physically overlapping hardware: the Pixel 9/10 visor template, and S23 FE rings closer than their diameter. The phone-data workstream corrected these. The engine now reports such data as `hardware-overlap` and does not hide it.

## Architecture now

`engine/camera/layout.ts` (pure TypeScript) is the single source of camera geometry.

- `cameraComponents(phone)`: hardware with stable ids (`module`, `lens-n`, `flash-n`, `sensor-n`, `mic-n`). It reads only the phone profile; no case setting ever moves hardware.
- `resolveCameraLayout(design, phone, material, printer)`: returns openings with **exact convex outline polygons** (back frame), raised surrounds, and conflicts.
  - `case.ts` cuts exactly these polygons (a module opening that reaches past the flat back is grown by 0.0173 mm so its walls never land on the shell's tessellated edge rounding), so validation, the 2D drawing, the 3D view and the STL/3MF exports share one geometry.
  - Every outline is convex (circle, rounded rectangle, pill, rounded triangle or hexagon, hull of hardware), so clipping, offsetting and distances are exact (`engine/camera/geom2d.ts`).
  - Circles are circumscribed polygons (72 segments), so a cut always contains the true circle.
- **Single opening mode:** one module opening of the chosen shape, trimmed at the flat back but always clearing the hardware.
  - A back feature joins the module opening if its centre lies inside the shape, or if its **hardware** is within 3 mm of the cluster hardware (transitive).
  - Membership depends only on hardware, so editing a clearance never changes which openings exist.
- **Separate mode:** one opening per lens, flash, sensor and mic. The module sits in an inner pocket under a raised plate. Optional per-lens rings can stand higher than the plate.
- **Individual mode** (`design.camera.adjust = 'individual'`): per-opening overrides for diameter, width/height, clearance, offset, shape, rotation, corner radius, protection, surround width and edge break (a 45° chamfer on round openings).
- **Combined openings** (`design.camera.combined`): the only way two openings merge. Each one is an explicit user choice, cut as the hull of its members.

### Conflicts

| Kind | Severity | Rule |
| --- | --- | --- |
| `opening-overlap` | error | boundary distance < 0 (analytic for two circles: centre distance − radii; otherwise SAT / segment distance) |
| `min-wall` | error | 0 ≤ distance < minimum wall |
| `enclosure` | error | opening clears its own hardware by < 0.05 mm |
| `edge` | error | opening (other than the trimmed module) runs past the flat back into the floor fillet |
| `keepout` | warning | raised surround overlaps a flash / sensor opening |
| `hardware-overlap` | warning | profile hardware physically overlaps (data problem) |

The minimum wall is max(two extrusion lines = 2 × 1.125 × nozzle, ½ × the material's minimum wall). That gives 0.90 mm for a 0.4 mm nozzle. It is a manufacturing rule of thumb so the web prints as a continuous wall. It is not a proof of strength.

### Edits, ranges and availability

- `store.setValue` → `guardEdit` rejects any edit that introduces an error conflict, so the last valid design is kept.
- `cameraFieldRange` finds the allowed range by bisection on the real layout and names the limiting conflict.
- `cameraShapeAvailability` disables shapes that conflict, or that would lose more than 30% at the edge. `cameraModeAvailability` does the same for single and separate mode.

### Export

The pipeline returns the same layout as `EngineResult.camera`, and validation adds `camera-conflicts`. `exportBlockers(result)` lists failed geometry/manufacturing checks; camera conflicts make it non-empty, so STL/3MF export must be refused. Unverified phone profiles stay visible as warnings and do not block.

## Physical verification still required

All of this is geometric. Lens, flash and sensor positions on Android profiles are estimates, so print the camera calibration coupon before trusting them. The minimum-wall rule and the edge-break chamfer have not been print-tested.
