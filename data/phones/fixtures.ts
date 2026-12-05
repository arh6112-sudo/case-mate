import type { PhoneProfile } from '@/types/profiles';
import { builtinPhones } from './index';
import { camFrom, ESTIMATED_STATUS, samsungButtons, bottomStandard } from './helpers';

/**
 * Representative phones for each camera ARCHITECTURE, used by the camera regression matrix
 * (tests/camera-matrix.test.ts) and the visual suite. Each fixture names a built-in profile, so the tests run
 * against the same data users pick; `custom` is a synthetic user-entered profile with an unusual layout.
 *
 * Several architectures overlap (an iPhone Pro is both a triangular lens cluster and a square island with an
 * on-island flash). Each fixture is listed under the property it is there to exercise.
 */
export type CameraArchitecture =
  | 'vertical-ring-column' | 'horizontal-row' | 'triangular' | 'rectangular-island' | 'square-island' | 'full-width-bar'
  | 'horizontal-visor' | 'vertical-pill' | 'circular-module' | 'asymmetric' | 'separated-groups' | 'flash-outside'
  | 'sensor-openings' | 'single-lens' | 'edge-contour' | 'tight-lens-spacing' | 'custom';

export interface CameraFixture {
  architecture: CameraArchitecture;
  profile: PhoneProfile;
  /** what makes this phone a useful test case */
  note: string;
}

const byId = (id: string): PhoneProfile => {
  const p = builtinPhones.find((x) => x.id === id);
  if (!p) throw new Error(`Camera fixture refers to unknown phone ${id}`);
  return p;
};

/**
 * Synthetic custom profile: off-centre island on the RIGHT (seen from the back), a lens outside the island, a flash
 * below it and a sensor between them. No built-in phone has this arrangement; it stands in for user-entered phones.
 */
export const CUSTOM_FIXTURE: PhoneProfile = (() => {
  const W = 73, H = 155;
  const { camera, backFeatures } = camFrom(W, H, {
    island: [44, 67, 6, 34, 7], bump: 2.0, plateau: 1.3,
    lenses: [[52, 14, 11], [52, 27, 10], [61.5, 20.5, 6.5]],
    outside: [[56, 44, 9]], flash: [[66, 44, 4]], sensors: [[47, 44, 3]],
  });
  return {
    id: 'fixture-custom-asymmetric', brand: 'Custom', model: 'Fixture: asymmetric custom phone', year: 2026, verification: 'demonstration', custom: true,
    sourceNote: 'Synthetic test fixture (not a real phone).',
    body: { width: W, height: H, thickness: 8.1, cornerRadius: 10, edgeRadius: 1.6 },
    camera, backFeatures,
    buttons: samsungButtons(H), bottom: bottomStandard(14), tolerance: 0.15, dataStatus: { ...ESTIMATED_STATUS, body: 'estimated' },
  };
})();

export const CAMERA_FIXTURES: CameraFixture[] = [
  { architecture: 'vertical-ring-column', profile: byId('samsung-galaxy-s25'), note: 'Three separate protruding lens rings in a column, no island; flash beside the top ring.' },
  { architecture: 'horizontal-row', profile: byId('oneplus-13s'), note: 'Two lenses side by side on a horizontal island, flash at the end.' },
  { architecture: 'triangular', profile: byId('apple-iphone-16-pro'), note: 'Three lenses in a triangle on a square plateau; flash, mic on the plate (official drawing).' },
  { architecture: 'rectangular-island', profile: byId('motorola-edge-50'), note: 'Tall rectangular island with a lens column, flash and sensor on the island.' },
  { architecture: 'square-island', profile: byId('xiaomi-15'), note: 'Square island with three lenses + flash in a 2×2 grid.' },
  { architecture: 'full-width-bar', profile: byId('google-pixel-8-pro'), note: 'Camera bar running edge to edge; lens rings only 0.5 mm apart (shared window).' },
  { architecture: 'horizontal-visor', profile: byId('google-pixel-9-pro'), note: 'Pill visor that stops short of the edges; flash and sensor stacked at its right end.' },
  { architecture: 'vertical-pill', profile: byId('samsung-galaxy-s26'), note: 'Vertical pill island; the flash sits just outside it.' },
  { architecture: 'circular-module', profile: byId('oneplus-13'), note: 'Large circular module offset to the left; flash outside the circle.' },
  { architecture: 'asymmetric', profile: byId('redmi-note-13-pro-plus'), note: 'One large main lens above two small lenses and the flash.' },
  { architecture: 'separated-groups', profile: byId('samsung-galaxy-s26-ultra'), note: 'Pill island with three lenses PLUS a column of two small outside lenses and the flash beside it.' },
  { architecture: 'flash-outside', profile: byId('apple-iphone-17'), note: 'Vertical pill plateau with the flash just outside it (official drawing).' },
  { architecture: 'sensor-openings', profile: byId('samsung-galaxy-s25-ultra'), note: 'Ring column; beside it a raised laser-AF ring, the flash and a periscope ring (from Samsung’s drawing).' },
  { architecture: 'single-lens', profile: byId('apple-iphone-16e'), note: 'One protruding lens ring with flash and mic beside it (official drawing).' },
  { architecture: 'edge-contour', profile: byId('samsung-galaxy-s22'), note: 'Contour-cut housing merged into the frame corner (island reaches the body edge).' },
  { architecture: 'tight-lens-spacing', profile: byId('samsung-galaxy-s23-fe'), note: 'Ring column with only 1.0 mm between lens rings: separate holes need very small clearances.' },
  { architecture: 'custom', profile: CUSTOM_FIXTURE, note: 'Synthetic user-entered layout: right-hand island, outside lens, flash and sensor below it.' },
];
