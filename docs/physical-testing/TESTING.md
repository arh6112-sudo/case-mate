# CASEVO physical test kit

These samples show whether parts fit, stay in place and survive, before whole cases are printed. Every file has been checked by software. Nothing has been printed yet, so every clearance in this kit is a starting value.

## Before you start

- **You need:** a 0.4 mm nozzle, PLA, PETG and TPU 95A, callipers, and a phone for the steps that name one. A kitchen scale up to 10 kg measures the force in step 4. Feeler gauges help but are not required.
- **Cost:** the files in folders 1 to 5 take about 125 g of filament, one copy each. You never need all of them: see "What to print".
- **Dry the TPU and PETG.** Wet filament prints strings that change the fit.
- **Use one printer and one roll per material for the whole kit.** Write both in the results table.
- **Do not sand or trim samples**, except for a first-layer edge. Note it if you do.

## Slicer settings for all samples

| Setting | Value |
|---|---|
| Nozzle / layer height | 0.4 mm / 0.2 mm |
| Walls | 4 (the samples are then almost solid) |
| Infill | 100 % |
| Supports | none, except H2 and H3 |
| Scale | 100 %, unit mm |
| Orientation | as the file opens; do not turn it |
| Elephant-foot compensation | 0.1 to 0.2 mm, if your slicer offers it |
| Seam | not on the mating edge, if you can choose |
| Temperatures and speed | your normal profile for the material |

Keep these settings for the whole kit. A different layer height or wall count gives a different fit.

## What to print

The steps do not depend on each other. Print what answers your question.

| Step | Print | Material | Filament | Phone needed | Question it answers |
|---|---|---|---|---|---|
| 1 | C1-1, C1-2, C1-3 | PLA or PETG | 9 g | Galaxy S25 Ultra | Is the corner radius right? |
| 2 | A1, A2, A3 | PLA; PETG for A2 | 15 g | none | Which clearance fits two hard parts? |
| 3 | B1, B2 | pocket TPU, part PLA | 13 g | none | Which clearance fits a hard part in a soft case? |
| 4 | one D1; D4 to compare | PLA; PETG for D4 | 12 g each | Galaxy S25, S26 or iPhone 12 | Does a hard case go on without cracking, and does it hold? |
| 5 | C2-1, C2-2 | TPU; PETG | 6 g | Galaxy S25 Ultra | Does the real case corner fit? |
| 6 | one E1 | PLA | 4 g | Galaxy S26, S26 Ultra or S25 Ultra | Is the camera rim high enough, and is the picture free? |
| 7 | F1, G1 | PETG; TPU for F1-2 | 9 g | Galaxy S25; S25 Ultra | Do keys and charging plug work? |
| 8 | H1, then H2 or H3 | PLA | 10 g; 25 g | none for H1 | Does the two-piece case work? |
| optional | D2, then D3 | PLA | 3 g; 12 g | none for D2 | Do the spring arms work? |

**Shortest useful run, about 45 g:** A1, one D1, one E1, H1. It covers the open questions that matter most for PLA.

Print a complete case only after the samples for its material have passed. Good first candidates are the example packages Galaxy S25 (PLA), Galaxy S25 Ultra
(PETG) and iPhone 17 Pro Max (TPU with a PLA contour).

![Samples of folder 4 and 5: frame D1, camera piece E1, key piece F1, charging port piece G1](../images/kit-samples.png)

## Telling samples apart

Samples in a set carry small dots: one dot is number 1, two dots number 2, three dots number 3. The dots are on the side that lies on the print bed (on the corner gauges: on top). The contour parts (files ending in "P") have no dots. Each set has one part that is tried in all three pockets.

## Step 1: corner gauges (C1)

| Sample | Dots | Radius |
|---|---|---|
| C1-1 | 1 | 4.2 mm |
| C1-2 | 2 | 5.2 mm, the value used for the case |
| C1-3 | 3 | 6.2 mm |

1. Take the phone out of any case.
2. Lay the phone flat and slide the gauge against a corner until both straight edges touch.
3. Look for light between gauge and phone.

