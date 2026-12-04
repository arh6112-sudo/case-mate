import type { PhoneButton, PhoneProfile } from '@/types/profiles';
import type { CamSpec } from './helpers';
import { appleButtons, phone } from './helpers';

/**
 * Apple iPhones.
 *
 * Models with an official Apple dimensional drawing (developer.apple.com → Accessory Design Guidelines →
 * dimensional drawings) use those numbers: body size, camera island / plateau, lens, flash, sensor and rear-mic
 * positions and diameters, camera height, button centres and lengths, port position and the bottom acoustic
 * holes. Those profiles are 'dimension-verified'. Plan-view corner and side-edge radii are NOT dimensioned as a
 * single radius in the drawings (they give a continuous-curvature profile) and remain estimates; MagSafe centres
 * are taken from the drawing where dimensioned (iPhone 16 and later) and estimated otherwise.
 * None of these profiles has been print-tested.
 *
 * Drawing coordinates are recorded as published: looking at the BACK, x from the left edge, y down from the top.
 */
const A = 'Apple';
type P3 = [number, number, number];
type Btn = [PhoneButton['kind'], number, number]; // kind, centre from top, length

interface Drawing {
  id: string; model: string; year: number; date: string; file: string;
  W: number; H: number; T: number; R: number; e: number;
  /** island / plateau outline in drawing coords: x0, x1, y0, y1, corner radius */
  island?: [number, number, number, number, number];
  /** total camera height above the back glass and the plate height (when given) */
  bump: number; plateau?: number;
  lenses: P3[]; flash?: P3; mic?: P3; sensor?: P3;
  left: Btn[]; right: Btn[]; buttonHeight?: number;
  port: { width: number; height: number };
  /** bottom acoustic hole groups (from the left looking at the screen) and hole diameter */
  holes: [number, number][]; holeD: number;
  /** MagSafe centre: distance from the top (drawing) or 'est' */
  magsafe?: number | 'est';
  note?: string;
}

function fromDrawing(d: Drawing): PhoneProfile {
  const u = (x: number) => +(x - d.W / 2).toFixed(2);
  const v = (y: number) => +(d.H / 2 - y).toFixed(2);
  const lenses = d.lenses.map(([x, y, dia], i) => ({ id: `lens-${i + 1}`, u: u(x), v: v(y), d: dia, protrusion: d.bump }));
  let camera: PhoneProfile['camera'];
  if (d.island) {
    const [x0, x1, y0, y1, r] = d.island;
    camera = { u: u((x0 + x1) / 2), v: v((y0 + y1) / 2), width: +(x1 - x0).toFixed(2), height: +(y1 - y0).toFixed(2), cornerRadius: r, bump: d.bump, plateau: d.plateau, lenses, layout: 'island' };
  } else {
    // single protruding lens ring, no island plate
    const [x, y, dia] = d.lenses[0];
    camera = { u: u(x), v: v(y), width: dia, height: dia, cornerRadius: dia / 2, bump: d.bump, lenses, layout: 'rings' };
  }
  const backFeatures: NonNullable<PhoneProfile['backFeatures']> = [];
  // windows on the camera plateau stand at the plate height; without an island they are flush with the back glass
  const plate = d.island ? d.plateau ?? Math.max(0, d.bump - 0.6) : 0;
  if (d.flash) backFeatures.push({ id: 'flash-1', kind: 'flash', u: u(d.flash[0]), v: v(d.flash[1]), d: d.flash[2], protrusion: plate });
  if (d.sensor) backFeatures.push({ id: 'sensor-1', kind: 'sensor', u: u(d.sensor[0]), v: v(d.sensor[1]), d: d.sensor[2], protrusion: plate });
  if (d.mic) backFeatures.push({ id: 'mic-1', kind: 'microphone', u: u(d.mic[0]), v: v(d.mic[1]), d: d.mic[2], protrusion: plate });
  const drawing = `https://developer.apple.com/download/files/accessories/dimensional-drawings/${d.file}.pdf`;
  const h = d.buttonHeight ?? 2.6;
  const btn = (side: 'left' | 'right') => ([kind, c, L]: Btn, i: number): PhoneButton => ({ id: `${side[0]}${i}-${kind}`, kind, side, fromTop: c, length: L, height: kind === 'camera-control' ? Math.min(h, 2.4) : h });
  const bottom: PhoneProfile['bottom'] = [
    { id: 'port', kind: 'usb-c', x: 0, width: d.port.width, height: d.port.height },
    ...d.holes.map(([a, b], i) => ({ id: i === 0 ? 'holes-l' : 'holes-r', kind: (i === 0 ? 'microphone' : 'speaker') as 'microphone' | 'speaker', x: +((a + b) / 2 - d.W / 2).toFixed(2), width: +(b - a + d.holeD + 0.8).toFixed(2), height: +(d.holeD + 0.9).toFixed(2) })),
  ];
  return {
    id: d.id, brand: A, model: d.model, year: d.year, verification: 'dimension-verified',
    sourceNote: `Body, camera, flash, sensor, button and port geometry from Apple's official dimensional drawing (${d.file}.pdf, ${d.date}). Corner and edge radii are estimates${d.magsafe === 'est' ? '; MagSafe position estimated (not dimensioned)' : ''}. Not print-tested.${d.note ? ' ' + d.note : ''}`,
    sources: [drawing],
    // corner / edge radii are estimated (see sourceNote); every dimensioned group comes from the drawing
    dataStatus: { body: 'official-drawing', camera: 'official-drawing', buttons: 'official-drawing', ports: 'official-drawing' },
    groupSources: { body: [drawing], camera: [drawing], buttons: [drawing], ports: [drawing] },
    uncertainty: 0.1,
    body: { width: d.W, height: d.H, thickness: d.T, cornerRadius: d.R, edgeRadius: d.e },
    camera, backFeatures,
    buttons: [...d.left.map(btn('left')), ...d.right.map(btn('right'))],
    bottom,
    ...(d.magsafe !== undefined ? { magnetCenter: [0, d.magsafe === 'est' ? 1.7 : v(d.magsafe)] as [number, number] } : {}),
    tolerance: 0.1,
  };
}

