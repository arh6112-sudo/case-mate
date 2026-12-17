# Camera rings without glue

Status 2026-12-17: **version 2 (files marked V2), not in the app.** All forces here are **calculated**, not measured. Nothing has been printed.
Older files are void: [OBSOLETE.md](physical-testing/ring-joints/OBSOLETE.md).

## The problem

On 34 phones the camera sits next to the edge of the case. A separate ring does not fit through from the inside there, so it goes in from outside.
In a TPU body it snaps in. A hard back (PLA, PETG, ABS, ASA, nylon) cannot bend over a snap bead, so today the ring is glued. In nylon this also
applies to the iPhone 12 and the Galaxy S26+, because nylon gets a larger gap. The app, the parts list, the assembly guide and the manifest say so before anyone prints.

### Galaxy S26+ and iPhone 12 in nylon

On these two phones the ring goes in from the inside in PLA, PETG, ABS and ASA and needs no glue. **In a nylon body it has to be glued.** Nylon shrinks more
while it cools, so the parts get a larger gap, and the flange that holds the ring then no longer fits beside the edge of the case.
This is accepted as a known limit; the shape of the joint is not changed for it. The app shows "You need glue for this case" next to the parts and in the
export window, and the package says so in Component_Information.txt, the assembly guide and manifest.json (checked in `tests/adhesive.test.ts`).
Nylon is hard to glue: use a glue made for it and test it on a scrap piece, or print the case in one piece. Calculated on all 92 phones and 7 materials;
no other phone changes between materials like this. Not printed.

## Options compared

The back is 1.4 mm thick. That decides most of it.

| Idea | Calculated result | Verdict |
|---|---|---|
| Snap hooks through the back | Hooks of 2.8 mm have to bend 6 %. PLA allows 1.5 %, nylon 4.5 % | Ruled out |
| Spring beam cut into the back beside the ring | Bends easily (0.8 %), but a pull of about 5 N breaks it | Ruled out |
| Slide the whole ring sideways into a dovetail | Needs as much free space beside the ring as the dovetail is deep, visible as a gap | Ruled out |
| Press fit with crush ribs | Holds when new. Hard plastics relax, mostly PLA in a warm car | Test as a cheap comparison |
| **Hook and locking plate** | Nothing bends much | **Best candidate** |

## Hook and locking plate

![Four assembly steps and a cross-section](images/ring-lock-steps.png)

To take it apart: remove the phone, lift the plate with a needle over both stops, push it away from the ring and lift it out.

### What changed from version 1

The first estimate of 50 to 100 N was wrong. The ring pulls at the inner edge of the plate, the case supports it 0.4 mm further out, so the plate tips up. In
version 1 only the phone would have stopped that. An early version 2 (2026-12-16, files without V2 in the name) could stand 0.1 mm into the space of the phone with ordinary
print tolerances, and its plate would have twisted at a lower pull than stated. Both are void.

| | Version 1 | Version 2 |
|---|---|---|
| Tipping of the plate | held down by the phone | ear under a 0.4 mm roof, and tabs at the ends of an angled plate |
| Thin wall (0.5 mm) under the plate | 3.9 mm wide | 2.0 mm wide with a bevelled root |
| Hook | 9 mm long, 0.45 mm thick | 14 mm long, 0.6 mm thick, stepped |
| Against unlocking | ridge of 0.2 mm, loose | stops of 0.6 mm. With the phone in, the plate can rise 0.4 mm at most |
| Top of the plate below the inside face | 0.1 mm | 0.4 mm |
| Plate | 0.2 g | 0.1 g |

The back keeps its 1.4 mm. The thin wall was made narrower instead of the whole back thicker.

### Print tolerances and the phone

Every height that matters is assumed to be off by 0.1 mm (one layer), all in the bad direction at once:

| | Top of the plate, from the inside face |
|---|---|
| As designed | 0.4 mm below |
| Thin wall and plate both 0.1 mm too thick | 0.2 mm below |
| Also pressed up against a roof that is 0.1 mm too high | 0.1 mm below |
| The same with 0.15 mm instead of 0.1 mm | level with the inside face |

So the plate does not reach the phone (`heightStack` in `engine/assembly/ringLock.ts`, tested). Strings, blobs and a warped plate are not covered: step 2 of the test checks them with a ruler.

### The 0.5 mm wall

Calculated for the iPhone 15 in PLA at a pull of 20 N (the 2 kg of the test):

| | Calculated | Limit |
|---|---|---|
| Bending stress at its root, along the printed lines | 17 MPa | about 50 MPa |
| Shear between the layers | 1.1 MPa | about 20 MPa |
| It bends out by | 0.03 mm | gap test: 0.3 mm |

Cracks and separating layers are not expected at this load if the wall prints as at least three solid layers. Use 0.1 mm layers. A calculation cannot show bad layer bonding, so
steps 1, 6 and 7 ask for a look at this wall with a light behind it.

### Loads from other directions

Checked on the model: the ring is stopped within 0.4 mm when it is pushed to eight sides, stopped when it is pushed inwards (its lip rests on the case), and stopped when it is tilted by 3° about
any axis. On camera bars an earlier version could slide 0.4 mm along the bar; it is now held there by solid case at both ends.

### Calculated hold

**These are not measured strengths and must not be used in any text for customers.** The pull at which the first part would fail in a good print: iPhone 15 in PLA 38 N, PETG 34 N, iPhone 13 in ASA 28 N,
iPhone Air in PETG 42 N, Pixel 8 in PLA 94 N. The first part to give way is the plate, which twists. These are upper bounds from data sheet strength; layers that bond badly, notches and wear lower
them, often by half. For TPU rings the figure covers only the hard parts; only a test can tell when the soft ring lets go.

