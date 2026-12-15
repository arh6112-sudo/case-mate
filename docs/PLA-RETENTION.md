# How hard cases hold the phone

Everything here is calculated or simulated on the digital model. **Nothing has been printed.** Material values are general
datasheet values.

## Result

* PLA, ABS and ASA cases now have a lip on the top and bottom end only. The corners have none. Spring arms are no longer added
  automatically; they remain an option marked "experimental".
* All 92 phones keep at least 0.15 mm of lip over the screen in every case style, except iPhone Air and Galaxy S25 Edge in PLA.
  The five Rugged and three Bumper iPhones that were marginal before now reach 0.15 mm as well.
* For the iPhone Air and the Galaxy S25 Edge there is a working digital prototype of a two-piece PLA case. It is a test piece, not
  a product option. In the app both phones stay blocked in PLA.
* **Open risk:** pressing a phone into a one-piece PLA case may take a lot of force. The formula gives about 60 to 110 N for the
  Galaxy S25 and 40 to 70 N for the iPhone 17 Pro Max if the whole end wall has to bend evenly. A firm thumb press is about
  50 N. The real value should be lower, because floor and wall bend together, but only a print can show it. Test D1 measures it.

## Why the corner lips went

A corner cannot bend outwards. In the simulation the phone, tilted by 1 to 2° while going in, cuts 16 to 34 mm³ deep into stiff
corner lips. With lips on the straight ends only, that falls to 0 to 6 mm³. What is left is at the side keys and the end lip,
which can give way.

The phone goes in **bottom end first**, then the top end is pressed down. To take it out, push from behind through the open section
at the volume keys.

## Holding mechanisms compared

Galaxy S25 in PLA, strain limit 1.50 %. "Hold" is the lip left over the screen after the phone has slid to the other side.

| | Old: lip at ends and corners | **Now: lip at the ends** | Spring arms | Two-piece, sliding | Detachable clips |
|---|---|---|---|---|---|
| Hold | 0.11 mm | 0.19 mm | 0.19 mm ends, 0.40 mm arms | 0.40 mm all round | depends on the clip |
| Highest strain | 1.39 % | 1.16 % | 1.16 % ends, 0.85 % arms | 0.62 %, in the catches only | 0.6 to 0.9 % |
| Force to insert | 60 N or more, corners block | 60 to 110 N, upper bound | same as now, plus 3 N per arm | 2.5 N per catch | not calculated |
| Force to remove | same as insertion | same, pushed from behind | same | lift two catches, pull the cap | lift the clips |
| Where stress concentrates | corners | foot of the end wall | rounded root of the arm | root of the tongue | root of the clip |
| Material | 100 % | 99 % | 99 % | 120 % | about 105 % |
| Print orientation | back down | back down | back down | back down | extra small parts |
| Supports | under a raised camera rim | same | same, none in the slots | same | none for the clips |
| Durability | poor: whole wall bends across the layers | fair | good: bends along the layers | good: nothing else bends | parts get lost |
| Appearance | clean | clean | two 1 mm slots in the back | one parting line | visible clips |
| Protection | corners covered, also in front | corners covered at the side, no lip in front | slightly open to dust | best: lip all round, 2.4 mm walls | gaps at the clips |
| Verdict | replaced | **standard** | experimental option | **for phones that are too thin** | not pursued |

Other ideas from the specification:

* **Open sections at the keys.** Already standard: the side wall is open at the volume keys. This helps removal. It does not hold the phone.
* **Corner relief slots.** Removing the corner lip has the same effect without slots, which would weaken the corner where it hits the ground.
* **Sliding installation in one piece.** Not possible: the raised camera would have to pass the top wall. The two-piece case solves
  this by parting at the camera opening.
* **Detachable retention parts.** Rejected for now: small loose parts, two visible joints per side, and no better hold than the two-piece case.

## Two-piece case for iPhone Air and Galaxy S25 Edge

![Two-piece case, cap pulled off](images/two-piece-iphone-air.png)

The walls of these phones are so low (6.8 and 7.0 mm) that a PLA lip may only reach 0.41 mm before the wall is overstrained. The fit
gap takes 0.30 mm of that, and the remaining 0.11 mm is less than the print tolerance. Increasing the number would not help, since the wall would crack.

In the two-piece case nothing has to bend over the phone. The phone slides into the body under full-length lips. A cap slides over the
top end and catches with one tongue in each side wall. The joint runs through the camera opening.

| | iPhone Air | Galaxy S25 Edge |
|---|---|---|
| Lip reach / hold | 0.70 / 0.40 mm | 0.70 / 0.40 mm |
| Tongue length | 14 mm | 10.6 mm |
| Strain in the tongue | 0.38 % | 0.72 % |
| Force per catch | 0.9 N | 2.5 N |
| Walls | 2.4 mm instead of 1.6 | 2.4 mm instead of 1.6 |
| Plastic, against a one-piece case | 22.6 cm³, +19 % | 24.9 cm³, +17 % |

Checked on the model: the phone slides in over its full length without touching, the cap goes on, only the two catches meet material,
and the phone is held at both sides and both ends. Both parts are clean files. Also checked: 52 of the 92 phones could use this design
as it is; on most others the keys sit too close to the top for the tongues.

Before it can become a product option: print sample H1, then H2 or H3 with a phone; the raised camera rim needs supports.

## Spring arms (experimental)

![Spring arm from inside](images/pla-spring-arm-inside.png)

An L-shaped cut frees a 21 mm long piece of the side wall, with a hook at its end. It bends along the printed layers. Chosen in the app
under "Hold in hard materials". The check stays on "review" and the matrix lists such a case as experimental until samples D2 and D3 have passed.

## Construction by material

| Material | Type | Fit gap | Lip | Keys | Why |
|---|---|---|---|---|---|
| TPU 95A, TPU 85A | soft | 0.05 / 0.00 mm | closed all round, 1.0 mm | covered | Stretches 9 to 11 % at the corners, limit 30 to 40 %. The only material that can be pulled over the phone. |
| PLA | hard, brittle | 0.30 mm | ends only, up to 0.50 mm | open | Limit 1.5 %. Softens at about 55 °C: not for a hot car. |
| ABS, ASA | hard, tougher | 0.30 mm | ends only, up to 0.60 mm | open | Limit 2.5 %. Shrinks 0.5 to 0.6 %, which the cavity compensates. Layer bonding needs an enclosure. |
| PETG | semi-rigid | 0.25 mm | all round with gaps, up to 0.70 mm | open | Limit 3 %. See the note. |
| Nylon | semi-rigid | 0.25 mm | all round with gaps, up to 0.80 mm | open | Limit 4.5 %, tough. Shrinks 0.8 % and must be dry. |

**PETG and nylon need a decision.** They still have lips around the corners. In the simulation, PETG corners get in the way about as much as PLA ones
did (15 to 23 mm³). PETG gives more, so it may still work, but nothing proves it. The matrix therefore lists every PETG and nylon case as experimental. Sample D4
answers the question. If it fails, PETG and nylon get the same lip as PLA; on the model that brings the overlap to zero.

## Code

`engine/geometry/construction.ts` (lip), `engine/geometry/springArms.ts`, `engine/assembly/twoPiece.ts` (prototype), checks in
`engine/validation/mechanics.ts`. Tests: `lip-retention`, `spring-arms`, `two-piece`.
