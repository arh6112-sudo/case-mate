import type { PhoneProfile } from '@/types/profiles';
import {
  bottomStandard, cameraBar, cameraCircle, cameraTopLeft, motorolaButtons, oneplusButtons, phone, pixelButtons, samsungButtons, sonyButtons, xiaomiButtons,
} from './helpers';

// Body W × H × D from each manufacturer's published specifications.

const S = 'Samsung';
/** Galaxy S-series vertical lens column (individual lenses; the case opening covers all of them). */
const sColumn = (W: number, H: number, h = 40, w = 13, bump = 1.3) => cameraTopLeft(W, H, w, h, 6, w / 2, bump);
/** Ultra models: S Pen silo on the bottom edge (front frame: left of the USB-C port). */
const ultraBottom = (W: number) => [...bottomStandard(15), { id: 'pen', kind: 'sim-tray' as const, x: -(W / 2 - 13), width: 7, height: 3.2 }];

/** S26 family: lenses grouped on a raised vertical pill island. */
const sPill = (W: number, H: number, w: number, h: number, bump: number) => cameraTopLeft(W, H, w, h, 5.5, w / 2, bump);

export const samsungPhones: PhoneProfile[] = [
  phone({ id: 'samsung-galaxy-s26-ultra', brand: S, model: 'Galaxy S26 Ultra', year: 2026, W: 78.1, H: 163.6, T: 7.9, R: 9.5, e: 1.2,
    camera: sPill(78.1, 163.6, 25, 48, 2.2), buttons: samsungButtons(163.6), bottom: ultraBottom(78.1) }),
  phone({ id: 'samsung-galaxy-s26-plus', brand: S, model: 'Galaxy S26+', year: 2026, W: 75.8, H: 158.4, T: 7.3, R: 10, e: 1.4, camera: sPill(75.8, 158.4, 20, 44, 1.8), buttons: samsungButtons(158.4) }),
  phone({ id: 'samsung-galaxy-s26', brand: S, model: 'Galaxy S26', year: 2026, W: 71.7, H: 149.6, T: 7.2, R: 9.5, e: 1.4, camera: sPill(71.7, 149.6, 19, 42, 1.8), buttons: samsungButtons(149.6) }),
  phone({ id: 'samsung-galaxy-s26-fe', brand: S, model: 'Galaxy S26 FE', year: 2026, W: 76.9, H: 161.6, T: 7.4, R: 10, e: 1.4, camera: sColumn(76.9, 161.6, 42), buttons: samsungButtons(161.6),
    note: 'Published height differs between sources (161.1 / 161.6 mm); the larger value is used. Confirm before printing.' }),
  phone({ id: 'samsung-galaxy-s25-ultra', brand: S, model: 'Galaxy S25 Ultra', year: 2025, W: 77.6, H: 162.8, T: 8.2, R: 9, e: 1.2,
    camera: cameraTopLeft(77.6, 162.8, 24, 46, 6, 8, 1.8), buttons: samsungButtons(162.8), bottom: ultraBottom(77.6) }),
  phone({ id: 'samsung-galaxy-s25-edge', brand: S, model: 'Galaxy S25 Edge', year: 2025, W: 75.6, H: 158.2, T: 5.8, R: 9.5, e: 0.9,
    camera: cameraTopLeft(75.6, 158.2, 22, 36, 5, 10, 2.4), buttons: samsungButtons(158.2).map((b) => ({ ...b, height: 2 })) }),
  phone({ id: 'samsung-galaxy-s25-plus', brand: S, model: 'Galaxy S25+', year: 2025, W: 75.8, H: 158.4, T: 7.3, R: 10, e: 1.4, camera: sColumn(75.8, 158.4, 42), buttons: samsungButtons(158.4) }),
  phone({ id: 'samsung-galaxy-s25', brand: S, model: 'Galaxy S25', year: 2025, W: 70.5, H: 146.9, T: 7.2, R: 9.5, e: 1.4, camera: sColumn(70.5, 146.9), buttons: samsungButtons(146.9) }),
  phone({ id: 'samsung-galaxy-s25-fe', brand: S, model: 'Galaxy S25 FE', year: 2025, W: 76.6, H: 161.3, T: 7.4, R: 10, e: 1.4, camera: sColumn(76.6, 161.3, 42), buttons: samsungButtons(161.3) }),
  phone({ id: 'samsung-galaxy-s24-ultra', brand: S, model: 'Galaxy S24 Ultra', year: 2024, W: 79.0, H: 162.3, T: 8.6, R: 4.5, e: 1.2,
    camera: cameraTopLeft(79.0, 162.3, 24, 46, 6, 7, 1.6), buttons: samsungButtons(162.3), bottom: ultraBottom(79.0) }),
  phone({ id: 'samsung-galaxy-s24-plus', brand: S, model: 'Galaxy S24+', year: 2024, W: 75.9, H: 158.5, T: 7.7, R: 10, e: 1.4, camera: sColumn(75.9, 158.5, 42), buttons: samsungButtons(158.5) }),
  phone({ id: 'samsung-galaxy-s24', brand: S, model: 'Galaxy S24', year: 2024, W: 70.6, H: 147.0, T: 7.6, R: 9.5, e: 1.4, camera: sColumn(70.6, 147.0), buttons: samsungButtons(147.0) }),
  phone({ id: 'samsung-galaxy-s24-fe', brand: S, model: 'Galaxy S24 FE', year: 2024, W: 77.3, H: 162.0, T: 8.0, R: 10, e: 1.4, camera: sColumn(77.3, 162.0, 42), buttons: samsungButtons(162.0) }),
  phone({ id: 'samsung-galaxy-s23-ultra', brand: S, model: 'Galaxy S23 Ultra', year: 2023, W: 78.1, H: 163.4, T: 8.9, R: 6, e: 3.5,
    camera: cameraTopLeft(78.1, 163.4, 24, 46, 6, 7, 1.6), buttons: samsungButtons(163.4), bottom: ultraBottom(78.1) }),
  phone({ id: 'samsung-galaxy-s23-plus', brand: S, model: 'Galaxy S23+', year: 2023, W: 76.2, H: 157.8, T: 7.6, R: 10, e: 1.6, camera: sColumn(76.2, 157.8, 42), buttons: samsungButtons(157.8) }),
  phone({ id: 'samsung-galaxy-s23', brand: S, model: 'Galaxy S23', year: 2023, W: 70.9, H: 146.3, T: 7.6, R: 9.5, e: 1.6, camera: sColumn(70.9, 146.3), buttons: samsungButtons(146.3) }),
  phone({ id: 'samsung-galaxy-s23-fe', brand: S, model: 'Galaxy S23 FE', year: 2023, W: 76.5, H: 158.0, T: 8.2, R: 10, e: 1.8, camera: sColumn(76.5, 158.0, 40), buttons: samsungButtons(158.0) }),
  phone({ id: 'samsung-galaxy-s22-ultra', brand: S, model: 'Galaxy S22 Ultra', year: 2022, W: 77.9, H: 163.3, T: 8.9, R: 6, e: 3.5,
    camera: cameraTopLeft(77.9, 163.3, 24, 44, 6, 7, 1.5), buttons: samsungButtons(163.3), bottom: ultraBottom(77.9) }),
  phone({ id: 'samsung-galaxy-s22-plus', brand: S, model: 'Galaxy S22+', year: 2022, W: 75.8, H: 157.4, T: 7.6, R: 10, e: 1.6,
    camera: cameraTopLeft(75.8, 157.4, 22, 44, 1.5, 6, 1.2), buttons: samsungButtons(157.4) }),
  phone({ id: 'samsung-galaxy-s22', brand: S, model: 'Galaxy S22', year: 2022, W: 70.6, H: 146.0, T: 7.6, R: 9.5, e: 1.6,
    camera: cameraTopLeft(70.6, 146.0, 21, 42, 1.5, 6, 1.2), buttons: samsungButtons(146.0) }),
  phone({ id: 'samsung-galaxy-s21-ultra', brand: S, model: 'Galaxy S21 Ultra', year: 2021, W: 75.6, H: 165.1, T: 8.9, R: 10, e: 3.5,
    camera: cameraTopLeft(75.6, 165.1, 28, 52, 1.5, 7, 2.0), buttons: samsungButtons(165.1) }),
  phone({ id: 'samsung-galaxy-s21-plus', brand: S, model: 'Galaxy S21+', year: 2021, W: 75.6, H: 161.5, T: 7.8, R: 10, e: 2.5,
    camera: cameraTopLeft(75.6, 161.5, 23, 47, 1.5, 6, 1.2), buttons: samsungButtons(161.5) }),
  phone({ id: 'samsung-galaxy-s21', brand: S, model: 'Galaxy S21', year: 2021, W: 71.2, H: 151.7, T: 7.9, R: 10, e: 2.5,
    camera: cameraTopLeft(71.2, 151.7, 22, 46, 1.5, 6, 1.2), buttons: samsungButtons(151.7) }),
  phone({ id: 'samsung-galaxy-a56', brand: S, model: 'Galaxy A56', year: 2025, W: 77.5, H: 162.2, T: 7.4, R: 10, e: 1.4,
    camera: cameraTopLeft(77.5, 162.2, 20, 44, 5.5, 10, 1.5), buttons: samsungButtons(162.2) }),
  phone({ id: 'samsung-galaxy-a36', brand: S, model: 'Galaxy A36', year: 2025, W: 78.2, H: 162.9, T: 7.4, R: 10, e: 1.4,
    camera: cameraTopLeft(78.2, 162.9, 20, 44, 5.5, 10, 1.3), buttons: samsungButtons(162.9) }),
  phone({ id: 'samsung-galaxy-a16', brand: S, model: 'Galaxy A16', year: 2024, W: 77.9, H: 164.4, T: 7.9, R: 10, e: 1.6,
    camera: cameraTopLeft(77.9, 164.4, 20, 44, 5.5, 10, 1.6), buttons: samsungButtons(164.4) }),
  phone({ id: 'samsung-galaxy-a55', brand: S, model: 'Galaxy A55', year: 2024, W: 77.4, H: 161.1, T: 8.2, R: 10, e: 1.6, camera: sColumn(77.4, 161.1, 40, 13, 1.0), buttons: samsungButtons(161.1) }),
  phone({ id: 'samsung-galaxy-a35', brand: S, model: 'Galaxy A35', year: 2024, W: 78.0, H: 161.7, T: 8.2, R: 10, e: 1.6, camera: sColumn(78.0, 161.7, 40, 13, 1.0), buttons: samsungButtons(161.7) }),
  phone({ id: 'samsung-galaxy-a54', brand: S, model: 'Galaxy A54', year: 2023, W: 76.7, H: 158.2, T: 8.2, R: 10, e: 1.6, camera: sColumn(76.7, 158.2, 40, 13, 1.0), buttons: samsungButtons(158.2) }),
];