Repeated use: the plate bends by less than 1 % when it passes the stops (PLA allows 1.5 %), everything else slides. Wear cannot be calculated; step 6 repeats it 25 times.

### What it fits

| Configuration | Joint | State |
|---|---|---|
| Camera at the corner (iPhone 12 mini to 17, Galaxy S21, S22) | one angled plate, hook at the corner | prototype, all pass on the model |
| Camera bar with room below (iPhone Air, 17 Pro, 17 Pro Max) | one straight plate, hook above | prototype, passes on the model |
| Camera bar with room above and below (Pixel 7 and 8 series) | two straight plates, no hook | prototype, passes on the model |
| TPU ring in a hard case, same phones | same plates, hook along the whole outer edge, because a soft ring would peel off between single hooks | prototype, weakest knowledge: needs set J4 |
| Single round lens rings, at least 3.9 mm apart (10 of the 16 phones that can have them) | lock with three lugs, see below | prototype, passes on the model |
| Single lens rings closer together: **iPhone 11 Pro, iPhone 11 Pro Max, Galaxy S25 Edge, S23 Ultra, S22 Ultra, S21 Ultra** | glue, on purpose | 3.2 to 3.3 mm between the lenses; the lock needs 3.9 mm, or no wall is left between two recesses |
| Back thinner than 1.4 mm (Slim style) | none, still glued | |

The result for every phone and material pair is in the [compatibility matrix](compatibility/ring-joints.md). On eleven of them the whole sequence was checked: the ring goes in at every angle from 8° to 0°, the plate from 25° to 0°, the stops still catch when the plate is
lifted 0.4 mm, and lenses and flash stay free (`tests/ring-lock.test.ts`). The visible ring is the same closed ring as today. Local bulge at the corner: iPhone 15 0.30 mm, Galaxy S21 1.05 mm.

## Single lens rings: turn to lock

![Three steps: line up, push in, turn](images/lens-twist-steps.png)

Three lugs go through slots in the camera plate and are turned 48° under it. In the last degrees a 0.2 mm bump clicks into a notch in each lug, so the ring does not turn back by itself.
The lugs stay inside the plate and never touch the camera. The visible ring is 0.35 mm wider all round than the glued one, because it covers the slots.

Works on the model for iPhone Air, Xiaomi 14 Ultra and 15 Ultra, Redmi Note 13 Pro and Pro+, OnePlus 11, 12, 12R, 13 and 13R, each in PLA, PETG and ASA (`tests/lens-twist.test.ts`): the rings
go in, turn, stop, cannot be pulled out, and do not touch their neighbours. **Calculated** hold: 44 to 77 N, upper bound, not measured. 4.9 to 6.4 mm² of lug carry the pull.

## Test kit

`docs/physical-testing/ring-joints`, 16 pieces, 13.0 g in total. Every file name starts with **V2**, and the case pieces of J1, J3 and J4 have two dots on the inside. No phone is needed. 0.4 mm nozzle, **0.1 mm layers**, first layer 0.2 mm, 4 walls, solid, no supports.
The files are already turned for printing. The plates weigh 0.1 g: print two or three, and give the long Pixel plates a brim.

| Set | Pieces | Weight | Question |
|---|---|---|---|
| **J1, print first** | case piece, ring, plate (iPhone 15, PLA) | 2.5 g | Does hook and plate hold? |
| J2 | case piece, three press rings with 1, 2, 3 notches: 0.05, 0.10, 0.15 mm (PLA) | 4.3 g | Is the simple press fit enough? |
| J3 | case piece, ring, two plates (Pixel 8, PETG) | 3.0 g | Do two plates hold a camera bar? |
| J4 | case piece and plate in PLA, ring in TPU 95A (iPhone 15) | 2.5 g | Does a soft ring stay in? |
| J5 | piece of a camera plate, lens ring (OnePlus 12, PLA) | 0.7 g | Does the lens ring lock and stay locked? Steps 1, 3, 4, 6 and 7; in step 3 try to turn it back |

| Step | Do | Passed when |
|---|---|---|
| 1 | Put it together as in the picture, without tools | Less than 2 minutes, nothing cracks or turns white, the plate drops behind both stops |
| 2 | Lay a steel ruler across the inside | It lies flat on the case. A 0.1 mm feeler gauge or a strip of paper fits between ruler and plate |
| 3 | Try to push the plate back with a fingertip. Shake hard 20 times | The plate does not move |
| 4 | Tie a string around the ring through the opening, hold the case piece, hang a bottle on it for 10 s: 1 kg, 2 kg, 3 kg | Holds 2 kg (about 20 N). Write down the highest weight held |
| 5 | Pull the ring with a fingernail at the hook, then opposite. Then push it sideways in four directions and twist it | No gap over 0.3 mm stays (J4: 0.5 mm); it does not come off or jump out |
| 6 | Take it apart and put it together 25 times, then repeat steps 3 and 4 | Still holds 2 kg and stays behind the stops. Thin wall held against a light: no crack, no white line, layers not apart |
| 7 | Leave it assembled for 24 hours, if possible once at about 50 °C, then repeat step 4 | Still holds 2 kg, thin wall as in step 6. The press fit is expected to fail here |

Write the measured values into [Results.csv](physical-testing/ring-joints/Results.csv). Only these are measured holding forces. Stop at the first broken part and note where it broke.

**Before this joint goes into the app:** J1 and J3 pass all steps, one complete case passes with a phone in it (no mark on the phone after a week), and it also works at the 0.2 mm layers
most customers print. J4 decides about soft rings separately.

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
