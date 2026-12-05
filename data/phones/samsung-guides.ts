import type { AccessoryGuide, PhoneProfile } from '@/types/profiles';

/*
 * Samsung accessory reference drawings (supplied by the user, 2026-12-05). Every number below is transcribed AS
 * PRINTED; nothing is scaled off the drawing. The drawings do not dimension the camera, flash, microphone, buttons
 * or ports, so those groups of the profiles stay estimated.
 *
 *   S25-SERIES  "Reference doc for accessories" Galaxy S25 / S25+ / S25 Ultra / S25 Edge, sheets dated 2025-01-13
 *               (file Reference+doc_for_accessories_S25_series_250521.pdf): p.1–4 back views, p.5 "MPP Cover Guide #1"
 *               (magnet position & cover thickness), p.6 "MPP Cover Guide #2" (magnet & shield).
 *   S25FE       "Reference doc for accessories" Galaxy S25 FE, 2025-01-13 (Reference+doc_for_accessories_S25FE_250905.pdf).
 *   S26-SERIES  "MPP Cover Guide" Galaxy S26 / S26 Plus / S26 Ultra, 2025-12-24 (MPP Cover Guide_S26 Series_260122_F.pdf).
 *   S26FE       "S26FE Series reference design guide" (R14), 2025-12-24 (S26FE MPP Guide 2D_26.7.31_R14_FINAL.pdf).
 *
 * Drawing conventions: back views, positions are "distance from the top edge" and "distance from the right-hand edge"
 * as seen looking at the back. d_shift moves the magnet centre DOWN from the device centre. θ_tilt is measured from
 * 12 o'clock to the centre of the shield slit / 'A' magnet, as drawn on the back view.
 */

const DOC = {
  s25: 'Samsung Electronics, "Reference doc for accessories", Galaxy S25 series, sheets dated 2025-01-13 (Reference+doc_for_accessories_S25_series_250521.pdf)',
  s25fe: 'Samsung Electronics, "Reference doc for accessories", Galaxy S25 FE, sheets dated 2025-01-13 (Reference+doc_for_accessories_S25FE_250905.pdf)',
  s26: 'Samsung Electronics, "MPP Cover Guide", Galaxy S26 series, sheets dated 2025-12-24 (MPP Cover Guide_S26 Series_260122_F.pdf)',
  s26fe: 'Samsung Electronics, "S26FE Series reference design guide" (R14), sheets dated 2025-12-24 (S26FE MPP Guide 2D_26.7.31_R14_FINAL.pdf)',
} as const;

/** "[NOTE]" block printed on every back-view sheet */
const NOTES = [
  'Do not block ports (USB / charger / audio port).',
  'Do not block holes (microphone, speaker, vent).',
  'Do not block the image features (camera, flash).',
  'Do not obstruct the NFC antenna and wireless charging coil area with metal or other conductive material.',
];

type Magnet = AccessoryGuide['magnet'];

