# Camera rings without glue

Status 2026-12-16: **prototype, not in the app.** Everything here is calculated or checked on the 3D model. Nothing has been printed.

## The problem

On 34 phones the camera sits next to the edge of the case. A separate ring does not fit through from the inside there, so it goes in from outside.
In a TPU body it snaps in. A hard back (PLA, PETG, ABS, ASA, nylon) cannot bend over a snap bead, so today the ring is glued. The app, the parts
list, the assembly guide and the manifest say so before anyone prints.

### Galaxy S26+ and iPhone 12 in nylon

On these two phones the ring goes in from the inside in PLA, PETG, ABS and ASA and needs no glue. **In a nylon body it has to be glued.** Nylon shrinks more
while it cools, so the parts get a larger gap, and the flange that holds the ring then no longer fits beside the edge of the case.
This is accepted as a known limit; the shape of the joint is not changed for it. The app shows "You need glue for this case" next to the parts and in the
export window, and the package says so in Component_Information.txt, the assembly guide and manifest.json (checked in `tests/adhesive.test.ts`).
Nylon is hard to glue: use a glue made for it and test it on a scrap piece, or print the case in one piece. Calculated on all 92 phones and 7 materials;
no other phone changes between materials like this. Not printed.

## Options compared

The back is 1.4 mm thick. That decides most of it. Forces are estimates from data sheet values for PLA, upper bounds for a good print.

| Idea | Result | Verdict |
|---|---|---|
| Snap hooks through the back | Hooks of 2.8 mm have to bend 6 %. PLA allows 1.5 %, nylon 4.5 % | Ruled out |
| Spring beam cut into the back beside the ring | Bends easily (0.8 %), but a pull of about 5 N breaks it | Ruled out |
| Slide the whole ring sideways into a dovetail | Needs as much free space beside the ring as the dovetail is deep, visible as a gap | Ruled out |
| Press fit with crush ribs | Holds well when new. Hard plastics relax, mostly PLA in a warm car | Test as a cheap comparison |
| **Hook and locking plate** | Nothing bends. About 50 N at the hook and 100 N at the plate | **Best candidate** |

## Hook and locking plate

![Case from inside, ring with plate, assembled](images/ring-lock-iphone-15.png)

1. Tilt the ring, push its hook under the case at the outer corner, lay it down.
2. Turn the case over. Put the plate into the recess and slide it 0.6 mm towards the ring until it drops behind the low ridge.
3. Insert the phone. Its back covers the plate, so the plate cannot come out.

Checked on the model (`tests/ring-lock.test.ts`, six phone and material combinations): no overlap in place; the ring is blocked by both plate and hook; a free path
exists for the ring at every angle from 8° to 0° and for the plate; lenses and flash stay free; the visible ring is the same closed ring as today.

| | |
|---|---|
| Works for | 28 of the 34 phones that need glue today |
| Not yet | Pixel 7, 7 Pro, 7a, 8, 8 Pro and 8a: their camera bar needs one plate above and one below |
| Needs | a back of at least 1.4 mm. Slim style has 1.2 mm |
| Weak point | only 0.5 mm of case is left under the plate. The usual rule is 0.6 mm, so a 1.6 mm back may be needed |
| Local bulge | at the outer corner only: iPhone 15 0.25 mm, iPhone 16 Pro 0.25 mm, Galaxy S21 1.0 mm |
| Extra part | plate of 0.2 g; one more step for the customer |

### Materials

| Body / ring | Joint |
|---|---|
| TPU body | snap joint, as today, no glue |
| Hard body, hard ring (PLA, PETG, ABS, ASA, nylon in any pair) | hook and plate, once tested. Plate in the material of the body. The gap follows `pairClearance` (0.15 mm; 0.18 mm with ABS, ASA or nylon) |
| Hard body, TPU ring | stays glued: a soft ring peels out of the hook |
| Lens rings on a camera plate | stay glued: there is no room for a plate |

## Test kit

`docs/physical-testing/ring-joints`, 10 pieces, 10.5 g in total. No phone is needed. 0.4 mm nozzle, **0.1 mm layers**, first layer 0.2 mm, 4 walls, solid, no supports.
The files are already turned for printing.

| Set | Pieces | Weight | Question |
|---|---|---|---|
| J1 | case piece, ring, plate (iPhone 15, PLA) | 2.3 g | Does the hook and plate joint hold? **Print this first** |
| J2 | case piece, three press rings with 1, 2 and 3 notches: 0.05, 0.10, 0.15 mm (PLA) | 4.3 g | Is the simple press fit enough? |
| J3 | the same joint for a camera bar (iPhone Air, PETG) | 3.7 g | Does it work with the plate on one side only? |

| Step | Do | Passed when |
|---|---|---|
| 1 | Put the parts together without tools. Do not force them | All parts go in; nothing cracks or turns white |
| 2 | Lay a ruler across the inside of the case piece | Nothing stands above the inside face |
| 3 | Shake hard 20 times | Ring and plate stay in place |
| 4 | Tie a string around the ring through the opening, hold the case piece, hang 1 kg on it for 10 s, then 2 kg | Holds 1 kg (about 10 N); note whether it holds 2 kg |
| 5 | Pull the ring outwards with a fingernail at the hook, then at the opposite side | No gap wider than 0.3 mm stays |
| 6 | Take it apart and put it together 10 times, then repeat step 4 | Still holds 1 kg |
| 7 | Leave it assembled for 24 hours, if possible once at about 50 °C, then repeat step 4 | Still holds 1 kg. This is where the press fit is expected to fail |

Write the results into [Results.csv](physical-testing/ring-joints/Results.csv). Stop at the first broken part and note where it broke.

**Before this joint goes into the app:** J1 and J3 pass all steps, one complete case passes with a phone in it, the Pixel version exists, and the layer height
question is settled (customers usually print 0.2 mm layers).

## Local bulges beside the camera

| | Before | Now |
|---|---|---|
| Separate ring, hard body, worst case (Galaxy S21, Slim style) | 1.25 mm | 0.85 mm |
| Separate ring, hard body, worst iPhone | 0.90 mm | 0.55 mm |
| Hard-body combinations without any bulge | 503 of 1032 | 769 of 1032 |
| iPhone 15 / 16 Pro / 15 Plus, PLA | 0.30 / 0.25 / 0.70 mm | 0 / 0 / 0.35 mm |
| Separate ring, TPU body, worst case | 1.80 mm | unchanged |
| One piece, worst phone (TPU) | 1.25 mm | unchanged |

The glued ring had a hidden collar all round. It only has to keep the ring in place while the glue sets, so it is now left out where it pushed the case outwards.
The visible ring is unchanged. With a hard body a separate ring needs no more room than the one-piece rim. Exception: Galaxy S21 and S22 series in the
Magnetic style, where the thick back already covers the camera and the one-piece case has no rim at all.
All 7728 combinations were built again: every contour is closed, and no one-piece case changed ([table](compatibility/camera-contours.csv)).

Possible next steps, not done because they change the approved ring:

* ring 1.2 mm instead of 1.6 mm on the side next to the edge: up to 0.4 mm less bulge, but the ring is no longer the same width all round;
* 0.5 mm instead of 0.8 mm of room around the camera on that side: 0.3 mm less, but a less exact phone profile or print could touch the camera;
* TPU without the snap bead on the edge side: about 0.4 mm less, but a soft ring could lift there. Needs a print test.