| What you see | Meaning |
|---|---|
| No gap, or an even hairline | The radius fits |
| Gap in the middle of the curve, edges touch | The gauge radius is too small |
| The curve touches, the straight edges do not | The gauge radius is too large |

Report which gauge fits best and where light shows. Samsung's drawn corner is not one perfect arc, so a thin gap near the start of the curve is possible. Photograph it against a window.

## Step 2: hard part in a hard case (A)

| Set | What it is | Material | Clearance per side: 1 / 2 / 3 dots |
|---|---|---|---|
| A1 | Main camera contour, Galaxy S26 Ultra | PLA in PLA | 0.10 / 0.15 / 0.25 mm |
| A2 | Main camera contour, Galaxy S25 Ultra | PETG in PETG | 0.10 / 0.15 / 0.25 mm |
| A3 | Flash ring, Galaxy S25 (the smallest part, 9 mm) | PLA in PLA | 0.10 / 0.15 / 0.25 mm |

1. Start with the sample with three dots, the loosest.
2. Push the part in from the **inside** of the case, the side without dots, until its flange lies flush in the recess. Use your fingers only.
3. Turn it over. The part must not fall out through the back.
4. Push it out again from the outside.
5. Repeat with two dots, then one dot.
6. Take the best sample and put the part in and out ten times.

**Passed if** the two-dot sample goes in with one finger, its flange is flush within 0.1 mm, and nothing cracks in ten rounds.

The part can fall back out towards the inside. That is intended: the phone holds it there.

## Step 3: hard part in a soft case (B)

| Set | What it is | Material | Clearance per side: 1 / 2 / 3 dots |
|---|---|---|---|
| B1 | Contour with inner flange, Galaxy S26 Ultra | TPU pocket, PLA part | 0.04 / 0.08 / 0.15 mm |
| B2 | Contour with snap bead, Galaxy S25 Ultra | TPU pocket, PLA part | 0.04 / 0.08 / 0.15 mm |

- **B1:** test it like step 2.
- **B2:** press the part in from the **outside**, the side with the dots, until it snaps. Then pull at it and shake it. It must stay in without glue. To remove it, push from the inside. Repeat ten times and look for white or torn TPU around the hole.

## Step 4: how the case holds the phone (D)

| Sample | Phone | Material | Lip |
|---|---|---|---|
| D1-1 / D1-2 / D1-3 | Galaxy S25 / Galaxy S26 / iPhone 12 | PLA | top and bottom end only, the standard for PLA, ABS and ASA |
| D4 | Galaxy S25 | PETG | also around the corners, the standard for PETG and nylon |

Use a phone with a screen protector, or a dummy phone, for the first try. Wear eye protection: PLA can splinter.

1. Lay the frame on the kitchen scale, screen side up, and set the scale to zero.
2. Put the **bottom end** of the phone in first, under the bottom lip.
3. Press the top end down slowly with both thumbs and watch the scale. Write down the highest value. Stop at 10 kg.
4. Hold the frame with the screen facing down over a pillow. Shake it five times.
5. Push the phone to one side and try to lift the other edge with a fingernail.
6. Push the phone out from behind, through the open section at the volume keys.
7. Repeat ten times. Look at the foot of both end walls for white marks and cracks.

| Passed if | Value |
|---|---|
| Highest force while pressing in | 5 kg or less (about 50 N) |
| Phone after shaking | still fully under both end lips |
| After ten times | no crack, no white line, length of the frame changed by less than 0.2 mm |

The frame has an open back, so it is softer than the full case. If it needs more than 5 kg, the full case will too.

**Optional: spring arms (D2, D3).** An experimental option. D2 needs no phone: hold the base and push the small hook outwards by 0.7 mm, about the thickness of a bank card. It must
spring back fully, 50 times, without white marks at the round hole where the arm starts. Only then print D3, the frame with two arms for the Galaxy S25, and test it like D1.

## Step 5: real case corner (C2)

