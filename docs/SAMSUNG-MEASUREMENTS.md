# Samsung measurements

Where the camera, key and opening positions of six Galaxy profiles come from (`data/phones/android.ts`, `fromSheet`).

## Sources

* **S25 series:** Samsung, "Reference doc for accessories", `Reference+doc_for_accessories_S25_series_250521.pdf`,
  sheets dated 2025-01-13. p. 1 Galaxy S25, p. 2 S25+, p. 3 S25 Ultra.
* **S26 series:** Samsung, "MPP Cover Guide", `MPP Cover Guide_S26 Series_260122_F.pdf`, sheets dated 2025-12-24.
  p. 1 Galaxy S26, p. 2 S26+, p. 3 S26 Ultra.

## Method

The sheets are 1:1 vector drawings (A3). Samsung prints no dimensions for cameras, keys or openings, so these values are
**measured from the drawn lines, not printed by Samsung**. The drawn body agrees with the published width and height to
0.05 mm. No phone was measured.

Coordinates, all in mm:

* Back view: x from the left edge, y down from the top. Profile frame: u = x − W/2, v = H/2 − y.
* Side views: key centre from the top edge. Heights are measured from the flat back.
* Bottom view: x from the centre line, positive to the right when looking at the screen.

## Values

| | S25 | S25+ | S25 Ultra | S26 | S26+ | S26 Ultra |
|---|---|---|---|---|---|---|
| Body, published W × H × D | 70.5 × 146.9 × 7.2 | 75.8 × 158.4 × 7.3 | 77.6 × 162.8 × 8.2 | 71.7 × 149.6 × 7.2 | 75.8 × 158.4 × 7.3 | 78.1 × 163.6 × 7.9 |
| Corner radius | 8.7 | 9.4 | 5.2 | 7.6 | 7.8 | 7.6 |
| Camera island x; y | none | none | none | 3.70–24.00; 3.73–56.09 | 3.35–23.65; 3.40–56.12 | 4.16–25.55; 4.16–61.96 |
| Main rings, diameter | 14.56 | 15.42 | 16.35 | 15.00 | 15.00 | 16.90 |
| Main rings, x | 12.60 | 12.92 | 14.18 | 13.85 | 13.50 | 14.86 |
| Main rings, y | 12.60 / 28.66 / 44.72 | 12.92 / 29.90 / 46.88 | 14.18 / 32.43 / 50.68 | 13.85 / 29.91 / 45.97 | 13.51 / 29.76 / 46.01 | 14.86 / 33.06 / 51.26 |
| Island height | – | – | – | 1.92 | 1.92 | 2.65 |
| Main ring height | 1.89 | 1.90 | 2.45 | 3.20 | 3.20 | 4.44 |
| Flash, x; y; diameter | 26.78; 20.63; 4.30 | 27.68; 21.41; 4.30 | 30.98; 23.30; 3.90 | 29.35; 21.88; 4.30 | 29.00; 21.64; 4.30 | 32.86; 23.96; 3.90 |
| Sensor ring, x; y; diameter | – | – | 30.98; 14.18; 9.72 | – | – | 32.86; 14.86; 9.71 |
| Lens 4, x; y; diameter | – | – | 30.98; 32.43; 9.72 | – | – | 32.86; 33.06; 9.71 |
| Sensor ring and lens 4 height | – | – | 1.55 | – | – | 1.53 |
| Volume key, centre; length | 36.69; 20.10 | 38.39; 20.06 | 41.60; 21.10 | 35.82; 20.26 | 36.02; 20.10 | 40.94; 20.14 |
| Power key, centre; length | 61.69; 11.10 | 63.39; 11.10 | 67.40; 11.67 | 62.00; 13.62 | 62.20; 13.46 | 67.12; 13.50 |
| USB-C, centred, w × h | 9.39 × 3.61 | 9.39 × 3.61 | 9.39 × 3.61 | 8.78 × 3.00 | 8.78 × 3.00 | 8.78 × 3.00 |
| Speaker, x; w × h | 16.80; 10.20 × 1.40 | 16.80; 10.20 × 1.40 | −16.55; 10.16 × 1.36 | 16.95; 10.16 × 1.36 | 16.80; 10.16 × 1.36 | −17.50; 10.16 × 1.36 |
| Microphone, x; diameter | −7.06; 1.41 | −7.08; 1.41 | 7.86; 1.41 | −6.83; 1.37 | −7.08; 1.37 | 7.24; 1.36 |
| S Pen, x; w × h | – | – | −32.58; 7.07 × 2.51 | – | – | −32.98; 6.00 × 2.41 |

## Notes

* **Corner radius.** The drawn corners are not single arcs. The value is the radius that matches the outline on the corner
  diagonal; all four corners agree to 0.03 mm. Near the straight edges the real outline differs slightly from an arc of
  that radius, so the corner fit needs a printed check.
* **S26 Ultra corrections.** The upper right ring holds two small windows: it is a sensor, not a lens. The earlier
  profile, taken from a product picture, called it a lens and had the main rings 1.2 mm too small.
* **S26 Ultra ring height.** 4.44 mm is the top of the metal rings of the three main lenses above the flat back, in both
  side views. The island ends at 2.65. Check it on a phone before selling cases for it.
* **S26 and S26+ heights corrected on 2026-12-14.** Island 1.06 → 1.92, rings 2.34 → 3.20. The old values were measured
  from a step of the island instead of the flat back. One sheet per phone, with the second reading: [docs/samsung](samsung/README.md).
* **Three separate heights.** `camera.plateau` is the island, `camera.bump` the top of the lens rings, `camera.glass` the cover
  glass. The sheets do not show the glass, so it is empty for all phones. The case protects the highest of the three.
* **Other Galaxy phones** (S24 and older, S25 Edge, FE and A models; 23 profiles) are estimates and were not read from a drawing. The mistake of the
  S26 cannot occur there, but their camera heights are unconfirmed. Their printing files stay blocked in the preview.
* Saved projects hold only the design, never geometry. An old S26 project therefore gets the corrected height when opened
  (`tests/samsung-heights.test.ts`: 3D, drawing, STL, 3MF, OBJ, separate contour and ZIP).
* Not stored in the profiles: top microphones and the SIM tray.

## Readiness

"Ready" means every value used for the case comes from the sheet and the digital tests pass. It does not mean a case has
been fitted to a phone. Approval is the owner's decision.

| Model | Drawing data | Check first |
|---|---|---|
| Galaxy S25, S25+ | ready | PLA is held by the end lips only, not yet printed ([PLA-RETENTION.md](PLA-RETENTION.md)): print sample D1, or offer TPU first |
| Galaxy S26, S26+ | ready, with a reservation | confirm the corrected 3.20 mm ring height on a phone; PLA as above |
| Galaxy S25 Ultra | ready | the corner radius changed from 9 to 5.2 mm: check the corner fit with C1 and C2 of the [test kit](physical-testing/TESTING.md) |
| Galaxy S26 Ultra | ready, with a reservation | confirm the 4.44 mm ring height on a phone |
