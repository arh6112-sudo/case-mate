# Samsung: measurement evidence for six phones

| Phone | Sheet | Main rings above the back | Confirm on a phone first |
|---|---|---|---|
| Galaxy S26 Ultra | [sheet](galaxy-s26-ultra.md) | 4.44 | ring height |
| Galaxy S26+ | [sheet](galaxy-s26-plus.md) | 3.20 (corrected, was 2.34) | ring height |
| Galaxy S26 | [sheet](galaxy-s26.md) | 3.20 (corrected, was 2.34) | ring height |
| Galaxy S25 Ultra | [sheet](galaxy-s25-ultra.md) | 2.45 | corner fit: test pieces C1 and C2 |
| Galaxy S25+ | [sheet](galaxy-s25-plus.md) | 1.90 | – |
| Galaxy S25 | [sheet](galaxy-s25.md) | 1.89 | – |

The values come from Samsung's own 1:1 drawings, measured from the drawn lines. Samsung prints no dimensions for cameras, keys
or openings. No phone was measured and no case was fitted. None of the six is approved; that is the owner's decision after a test print.

## Second reading on 2026-12-14

All six drawings were read again, independently of the stored profiles.

* Camera positions, diameters, flash, sensor rings, keys and USB-C agree with the profiles to 0.02 mm, corner radii to 0.05 mm.
* **One error was found and corrected:** island and ring height of the Galaxy S26 and S26+ were 0.86 mm too low. Cases
  exported before the correction have a camera rim lower than the lenses.
* The 4.44 mm of the S26 Ultra is confirmed in both side views: it is the top of the metal lens rings above the flat back. Details are in its sheet.
* S25 series: the keys sit 0.21 to 0.25 mm closer to the screen than the middle. The opening has 0.80 mm of room, so this is covered.

`evidence.json` holds the second reading. `tests/samsung-sheets.test.ts` compares it with the profiles on every test run and
writes the sheets (`SAMSUNG_SHEETS=1`). Samsung's drawings themselves are not in this repository.
