# 3MF files and slicers

A multicolour case is one object made of named parts, and every part has a filament number. Slicers read that information from different places, so there are two files.

| Download | For | How the parts are stored |
| --- | --- | --- |
| **3MF** | Bambu Studio, OrcaSlicer | an assembly with one mesh per colour, names and filament numbers in `Metadata/model_settings.config` |
| **3MF for PrusaSlicer** (`.prusaslicer.3mf`) | PrusaSlicer | one mesh, parts as triangle ranges in `Metadata/Slic3r_PE_model.config` |

Both hold the same geometry in millimetres. One writer makes both: `engine/export/write3mf.ts`. The ZIP of a case with separate parts contains both kinds of print plate.

Why two files: PrusaSlicer takes an assembly apart. It asks whether the parts belong together, and loaded without that question (command line) it drops raised parts to the bed. Bambu Studio and OrcaSlicer do not read PrusaSlicer's part list.

## What was tested

December 2026, on Windows, with files of this version: two and three colours, raised and recessed text, patterns, an uploaded multicolour picture, separate camera parts, and custom dimensions.

| Slicer | Opens as one case | Names and filament numbers | Sliced |
| --- | --- | --- | --- |
| PrusaSlicer 2.8.1 | yes, with the PrusaSlicer file | yes | yes, colours at the right heights |
| OrcaSlicer 2.5.4 | yes | yes | yes, colours at the right heights |
| Bambu Studio 2.9.2 | yes | yes | **not tested** (its command line failed with code -100 before slicing) |
| Cura, Creality Print, AnycubicSlicer, others | not tested | not tested | not tested |

No file has been printed yet.

## Choosing the colours

- **Bambu Studio, OrcaSlicer:** a new project has one filament. Add as many as the case has colours; the parts then take numbers 1, 2, 3 and so on. To change one, open the Objects list and pick another filament for that part.
- **PrusaSlicer:** choose a printer with several extruders or an MMU. The parts are listed under the object, each with its extruder.
- **One-colour printer:** use the STL.

The standard 3MF also opens in PrusaSlicer. Answer "Yes" when it asks whether the parts are one object.