// ---------------------------------------------------------------- Galaxy S25 series (incl. S25 FE): MPP Cover Guide #2
const S25_ZONES = { 'W_m,1': 0.9, 'W_m,nz': 0.9, 'W_m,2': 1.75, 'W_m,3': 2.025 };
const S25_SHIELD: Magnet['shield'] = { material: 'SPCC', finish: 'Nickel plating', rIn: 23.0, rOut: 27.55, width: 4.55, thickness: 0.5, slit: 22.5 };
const S25_A_AXIAL = "Two halves (W_m,3 + W_m,3), each magnetised through the thickness, opposite poles (pattern ⓐ, S25 Ultra / S25)";
const S25_A_RADIAL = "Magnetised across the width: S on the centre side, N on the outer side (pattern ⓑ, S25+ / S25 Edge / S25 FE)";
const S25_B = 'S | neutral zone (unmagnetised) | N across the width, W_m,1 + W_m,nz + W_m,2; in a U-shaped SPCC shield (identical for all S25 series)';
const s25Magnet = (o: { tilt: number; aGrade: 'N35SH' | 'N45SH'; fe?: boolean }): Magnet => ({
  shift: o.fe ? 2 : 3,
  tilt: o.tilt, tiltTolerance: 0.1,
  coverThickness: o.fe ? { min: 2.05, max: 2.05 } : { min: 2.15, max: 2.15 },
  coverIncludesAirGap: false,
  // "max 0.75 / 0.8 mm (Tol −0.1 mm)"
  magnetToSurface: o.fe ? { min: 0.65, max: 0.75 } : { min: 0.7, max: 0.8 },
  airGap: 0.05,
  totalThickness: o.fe ? 2.1 : 2.2,
  pieces: 16,
  a: { rIn: 23.5, rOut: 27.55, width: 4.05, thickness: 0.7, angle: 22.5, grade: o.aGrade, finish: 'Epoxy coating', magnetization: o.aGrade === 'N35SH' ? S25_A_AXIAL : S25_A_RADIAL },
  b: { rIn: 23.5, rOut: 27.05, width: 3.55, thickness: 0.35, grade: 'N45SH', finish: 'Nickel plating', magnetization: S25_B },
  zones: S25_ZONES,
  adhesive: 0.05,
  stack: 0.95,
  shield: S25_SHIELD,
  tolerance: 0.05,
});

// ---------------------------------------------------------------- Galaxy S26 series: MPP Cover Guide #2 "Magnet Characteristics"
const S26_SHIELD: Magnet['shield'] = { material: 'SPCC (EGI)', rIn: 23.2, rOut: 27.35, width: 4.15, thickness: 0.3, slit: 22.5 };
const S26_A_ULTRA = 'W_m,3 | non-magnetised W_m,4 | W_m,3, the outer parts magnetised through the thickness with opposite poles (pattern ⓐ, S26 Ultra, side view)';
const S26_A_DIAG = 'Split diagonally into S and N across the piece (W_m,5, W_m,6, θ_d,A; pattern ⓑ, top view). Mind the insertion direction.';
const S26_B = 'Asymmetric: W_m,1 | non-magnetised W_m,1 | W_m,2 across the width, in the SPCC shield';
const s26Magnet = (o: { shift: number; ultra?: boolean; fe?: boolean }): Magnet => ({
  shift: o.shift,
  tilt: 0, tiltTolerance: 1,
  coverThickness: o.fe ? { min: 1.6, max: 1.9 } : { min: 1.5, max: 1.9 },
  coverIncludesAirGap: true,
  // S26: 0.4–0.8 ("max 0.8 mm, minus tol. only"); S26 FE: 0.5–0.7
  magnetToSurface: o.fe ? { min: 0.5, max: 0.7 } : { min: 0.4, max: 0.8 },
  // "The sum of d_z,air and d_z,3 shall be 0.35T" (stated in the text of both sheets; the S26 FE table cell is blank)
  innerPlusAir: 0.35,
  pieces: 16,
  a: { rIn: 23.3, rOut: 27.35, width: 4.05, thickness: 0.7, angle: 21.5, grade: 'N35SH', finish: 'Epoxy coating', magnetization: o.ultra ? S26_A_ULTRA : S26_A_DIAG },
  // θ_B,m printed as 22.5° on the S26 sheet and as 8.4° on the S26 FE sheet (kept as printed)
  b: { rIn: 23.5, rOut: 27.05, width: 3.55, thickness: 0.35, angle: o.fe ? 8.4 : 22.5, grade: 'N45SH', finish: 'Nickel plating', magnetization: S26_B },
  zones: { 'W_m,1': 0.9, 'W_m,2': 1.75, 'W_m,3': 1.4, 'W_m,4': 1.25, 'W_m,5': 1.0, 'W_m,6': 3.05, 'θ_d,A': o.fe ? 22.8 : 22.5 },
  adhesive: 0.05,
  stack: 0.75,
  shield: S26_SHIELD,
  ...(o.fe ? { silicone: { coverThickness: 1.9, magnetToSurface: 0.7, thicknessA: 0.85, thicknessB: 0.5, stack: 0.9 } } : {}),
  tolerance: 0.05,
});

