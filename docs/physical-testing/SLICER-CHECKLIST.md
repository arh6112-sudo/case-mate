# Slicer inspection checklist

For the sample packages in `docs/audit/multipart/examples`. Nobody has opened them in a slicer yet. Fill in one copy per package; 10 minutes each.

Package: ______________________  Slicer and version: ______________________  Printer profile: ______________________  Date: ____________

## Import

- [ ] Every STL opens without a repair or "non-manifold" message.
- [ ] Sizes are in mm. The main body is about 3 mm wider than the phone, not 10 or 25 times larger or smaller.
- [ ] The number of STL files matches the list in `Component_Information.txt`. No part appears twice.
- [ ] `Complete_Print_Plate.3mf` opens as separate objects, not as one merged body.
- [ ] Parts on the plate do not touch, lie inside the bed and sit on it.
- [ ] Part names and colours arrive. If not, note the slicer: the files still work.

| Package | STL files expected |
|---|---|
| iPhone 17 Pro Max, TPU body, PLA contour | 2 |
| Galaxy S26 Ultra, PLA | 2 |
| Galaxy S25 Ultra, PETG | 3 |
| Galaxy S25, PLA, spring arms | 3 |

- [ ] `Assembled_Reference.3mf` shows the assembled case. Use it only to look at, not to print: parts touch and may fuse.

## Preview with 0.2 mm layers, 0.4 mm nozzle, 3 walls or more

- [ ] Main body: the back lies flat on the bed over its whole area.
- [ ] Camera contour: lies on its wide flange and needs no supports.
- [ ] Narrowest contour walls appear as two full lines, not as gaps or a single line. Galaxy S25 Ultra secondary contour and iPhone 17 Pro Max contour: 0.85 mm.
- [ ] The recess around the camera opening still has closed layers behind it (0.6 mm, three layers).
- [ ] Button, USB-C, speaker and microphone openings are open in every layer.
- [ ] Nothing covers the lens and flash openings.
- [ ] Lettering and patterns are visible in the preview.

## PLA case with spring arms (Galaxy S25 package)

- [ ] The slot in the back beside each arm (1 mm wide, about 21 mm long) is open in every layer. Elephant foot or gap filling must not close it.
- [ ] The slit at the free end is open from the bed to the top edge.
- [ ] No supports in the slot or under the arm. The arm stands on the bed like the rest of the back.
- [ ] Wall lines run along the arm without a seam at the rounded root. Move the seam if needed.

## One-piece cases (not in these packages, but the same export)

- [ ] Phones with a raised camera rim: the rim is the lowest point, so the back lies above the bed and needs supports or printing with the opening down. Check what your slicer proposes. Multipart bodies avoid this.

## Result

| Package | Import without repair | Parts correct | Preview correct | Print time / filament | Remarks |
|---|---|---|---|---|---|
| iPhone 17 Pro Max | | | | | |
| Galaxy S26 Ultra | | | | | |
| Galaxy S25 Ultra | | | | | |
| Galaxy S25 | | | | | |

Please send a screenshot for every point that fails.