C2-1 is TPU, C2-2 is PETG. Press the corner of the Galaxy S25 Ultra in. It is the **top left** corner, seen from the screen. Check that the phone lies flat on the back, that the wall touches evenly along the curve, and that the lip covers the screen edge without pressing on the glass.

## Step 6: camera rim (E)

E1-1 is for the Galaxy S26, E1-2 for the S26 Ultra, E1-3 for the S25 Ultra. The piece is the camera area of the case, printed with the rim up.

1. Lay the flat side on the phone's back, around the camera. It must sit flat, without rocking.
2. Lay phone and piece on a glass plate, camera down. Slide a strip of paper (0.1 mm) between lens and glass.
3. Measure with the depth rod of the callipers from the top of the rim to the top of the highest lens ring.
4. Take a photo with every camera, including the ultra-wide one, against a white wall.
5. Take a flash photo of the same wall in a dark room with the ultra-wide camera, with and without the piece.

| Passed if | Value |
|---|---|
| Rim above the highest lens ring | 0.6 mm, at least 0.4 |
| Gap around the camera | even, 0.3 to 0.7 mm, no contact |
| Photos | no dark corner or edge that is missing without the piece |
| Flash photo | no shadow on one side that is missing without the piece |

Then write down the measured height of the lens rings and, separately, of the glass inside them. The drawings of Samsung do not give the glass.

## Step 7: keys and charging port (F, G)

| Sample | What it is | Passed if |
|---|---|---|
| F1-1 | Key openings, Galaxy S25, PETG | Every key can be pressed with a fingertip, and the piece does not press one by itself |
| F1-2 | Key covers, Galaxy S25, TPU | Every key clicks through the cover; the force feels no more than about double |
| G1-1 (1 dot) | Charging port, Galaxy S25 Ultra, standard opening | Your normal USB-C plug clicks in fully |
| G1-2 (2 dots) | The same, larger opening | The thickest plug you own clicks in fully |

Measure the opening of G1-1 and G1-2 with callipers: the larger one must be 1.2 mm wider and 1.2 mm higher.

## Step 8: two-piece case (H)

![The two parts of the case for the iPhone Air](../images/two-piece-iphone-air.png)

A trial design for phones that are too thin for a one-piece PLA case. H1 needs no phone.

1. Push the cap (H1-2) onto the body piece (H1-1) until both sides click.
2. Pull the cap with your fingers. Then lift the free ends of both side tongues with a fingernail and pull again.
3. Repeat 50 times. Look for white marks where the tongues start.
4. If H1 passes, print H2 (iPhone Air) or H3 (Galaxy S25 Edge). Switch supports on for these: the camera rim is lower than the back.
5. Slide the phone in from the top end, push the cap on, and shake it over a pillow.

| Passed if | Value |
|---|---|
| Cap without lifting the tongues | stays on when pulled with 2 kg |
| Joint line | gap 0.3 mm or less, no step you can feel |
| Phone | slides in by its own weight or with light pressure, moves less than 0.7 mm inside |
| After 50 times | no crack, the cap still clicks |

## How to judge a fit

| Word for the table | Meaning |
|---|---|
| Too tight | Does not go in by hand, or goes in and bends the case |
| Good | Goes in with light to firm finger pressure, lies flush, no visible play |
| Loose | Falls in by itself and can be moved sideways |

| Assembly force | Meaning |
|---|---|
| None | Falls in |
| Light | One finger |
| Firm | Thumb pressure |
| Forced | Tool needed, or the part bends |

**Measured clearance:** measure the width of the pocket and of the part with callipers. Subtract, then divide by two. With a three-dot A1 sample you should get about 0.25 mm. A large difference points to the printer, not the design.

## How to report

1. Fill in one row per sample in `00_Test_results.xlsx` (or the CSV file). An empty row means "not tested".
2. Photograph every failure, with the dots or the file name visible.
3. Send the table and photos back, together with printer, nozzle, filament brand and slicer name.

Report failures as carefully as successes. The clearances and the way PLA cases hold the phone are confirmed or changed only on the basis of this table.
