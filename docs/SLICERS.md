# 3MF files and slicers

A multicolour case is **one object with one named part per colour**. Every part has a filament number, so the slicer can print each colour from its own filament.

## What was tested

December 2026, on Windows, in the programs' own windows.

| Slicer | Opens as one case | Named parts, each on its own filament | Sliced in all colours |
| --- | --- | --- | --- |
| Bambu Studio 2.9.2 | yes | yes, missing filaments are added | yes |
| OrcaSlicer 2.5.4 | yes | yes, missing filaments are added | yes |
| PrusaSlicer 2.8.1 | yes | yes | yes |
| Cura, Creality Print, AnycubicSlicer, others | not tested | not tested | not tested |

Designs: two and three colours, raised and recessed text, patterns, an uploaded picture in several colours, separate camera parts, and custom dimensions. All of them were opened and sliced in PrusaSlicer. Bambu Studio was checked with three colours, the uploaded picture and the plate of separate parts, OrcaSlicer with three colours.

No file has been printed yet.

## What you see when you open a file

- **OrcaSlicer** says "The 3MF is not supported by OrcaSlicer, loading geometry data only". **Bambu Studio** says "not from Bambu Lab, load geometry data and color data only". Both are normal: the file holds no printer settings. The parts and filament numbers are there.
- **The colours on the screen** are those of your filaments, not of the design. Put the matching filament in each slot.
- **"Floating cantilever"** appears for cases with raised button covers or a camera rim. Check the preview and switch supports on if you need them.
- **PrusaSlicer:** choose a printer with several extruders or an MMU.
- **One-colour printer:** use the STL.

## How the file is built

One writer makes every 3MF: `engine/export/write3mf.ts`. Each object is one mesh. Its parts are triangle ranges in `Metadata/Slic3r_PE_model.config`, the layout PrusaSlicer uses, and `Application` is "CASEVO (PrusaSlicer format)".

That name matters. The windows of Bambu Studio and OrcaSlicer recognise the PrusaSlicer layout by it and then keep the filament numbers. Without it, Bambu Studio put every part on filament 1. An assembly of separate meshes (`<components>`) does not work everywhere either: PrusaSlicer takes it apart and can drop raised parts onto the bed.

The command lines of these programs read files differently from their windows, so check changes in the window.

## Cases with a material per part

16 December 2026, by command line, with the closed camera contours. Five cases: iPhone 16 Pro (TPU with PETG, PETG with TPU), Galaxy S26 Ultra (TPU with PLA, PLA with ASA) and a custom phone (ABS with nylon): 25 files.

| Check | PrusaSlicer 2.8.1 | OrcaSlicer 2.5.4 | Bambu Studio |
| --- | --- | --- | --- |
| Opens, closed surface, no repair | 25 of 25 (files before the contour fix) | 25 of 25 | no file report by command line |
| Size equals the parts list | – | 25 of 25 (within 0.06 mm) | 20 of 20, measured on the printed outlines |
| Sliced without an error | 25 of 25 | 20 of 20 printable files | 20 of 20, "Success" |

- Every plate holds the parts of one material only. Orca and Bambu were run with one PLA profile for all files: **the material is in the file name and the parts list; choose the filament yourself in the slicer.**
- `Assembled_Reference.3mf` is for looking at, not for printing. PrusaSlicer reports "print stability" for it.
- `tests/exported-fit.test.ts` puts the exported STL files of six cases back together: no part overlaps the case or another part, each has room within the stated gap, and each is held beyond it.

This is computed. **Nothing was printed or assembled**, so hold, real tolerances and glue are not confirmed.