const G = 'Google';
export const googlePhones: PhoneProfile[] = [
  phone({ id: 'google-pixel-10-pro-xl', brand: G, model: 'Pixel 10 Pro XL', year: 2025, W: 76.6, H: 162.8, T: 8.5, R: 12, e: 2, camera: { u: 0, v: 162.8 / 2 - 26, width: 52, height: 18, cornerRadius: 9, bump: 2.6 }, buttons: pixelButtons(162.8), magnet: true }),
  phone({ id: 'google-pixel-10-pro', brand: G, model: 'Pixel 10 Pro', year: 2025, W: 72.0, H: 152.8, T: 8.6, R: 11, e: 2, camera: { u: 0, v: 152.8 / 2 - 25, width: 50, height: 17, cornerRadius: 8.5, bump: 2.6 }, buttons: pixelButtons(152.8), magnet: true }),
  phone({ id: 'google-pixel-10', brand: G, model: 'Pixel 10', year: 2025, W: 72.0, H: 152.8, T: 8.6, R: 11, e: 2, camera: { u: 0, v: 152.8 / 2 - 25, width: 50, height: 17, cornerRadius: 8.5, bump: 2.4 }, buttons: pixelButtons(152.8), magnet: true,
    note: 'Pixel 10 body size assumed equal to the Pixel 10 Pro; confirm against Google’s spec sheet.' }),
  phone({ id: 'google-pixel-9-pro-xl', brand: G, model: 'Pixel 9 Pro XL', year: 2024, W: 76.6, H: 162.8, T: 8.5, R: 12, e: 2, camera: { u: 0, v: 162.8 / 2 - 26, width: 52, height: 18, cornerRadius: 9, bump: 2.5 }, buttons: pixelButtons(162.8) }),
  phone({ id: 'google-pixel-9-pro', brand: G, model: 'Pixel 9 Pro', year: 2024, W: 72.0, H: 152.8, T: 8.5, R: 11, e: 2, camera: { u: 0, v: 152.8 / 2 - 24, width: 50, height: 17, cornerRadius: 8.5, bump: 2.5 }, buttons: pixelButtons(152.8) }),
  phone({ id: 'google-pixel-9', brand: G, model: 'Pixel 9', year: 2024, W: 72.0, H: 152.8, T: 8.5, R: 11, e: 2, camera: { u: 0, v: 152.8 / 2 - 24, width: 48, height: 17, cornerRadius: 8.5, bump: 2.4 }, buttons: pixelButtons(152.8) }),
  phone({ id: 'google-pixel-9a', brand: G, model: 'Pixel 9a', year: 2025, W: 73.3, H: 154.7, T: 8.9, R: 11, e: 2.2, camera: cameraTopLeft(73.3, 154.7, 30, 13, 7, 6.5, 0.6), buttons: pixelButtons(154.7) }),
  phone({ id: 'google-pixel-8-pro', brand: G, model: 'Pixel 8 Pro', year: 2023, W: 76.5, H: 162.6, T: 8.8, R: 12, e: 2.4, camera: cameraBar(76.5, 162.6, 27, 16, 4, 2.4), buttons: pixelButtons(162.6) }),
  phone({ id: 'google-pixel-8', brand: G, model: 'Pixel 8', year: 2023, W: 70.8, H: 150.5, T: 8.9, R: 11, e: 2.4, camera: cameraBar(70.8, 150.5, 26, 14, 4, 2.2), buttons: pixelButtons(150.5) }),
  phone({ id: 'google-pixel-8a', brand: G, model: 'Pixel 8a', year: 2024, W: 72.7, H: 152.1, T: 8.9, R: 12, e: 2.6, camera: cameraBar(72.7, 152.1, 25, 13, 4, 1.8), buttons: pixelButtons(152.1) }),
  phone({ id: 'google-pixel-7-pro', brand: G, model: 'Pixel 7 Pro', year: 2022, W: 76.6, H: 162.9, T: 8.9, R: 12, e: 3.0, camera: cameraBar(76.6, 162.9, 29, 17, 4, 2.6), buttons: pixelButtons(162.9) }),
  phone({ id: 'google-pixel-7', brand: G, model: 'Pixel 7', year: 2022, W: 73.2, H: 155.6, T: 8.7, R: 11, e: 2.4, camera: cameraBar(73.2, 155.6, 28, 16, 4, 2.4), buttons: pixelButtons(155.6) }),
  phone({ id: 'google-pixel-7a', brand: G, model: 'Pixel 7a', year: 2023, W: 72.9, H: 152.0, T: 9.0, R: 11, e: 2.6, camera: cameraBar(72.9, 152.0, 26, 14, 4, 2.0), buttons: pixelButtons(152.0) }),
];

