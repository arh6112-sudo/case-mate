# Mechanical corrections and manufacturing validation

Branch `ws/mechanical`, from main `60d1136`. 2026-12-14. Not merged, not deployed.

**Everything below is calculated, simulated or checked on files. No part has been printed, no file has been opened in a slicer, no
phone has been measured.**

## Decisions for the owner

1. **Galaxy S26 and S26+ on the live site have a wrong camera height.** Their camera rim is about 0.26 mm lower than the lenses,
   although the app states 0.60 mm of protection. Corrected on this branch. Release it soon, and do not
   use files exported earlier for these two phones.
2. **119 of 1104 compared cases change shape:** 101 rigid cases get spring arms (100 PLA, 1 ABS), and 18 are S26 / S26+ cases in
   other materials that get the higher camera rim. The other 985 are unchanged.
3. **Print the test kit before recommending PLA** for the phones in the PLA report.

## Documents

| Topic | Where |
|---|---|
| 13 marginal PLA phones, cause, correction | [PLA-RETENTION.md](PLA-RETENTION.md) |
| Samsung evidence, one sheet per phone, 4.44 mm explained | [samsung/README.md](samsung/README.md) |
| Physical test kit | `docs/audit/multipart/CASEVO_Physical_Test_Kit.zip`, instructions in [TESTING.md](physical-testing/TESTING.md) |
| Results table, empty | `docs/physical-testing/Test_results.xlsx` and `.csv` |
| Example manufacturing packages | `docs/audit/multipart/examples/` |
| Slicer checklist | [SLICER-CHECKLIST.md](physical-testing/SLICER-CHECKLIST.md) |

## Separate camera parts

Checked on iPhone 17 Pro Max and six Galaxy phones, each in PLA + PLA, PETG + PETG and TPU + PLA: 30 parts.
Data: `docs/audit/multipart/attachment-review.json`.

| Question | Result |
|---|---|
| Pocket matches the part | Gap per side 0.16 mm in hard pairs (target 0.15), 0.09 mm with TPU (target 0.08) |
| Parts overlap each other or the phone | No |
| Can be put in | Yes, free path over 12 mm from the inside |
| Flash blocked | No part enters a 45° cone of light. This was not so before: on the S26 and S26+ the contour reached into it. Corrected. |
| Case material left behind the flange | 0.60 mm everywhere |
| Smallest parts | Flash rings of the S25 and S25+, 8.5 × 9.3 mm |
| Thinnest walls | 0.85 mm, i.e. two printed lines: secondary contour of the S25 Ultra, contour of the iPhone 17 Pro Max. Printable but delicate. 1.00 mm or more elsewhere. |

The iPhone 17 Pro Max can only take an open contour strip. Single lens rings do not fit there.

## Editing dimensions in the 2D drawing

| Dimension | Editable | Limits |
|---|---|---|
| Camera opening size and position | yes, per lens where lenses are cut separately | never smaller than the lens; walls between openings remain |
| Flash opening size | yes | same |
| Button openings, length and height | yes, new | at least 0.6 mm larger than the key; 1.2 mm of wall to the next opening; wall above and below |
| Charging port, width and height | yes, new | same |
| Fit clearance | yes | a hard case that would no longer hold the phone is refused |
| Overall width, length and depth | yes, through wall, back and clearance | limits of the material |
| Clearance of separate parts | yes | 0 to 0.5 mm per side |
| Phone dimensions | never | shown as reference |

For each kind, a test makes an edit and checks the 3D geometry, the drawing and the exported ZIP. Refused values keep the last valid
design. What visitors may edit is decided only by the existing release rules.

**Dependency:** the release rule for button and port openings is on the release session's branch (`cb760b7`). Merge this branch only
together with it; otherwise those two dimensions would be unlocked on the public site.

Not checked when editing: values written into a project file by hand can bypass the limits of the 2D drawing. The export checks still apply.

## Test results

* Unit tests: 1395 passed, 1 failed, 2 skipped. The failure is the missing release rule named under "Dependency" above.
* Browser tests: all pass. Public build: 9 of 9. Unlocked build: 2D drawing and camera editing 13 of 13, separate parts 1 of 1, camera audit 3 of 3. One audit test
  needed 12 minutes; its normal limit of 8 was raised for this run. The audit needs the unlocked build, since the public one locks its controls.
* The independent file validator accepts all test pieces and the files of the four example packages.

## Open points

* PLA: forces and strains are calculated. Five Rugged iPhones (17, 16 Pro Max, 16 Pro, 16 Plus, 16) and three in Bumper (17, 16 Plus, 16)
  stay marginal. iPhone Air and Galaxy S25 Edge stay blocked.
* PLA cases that already passed keep corner lips that may be hard to get the phone past. If the printed arm passes, extend it to them.
* One-piece cases: the camera rim stands close to the flash on some phones. Light leaves freely up to this angle on the lens side: Galaxy S26 and
  S26+ 38°, OnePlus 13 39°, OnePlus 12 41°, OnePlus 12R and Galaxy S25 Edge 42°, OnePlus 11 44°. Take a wide-angle flash photo with a
  printed case. If one side is dark, the rim needs a bevel towards the flash. The separate contours already avoid this.
* One-piece cases with a raised camera rim do not lie flat on the bed and need supports.
* S26 Ultra (4.44 mm), S26 and S26+ (3.20 mm): ring heights to be confirmed on phones. S25 Ultra: corner fit to be confirmed with C1 and C2.
* The results table could not be opened in Excel on this machine. The CSV has the same content.
* None of the six Samsung phones has been approved. That stays with the owner.
