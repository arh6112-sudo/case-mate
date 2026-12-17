# Separate camera rings: which phone, which materials, which joint

92 phones, every case material with every ring material (7 x 7), 5292 rows in [ring-joints.csv](ring-joints.csv).
Made by `tests/joint-matrix.test.ts` from the same code as the app.

**Physical validation: Not tested, for every row.** "Passed" below means a calculation on the 3D model, nothing more. No ring of any kind has been printed and tried.
Calculated holding forces are in [RING-JOINTS.md](../RING-JOINTS.md); they are not measured and not for customer texts.

| | Rows |
|---|---|
| Supported in the app, no glue | 3220 |
| Supported in the app, **needs glue** | 1913 |
| Not supported, export blocked | 100 |
| No separate ring possible, stays part of the case | 59 |

## Not supported

| What | Why |
|---|---|
| iPhone Air, Galaxy S25 Edge with a PLA case, every ring | The phone is too thin: the lip of a PLA case cannot hold it |
| TPU 85A ring that has to snap in (TPU case, 36 phones with the camera near the edge) | Too soft for a snap bead, it would slip out. TPU 95A or a hard ring works |
| No separate ring: 59 pairs | Too little of the ring would rest on the case with the gap of these materials. The ring stays part of the case |

## One line per phone

inside: pushed in from inside, the phone holds it. snap: snaps in from outside. glue: glued in from outside, **adhesive required**. The prototypes are **not in the app**.

