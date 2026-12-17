# Compatibility of phones, materials and case styles

`matrix.csv` lists all 3864 combinations: 92 phones × 7 materials × 6 styles, each with the default settings of its style. Every
one was generated and run through the automatic checks.

| Class | Meaning |
|---|---|
| Computationally validated | Geometry and mechanics checks pass. Nothing more: not printed, not fitted. |
| Physically validated | A printed case was fitted to the phone and recorded in `docs/physical-testing/Test_results.csv`. |
| Experimental | Can be exported, but a calculation is marginal or the construction is unproven. |
| Unsupported | The app blocks the export. |

## Result

| Material | Computationally validated | Experimental | Unsupported | Physically validated |
|---|---|---|---|---|
| TPU 85A | 552 | 0 | 0 | 0 |
| TPU 95A | 540 | 12 | 0 | 0 |
| ABS | 251 | 301 | 0 | 0 |
| ASA | 251 | 301 | 0 | 0 |
| PLA | 67 | 473 | 12 | 0 |
| PETG | 0 | 552 | 0 | 0 |
| Nylon | 0 | 552 | 0 | 0 |
| **All** | **1661** | **2191** | **12** | **0** |

* **Unsupported:** iPhone Air and Galaxy S25 Edge in PLA, all six styles. [Why, and the two-piece alternative](../PLA-RETENTION.md).
* **Experimental, PLA:** mostly because the end wall uses 60 to 88 % of the strain limit, or more than 45 % of a side wall is open.
* **Experimental, PETG and nylon:** lips around the corners, which the insertion simulation doubts.
* **Experimental, TPU 95A:** Galaxy S25 Ultra and S24 Ultra. Their tight corners stretch the lip more.

## Read this before using the numbers

* The phone matters as much as the case. Column `phone_data` says where its dimensions come from. 26 phones are
  `dimension-verified`, 66 are `demonstration`: for those, a validated case fits the stored dimensions, not necessarily the phone.
* Installation force is not part of the checks. For PLA it may be high, see the retention document.
* Column `supports` is "yes" for nearly all: the lip and openings overhang, and a raised camera rim lifts the back off the bed.
* Column `reasons`: `mech-crack` 60 to 100 % of the strain limit; `mech-insertion` above 80 %; `mech-sidewall` more than 45 % of a side
  open; `corner-lips` hard lip around the corners; `mech-hold` phone not held.

Regenerate: run `tests/compat-matrix.test.ts` with `COMPAT_MATRIX=1` and `COMPAT_SHARD=0/5` to `4/5`, then `node scripts/compat-matrix-doc.mjs`.

# Camera protection

`camera-protection.csv` has one row per phone, measured on the finished PLA solids, as one piece and with separate camera parts.

| Question | Result for all 92 phones |
|---|---|
| Rim above the highest lens ring | 0.60 to 0.80 mm |
| Clearance around the camera | 0.50 to 0.80 mm |
| Flash | Light leaves freely up to at least 45° to every side. **Corrected:** seven phones were below that (Galaxy S26 and S26+ 38°, OnePlus 13 39°, OnePlus 12 41°, Galaxy S25 Edge and OnePlus 12R 42°, OnePlus 11 44°). Their rim now has a bevel next to the flash. |
| Wide-angle camera, 120° picture | No rim in the picture as long as the lens opening lies no deeper than 2.0 mm below its ring (most phones: more than 3 mm). One exception, lens 4 of the Galaxy S26 Ultra. |
| Sensors | Free to at least 57° |
| Thinnest part of the one-piece rim | 1.0 mm (beside a flash bevel or a sharp corner). With default settings the rim is 1.6 mm wide. |
| Separate parts | 0.15 mm gap, 0.60 mm of case behind the flange, on all phones |

* **Galaxy S26 Ultra, lens 4** (right column) sits 2.9 mm lower than the three main lenses, next to the 5.04 mm rim. Light reaches it freely
  up to nearly 60°. The drawing does not name the lenses. If lens 4 is the telephoto camera, as on the S25 Ultra, this is far more than it needs. Check it in test E1.
* **The taller Samsung rims** (S26, S26+, S26 Ultra) therefore do not limit the cameras in the calculation. Whether a 45° bevel is
  enough for an evenly lit wide-angle flash photo needs a photo.
* **Open rims: corrected on 2026-12-16.** On 34 phones the rim was open on the side next to the case edge, and on 7 more the separate part was
  open beside the flash. This page used to list that as a limit. It was a fault: the rim was cut off where the back starts to round over.
  All rims are closed now. The case has a shoulder under the rim there and, on some phones, stands out locally by up to 1.25 mm (one piece),
  0.85 mm (separate parts, hard body) or 1.8 mm (separate parts, TPU body). All 7728 combinations are in [camera-contours.csv](camera-contours.csv), pictures of all 41 phones in [before-after.jpg](../audit/camera-contours/before-after.jpg). Calculated; not printed.

## Are 0.85 mm walls strong enough?

Printable, but not durable enough to recommend.

* A 0.4 mm nozzle lays two lines of about 0.42 mm. With a 0.6 mm nozzle only one line fits, and the part may fail.
* Two lines have no inner wall. A contour of this kind stands 2 to 5 mm high and takes the knocks when the phone is put down. In PLA it can split between layers.
* 50 of the 92 phones have a separate part with 0.85 or 0.90 mm at its narrowest place, mostly where the camera is close to the case edge
  or to the flash. On the phones whose part goes in from outside this is the collar hidden in the back; the visible ring is 1.6 mm wide.
* Recommendation: 0.4 mm nozzle only. PETG or TPU for such parts, not PLA. Where the camera may take knocks, use the
  one-piece rim, which is joined to the back along its whole length. A wall of 1.2 mm (three lines) is the target for any new contour shape.

## Separate camera rings

Which joint each phone and material pair gets, whether it needs glue, and what is not supported: [ring-joints.md](ring-joints.md), all 5292 pairs in
[ring-joints.csv](ring-joints.csv). Physical validation: Not tested, for all of them.