interface Raw {
  documents: string[];
  /** NFC antenna area centre and wireless-charging coil centre: [from top, from right] as printed */
  nfc: [number, number];
  coil: [number, number];
  magnet: Magnet;
}

/** Values per profile id, exactly as printed. */
export const SAMSUNG_GUIDES: Record<string, Raw> = {
  'samsung-galaxy-s25': { documents: [DOC.s25], nfc: [37.0, 25.0], coil: [76.47, 35.23], magnet: s25Magnet({ tilt: 10, aGrade: 'N35SH' }) },
  'samsung-galaxy-s25-plus': { documents: [DOC.s25], nfc: [41.85, 23.07], coil: [82.23, 37.89], magnet: s25Magnet({ tilt: 0, aGrade: 'N45SH' }) },
  'samsung-galaxy-s25-ultra': { documents: [DOC.s25], nfc: [42.0, 22.0], coil: [84.41, 38.82], magnet: s25Magnet({ tilt: 8, aGrade: 'N35SH' }) },
  'samsung-galaxy-s25-edge': { documents: [DOC.s25], nfc: [36.0, 25.0], coil: [82.12, 37.79], magnet: s25Magnet({ tilt: 0, aGrade: 'N45SH' }) },
  'samsung-galaxy-s25-fe': { documents: [DOC.s25fe], nfc: [45.0, 23.0], coil: [82.68, 38.33], magnet: s25Magnet({ tilt: 0, aGrade: 'N45SH', fe: true }) },
  'samsung-galaxy-s26': { documents: [DOC.s26], nfc: [33.5, 26.5], coil: [80.88, 35.84], magnet: s26Magnet({ shift: 6.1 }) },
  'samsung-galaxy-s26-plus': { documents: [DOC.s26], nfc: [44.95, 23.55], coil: [82.2, 37.9], magnet: s26Magnet({ shift: 3 }) },
  'samsung-galaxy-s26-ultra': { documents: [DOC.s26], nfc: [42.0, 22.0], coil: [86.29, 39.03], magnet: s26Magnet({ shift: 4.5, ultra: true }) },
  'samsung-galaxy-s26-fe': { documents: [DOC.s26fe], nfc: [45.15, 23.15], coil: [82.83, 38.48], magnet: s26Magnet({ shift: 2, fe: true }) },
};

/** Coil diameter printed on every sheet ("Wireless charging coil Ø42"). */
export const COIL_DIAMETER = 42;

/** Attach the guide to a profile: back-frame points, magnet centre [0, −d_shift], document references. */
export function withAccessoryGuide(p: PhoneProfile): PhoneProfile {
  const g = SAMSUNG_GUIDES[p.id];
  if (!g) return p;
  const { width: W, height: H } = p.body;
  const pt = ([fromTop, fromRight]: [number, number]) => ({ fromTop, fromRight, u: +(W / 2 - fromRight).toFixed(2), v: +(H / 2 - fromTop).toFixed(2) });
  const guide: AccessoryGuide = { documents: g.documents, nfc: pt(g.nfc), coil: { ...pt(g.coil), d: COIL_DIAMETER }, notes: NOTES, magnet: g.magnet };
  return {
    ...p,
    accessoryGuide: guide,
    // the magnet guide defines the ring centre relative to the device centre: on the centre line, d_shift below it
    magnetCenter: [0, -g.magnet.shift],
    sources: [...(p.sources ?? []), ...g.documents],
    sourceNote: `${p.sourceNote} NFC antenna centre, wireless-charging coil (Ø42) and the magnetic-cover guide (magnet ring position, magnet and shield sizes, cover thickness) are taken as printed from Samsung's accessory reference drawing; the drawing does not dimension the camera, buttons or ports.`,
  };
}
