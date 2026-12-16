/**
 * Semantic feature boxes (front frame) for the openings and covers the case builder cuts or adds, used by the
 * 2D drawing (dimensions, centre marks) and selection. Pure logic: the formulas mirror engine/geometry/case.ts
 * exactly (keep both in sync; tests/features.test.ts checks them against the generated mesh).
 */
import type { Design } from '@/types/design';
import type { PhoneProfile } from '@/types/profiles';
import type { FeatureBox, ResolvedConstruction } from '@/types/engine';
import type { Dimensions } from './construction';
import { buttonOpening, portOpening } from './openings';

export const PORT_LABEL: Record<string, string> = { 'usb-c': 'USB-C port', lightning: 'Lightning port', headphone: 'Headphone opening', speaker: 'Speaker opening', microphone: 'Microphone opening', 'sim-tray': 'Slot', custom: 'Opening' };

export function featureBoxes(design: Design, phone: PhoneProfile, d: Dimensions, k: ResolvedConstruction): FeatureBox[] {
  const p = design.params;
  const { W, H, T, R, Wc, Hc, Ro, B, t, zTop } = d;
  const out: FeatureBox[] = [];
  const er = design.shell?.edgeRound;
  const ebOuter = p.edgeShape === 'flat' ? 0.3 : er ?? Math.min(B + 1.2, 2.4);
  const etOuter = p.edgeShape === 'flat' ? 0.3 : er !== undefined ? Math.min(er, p.screenLip + t * 0.5) : Math.min(1.2, p.screenLip + t * 0.5);
  const reliefCovers = (side: 'left' | 'right', y: number) => k.reliefSpans.some((s) => s.side === side && y >= s.y0 && y <= s.y1);
  const label = (kind: string) => ({ power: 'Power button', 'volume-up': 'Volume up', 'volume-down': 'Volume down', 'volume-rocker': 'Volume buttons', action: 'Action button', 'camera-control': 'Camera button', 'alert-slider': 'Alert slider', custom: 'Button' } as Record<string, string>)[kind] ?? kind;

  for (const b of phone.buttons) {
    const { length: len, height: hz } = buttonOpening(design, phone, b, d);
    const zc = b.fromBack ?? T / 2;
    if (b.side === 'top' || b.side === 'bottom') {
      const top = b.side === 'top', xc = -W / 2 + b.fromTop;
      out.push({ id: `btn:${b.id}`, kind: 'button-opening', label: `${label(b.kind)} opening`, side: b.side,
        min: [xc - len / 2, top ? Hc / 2 : -d.yB, zc - hz / 2], max: [xc + len / 2, top ? d.yT : -Hc / 2, zc + hz / 2], radius: hz / 2 });
      continue;
    }
    const s = b.side === 'right' ? 1 : -1;
    const yc = H / 2 - b.fromTop;
    if (reliefCovers(b.side, yc)) continue;
    const covered = b.construction === 'cover' ? true : b.construction === 'cutout' ? false : k.buttons !== 'cutouts';
    if (!covered) {
      out.push({ id: `btn:${b.id}`, kind: 'button-opening', label: `${label(b.kind)} opening`, side: b.side,
        min: [s > 0 ? Wc / 2 : -d.xL, yc - len / 2, zc - hz / 2], max: [s > 0 ? d.xR : -Wc / 2, yc + len / 2, zc + hz / 2], radius: hz / 2 });
    } else {
      const flatLo = -B + ebOuter, flatHi = zTop - etOuter;
      const padH = Math.max(1.6, Math.min(b.height + 1.2, 2 * Math.min(T / 2 - flatLo, flatHi - T / 2) - 0.3));
      const padL = len;
      const x0 = s > 0 ? d.xR - 0.3 : -d.xL - 0.85, x1 = s > 0 ? d.xR + 0.85 : -d.xL + 0.3;
      out.push({ id: `btn:${b.id}`, kind: 'button-cover', label: `${label(b.kind)} cover`, side: b.side, min: [x0, yc - padL / 2, T / 2 - padH / 2], max: [x1, yc + padL / 2, T / 2 + padH / 2], radius: padH / 2 });
    }
  }
  for (const f of phone.bottom) {
    const o = portOpening(design, phone, f, d);
    const round = f.shape === 'circle';
    const len = round ? Math.max(o.length, o.height) : o.length, hz = round ? len : o.height;
    const zc = f.fromBack ?? T / 2;
    const name = PORT_LABEL[f.kind];
    const side = f.side ?? 'bottom';
    const r = round ? len / 2 : f.shape === 'rect' ? 0.3 : hz / 2;
    if (side === 'left' || side === 'right') {
      out.push({ id: `port:${f.id}`, kind: 'port-opening', label: name, side, min: [side === 'right' ? Wc / 2 : -d.xL, f.x - len / 2, zc - hz / 2], max: [side === 'right' ? d.xR : -Wc / 2, f.x + len / 2, zc + hz / 2], radius: r });
    } else {
      const top = side === 'top';
      out.push({ id: `port:${f.id}`, kind: 'port-opening', label: name, side, min: [f.x - len / 2, top ? Hc / 2 : -d.yB, zc - hz / 2], max: [f.x + len / 2, top ? d.yT : -Hc / 2, zc + hz / 2], radius: r });
    }
  }
  const zTopCut = k.lip === 'continuous' ? Math.max(T - 0.3, 0) : zTop;
  const count: Record<string, number> = {};
  for (const s of k.reliefSpans) {
    const n = (count[s.side] = (count[s.side] ?? 0) + 1);
    const sg = s.side === 'right' ? 1 : -1;
    out.push({ id: `relief:${s.side}${n > 1 ? `-${n}` : ''}`, kind: 'relief-slot', label: `Removal relief (${s.side})`, side: s.side,
      min: [sg > 0 ? Wc / 2 : -d.xL, s.y0, s.zFrom], max: [sg > 0 ? d.xR : -Wc / 2, s.y1, zTopCut], radius: design.construction.relief.edgeRadius });
  }
  for (const acc of (design.accessories ?? []).filter((a) => a.visible)) {
    if (acc.kind === 'strap-slots') {
      const len = acc.strapWidth + 1, off = acc.bridge / 2 + acc.slotWidth / 2;
      out.push({ id: `acc:${acc.id}`, kind: 'accessory', label: 'Strap slots', side: 'back', min: [-len / 2, acc.v - off - acc.slotWidth / 2, -B], max: [len / 2, acc.v + off + acc.slotWidth / 2, 0], radius: acc.slotWidth / 2 });
    } else {
      const sx = acc.anchor === 'left' ? 1 : -1;
      const w = acc.hole + 6;
      const x = sx * ((sx > 0 ? d.xR : d.xL) - Math.max(Ro, w / 2 + 2));
      const th = Math.min(acc.thickness, B + zTop - 0.5);
      out.push({ id: `acc:${acc.id}`, kind: 'accessory', label: 'Lanyard tab', side: 'bottom', min: [x - w / 2, -d.yB - acc.length, -B], max: [x + w / 2, -d.yB, -B + th], radius: acc.hole / 2 });
    }
  }
  void W; void R;
  return out;
}
