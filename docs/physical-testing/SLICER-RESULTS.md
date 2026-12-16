# Slicer results

2026-12-15. The test pieces and example packages were really opened and sliced, by command line. Nobody has gone through their layers on screen; the
[checklist](SLICER-CHECKLIST.md) is for that. Colours and filament numbers of the 3MF files were checked separately in the programs' own windows: [SLICERS.md](../SLICERS.md).
The packages checked here still had the previous form of the 3MF file. Nothing was printed.

| Slicer | Used for | Settings |
|---|---|---|
| PrusaSlicer 2.8.1 | 44 test pieces, 4 example packages | 0.4 mm nozzle, 0.2 mm layers; test pieces 4 walls and 100 % infill, packages 3 walls and 15 % |
| OrcaSlicer 2.5.4 | the same | Bambu Lab X1 Carbon, 0.20 mm Standard, PLA Basic for every file |
| Bambu Studio 2.9.2 | import of the 4 packages | command-line slicing fails on this computer (error −100); slicing in its window works, see SLICERS.md |
| Cura | – | not installed, not checked |

## Result

| Check | Test pieces | Example packages |
|---|---|---|
| Opens, closed surface, no repair needed | 44 of 44 | all STL and 3MF files |
| One body per part, none floating | 44 of 44 | yes |
| Size in mm as designed | yes | yes |
| Slices without error | 44 of 44, both slicers | 4 of 4, both slicers |
| Warning about stability or missing support (PrusaSlicer) | none; H2 and H3 sliced with supports | one, see below |
| Fits the plate (256 × 256 mm) | yes | yes |

## Findings

* **Camera test pieces** first stood on the rim, and PrusaSlicer warned about bridges in the air. They are now turned over and need no supports.
* **iPhone 17 Pro Max package** (TPU body, PLA contour): "low bed adhesion" for the contour and for the small second-colour pieces. Use a brim on the contour.
* **Supports cost plastic.** A one-piece case with a raised camera rim stands on that rim, and the space under the back is filled with supports. iPhone 16, one piece: 19.7 cm³
  without and 25.3 cm³ with supports (+28 %). Two-piece case for the iPhone Air: body 30.3 cm³ with supports, 20.1 cm³ the part itself. Separate camera parts avoid this,
  because the body then lies flat.
* Weights from OrcaSlicer are for PLA, also where the part is meant for PETG or TPU.

Filament of the four packages in OrcaSlicer: Galaxy S25 24.1 g, Galaxy S25 Ultra 29.9 g, Galaxy S26 Ultra 29.0 g, iPhone 17 Pro Max 26.9 g.

## 2026-12-16: closed camera contours

Seven example packages were generated again with the corrected contours; iPhone 15, iPhone 16 Pro and iPhone Air are new.

| Check | Result |
|---|---|
| PrusaSlicer 2.8.1, every part as STL | 16 of 16 closed, one body each, sliced without a warning |
| Toolpath of the main camera contour | printed lines run all the way round the opening in every layer, 7 of 7 parts |
| OrcaSlicer 2.5.4, all parts together as 3MF | 7 of 7 sliced, 24.1 to 29.9 g (PLA profile) |

Run by command line; the toolpaths were checked by a script, not by eye. Not repeated in Bambu Studio. Nothing was printed. On the three new packages the contour
goes in from outside: glued in PLA and PETG, snapped in TPU.

## Bambu Studio by command line, and the ring joint kit

2026-12-16, Bambu Studio 2.9.2, X1 Carbon profile. Earlier runs failed with error −100; with one filament profile the command line works.

| Files | Result |
|---|---|
| 14 pieces of the [ring joint kit](../RING-JOINTS.md), prototype 2 | 14 of 14 sliced |
| Parts of three packages (iPhone 15, iPhone 16 Pro, Galaxy S26 Ultra) as STL | 6 of 6 sliced |
| Print plate 3MF of the iPhone 15 package | opens and slices with one filament profile. With two or three profiles the command line crashes; in the program's window several filaments work, see [SLICERS.md](../SLICERS.md) |
| Cura | not installed on this computer, not tested |

PrusaSlicer 2.8.1 sliced all 14 kit pieces at 0.1 and 0.2 mm layers. One remark: at 0.1 mm layers the two long Pixel plates are reported as unstable on the bed; use a brim.
Nothing was printed.
