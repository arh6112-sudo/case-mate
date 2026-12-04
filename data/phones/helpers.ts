import type { DataStatus, PhoneButton, PhoneProfile } from '@/types/profiles';

/**
 * Phone profile builders.
 *
 * Body width / height / depth (thickness) come from each manufacturer's published specifications.
 * Corner radii, camera geometry, button and port positions are ESTIMATES derived from the brand's
 * typical layout, scaled to the body. Every profile is therefore a 'demonstration' profile until it
 * has been measured and fit-tested.
 */

export const DEMO_NOTE =
  'Width, height and depth follow the manufacturer’s published specifications. The camera structure (island or separate rings, lens count and arrangement, flash and sensors outside the island) follows the product design, but lens, flash, button and port POSITIONS are estimates: no dimensioned drawing is published. Not measured or print-tested.';

type Cam = PhoneProfile['camera'];

/** Camera island anchored to the top-left corner when looking at the BACK (back frame). */
export function cameraTopLeft(W: number, H: number, w: number, h: number, inset: number, r: number, bump: number): Cam {
  return { u: -W / 2 + inset + w / 2, v: H / 2 - inset - h / 2, width: w, height: h, cornerRadius: r, bump };
}

/** Horizontal camera bar / plateau, centred horizontally; `fromTop` is the distance to its centre. */
export function cameraBar(W: number, H: number, fromTop: number, h: number, sideInset: number, bump: number, r = h / 2): Cam {
  return { u: 0, v: H / 2 - fromTop, width: W - 2 * sideInset, height: h, cornerRadius: Math.min(r, h / 2), bump };
}

/** Circular camera module; `u` offset in the back frame (negative = towards the left when looking at the back). */
export function cameraCircle(H: number, d: number, u: number, fromTop: number, bump: number): Cam {
  return { u, v: H / 2 - fromTop, width: d, height: d, cornerRadius: d / 2, bump };
}

/** Typical bottom edge: centred USB-C with speaker + microphone openings. */
export function bottomStandard(spread = 15): PhoneProfile['bottom'] {
  return [
    { id: 'usb', kind: 'usb-c', x: 0, width: 9.2, height: 3.6 },
    { id: 'spk', kind: 'speaker', x: spread, width: 11, height: 2.2 },
    { id: 'mic', kind: 'microphone', x: -spread, width: 8, height: 2.2 },
  ];
}

const btn = (id: string, kind: PhoneButton['kind'], side: PhoneButton['side'], fromTop: number, length: number, height = 2.6): PhoneButton => ({ id, kind, side, fromTop: +fromTop.toFixed(1), length, height });

/** iPhone: mute switch or Action button + volume on the left, side button on the right, optional Camera Control. */
export function appleButtons(H: number, o: { top: 'mute' | 'action'; cameraControl?: boolean; compact?: boolean }): PhoneButton[] {
  const f = H / 147.6;
  const out = [
    btn('act', o.top === 'action' ? 'action' : 'alert-slider', 'left', 25 * f, o.top === 'action' ? 6.5 : 5.5),
    btn('vup', 'volume-up', 'left', 39 * f, o.compact ? 9 : 10),
    btn('vdn', 'volume-down', 'left', 52 * f, o.compact ? 9 : 10),
    btn('pwr', 'power', 'right', 38 * f, o.compact ? 14 : 17),
  ];
  if (o.cameraControl) out.push(btn('cam', 'camera-control', 'right', 98 * f, 18, 2.4));
  return out;
}

/** Samsung Galaxy: volume rocker above the side key, both on the right. */
export const samsungButtons = (H: number): PhoneButton[] => [btn('vol', 'volume-rocker', 'right', H * 0.245, 22, 2.4), btn('pwr', 'power', 'right', H * 0.395, 11, 2.4)];
/** Pixel: power above the volume rocker, both on the right. */
export const pixelButtons = (H: number): PhoneButton[] => [btn('pwr', 'power', 'right', H * 0.235, 12), btn('vol', 'volume-rocker', 'right', H * 0.38, 22)];
/** Xiaomi / Redmi: volume rocker above power, both on the right. */
export const xiaomiButtons = (H: number): PhoneButton[] => [btn('vol', 'volume-rocker', 'right', H * 0.22, 22, 2.4), btn('pwr', 'power', 'right', H * 0.39, 11, 2.4)];
/** OnePlus: Alert Slider (or Plus Key) on the left, power above volume on the right. */
export const oneplusButtons = (H: number, left: 'alert-slider' | 'action' = 'alert-slider'): PhoneButton[] => [
  btn('alert', left, 'left', H * 0.245, left === 'action' ? 7 : 9), btn('pwr', 'power', 'right', H * 0.27, 12), btn('vol', 'volume-rocker', 'right', H * 0.39, 22),
];
/** Motorola: volume rocker above power, both on the right. */
export const motorolaButtons = (H: number): PhoneButton[] => [btn('vol', 'volume-rocker', 'right', H * 0.25, 20, 2.4), btn('pwr', 'power', 'right', H * 0.4, 10, 2.4)];
/** Sony Xperia: volume, power/fingerprint and a two-stage shutter button on the right. */
export const sonyButtons = (H: number): PhoneButton[] => [
  btn('vol', 'volume-rocker', 'right', H * 0.27, 16, 2.4), btn('pwr', 'power', 'right', H * 0.42, 11, 2.4), btn('shut', 'camera-control', 'right', H * 0.78, 7, 2.4),
];

