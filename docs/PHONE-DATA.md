# Phone data: sources, levels and audit

This document covers the phone profile database (`data/phones/**`): where the numbers come from, how much they can be trusted, what was corrected in the December 2026 camera audit, and what still needs physical measurement.

## Source policy

1. **Never fabricate verified data.** A number is only labelled as coming from an official drawing or a measurement when it does. Everything else is labelled *estimated*.
2. **Never upgrade automatically.** `verification` and `dataStatus` are set by hand in the data files. No code path raises them, and custom profiles are always `demonstration`.
3. **Estimates must be physically possible.** An estimated layout may be wrong, but it may not describe hardware that cannot exist (overlapping lenses, a flash straddling the island edge, a sensor off the back). `hardwareErrors()` in `engine/validation/phoneProfile.ts` enforces this for built-in and custom profiles alike, and `tests/camera-hardware.test.ts` runs it on every profile.
4. **Structure before position.** Where no drawing exists, the camera *structure* (island vs. separate rings, lens count and arrangement, what sits on or beside the island) follows the product design. *Positions and diameters* are estimates scaled to the published body size.
5. **Record sources.** `sources` lists documents backing the whole profile. `groupSources` lists them per data group. URLs are recorded only for documents actually used.

## Verification levels (`verification`)

| Level | Meaning | Profiles |
| --- | --- | --- |
| `demonstration` | Estimated or incomplete mechanical dimensions | All Android profiles, iPhone 11 family, all custom profiles |
| `dimension-verified` | Backed by an official dimensioned drawing or a measurement report | 26 iPhones (Apple Accessory Design Guidelines drawings) |
| `print-tested` | Documented print, installation, removal and retention tests | None |

## Per-group provenance (`dataStatus`)

Optional on the schema; present on every built-in profile. Each of `body`, `camera`, `buttons` and `ports` is one of:

| Value | Meaning |
| --- | --- |
| `official-drawing` | Taken from the manufacturer's dimensioned accessory drawing |
| `published-spec` | Taken from the manufacturer's published specification (overall width / height / depth only) |
| `measured` | Measured on a physical phone with a documented method |
| `estimated` | Estimated from the product design, scaled to the published body |

Current state:

| Profiles | body | camera | buttons | ports |
| --- | --- | --- | --- | --- |
| 26 drawn iPhones | official-drawing | official-drawing | official-drawing | official-drawing |
| iPhone 11 / 11 Pro / 11 Pro Max | published-spec | estimated | estimated | estimated |
| All Android | published-spec | estimated | estimated | estimated |

For the drawn iPhones, the plan-view corner radius and the side-edge radius are still estimates. Apple's drawings define a continuous-curvature outline, not a single radius. `sourceNote` says so on every profile.

Android `published-spec` values come from the manufacturers' specification pages. The page URLs were not recorded when the profiles were created, so `groupSources.body` is left empty rather than filled with unchecked links.

## Samsung accessory reference guides (`accessoryGuide`)

Added 2026-12-05 from four Samsung accessory documents supplied by the user (`data/phones/samsung-guides.ts`):

| Document | Models |
| --- | --- |
| Reference doc for accessories, S25 series (sheets 2025-01-13) | S25, S25+, S25 Ultra, S25 Edge |
| Reference doc for accessories, S25 FE (2025-01-13) | S25 FE |
| MPP Cover Guide, S26 series (2025-12-24) | S26, S26+, S26 Ultra |
| S26FE Series reference design guide R14 (2025-12-24) | S26 FE |

Every value is transcribed **as printed**; nothing is scaled off the drawings:

- NFC antenna area centre and wireless-charging coil centre (Ø42): distance from the top and from the right-hand edge, looking at the back. They are converted to the back frame as `u = W/2 − fromRight`, `v = H/2 − fromTop`.
- Magnetic (MPP / Qi2) cover guide: d_shift (magnet centre below the device centre, which becomes `magnetCenter = [0, −d_shift]`), θ_tilt, cover thickness d_z,1, magnet-to-surface d_z,2, air gap / d_z,3 + d_z,air, the 16-piece ring with magnet A / B radii, widths, thicknesses, angles, grades, finishes and magnetisation, zone widths W_m,* and θ_d,A, adhesive, stack T_tt, the SPCC shield, and the S26 FE silicone variant.
- The drawing notes (do not block ports, holes, camera or flash; no metal over the NFC antenna or the coil).

Cross-check: on all nine models the coil centre equals the body centre shifted down by d_shift, to within 0.06 mm (`tests/samsung-guides.test.ts`). That confirms the published body width and height, including the S26 FE, which previously had no official source.