const USBC = { width: 9.0, height: 3.2 };
const LIGHTNING = { width: 8.0, height: 3.0 };
const proLeft = (action: number, l = 6.9, volUp = action + 14.15): Btn[] => [['action', action, l], ['volume-up', volUp, 11.2], ['volume-down', volUp + 14.2, 11.2]];
const switchLeft = (sw: number, vol: number, l = 11.64, gap = 14): Btn[] => [['alert-slider', sw, 5.8], ['volume-up', vol, l], ['volume-down', vol + gap, l]];

const drawings: Drawing[] = [
  // ---- iPhone 17 family (2025)
  { id: 'apple-iphone-17-pro-max', model: 'iPhone 17 Pro Max', year: 2025, date: '2025-09-09', file: 'iphone-17-pro-max', W: 77.98, H: 163.43, T: 8.75, R: 11.5, e: 1.8,
    island: [1.8, 76.18, 1.8, 44.8, 9], bump: 4.43, plateau: 2.55, lenses: [[14.37, 14.37, 16.2], [14.37, 33.61, 16.2], [32.36, 23.99, 16.2]],
    flash: [64.16, 13.82, 6.8], sensor: [64.16, 34.16, 6.65], mic: [64.16, 23.99, 1.15],
    left: proLeft(34.28), right: [['power', 55.53, 17.7], ['camera-control', 111.82, 17.1]], port: USBC, holes: [[15.41, 24.42], [53.56, 62.57]], holeD: 1.53, magsafe: 102.01,
    note: 'Plateau outline scaled from the drawing (not dimensioned).' },
  { id: 'apple-iphone-17-pro', model: 'iPhone 17 Pro', year: 2025, date: '2025-09-09', file: 'iphone-17-pro', W: 71.85, H: 150.01, T: 8.75, R: 10.8, e: 1.8,
    island: [1.8, 70.05, 1.8, 44.8, 9], bump: 4.43, plateau: 2.55, lenses: [[14.37, 14.37, 16.2], [14.37, 33.61, 16.2], [32.36, 23.99, 16.2]],
    flash: [58.03, 13.82, 6.8], sensor: [58.03, 34.16, 6.65], mic: [58.03, 23.99, 1.05],
    left: proLeft(34.28), right: [['power', 55.53, 17.7], ['camera-control', 98.4, 17.1]], port: USBC, holes: [[15.46, 22.18], [49.69, 56.45]], holeD: 1.06, magsafe: 95.3,
    note: 'Plateau outline scaled from the drawing (not dimensioned).' },
  { id: 'apple-iphone-air', model: 'iPhone Air', year: 2025, date: '2025-09-09', file: 'iphone-air', W: 74.7, H: 156.18, T: 5.64, R: 11, e: 1.0,
    island: [1.6, 73.1, 1.6, 27.8, 12], bump: 5.68, plateau: 3.03, lenses: [[16.29, 16.29, 15.82]], flash: [58.42, 16.29, 6.3], mic: [51.34, 16.29, 2.3],
    left: [['action', 34.08, 6.9], ['volume-up', 48.23, 11.2], ['volume-down', 62.43, 11.2]], right: [['power', 55.33, 17.8], ['camera-control', 104.77, 17.1]], buttonHeight: 2.2,
    port: { width: 9.0, height: 2.7 }, holes: [[24.34, 33.05], [41.65, 50.36]], holeD: 1.1, magsafe: 77.19, note: 'Plateau outline scaled from the drawing (not dimensioned).' },
  { id: 'apple-iphone-17', model: 'iPhone 17', year: 2025, date: '2025-09-09', file: 'iphone-17', W: 71.45, H: 149.61, T: 7.95, R: 10.6, e: 1.8,
    island: [1.18, 26.06, 1.34, 43.62, 12.4], bump: 3.45, plateau: 1.78, lenses: [[13.62, 13.62, 16], [13.62, 31.34, 16]], flash: [30.41, 22.48, 6.28], mic: [20.54, 22.48, 1.0],
    left: proLeft(34.08), right: [['power', 55.32, 17.7], ['camera-control', 98.2, 17.1]], port: USBC, holes: [[19.71, 31.23], [40.22, 56.25]], holeD: 1.35, magsafe: 73.18 },
  // ---- iPhone 16 family (2024–2025)
  { id: 'apple-iphone-16-pro-max', model: 'iPhone 16 Pro Max', year: 2024, date: '2024-09-19', file: 'iphone-16-pro-max', W: 77.58, H: 163.03, T: 8.25, R: 11.5, e: 1.6,
    island: [1.04, 45.22, 1.04, 46.54, 8.5], bump: 4.28, plateau: 2.05, lenses: [[14.17, 14.17, 16.2], [14.17, 33.41, 16.2], [32.16, 23.79, 16.2]], flash: [32.16, 10.22, 6.92], mic: [38.0, 34.14, 0.75],
    left: proLeft(34.08), right: [['power', 55.33, 17.7], ['camera-control', 111.62, 17.1]], port: USBC, holes: [[20.11, 31.86], [45.71, 61.97]], holeD: 1.35, magsafe: 79.73 },
  { id: 'apple-iphone-16-pro', model: 'iPhone 16 Pro', year: 2024, date: '2024-09-19', file: 'iphone-16-pro', W: 71.45, H: 149.61, T: 8.25, R: 10.8, e: 1.6,
    island: [1.04, 45.22, 1.04, 46.54, 8.5], bump: 4.28, plateau: 2.05, lenses: [[14.17, 14.17, 16.2], [14.17, 33.41, 16.2], [32.16, 23.79, 16.2]], flash: [32.16, 10.22, 6.92], mic: [38.0, 34.14, 0.75],
    left: proLeft(34.08), right: [['power', 55.33, 17.7], ['camera-control', 98.19, 17.1]], port: USBC, holes: [[19.7, 30.86], [40.58, 56.25]], holeD: 1.35, magsafe: 73.12 },
  { id: 'apple-iphone-16-plus', model: 'iPhone 16 Plus', year: 2024, date: '2024-09-19', file: 'iphone-16-plus', W: 77.76, H: 160.89, T: 7.81, R: 11.5, e: 2.2,
    island: [1.09, 26.16, 1.25, 43.72, 12.5], bump: 3.48, plateau: 1.85, lenses: [[13.62, 13.62, 16], [13.62, 31.34, 16]], flash: [30.01, 22.48, 6.28], mic: [20.55, 22.48, 1.0],
    left: proLeft(34.08), right: [['power', 55.33, 17.7], ['camera-control', 109.48, 17.1]], port: USBC, holes: [[20.16, 34.38], [43.38, 62.11]], holeD: 1.35, magsafe: 78.72 },
  { id: 'apple-iphone-16', model: 'iPhone 16', year: 2024, date: '2024-09-19', file: 'iphone-16', W: 71.63, H: 147.64, T: 7.81, R: 10.5, e: 2.2,
    island: [1.09, 26.16, 1.25, 43.72, 12.5], bump: 3.48, plateau: 1.85, lenses: [[13.62, 13.62, 16], [13.62, 31.34, 16]], flash: [30.01, 22.48, 6.28], mic: [20.54, 22.48, 1.0],
    left: proLeft(34.08), right: [['power', 55.33, 17.7], ['camera-control', 96.23, 17.1]], port: USBC, holes: [[19.75, 31.31], [40.31, 56.39]], holeD: 1.35, magsafe: 72.19 },
  { id: 'apple-iphone-16e', model: 'iPhone 16e', year: 2025, date: '2025-03-17', file: 'iphone-16e', W: 71.52, H: 146.71, T: 7.8, R: 10.5, e: 1.0,
    bump: 1.68, lenses: [[13.32, 13.32, 14.97]], flash: [29.68, 13.32, 3.75], mic: [24.3, 13.32, 1.3],
    left: [['action', 31.28, 7.54], ['volume-up', 45.43, 11.84], ['volume-down', 59.63, 11.84]], right: [['power', 52.53, 18.34]], port: USBC, holes: [[18.79, 30.97], [40.55, 57.24]], holeD: 1.53,
    note: 'No MagSafe on this model.' },
  // ---- iPhone 15 family (2023)
  { id: 'apple-iphone-15-pro-max', model: 'iPhone 15 Pro Max', year: 2023, date: '2023-10-10', file: 'iphone-15-pro-max', W: 76.73, H: 159.86, T: 8.25, R: 11.2, e: 1.6,
    island: [1.04, 45.22, 1.04, 46.54, 8.5], bump: 4.07, plateau: 2.05, lenses: [[14.17, 14.17, 16.2], [14.17, 33.41, 16.2], [32.16, 23.79, 16.2]], flash: [32.16, 10.22, 6.9], mic: [37.95, 33.86, 0.75],
    left: proLeft(31.67, 6.04, 45.22), right: [['power', 56.17, 17.7]], port: USBC, holes: [[20.4, 33.87], [42.86, 60.84]], holeD: 1.35, magsafe: 'est' },
  { id: 'apple-iphone-15-pro', model: 'iPhone 15 Pro', year: 2023, date: '2023-10-10', file: 'iphone-15-pro', W: 70.6, H: 146.61, T: 8.25, R: 10.5, e: 1.6,
    island: [1.04, 45.22, 1.04, 46.54, 8.5], bump: 3.78, plateau: 2.05, lenses: [[14.17, 14.17, 16.2], [14.17, 33.41, 16.2], [32.16, 23.79, 16.2]], flash: [32.16, 10.22, 6.92], mic: [37.95, 33.86, 0.75],
    left: proLeft(31.67, 6.04, 45.22), right: [['power', 56.17, 17.7]], port: USBC, holes: [[19.59, 30.45], [40.16, 55.52]], holeD: 1.35, magsafe: 'est' },
  { id: 'apple-iphone-15-plus', model: 'iPhone 15 Plus', year: 2023, date: '2023-10-10', file: 'iphone-15-plus', W: 77.76, H: 160.89, T: 7.81, R: 11.5, e: 2.2,
    island: [1.22, 37.15, 1.22, 37.15, 7.5], bump: 3.48, plateau: 1.85, lenses: [[12.73, 12.73, 15.07], [25.64, 25.64, 15.07]], flash: [27.32, 11.06, 6.28], mic: [11.47, 26.9, 2.1],
    left: switchLeft(31.94, 45.39, 11.2, 14.2), right: [['power', 52.49, 17.7]], port: USBC, holes: [[20.39, 34.09], [43.67, 61.87]], holeD: 1.35, magsafe: 'est' },
  { id: 'apple-iphone-15', model: 'iPhone 15', year: 2023, date: '2023-10-10', file: 'iphone-15', W: 71.63, H: 147.64, T: 7.81, R: 10.5, e: 2.2,
    island: [1.22, 37.15, 1.22, 37.15, 7.5], bump: 3.48, plateau: 1.85, lenses: [[12.73, 12.73, 15.07], [25.64, 25.64, 15.07]], flash: [27.32, 11.06, 6.28], mic: [11.47, 26.9, 2.1],
    left: switchLeft(32.83, 46.27, 11.2, 14.2), right: [['power', 53.37, 17.7]], port: USBC, holes: [[19.59, 31.31], [40.31, 56.55]], holeD: 1.35, magsafe: 'est' },
  // ---- iPhone 14 family (2022)
  { id: 'apple-iphone-14-pro-max', model: 'iPhone 14 Pro Max', year: 2022, date: '2022-09-21', file: 'iphone-14-pro-max', W: 77.58, H: 160.71, T: 7.85, R: 11.2, e: 1.0,
    island: [1.17, 44.12, 1.15, 45.61, 8.5], bump: 4.18, plateau: 1.85, lenses: [[14.28, 14.28, 15.61], [14.28, 33.52, 15.61], [32.12, 23.9, 15.61]], flash: [32.12, 10.32, 6.9], mic: [37.91, 33.98, 1.15],
    left: switchLeft(31.14, 44.59, 11.8, 14.2), right: [['power', 55.54, 18.3]], port: LIGHTNING, holes: [[19.91, 34.39], [43.17, 62.17]], holeD: 1.53, magsafe: 'est' },
  { id: 'apple-iphone-14-pro', model: 'iPhone 14 Pro', year: 2022, date: '2022-09-21', file: 'iphone-14-pro', W: 71.45, H: 147.46, T: 7.85, R: 10.5, e: 1.0,
    island: [1.17, 44.12, 1.15, 45.61, 8.5], bump: 4.18, plateau: 1.85, lenses: [[14.28, 14.28, 15.61], [14.28, 33.52, 15.61], [32.12, 23.9, 15.61]], flash: [32.12, 10.32, 6.9], mic: [37.91, 33.98, 1.15],
    left: switchLeft(31.14, 44.59, 11.8, 14.2), right: [['power', 55.54, 18.3]], port: LIGHTNING, holes: [[19.11, 31.35], [40.11, 56.86]], holeD: 1.53, magsafe: 'est' },
  { id: 'apple-iphone-14-plus', model: 'iPhone 14 Plus', year: 2022, date: '2022-09-21', file: 'iphone-14-plus', W: 78.07, H: 160.84, T: 7.8, R: 11.2, e: 1.0,
    island: [1.28, 36.57, 1.28, 36.57, 7.5], bump: 3.42, plateau: 1.85, lenses: [[12.55, 12.55, 14.38], [25.3, 25.3, 14.38]], flash: [26.97, 10.87, 6.28], mic: [11.29, 26.56, 2.1],
    left: switchLeft(31.98, 45.43, 11.84, 14.2), right: [['power', 52.53, 18.34]], port: LIGHTNING, holes: [[20.16, 34.81], [43.26, 62.42]], holeD: 1.53, magsafe: 'est' },
  { id: 'apple-iphone-14', model: 'iPhone 14', year: 2022, date: '2022-09-21', file: 'iphone-14', W: 71.52, H: 146.71, T: 7.8, R: 10.5, e: 1.0,
    island: [1.15, 35.9, 1.15, 35.9, 7.5], bump: 3.42, plateau: 1.85, lenses: [[11.88, 11.88, 14.38], [24.63, 24.63, 14.38]], flash: [26.3, 10.21, 6.28], mic: [10.62, 25.89, 2.1],
    left: switchLeft(31.98, 45.43, 11.84, 14.2), right: [['power', 52.53, 18.34]], port: LIGHTNING, holes: [[19.14, 31.54], [39.99, 56.89]], holeD: 1.53, magsafe: 'est' },
  // ---- iPhone 13 family (2021)
  { id: 'apple-iphone-13-pro-max', model: 'iPhone 13 Pro Max', year: 2021, date: '2021-09-28', file: 'iphone-13-pro-max', W: 78.07, H: 160.84, T: 7.65, R: 11.2, e: 0.9,
    island: [1.15, 42.39, 1.15, 43.82, 8], bump: 3.6, plateau: 1.68, lenses: [[13.43, 13.43, 15.53], [13.43, 31.35, 15.53], [30.08, 22.39, 15.53]], flash: [30.08, 9.42, 6.28], mic: [35.76, 32.21, 1.15],
    left: switchLeft(32.22, 45.53, 11.6), right: [['power', 52.53, 18.1]], port: LIGHTNING, holes: [[20.16, 34.7], [43.42, 62.42]], holeD: 1.53, magsafe: 'est' },
  { id: 'apple-iphone-13-pro', model: 'iPhone 13 Pro', year: 2021, date: '2021-09-28', file: 'iphone-13-pro', W: 71.52, H: 146.71, T: 7.65, R: 10.5, e: 0.9,
    island: [1.15, 42.39, 1.15, 43.62, 8], bump: 3.6, plateau: 1.68, lenses: [[13.43, 13.43, 15.53], [13.43, 31.35, 15.53], [30.08, 22.39, 15.8]], flash: [30.08, 9.42, 6.28], mic: [35.76, 32.21, 1.15],
    left: switchLeft(32.22, 45.53, 11.6), right: [['power', 52.53, 18.1]], port: LIGHTNING, holes: [[19.14, 31.74], [39.79, 56.89]], holeD: 1.53, magsafe: 'est' },
  { id: 'apple-iphone-13', model: 'iPhone 13', year: 2021, date: '2021-09-28', file: 'iphone-13', W: 71.52, H: 146.7, T: 7.65, R: 10.5, e: 0.9,
    island: [1.15, 35.12, 1.15, 35.12, 7], bump: 2.59, plateau: 1.5, lenses: [[11.88, 11.88, 13.69], [24.24, 24.24, 13.69]], flash: [26.11, 10.01, 6.28], mic: [10.43, 25.69, 2.4],
    left: switchLeft(32.22, 45.53), right: [['power', 52.53, 18.14]], port: LIGHTNING, holes: [[19.14, 31.74], [39.79, 56.89]], holeD: 1.53, magsafe: 'est' },
  { id: 'apple-iphone-13-mini', model: 'iPhone 13 mini', year: 2021, date: '2021-09-28', file: 'iphone-13-mini', W: 64.21, H: 131.5, T: 7.65, R: 9.5, e: 0.9,
    island: [1.0, 32.07, 1.0, 31.97, 7], bump: 2.51, plateau: 1.48, lenses: [[10.85, 10.85, 13.69], [23.21, 23.21, 13.69]], flash: [24.0, 8.98, 6.28], mic: [9.4, 24.66, 2.4],
    left: switchLeft(23.37, 36.68), right: [['power', 43.68, 18.14]], port: LIGHTNING, holes: [[17.74, 28.08], [36.13, 50.22]], holeD: 1.53, magsafe: 'est',
    note: 'Flash x position read from the drawing layout (not separately dimensioned).' },
  // ---- iPhone 12 family (2020)
  { id: 'apple-iphone-12-pro-max', model: 'iPhone 12 Pro Max', year: 2020, date: '2020-10-16', file: 'iphone-12-pro-max', W: 78.07, H: 160.84, T: 7.39, R: 11.2, e: 0.9,
    island: [1.7, 40.18, 1.7, 42.63, 7.5], bump: 2.79, plateau: 1.26, lenses: [[13.43, 13.43, 14.11], [13.43, 30.9, 14.11], [28.56, 22.16, 14.11]], flash: [28.56, 10.11, 6.28], mic: [33.69, 30.89, 1.15],
    left: switchLeft(33.34, 46.65, 11.3), right: [['power', 53.65, 17.8]], port: LIGHTNING, holes: [[20.2, 34.68], [43.42, 62.38]], holeD: 1.45, magsafe: 'est' },
  { id: 'apple-iphone-12-pro', model: 'iPhone 12 Pro', year: 2020, date: '2020-10-16', file: 'iphone-12-pro', W: 71.52, H: 146.71, T: 7.39, R: 10.5, e: 0.9,
    island: [2.12, 35.44, 2.12, 37.62, 7], bump: 1.72, plateau: 0.94, lenses: [[12.16, 12.16, 12.45], [12.16, 27.58, 12.45], [25.51, 19.87, 12.45]], flash: [25.51, 9.17, 6.28], mic: [30.23, 27.38, 1.15],
    left: switchLeft(25.99, 39.31, 11.3), right: [['power', 46.31, 17.8]], port: LIGHTNING, holes: [[19.18, 31.38], [40.14, 56.85]], holeD: 1.45, magsafe: 'est' },
  { id: 'apple-iphone-12', model: 'iPhone 12', year: 2020, date: '2020-10-16', file: 'iphone-12', W: 71.52, H: 146.71, T: 7.39, R: 10.5, e: 0.9,
    island: [3.43, 34.13, 3.43, 36.3, 7], bump: 1.51, plateau: 0.73, lenses: [[12.73, 12.73, 12.1], [12.73, 27.01, 12.1]], flash: [25.28, 19.87, 5.66], mic: [25.28, 12.28, 2.4],
    left: switchLeft(25.99, 39.31, 11.3), right: [['power', 46.31, 17.8]], port: LIGHTNING, holes: [[19.18, 31.54], [39.99, 56.85]], holeD: 1.45, magsafe: 'est' },
  { id: 'apple-iphone-12-mini', model: 'iPhone 12 mini', year: 2020, date: '2020-10-16', file: 'iphone-12-mini', W: 64.21, H: 131.5, T: 7.39, R: 9.5, e: 0.9,
    island: [1.67, 30.76, 1.67, 33.95, 7], bump: 1.51, plateau: 0.73, lenses: [[10.67, 10.67, 12.1], [10.67, 24.95, 12.1]], flash: [22.21, 17.81, 5.66], mic: [22.21, 10.22, 2.4],
    left: switchLeft(23.37, 36.68, 11.3), right: [['power', 43.68, 17.8]], port: LIGHTNING, holes: [[17.78, 27.89], [36.33, 50.94]], holeD: 1.45, magsafe: 'est' },
  // ---- iPhone SE (2nd/3rd generation share one drawing)
  { id: 'apple-iphone-se-3', model: 'iPhone SE (2nd/3rd gen)', year: 2022, date: '2022-04-26', file: 'iphone-se-3rd-generation', W: 67.27, H: 138.44, T: 7.31, R: 9.5, e: 2.8,
    bump: 0.87, lenses: [[10.24, 10.24, 8.57]], flash: [22.84, 10.24, 3.75], mic: [18.13, 10.24, 1.5],
    left: [['alert-slider', 17.56, 5.6], ['volume-up', 34.56, 10.62], ['volume-down', 47.17, 10.62]], right: [['power', 34.64, 10.62]], port: LIGHTNING, holes: [[22.26, 29.63], [37.0, 57.01]], holeD: 1.45,
    note: 'Lens ring outer diameter Ø12.14 (turret 0.87 mm). No MagSafe.' },
];