| Phone | Hard case (PLA, PETG, ABS, ASA, nylon) | TPU case | Single lens rings | Glue-free prototype | Physical validation |
|---|---|---|---|---|---|
| iPhone 11 | inside | inside | none | not needed | Not tested |
| iPhone 11 Pro | inside | inside | **glue** | lens rings: none possible | Not tested |
| iPhone 11 Pro Max | inside | inside | **glue** | lens rings: none possible | Not tested |
| iPhone 12 | ABS, ASA, PLA: inside; nylon: **glue**; PETG: **glue** or inside | snap | none | hook and locking plate | Not tested |
| iPhone 12 mini | **glue** | snap | none | hook and locking plate | Not tested |
| iPhone 12 Pro | **glue** | snap | none | hook and locking plate | Not tested |
| iPhone 12 Pro Max | ABS, ASA, PETG, PLA: **glue**; nylon: **glue** or no ring | snap | none | hook and locking plate | Not tested |
| iPhone 13 | **glue** | snap | none | hook and locking plate | Not tested |
| iPhone 13 mini | **glue** | snap | none | hook and locking plate | Not tested |
| iPhone 13 Pro | ABS, ASA, PETG, PLA: **glue**; nylon: **glue** or no ring | snap | none | hook and locking plate | Not tested |
| iPhone 13 Pro Max | **glue** | snap | none | hook and locking plate | Not tested |
| iPhone 14 | **glue** | snap | none | hook and locking plate | Not tested |
| iPhone 14 Plus | **glue** | snap | none | hook and locking plate | Not tested |
| iPhone 14 Pro | ABS, ASA, PETG, PLA: **glue**; nylon: **glue** or no ring | snap | none | hook and locking plate | Not tested |
| iPhone 14 Pro Max | ABS, ASA, PETG, PLA: **glue**; nylon: **glue** or no ring | snap | none | hook and locking plate | Not tested |
| iPhone 15 | **glue** | snap | none | hook and locking plate | Not tested |
| iPhone 15 Plus | **glue** | snap | none | hook and locking plate | Not tested |
| iPhone 15 Pro | ABS, ASA, PETG, PLA: **glue**; nylon: **glue** or no ring | snap | none | hook and locking plate | Not tested |
| iPhone 15 Pro Max | ABS, ASA, PETG, PLA: **glue**; nylon: **glue** or no ring | snap | none | hook and locking plate | Not tested |
| iPhone 16 | ABS, ASA, PETG, PLA: **glue**; nylon: **glue** or no ring | snap | none | hook and locking plate | Not tested |
| iPhone 16 Plus | ABS, ASA, PETG, PLA: **glue**; nylon: **glue** or no ring | snap | none | hook and locking plate | Not tested |
| iPhone 16 Pro | ABS, ASA, PETG, PLA: **glue**; nylon: **glue** or no ring | snap | none | hook and locking plate | Not tested |
| iPhone 16 Pro Max | **glue** | snap | none | hook and locking plate | Not tested |
| iPhone 16e | inside | inside | none | not needed | Not tested |
| iPhone 17 | ABS, ASA, PETG, PLA: **glue**; nylon: **glue** or no ring | snap | none | hook and locking plate | Not tested |
| iPhone 17 Pro | ABS, ASA, nylon: **glue** or no ring; PETG, PLA: **glue** | snap | none | hook and locking plate | Not tested |
| iPhone 17 Pro Max | ABS, ASA, nylon: **glue** or no ring; PETG, PLA: **glue** | snap | none | hook and locking plate | Not tested |
| iPhone Air | **PLA not supported** (phone too thin). ABS, ASA, nylon: **glue** or no ring; PETG: **glue** | snap | **glue** | hook and locking plate; lens rings: turn to lock | Not tested |
| iPhone SE 3 | inside | inside | none | not needed | Not tested |
| Pixel 10 | inside | inside | none | not needed | Not tested |
| Pixel 10 Pro | inside | inside | none | not needed | Not tested |
| Pixel 10 Pro XL | inside | inside | none | not needed | Not tested |
| Pixel 7 | **glue** | snap | none | two locking plates | Not tested |
| Pixel 7 Pro | **glue** | snap | none | two locking plates | Not tested |
| Pixel 7a | **glue** | snap | none | two locking plates | Not tested |
| Pixel 8 | **glue** | snap | none | two locking plates | Not tested |
| Pixel 8 Pro | **glue** | snap | none | two locking plates | Not tested |
| Pixel 8a | **glue** | snap | none | two locking plates | Not tested |
| Pixel 9 | inside | inside | none | not needed | Not tested |
| Pixel 9 Pro | inside | inside | none | not needed | Not tested |
| Pixel 9 Pro XL | inside | inside | none | not needed | Not tested |
| Pixel 9a | inside | inside | none | not needed | Not tested |
| Motorola Edge 50 | inside | inside | none | not needed | Not tested |
| Motorola Edge 50 Ultra | inside | inside | none | not needed | Not tested |
| OnePlus 11 | inside | inside | **glue** | lens rings: turn to lock | Not tested |
| OnePlus 12 | inside | inside | **glue** | lens rings: turn to lock | Not tested |
| OnePlus 12r | inside | inside | **glue** | lens rings: turn to lock | Not tested |
| OnePlus 13 | inside | inside | **glue** | lens rings: turn to lock | Not tested |
| OnePlus 13r | inside | inside | **glue** | lens rings: turn to lock | Not tested |
| OnePlus 13s | inside | inside | none | not needed | Not tested |
| OnePlus Nord 4 | inside | inside | none | not needed | Not tested |
| Redmi Note 13 Pro | inside | inside | **glue** | lens rings: turn to lock | Not tested |
| Redmi Note 13 Pro Plus | inside | inside | **glue** | lens rings: turn to lock | Not tested |
| Redmi Note 14 Pro 5g | inside | inside | none | not needed | Not tested |
| Galaxy A16 | inside | inside | none | not needed | Not tested |
| Galaxy A35 | inside | inside | none | not needed | Not tested |
| Galaxy A36 | inside | inside | none | not needed | Not tested |
| Galaxy A54 | inside | inside | none | not needed | Not tested |
| Galaxy A55 | inside | inside | none | not needed | Not tested |
| Galaxy A56 | inside | inside | none | not needed | Not tested |
| Galaxy S21 | **glue** | snap | none | hook and locking plate | Not tested |
| Galaxy S21 Plus | **glue** | snap | none | hook and locking plate | Not tested |
| Galaxy S21 Ultra | **glue** | snap | **glue** | hook and locking plate; lens rings: none possible | Not tested |
| Galaxy S22 | **glue** | snap | none | hook and locking plate | Not tested |
| Galaxy S22 Plus | **glue** | snap | none | hook and locking plate | Not tested |
| Galaxy S22 Ultra | inside | inside | **glue** | lens rings: none possible | Not tested |
| Galaxy S23 | inside | inside | none | not needed | Not tested |
| Galaxy S23 FE | inside | inside | none | not needed | Not tested |
| Galaxy S23 Plus | inside | inside | none | not needed | Not tested |
| Galaxy S23 Ultra | inside | inside | **glue** | lens rings: none possible | Not tested |
| Galaxy S24 | inside | inside | none | not needed | Not tested |
| Galaxy S24 FE | inside | inside | none | not needed | Not tested |
| Galaxy S24 Plus | inside | inside | none | not needed | Not tested |
| Galaxy S24 Ultra | inside | inside | none | not needed | Not tested |
| Galaxy S25 | inside | inside | none | not needed | Not tested |
| Galaxy S25 Edge | **PLA not supported** (phone too thin). inside | inside | **glue** | lens rings: none possible | Not tested |
| Galaxy S25 FE | inside | inside | none | not needed | Not tested |
| Galaxy S25 Plus | inside | inside | none | not needed | Not tested |
| Galaxy S25 Ultra | inside | inside | none | not needed | Not tested |
| Galaxy S26 | inside | inside | none | not needed | Not tested |
| Galaxy S26 FE | inside | inside | none | not needed | Not tested |
| Galaxy S26 Plus | ABS, ASA, PETG, PLA: inside; nylon: **glue** or no ring | snap | none | hook and locking plate | Not tested |
| Galaxy S26 Ultra | inside | inside | none | not needed | Not tested |
| Sony Xperia 1 Vi | inside | inside | none | not needed | Not tested |
| Xiaomi 13 | inside | inside | none | not needed | Not tested |
| Xiaomi 13 Pro | inside | inside | none | not needed | Not tested |
| Xiaomi 14 | inside | inside | none | not needed | Not tested |
| Xiaomi 14 Ultra | inside | inside | **glue** | lens rings: turn to lock | Not tested |
| Xiaomi 14t | inside | inside | none | not needed | Not tested |
| Xiaomi 14t Pro | inside | inside | none | not needed | Not tested |
| Xiaomi 15 | inside | inside | none | not needed | Not tested |
| Xiaomi 15 Ultra | inside | inside | **glue** | lens rings: turn to lock | Not tested |

## Limits of the glue-free prototypes

* **Single lens rings that stay glued:** iPhone 11 Pro, iPhone 11 Pro Max, Galaxy S21 Ultra, Galaxy S22 Ultra, Galaxy S23 Ultra, Galaxy S25 Edge. Their lenses are 3.2 to 3.3 mm apart; the lock needs at least 3.9 mm. This is on purpose, not an open task.
* TPU lens rings, and lens rings in a TPU case: no prototype.
* Hook and locking plate: passed in 1119 pairs, **failed in 31** (nylon case with PLA ring, nylon case with PETG ring, ABS case with PLA ring; 22 phones). The larger gap of these
  pairs leaves only about 0.2 mm of overlap at the hook.