Where it is used: the magnetic case style cuts its recess from the guide's magnet and shield envelope (±0.15 mm) at `magnetCenter`. It warns when the back leaves d_z,1, when the floor leaves d_z,2, or when the recess is shallower than T_tt. The Style panel lists the values and offers an *Apply guide* button.

Not changed: the drawings do not dimension the camera, flash, rear microphone, buttons or ports, so those groups stay `estimated` and `verification` stays `demonstration`. As printed, the S26 FE sheet gives θ_B,m = 8.4° and θ_d,A = 22.8°, where the S26 sheet gives 22.5° for both. They are recorded unchanged.

**Galaxy S25 Ultra camera (2026-12-05, after a user report that it did not look right).** The sheets are vector drawings at 1:1: the printed 84.41 mm and 22.00 mm dimensions span exactly that distance at 72/25.4 pt per mm, and the body outline measures 77.65 × 162.82 mm. The camera was measured from that geometry, ±0.05 mm. Back view, x from the left, y from the top:

| Part | Centre (x, y) | Ø | Height above back |
| --- | --- | --- | --- |
| lens-1 / lens-2 / lens-3 (column) | 14.18, 14.18 / 32.43 / 50.68 | 16.35 | 2.45 (side views) |
| sensor-1 (laser-AF ring, two windows per Detail 'A') | 30.98, 14.18 | 9.72 | 1.55 |
| flash-1 | 30.98, 23.30 | 3.90 | flush |
| lens-4 (periscope ring, level with lens 2) | 30.98, 32.43 | 9.72 | 1.55 |

The earlier estimate had 15.5 mm rings at a 16.5 mm pitch, the flash top right, a sensor below it and the periscope at y = 40.5, with a 1.8 mm bump. Its camera group is now `official-drawing` (measured from the drawing; the sheet prints no camera dimensions). Buttons and ports stay estimated, and the profile stays `demonstration`. The other eight sheets can be measured the same way.

## Per-component hardware fields

`camera.lenses[]` and `backFeatures[]` accept optional `id`, `protrusion` (mm proud of the flat back) and `rotation` (degrees, back frame). All built-in profiles set them explicitly:

- **Ids** follow docs/CONTRACT.md: `lens-1..n` in `camera.lenses` order, outside lenses continue the lens numbering, then `flash-1..`, `sensor-1..`, `mic-1..`. Ids are written into the data, so reordering a profile later cannot silently re-key a user's per-opening overrides.
- **Protrusion**: lenses take the camera `bump`. Flash, sensor and microphone windows take the plate height when they sit on the island, and 0 (flush) when they sit beside it. These values are derived, not measured, for every profile except where an Apple drawing gives the plate height.

## Plausibility rules (`hardwareErrors`)

| Rule | Threshold |
| --- | --- |
| Separate camera parts (lens, flash, sensor, microphone) do not overlap or touch | gap ≥ 0.5 mm (`MIN_HARDWARE_GAP`) |
| Each part lies on the flat back | ≥ max(0.5, edge radius / 2) mm inside the body outline |
| A back feature is either on the island or clearly beside it | fully inside, or ≥ 0.5 mm outside the island outline |
| A lens listed as *outside* really is outside the island | ≥ 0.5 mm outside |
| Component ids are unique | — |
| Buttons on one side do not overlap | error (was a warning) |
| Bottom openings closer than 0.5 mm | warning: they are case-opening sizes and simply merge into one cutout |

These are data errors: no case setting can fix them, so the custom phone editor (`/phones/new`) shows them on the offending component row and refuses to save.

## December 2026 camera audit

Method: the rules above were run over all 93 profiles, followed by a review of the minimum hardware gap per phone, duplicated camera layouts across models, and the case-wall reproduction in `docs/audit/baseline-camera-wall-repro.txt`.

| Phone(s) | Problem | Correction | Status |
| --- | --- | --- | --- |
| Pixel 9 Pro, 10 Pro, 10 (72 mm body) | Third lens overlapped the flash by 0.30 mm and the sensor by 0.05 mm (`pixelVisor` put the flash/sensor stack 11 mm from the visor end with a 13 mm lens pitch) | Lens pitch 13.5 mm (centres x0+9.5 / 23 / 36.5); flash and sensor stack 8 mm from the visor end. Gap lens-3 → flash now > 1 mm | Fixed, still `demonstration` |
| Pixel 9 Pro XL, 10 Pro XL (76.6 mm) | Same template; no overlap only because the body is wider | Same template change | Fixed, still `demonstration` |
| iPhone 11, 11 Pro, 11 Pro Max | No flash or rear microphone in the profile, so a case would have covered the flash | Estimated flash and microphone positions added (11 Pro: lens triangle, flash top right, mic bottom right; 11: lens column, flash and mic to the right) | Fixed, estimated, `demonstration` |
| 26 drawn iPhones | Bottom acoustic-hole groups overlap the USB-C / Lightning *case opening* (opening widths include allowance) | No data change: these are opening sizes from the drawing. Reported as a warning; the openings merge | By design |
| All profiles | No stable component ids | Explicit `id` on every lens and back feature | Fixed |
| All profiles | No per-group provenance | `dataStatus` (+ `groupSources` for drawn iPhones) | Fixed |

