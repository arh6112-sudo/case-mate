# Mechanical report, phase 2

2026-12-15. Branch `ws/mechanical`, compared with the live version `60d1136`.

**No part has been printed and no phone has been measured.** Each section says how its result was obtained: calculated, automated
geometry check, or slicer.

## Decisions for the owner

1. **Print before recommending hard cases.** The shortest useful run is about 45 g: A1, one D1, one E1, H1 of the [test kit](physical-testing/TESTING.md).
   The main question is how much force a one-piece PLA case needs.
2. **PETG and nylon:** keep the lip around the corners, or use the lip PLA has now? Sample D4 decides.
3. **iPhone Air and Galaxy S25 Edge in PLA** stay blocked. If H1 passes, the two-piece case can become a product option.
4. **Separate camera parts with 0.85 mm walls:** printable, not durable. Recommend PETG or TPU for them, not PLA.

## What changes for customers

| Change | Where | Basis |
|---|---|---|
| Galaxy S26 and S26+: camera rim 0.86 mm higher. The old rim ended about 0.26 mm below the lenses. Files exported earlier for these two phones should not be used. | all materials | Samsung's drawing |
| Galaxy S26 Ultra: main rings 4.44 mm, island 2.65 mm confirmed | no change | Samsung's drawing |
| PLA, ABS, ASA: lip on the top and bottom end only, none at the corners | all phones | calculated and simulated |
| Camera rim bevelled next to the flash | 7 phones: S26, S26+, S25 Edge, OnePlus 11, 12, 12R, 13 | geometry check |
| Fins thinner than a printed line removed from the camera rim | 34 phones | geometry check |
| Spring arms only when chosen, marked experimental | hard materials | – |

## Details

| Topic | Document |
|---|---|
| Retention mechanisms, two-piece case, construction per material, plastic used | [PLA-RETENTION.md](PLA-RETENTION.md) |
| Matrix of 92 phones × 7 materials × 6 styles, camera protection per phone, judgement on thin walls | [compatibility/README.md](compatibility/README.md) |
| Samsung heights and their evidence | [SAMSUNG-MEASUREMENTS.md](SAMSUNG-MEASUREMENTS.md), [samsung/README.md](samsung/README.md) |
| Test kit | `docs/audit/multipart/CASEVO_Physical_Test_Kit.zip`, [TESTING.md](physical-testing/TESTING.md) |
| Slicer results | [SLICER-RESULTS.md](physical-testing/SLICER-RESULTS.md) |

## Calculated

* 3864 combinations: 1661 computationally validated, 2191 experimental, 12 unsupported, **0 physically validated**.
* Unsupported: iPhone Air and Galaxy S25 Edge in PLA, all six styles.
* The formerly marginal PLA cases (five iPhones in Rugged, three in Bumper) now keep 0.15 mm of lip over the phone. They stay experimental, because the
  end wall works at 71 to 79 % of its strain limit.
* Two-piece prototype for the two blocked phones: 0.40 mm hold, 0.4 to 0.7 % strain, 17 to 19 % more plastic.

## Automated geometry checks

**Before and after, 1104 cases** (92 phones × PLA, PETG, TPU 95A, ABS × slim, rugged, magnetic):

| | Cases |
|---|---|
| Identical to the live version | 312 |
| PLA and ABS, new lip | 312 |
| PLA and ABS, new lip and rim correction (12 of them with the S26 height) | 240 |
| PETG and TPU, rim correction (12 of them with the S26 height) | 240 |

Volume changes by −1.7 to +1.1 %. Every case is still one solid body. The hold check improves from "review" to "pass" in 108 cases and
gets worse in none.

**2D editing.** Camera, flash, key and port openings and the fit can be edited in the drawing. For each kind, a test checks the 3D model, the drawing, the saved
project and the exported files. Values that would make openings meet, cut a wall or free the phone are refused with the reason. The internal build unlocks
every dimension. On the public site wall, back and part sizes stay locked by the release rules. No payment is involved.

**Test runs** on the mechanical branch merged with the 2D editor and the free downloads:

| Suite | Result |
|---|---|
| Unit tests | 1557 passed, 3 stopped by a time limit, 4 skipped (they only write files). The computer was busy with two test runs; the 3 passed when repeated, together with the rest of their files (36 of 36). |
| Failing test of phase 1 | passes since the release rule for openings was merged |
| Browser, public build | preview 9 of 9, downloads 5 of 5 |
| Browser, internal build with everything unlocked | 2D drawing and camera editing 13 of 13 (one test looked for a button by its old name and was corrected), separate parts 1 of 1 |
| Browser, camera audit | 3 tests, not finished when this report was written; passed on the previous version |

## Slicer

PrusaSlicer 2.8.1 and OrcaSlicer 2.5.4 opened and sliced every test piece and example package by command line. Bambu Studio 2.9.2 imported the example packages. Cura was not available.
Colours and filament numbers of the 3MF files were checked in the windows of all three programs: [SLICERS.md](SLICERS.md). Nobody has gone through the layers of the test kit by eye.

## Physical

Nothing. The results table is empty.

## Open points

* Force to press a phone into a one-piece PLA case: 40 to 160 N by formula, an upper bound. Not part of the automatic checks.
* Strains use general datasheet values. PLA creeps and softens at about 55 °C.
* Camera heights of 23 Galaxy models and most other Android phones are estimates.
* Height of the camera glass: unknown for all phones. The rings are taken as the highest point.
* One-piece cases with a raised camera rim need supports.
* Camera rims next to the case edge are closed since 2026-12-16 ([details](compatibility/README.md)). On phones with the camera near the edge, separate camera parts in hard materials now need glue.
* The two-piece case does not fit every phone (52 of 92 as designed) and is not in the app.
* The results table was not opened in Excel; the CSV has the same content.
