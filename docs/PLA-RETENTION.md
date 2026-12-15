# PLA: phones that were only marginally held

Scope: PLA cases where the engine rated the hold "marginal" on main `60d1136`, plus the two phones it refuses.
Everything here is calculated or simulated on the digital model. **Nothing has been printed.**

## Result

* 13 phones were marginal in the default PLA case. All 13 now get a different holding feature, spring arms.
* iPhone Air and Galaxy S25 Edge stay blocked in PLA. Their ends cannot be held.
* Cases in TPU and PETG keep their construction.
* The check "Spring arms" stays on "review" in the app until a printed sample has passed. It does not block the export.

## Root cause

The lip has to do two opposite things. It must hold the phone, and the phone must get past it.

1. **The wall is the spring.** In the old design the whole 1.6 mm wall bends outwards while the phone goes in. It bends over
   only 8 to 9 mm of height, across the printed layers, which is the weak direction. At the 1.5 % strain limit for PLA the lip
   can reach at most about 0.42 mm over the phone.
2. **The fit gap uses most of it.** The phone has 0.30 mm of room on each side. When it slides to one side, only
   0.42 − 0.30 = 0.12 mm of lip is left on the other side. That is the place where the phone comes out: the long edge it moved
   away from.
3. **The corners do not bend.** The old case also had lips at the corners. In the simulation, they block the phone
   while it is tilted 1 to 2° (16 to 19 mm³ of overlap with stiff material).

**Why not simply a larger lip?** More reach means more bending. At 0.60 mm reach the wall would need about 2 % strain, above
the limit, and the corners would block even more. The phone would be held better only if the case survived putting it in.

## Options considered

| Option | Judgement |
|---|---|
| Larger lip | Rejected: exceeds the strain limit on insertion, see above |
| Segmented lip (lip only on parts of the wall) | Used for the ends. On its own not enough: each segment still bends the same short wall |
| Thinner or higher wall | Rejected: changes protection and size of the whole case |
| Relief slot that frees part of the wall | **Used:** the freed part becomes a long arm |
| Smaller fit gap | Rejected: the gap covers printer tolerance, so phones might not go in |

## Correction: spring arms

![Spring arm from inside](images/pla-spring-arm-inside.png)

![The same arm from the back](images/pla-spring-arm-outside.png)

* One arm per long side. An L-shaped cut frees it: a 1.0 mm slot through the back, next to the side wall, and a 1.0 mm slit through the wall at the free end. The root is rounded.
* The arm bends along the wall over about 21 mm, within the printed layers, so it can move much further at less strain.
* A hook at its end reaches 0.70 mm over the screen edge: 0.30 mm for the fit gap plus 0.40 mm that remains. It has a
  45° lead-in.
* The bottom and top ends keep a straight lip of 0.49 to 0.50 mm. It can be higher than before because the bottom end goes in first and only
  the top end has to pass.
* The corner lips are removed. In the simulation the overlap during insertion falls from 16 to 19 mm³ to between 0 and 3.3 mm³. What remains is at the phone's own side keys.

**Putting the phone in:** bottom end first under the lip, then press the top end down until both hooks snap over.
**Taking it out:** push from behind through the open section at the volume keys; the finger notch is on the opposite side.

Arms are only used in rigid materials, with the automatic lip, when the old lip would leave less than 0.15 mm, and when both walls have room.

## The 13 phones

Default case: wall 1.6 mm, fit gap 0.30 mm per side, lip height 0.90 mm. Before and after in mm. All 13 could be exported before
(status "review") and still can.