/**
 * iPhone 11 family (no published drawing): estimated island, lens, flash and rear-mic positions in drawing coordinates.
 * Earlier versions of these profiles had no flash or microphone at all, so a case would have covered the flash.
 * Same structure as the later drawn models (11 Pro: lens triangle, flash top right, mic bottom right; 11: lens
 * column, flash and mic to the right). Positions are estimates.
 */
const eleven: Record<'pro' | 'base', CamSpec> = {
  pro: { island: [4.5, 39.5, 4.5, 40.5, 8.5], bump: 1.4, plateau: 0.8, lenses: [[13, 13.5, 13.5], [13, 31.5, 13.5], [29.5, 22.5, 13.5]], flash: [[30, 10.5, 5.5]], mics: [[31.5, 33.5, 1.2]] },
  base: { island: [5, 35, 5, 36, 8], bump: 1.3, plateau: 0.7, lenses: [[13, 13, 12.5], [13, 28, 12.5]], flash: [[27.5, 12.5, 5]], mics: [[27.5, 21, 1.5]] },
};
const ELEVEN_NOTE = 'Apple no longer publishes the iPhone 11 dimensional drawings; island, lens, flash and microphone positions are estimates.';

export const applePhones: PhoneProfile[] = [
  ...drawings.map(fromDrawing),
  // ---- iPhone 11 family (2019): Apple no longer publishes these drawings, so they stay estimated demonstration profiles
  phone({ id: 'apple-iphone-11-pro-max', brand: A, model: 'iPhone 11 Pro Max', year: 2019, W: 77.8, H: 158.0, T: 8.1, R: 12, e: 3.0,
    cam: eleven.pro, note: ELEVEN_NOTE, buttons: appleButtons(158.0, { top: 'mute' }) }),
  phone({ id: 'apple-iphone-11-pro', brand: A, model: 'iPhone 11 Pro', year: 2019, W: 71.4, H: 144.0, T: 8.1, R: 11, e: 3.0,
    cam: eleven.pro, note: ELEVEN_NOTE, buttons: appleButtons(144.0, { top: 'mute' }) }),
  phone({ id: 'apple-iphone-11', brand: A, model: 'iPhone 11', year: 2019, W: 75.7, H: 150.9, T: 8.3, R: 12, e: 3.0,
    cam: eleven.base, note: ELEVEN_NOTE, buttons: appleButtons(150.9, { top: 'mute' }) }),
];