export interface Spec {
  id: string;
  brand: string;
  model: string;
  year: number;
  /** published body dimensions, mm */
  W: number;
  H: number;
  T: number;
  /** estimated plan-view corner radius and side-edge radius */
  R: number;
  e: number;
  camera?: Cam;
  buttons: PhoneButton[];
  bottom?: PhoneProfile['bottom'];
  magnet?: boolean;
  note?: string;
  /** camera layout in back-view drawing coordinates (overrides `camera`) */
  cam?: CamSpec;
}

type XYD = [number, number, number];
/**
 * Camera layout in "drawing" coordinates: looking at the BACK, x from the left edge, y down from the top (mm).
 * island: [x0, x1, y0, y1, cornerRadius] of the raised plate; omitted for phones whose lenses protrude as rings.
 * lenses must lie on the island (or, for ring phones, form the cluster); `outside` lists lenses with their own
 * ring outside the island (e.g. a periscope next to a pill island).
 */
export interface CamSpec {
  island?: [number, number, number, number, number];
  bump: number;
  plateau?: number;
  lenses: XYD[];
  outside?: XYD[];
  flash?: XYD[];
  sensors?: XYD[];
  /** rear microphone holes */
  mics?: XYD[];
}

export function camFrom(W: number, H: number, c: CamSpec): { camera: Cam; backFeatures: NonNullable<PhoneProfile['backFeatures']> } {
  const u = (x: number) => +(x - W / 2).toFixed(2);
  const v = (y: number) => +(H / 2 - y).toFixed(2);
  const lenses = c.lenses.map(([x, y, d]) => ({ u: u(x), v: v(y), d }));
  let camera: Cam;
  if (c.island) {
    const [x0, x1, y0, y1, r] = c.island;
    camera = { u: u((x0 + x1) / 2), v: v((y0 + y1) / 2), width: x1 - x0, height: y1 - y0, cornerRadius: r, bump: c.bump, plateau: c.plateau, lenses, layout: 'island' };
  } else {
    const xs = c.lenses.flatMap(([x, , d]) => [x - d / 2, x + d / 2]), ys = c.lenses.flatMap(([, y, d]) => [y - d / 2, y + d / 2]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const dmin = Math.min(...c.lenses.map((l) => l[2]));
    camera = { u: u((x0 + x1) / 2), v: v((y0 + y1) / 2), width: +(x1 - x0).toFixed(2), height: +(y1 - y0).toFixed(2), cornerRadius: dmin / 2, bump: c.bump, lenses, layout: 'rings' };
  }
  // stable component ids (docs/CONTRACT.md): lenses first, outside lenses continue the numbering, then flash, sensors
  camera.lenses = lenses.map((l, i) => ({ id: `lens-${i + 1}`, ...l, protrusion: c.bump }));
  // flash / sensor windows sit on the plate when they are on the island, flush with the back otherwise
  const onIsland = (x: number, y: number) => !!c.island && x > c.island[0] && x < c.island[1] && y > c.island[2] && y < c.island[3];
  const plate = c.plateau ?? Math.max(0, c.bump - 0.6);
  const f = (kind: 'flash' | 'sensor' | 'lens' | 'microphone', first: number) => ([x, y, d]: XYD, i: number) => ({
    id: `${kind === 'microphone' ? 'mic' : kind}-${first + i}`, kind, u: u(x), v: v(y), d, protrusion: kind === 'lens' ? c.bump : onIsland(x, y) ? plate : 0,
  });
  return { camera, backFeatures: [...(c.outside ?? []).map(f('lens', lenses.length + 1)), ...(c.flash ?? []).map(f('flash', 1)), ...(c.sensors ?? []).map(f('sensor', 1)), ...(c.mics ?? []).map(f('microphone', 1))] };
}

/** Android / estimated profiles: body from the published specification, everything else estimated. */
export const ESTIMATED_STATUS: DataStatus = { body: 'published-spec', camera: 'estimated', buttons: 'estimated', ports: 'estimated' };

export function phone(s: Spec): PhoneProfile {
  return {
    id: s.id, brand: s.brand, model: s.model, year: s.year, verification: 'demonstration',
    sourceNote: s.note ? `${DEMO_NOTE} ${s.note}` : DEMO_NOTE,
    body: { width: s.W, height: s.H, thickness: s.T, cornerRadius: s.R, edgeRadius: s.e },
    ...(s.cam ? camFrom(s.W, s.H, s.cam) : { camera: s.camera! }), buttons: s.buttons, bottom: s.bottom ?? bottomStandard(s.W > 74 ? 16 : 14),
    ...(s.magnet ? { magnetCenter: [0, 4] as [number, number] } : {}),
    tolerance: 0.15,
    dataStatus: ESTIMATED_STATUS,
  };
}