| Phone | Thickness | Case height | Lip reach before → after | Held when the phone has moved over, before → ends / arm after | Strain putting the phone in, before → after (limit 1.50 %) | Arm strain | Release force per arm, calculated | Open section |
|---|---|---|---|---|---|---|---|---|
| iPhone 12 Pro Max | 7.39 | 8.59 | 0.43 → 0.50 | 0.13 → 0.20 / 0.40 | 1.40 → 1.14 % | 0.86 % | 2.8 N | left, 37 |
| iPhone 12 Pro | 7.39 | 8.59 | 0.43 → 0.50 | 0.13 → 0.20 / 0.40 | 1.40 → 1.14 % | 0.86 % | 2.8 N | left, 37 |
| iPhone 12 | 7.39 | 8.59 | 0.43 → 0.50 | 0.13 → 0.20 / 0.40 | 1.40 → 1.14 % | 0.86 % | 2.8 N | left, 37 |
| iPhone 12 mini | 7.39 | 8.59 | 0.43 → 0.50 | 0.13 → 0.20 / 0.40 | 1.40 → 1.14 % | 0.86 % | 2.8 N | left, 37 |
| iPhone SE (2nd/3rd gen) | 7.31 | 8.51 | 0.42 → 0.50 | 0.12 → 0.20 / 0.40 | 1.39 → 1.16 % | 0.82 % | 3.5 N | left, 35 |
| Galaxy S26+ | 7.30 | 8.50 | 0.42 → 0.50 | 0.12 → 0.20 / 0.40 | 1.40 → 1.16 % | 0.85 % | 3.0 N | right, 32 |
| Galaxy S26 | 7.20 | 8.40 | 0.41 → 0.49 | 0.11 → 0.19 / 0.40 | 1.39 → 1.16 % | 0.85 % | 2.9 N | right, 32 |
| Galaxy S25+ | 7.30 | 8.50 | 0.42 → 0.50 | 0.12 → 0.20 / 0.40 | 1.40 → 1.16 % | 0.85 % | 3.0 N | right, 32 |
| Galaxy S25 | 7.20 | 8.40 | 0.41 → 0.49 | 0.11 → 0.19 / 0.40 | 1.39 → 1.16 % | 0.85 % | 2.9 N | right, 32 |
| Galaxy S26 FE | 7.40 | 8.60 | 0.43 → 0.50 | 0.13 → 0.20 / 0.40 | 1.40 → 1.14 % | 0.85 % | 3.0 N | right, 34 |
| Galaxy S25 FE | 7.40 | 8.60 | 0.43 → 0.50 | 0.13 → 0.20 / 0.40 | 1.40 → 1.14 % | 0.85 % | 3.0 N | right, 34 |
| Galaxy A56 | 7.40 | 8.60 | 0.43 → 0.50 | 0.13 → 0.20 / 0.40 | 1.40 → 1.14 % | 0.85 % | 3.0 N | right, 34 |
| Galaxy A36 | 7.40 | 8.60 | 0.43 → 0.50 | 0.13 → 0.20 / 0.40 | 1.40 → 1.14 % | 0.85 % | 3.0 N | right, 34 |

Same for all 13: problem at the long side edges, same root cause, same insertion direction, same correction. Arm: 21 mm free length plus an 8 mm hook.

## Still blocked in PLA

| Phone | Thickness | Case height | Lip reach | Left after the phone moves over |
|---|---|---|---|---|
| iPhone Air | 5.64 | 6.84 | 0.27 | −0.03: not held |
| Galaxy S25 Edge | 5.80 | 7.00 | 0.29 | −0.01: not held |

The walls are too low for the ends to hold, and arms on the long sides cannot replace that. Offer TPU or PETG.

## Other case styles

The same rule applies in every style, so more PLA cases change than the 13 above.

| Style, PLA, 92 phones | Marginal before | Now with arms | Still marginal |
|---|---|---|---|
| Slim | 18 (the 13 plus Galaxy S24, S23+, S23, S22+, S22) | 18 | 0 |
| Rugged | 74 | 69 | 5: iPhone 17, 16 Pro Max, 16 Pro, 16 Plus, 16 |
| Bumper | 44 | 41 | 3: iPhone 17, 16 Plus, 16 |
| Lattice, magnetic, designer | 13 each | 13 each | 0 |

The remaining phones have no room for an arm between their side keys. They keep the old lip, stay exportable and keep the "marginal" notice. Recommend TPU or PETG for them.

Rugged in ABS on the Galaxy S25 Edge also gets arms.

## What stays uncertain

* Force and strain are calculated with textbook beam formulas and general PLA values, not measured.
* 3 N per arm, roughly the weight of 300 g, is modest. The phone is meant to stay in when turned over and shaken. A drop onto a corner is not covered.
* PLA creeps. An arm kept bent in a warm car may relax. At rest the arm is not bent.
* The slots are visible from the back: 1 mm wide, about 21 mm long, one on each side. Dust can get in there.
* **Cases that already passed have the same corner lips** and may be hard to put in as well. They were left unchanged. If the printed arm
  passes, extending it to them is the recommended next step.

Test: step 4 of the [physical test kit](physical-testing/TESTING.md), samples D1 and D2. Code: `engine/geometry/springArms.ts`,
checks in `engine/validation/mechanics.ts`, tests in `tests/spring-arms.test.ts` and `tests/lip-retention.test.ts`.
