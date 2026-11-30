import type { PhoneProfile } from '@/types/profiles';
import { appleButtons, cameraBar, cameraTopLeft, phone } from './helpers';

const A = 'Apple';
// Body W × H × D from Apple's published tech specs.
export const applePhones: PhoneProfile[] = [
  // ---- iPhone 17 family (2025)
  phone({ id: 'apple-iphone-17-pro-max', brand: A, model: 'iPhone 17 Pro Max', year: 2025, W: 78.0, H: 163.4, T: 8.75, R: 11.5, e: 1.8,
    camera: { ...cameraBar(78.0, 163.4, 25, 44, 2.5, 3.2), cornerRadius: 10 }, buttons: appleButtons(163.4, { top: 'action', cameraControl: true }), magnet: true }),
  phone({ id: 'apple-iphone-17-pro', brand: A, model: 'iPhone 17 Pro', year: 2025, W: 71.9, H: 150.0, T: 8.75, R: 10.8, e: 1.8,
    camera: { ...cameraBar(71.9, 150.0, 24, 42, 2.5, 3.2), cornerRadius: 10 }, buttons: appleButtons(150.0, { top: 'action', cameraControl: true }), magnet: true }),
  phone({ id: 'apple-iphone-air', brand: A, model: 'iPhone Air', year: 2025, W: 74.7, H: 156.2, T: 5.64, R: 11, e: 1.0,
    camera: { ...cameraBar(74.7, 156.2, 14, 21, 3, 2.6), cornerRadius: 9 }, buttons: appleButtons(156.2, { top: 'action', cameraControl: true }).map((b) => ({ ...b, height: 2 })), magnet: true }),
  phone({ id: 'apple-iphone-17', brand: A, model: 'iPhone 17', year: 2025, W: 71.5, H: 149.6, T: 7.95, R: 10.6, e: 1.8,
    camera: cameraTopLeft(71.5, 149.6, 16, 34, 5.5, 8, 1.8), buttons: appleButtons(149.6, { top: 'action', cameraControl: true }), magnet: true }),
  // ---- iPhone 16 family (2024–2025)
  phone({ id: 'apple-iphone-16-pro-max', brand: A, model: 'iPhone 16 Pro Max', year: 2024, W: 77.6, H: 163.0, T: 8.25, R: 11.5, e: 1.6,
    camera: cameraTopLeft(77.6, 163.0, 38, 39, 4.5, 9, 2.7), buttons: appleButtons(163.0, { top: 'action', cameraControl: true }), magnet: true }),
  phone({ id: 'apple-iphone-16-pro', brand: A, model: 'iPhone 16 Pro', year: 2024, W: 71.5, H: 149.6, T: 8.25, R: 10.8, e: 1.6,
    camera: cameraTopLeft(71.5, 149.6, 38, 39, 4.5, 9, 2.7), buttons: appleButtons(149.6, { top: 'action', cameraControl: true }), magnet: true }),
  phone({ id: 'apple-iphone-16-plus', brand: A, model: 'iPhone 16 Plus', year: 2024, W: 77.8, H: 160.9, T: 7.8, R: 11.5, e: 2.2,
    camera: cameraTopLeft(77.8, 160.9, 16, 34, 5.5, 8, 1.7), buttons: appleButtons(160.9, { top: 'action', cameraControl: true }), magnet: true }),
  phone({ id: 'apple-iphone-16', brand: A, model: 'iPhone 16', year: 2024, W: 71.6, H: 147.6, T: 7.8, R: 10.5, e: 2.2,
    camera: cameraTopLeft(71.6, 147.6, 16, 34, 5.5, 8, 1.7), buttons: appleButtons(147.6, { top: 'action', cameraControl: true }), magnet: true }),
  phone({ id: 'apple-iphone-16e', brand: A, model: 'iPhone 16e', year: 2025, W: 71.5, H: 146.7, T: 7.8, R: 10.5, e: 1.0,
    camera: cameraTopLeft(71.5, 146.7, 13, 13, 6, 6.5, 1.3), buttons: appleButtons(146.7, { top: 'action' }), note: 'No MagSafe magnets.' }),
  // ---- iPhone 15 family (2023)
  phone({ id: 'apple-iphone-15-pro-max', brand: A, model: 'iPhone 15 Pro Max', year: 2023, W: 76.7, H: 159.9, T: 8.25, R: 11.2, e: 1.6,
    camera: cameraTopLeft(76.7, 159.9, 38, 39, 4.5, 9, 2.7), buttons: appleButtons(159.9, { top: 'action' }), magnet: true }),
  phone({ id: 'apple-iphone-15-pro', brand: A, model: 'iPhone 15 Pro', year: 2023, W: 70.6, H: 146.6, T: 8.25, R: 10.5, e: 1.6,
    camera: cameraTopLeft(70.6, 146.6, 37.5, 38.5, 4.5, 9, 2.6), buttons: appleButtons(146.6, { top: 'action' }), magnet: true }),
  phone({ id: 'apple-iphone-15-plus', brand: A, model: 'iPhone 15 Plus', year: 2023, W: 77.8, H: 160.9, T: 7.8, R: 11.5, e: 2.2,
    camera: cameraTopLeft(77.8, 160.9, 31, 32, 5.5, 8, 1.6), buttons: appleButtons(160.9, { top: 'mute' }), magnet: true }),
  phone({ id: 'apple-iphone-15', brand: A, model: 'iPhone 15', year: 2023, W: 71.6, H: 147.6, T: 7.8, R: 10.5, e: 2.2,
    camera: cameraTopLeft(71.6, 147.6, 31, 32, 5.5, 8, 1.6), buttons: appleButtons(147.6, { top: 'mute' }), magnet: true }),
  // ---- iPhone 14 family (2022)
  phone({ id: 'apple-iphone-14-pro-max', brand: A, model: 'iPhone 14 Pro Max', year: 2022, W: 77.6, H: 160.7, T: 7.85, R: 11.2, e: 1.0,
    camera: cameraTopLeft(77.6, 160.7, 38, 39, 4.5, 9, 2.9), buttons: appleButtons(160.7, { top: 'mute' }), magnet: true }),
  phone({ id: 'apple-iphone-14-pro', brand: A, model: 'iPhone 14 Pro', year: 2022, W: 71.5, H: 147.5, T: 7.85, R: 10.5, e: 1.0,
    camera: cameraTopLeft(71.5, 147.5, 38, 39, 4.5, 9, 2.9), buttons: appleButtons(147.5, { top: 'mute' }), magnet: true }),
  phone({ id: 'apple-iphone-14-plus', brand: A, model: 'iPhone 14 Plus', year: 2022, W: 78.1, H: 160.8, T: 7.8, R: 11.2, e: 1.0,
    camera: cameraTopLeft(78.1, 160.8, 31, 32, 5.5, 8, 1.9), buttons: appleButtons(160.8, { top: 'mute' }), magnet: true }),
  phone({ id: 'apple-iphone-14', brand: A, model: 'iPhone 14', year: 2022, W: 71.5, H: 146.7, T: 7.8, R: 10.5, e: 1.0,
    camera: cameraTopLeft(71.5, 146.7, 31, 32, 5.5, 8, 1.9), buttons: appleButtons(146.7, { top: 'mute' }), magnet: true }),
  // ---- iPhone 13 family (2021)
  phone({ id: 'apple-iphone-13-pro-max', brand: A, model: 'iPhone 13 Pro Max', year: 2021, W: 78.1, H: 160.8, T: 7.65, R: 11.2, e: 0.9,
    camera: cameraTopLeft(78.1, 160.8, 37, 38, 4.5, 9, 2.6), buttons: appleButtons(160.8, { top: 'mute' }), magnet: true }),
  phone({ id: 'apple-iphone-13-pro', brand: A, model: 'iPhone 13 Pro', year: 2021, W: 71.5, H: 146.7, T: 7.65, R: 10.5, e: 0.9,
    camera: cameraTopLeft(71.5, 146.7, 37, 38, 4.5, 9, 2.6), buttons: appleButtons(146.7, { top: 'mute' }), magnet: true }),
  phone({ id: 'apple-iphone-13', brand: A, model: 'iPhone 13', year: 2021, W: 71.5, H: 146.7, T: 7.65, R: 10.5, e: 0.9,
    camera: cameraTopLeft(71.5, 146.7, 30, 31, 5.5, 8, 1.6), buttons: appleButtons(146.7, { top: 'mute' }), magnet: true }),
  phone({ id: 'apple-iphone-13-mini', brand: A, model: 'iPhone 13 mini', year: 2021, W: 64.2, H: 131.5, T: 7.65, R: 9.5, e: 0.9,
    camera: cameraTopLeft(64.2, 131.5, 28, 29, 5, 7.5, 1.6), buttons: appleButtons(131.5, { top: 'mute', compact: true }), magnet: true }),
  // ---- iPhone 12 family (2020)
  phone({ id: 'apple-iphone-12-pro-max', brand: A, model: 'iPhone 12 Pro Max', year: 2020, W: 78.1, H: 160.8, T: 7.4, R: 11.2, e: 0.9,
    camera: cameraTopLeft(78.1, 160.8, 36, 37, 4.5, 8.5, 1.6), buttons: appleButtons(160.8, { top: 'mute' }), magnet: true }),
  phone({ id: 'apple-iphone-12-pro', brand: A, model: 'iPhone 12 Pro', year: 2020, W: 71.5, H: 146.7, T: 7.4, R: 10.5, e: 0.9,
    camera: cameraTopLeft(71.5, 146.7, 34, 35, 4.5, 8, 1.5), buttons: appleButtons(146.7, { top: 'mute' }), magnet: true }),
  phone({ id: 'apple-iphone-12', brand: A, model: 'iPhone 12', year: 2020, W: 71.5, H: 146.7, T: 7.4, R: 10.5, e: 0.9,
    camera: cameraTopLeft(71.5, 146.7, 29, 30, 5.5, 7.5, 1.3), buttons: appleButtons(146.7, { top: 'mute' }), magnet: true }),
  phone({ id: 'apple-iphone-12-mini', brand: A, model: 'iPhone 12 mini', year: 2020, W: 64.2, H: 131.5, T: 7.4, R: 9.5, e: 0.9,
    camera: cameraTopLeft(64.2, 131.5, 27, 28, 5, 7, 1.3), buttons: appleButtons(131.5, { top: 'mute', compact: true }), magnet: true }),
  // ---- iPhone 11 family (2019) and SE
  phone({ id: 'apple-iphone-11-pro-max', brand: A, model: 'iPhone 11 Pro Max', year: 2019, W: 77.8, H: 158.0, T: 8.1, R: 12, e: 3.0,
    camera: cameraTopLeft(77.8, 158.0, 35, 36, 4.5, 8.5, 1.4), buttons: appleButtons(158.0, { top: 'mute' }) }),
  phone({ id: 'apple-iphone-11-pro', brand: A, model: 'iPhone 11 Pro', year: 2019, W: 71.4, H: 144.0, T: 8.1, R: 11, e: 3.0,
    camera: cameraTopLeft(71.4, 144.0, 35, 36, 4.5, 8.5, 1.4), buttons: appleButtons(144.0, { top: 'mute' }) }),
  phone({ id: 'apple-iphone-11', brand: A, model: 'iPhone 11', year: 2019, W: 75.7, H: 150.9, T: 8.3, R: 12, e: 3.0,
    camera: cameraTopLeft(75.7, 150.9, 30, 31, 5, 8, 1.3), buttons: appleButtons(150.9, { top: 'mute' }) }),
  phone({ id: 'apple-iphone-se-3', brand: A, model: 'iPhone SE (2nd/3rd gen)', year: 2022, W: 67.3, H: 138.4, T: 7.3, R: 9.5, e: 2.8,
    camera: cameraTopLeft(67.3, 138.4, 10, 10, 6.5, 5, 0.8), buttons: appleButtons(138.4, { top: 'mute', compact: true }),
    bottom: [{ id: 'usb', kind: 'usb-c', x: 0, width: 8.2, height: 3.2 }, { id: 'spk', kind: 'speaker', x: 13, width: 9, height: 2 }, { id: 'mic', kind: 'microphone', x: -13, width: 7, height: 2 }],
    note: 'Lightning port opening sized like USB-C.' }),
];