const X = 'Xiaomi';
export const xiaomiPhones: PhoneProfile[] = [
  phone({ id: 'xiaomi-15-ultra', brand: X, model: 'Xiaomi 15 Ultra', year: 2025, W: 75.3, H: 161.3, T: 9.35, R: 10, e: 2.5, camera: cameraCircle(161.3, 54, 0, 35, 3.5), buttons: xiaomiButtons(161.3) }),
  phone({ id: 'xiaomi-15', brand: X, model: 'Xiaomi 15', year: 2024, W: 71.2, H: 152.3, T: 8.08, R: 9, e: 1.8, camera: cameraTopLeft(71.2, 152.3, 34, 34, 5.5, 8, 2.3), buttons: xiaomiButtons(152.3) }),
  phone({ id: 'xiaomi-14-ultra', brand: X, model: 'Xiaomi 14 Ultra', year: 2024, W: 75.3, H: 161.4, T: 9.2, R: 10, e: 2.5, camera: cameraCircle(161.4, 52, 0, 34, 3.5), buttons: xiaomiButtons(161.4) }),
  phone({ id: 'xiaomi-14t-pro', brand: X, model: 'Xiaomi 14T Pro', year: 2024, W: 75.1, H: 160.4, T: 8.39, R: 10, e: 1.6, camera: cameraTopLeft(75.1, 160.4, 31, 36, 5.5, 7, 2.0), buttons: xiaomiButtons(160.4) }),
  phone({ id: 'xiaomi-14t', brand: X, model: 'Xiaomi 14T', year: 2024, W: 75.1, H: 160.5, T: 7.8, R: 10, e: 1.6, camera: cameraTopLeft(75.1, 160.5, 31, 36, 5.5, 7, 1.8), buttons: xiaomiButtons(160.5) }),
  phone({ id: 'xiaomi-14', brand: X, model: 'Xiaomi 14', year: 2023, W: 71.5, H: 152.8, T: 8.2, R: 9, e: 1.8, camera: cameraTopLeft(71.5, 152.8, 33, 33, 5.5, 7, 2.2), buttons: xiaomiButtons(152.8) }),
  phone({ id: 'xiaomi-13-pro', brand: X, model: 'Xiaomi 13 Pro', year: 2023, W: 74.6, H: 162.9, T: 8.38, R: 10, e: 3.0, camera: cameraTopLeft(74.6, 162.9, 40, 40, 5, 8, 2.6), buttons: xiaomiButtons(162.9) }),
  phone({ id: 'xiaomi-13', brand: X, model: 'Xiaomi 13', year: 2022, W: 71.7, H: 152.8, T: 7.98, R: 9, e: 1.6, camera: cameraTopLeft(71.7, 152.8, 33, 34, 5.5, 7, 2.0), buttons: xiaomiButtons(152.8) }),
  phone({ id: 'redmi-note-14-pro-5g', brand: X, model: 'Redmi Note 14 Pro 5G', year: 2025, W: 74.4, H: 162.3, T: 8.4, R: 10, e: 2.4, camera: cameraTopLeft(74.4, 162.3, 34, 31, 5.5, 9, 1.8), buttons: xiaomiButtons(162.3) }),
  phone({ id: 'redmi-note-13-pro-plus', brand: X, model: 'Redmi Note 13 Pro+', year: 2024, W: 74.2, H: 161.4, T: 8.9, R: 10, e: 3.0, camera: cameraTopLeft(74.2, 161.4, 27, 37, 5.5, 7, 1.8), buttons: xiaomiButtons(161.4) }),
  phone({ id: 'redmi-note-13-pro', brand: X, model: 'Redmi Note 13 Pro', year: 2024, W: 74.2, H: 161.2, T: 7.98, R: 10, e: 1.6, camera: cameraTopLeft(74.2, 161.2, 26, 36, 5.5, 6, 1.5), buttons: xiaomiButtons(161.2) }),
];