Checked and **not** changed, because there is no source that justifies a different number:

- **Pixel 9 Pro / 10 Pro / 10** share one estimated camera layout. **Pixel 9 Pro XL / 10 Pro XL** share another. Their published bodies are identical, and no dimensioned drawing shows the cameras differ. They will diverge once measured.
- **Galaxy S23–S25 (+ / FE, A5x)** use the ring-column template with model-specific pitch and diameter. **S23 FE** has the tightest spacing (1.0 mm between rings). That is physically possible, but separate lens holes are only buildable with very small clearances, which is now a case-geometry decision (see below).
- **Pixel 7 / 7 Pro / 8 / 8 Pro** lens rings are 0.5 mm apart. On the real phones they sit in one shared window on the bar. Separate per-lens holes are not buildable there, so the case has to use a combined opening.
- **Edge 50 / Edge 50 Ultra** and **Galaxy A36 / A56** share their estimated camera layouts, and **OnePlus 12 / 12R** differ by only 1 mm. All of them are flagged for measurement.

### Case-geometry findings handed to the geometry workstream

The baseline reproduction shows negative or sub-minimum walls between *case openings* in separate-lens mode on many phones. Those are case-generation problems, not data problems: the old engine grew every lens hole by a fixed 0.6 mm (1.0 mm with a lens protector) without checking the wall between holes. The hardware itself is now guaranteed to keep ≥ 0.5 mm between parts. Whether separate holes fit depends on clearance, material and nozzle. That check is computed by `resolveCameraLayout` (engine/camera/**).

## Architecture fixtures

`data/phones/fixtures.ts` exports `CAMERA_FIXTURES`, one representative profile per camera architecture, for the camera regression matrix and the visual suite:

| Architecture | Phone |
| --- | --- |
| vertical ring column | Galaxy S25 |
| horizontal row | OnePlus 13s |
| triangular | iPhone 16 Pro (drawing) |
| rectangular island | Edge 50 |
| square island | Xiaomi 15 |
| full-width bar | Pixel 8 Pro |
| horizontal visor | Pixel 9 Pro |
| vertical pill (flash outside) | Galaxy S26 |
| circular module | OnePlus 13 |
| asymmetric | Redmi Note 13 Pro+ |
| separated groups (island + outside lenses and flash) | Galaxy S26 Ultra (camera positions measured from a product render, ±0.8 mm; corrected 2026-12-04 after a user report: the earlier estimate had a large periscope ring where the phone has none) |
| flash outside (drawing) | iPhone 17 |
| sensor openings | Galaxy S25 Ultra |
| single lens | iPhone 16e |
| edge contour | Galaxy S22 |
| tight lens spacing | Galaxy S23 FE |
| custom | synthetic `fixture-custom-asymmetric` (right-hand island, outside lens, flash and sensor below) |

## What stays estimated, and how to measure it

Every Android camera, button and port position, every corner and edge radius, the iPhone 11 family, and all `protrusion` values except where an Apple drawing gives the plate height are estimates. To promote a profile to `measured`:

1. **Body**: digital callipers on the bare phone (no case, no protector). Width and height at the widest point; thickness at the frame, excluding the camera. Three readings each; record the mean and the spread.
2. **Camera hardware**: for each lens, flash, sensor and microphone, measure the centre relative to the middle of the back (right and up positive, looking at the back) and the outer diameter of its ring or window. Measure protrusion from the flat back with a depth gauge. A flatbed scan at ≥ 600 dpi with a ruler in frame, measured in an image editor, is an acceptable alternative for positions (±0.1 mm).
3. **Buttons and ports**: centre distance from the top edge (buttons) or from the middle (ports), plus length, width and height.
4. **Record**: put the method, instrument, date and uncertainty in `sourceNote`; set `uncertainty`; set the measured groups in `dataStatus` to `measured`; add the measurement report to `groupSources`.
5. **Confirm on a print**: print the camera calibration coupon (`docs/CALIBRATION.md`) and check every opening against the phone before trusting the profile. `print-tested` additionally requires a documented full-case print, installation, removal and retention test for a stated material and printer.