const O = 'OnePlus';
export const oneplusPhones: PhoneProfile[] = [
  phone({ id: 'oneplus-13', brand: O, model: 'OnePlus 13', year: 2025, W: 76.5, H: 162.9, T: 8.5, R: 11, e: 1.6, camera: cameraCircle(162.9, 44, -14, 30, 2.8), buttons: oneplusButtons(162.9),
    note: 'Depth 8.5 mm is the Midnight Ocean (vegan leather) version; glass finishes are slightly thicker.' }),
  phone({ id: 'oneplus-13r', brand: O, model: 'OnePlus 13R', year: 2025, W: 75.8, H: 161.7, T: 8.0, R: 10, e: 1.6, camera: cameraTopLeft(75.8, 161.7, 36, 40, 5, 10, 2.0), buttons: oneplusButtons(161.7) }),
  phone({ id: 'oneplus-13s', brand: O, model: 'OnePlus 13s', year: 2025, W: 71.7, H: 150.8, T: 8.15, R: 10, e: 1.6, camera: cameraTopLeft(71.7, 150.8, 40, 22, 5, 8, 2.0), buttons: oneplusButtons(150.8, 'action'),
    note: 'Plus Key on the left instead of the Alert Slider.' }),
  phone({ id: 'oneplus-12', brand: O, model: 'OnePlus 12', year: 2024, W: 75.8, H: 164.3, T: 9.15, R: 10, e: 3.0, camera: cameraCircle(164.3, 38, -16, 33, 2.8), buttons: oneplusButtons(164.3) }),
  phone({ id: 'oneplus-12r', brand: O, model: 'OnePlus 12R', year: 2024, W: 75.3, H: 163.3, T: 8.8, R: 10, e: 3.0, camera: cameraCircle(163.3, 40, -15, 32, 2.6), buttons: oneplusButtons(163.3) }),
  phone({ id: 'oneplus-11', brand: O, model: 'OnePlus 11', year: 2023, W: 74.1, H: 163.1, T: 8.53, R: 10, e: 3.0, camera: cameraCircle(163.1, 44, -12, 33, 2.4), buttons: oneplusButtons(163.1) }),
  phone({ id: 'oneplus-nord-4', brand: O, model: 'OnePlus Nord 4', year: 2024, W: 75.0, H: 162.6, T: 8.0, R: 10, e: 1.6, camera: cameraTopLeft(75.0, 162.6, 32, 15, 6, 7.5, 1.4), buttons: oneplusButtons(162.6) }),
];

const M = 'Motorola';
export const motorolaPhones: PhoneProfile[] = [
  phone({ id: 'motorola-edge-50-ultra', brand: M, model: 'Edge 50 Ultra', year: 2024, W: 72.4, H: 161.1, T: 8.6, R: 10, e: 3.0, camera: cameraTopLeft(72.4, 161.1, 30, 46, 5, 8, 1.6), buttons: motorolaButtons(161.1) }),
  phone({ id: 'motorola-edge-50', brand: M, model: 'Edge 50', year: 2024, W: 72.4, H: 160.8, T: 7.8, R: 10, e: 3.0, camera: cameraTopLeft(72.4, 160.8, 30, 44, 5, 8, 1.4), buttons: motorolaButtons(160.8) }),
];

const Y = 'Sony';
export const sonyPhones: PhoneProfile[] = [
  phone({ id: 'sony-xperia-1-vi', brand: Y, model: 'Xperia 1 VI', year: 2024, W: 74, H: 162, T: 8.2, R: 6, e: 1.2, camera: cameraTopLeft(74, 162, 14, 44, 5, 7, 1.4), buttons: sonyButtons(162) }),
];
