/**
 * Calibration test-print generator.
 *
 * Each coupon is cut from the REAL case geometry (same engine, same construction rules) built at a
 * clearance variant, so a coupon that fits predicts the fit of that section of the full case. Variants
 * are marked with engraved dots on the back (1 dot = first variant, ...) and named in the 3MF.
 * Coupons test one region only: a good coupon is evidence for that region, not physical verification
 * of the complete case.
 */
import { scoped, type M, type Wasm } from './geometry/manifold';
import { QUALITY, box } from './geometry/shapes';
import { resolveConstruction } from './geometry/construction';
import { buildCase } from './geometry/case';
import { toMeshData } from './geometry/mesh';
import { manufacturingMesh } from './assembly/assemble';
import { DEFAULT_FIT, type Design } from '@/types/design';
import type { EngineInput, ExportMeshes, Part } from '@/types/engine';

export const CALIBRATION_KINDS = ['corner', 'width', 'lip', 'camera', 'buttons', 'port'] as const;
export type CalibrationKind = (typeof CALIBRATION_KINDS)[number];

export const CALIBRATION_INFO: Record<CalibrationKind, { label: string; tests: string }> = {
  corner: { label: 'Corner fit', tests: 'Corner radius, sidewall and back fit, retaining lip at the corner.' },
  width: { label: 'Wall clearance', tests: 'A 12 mm slice across the phone: side clearance left and right, and the side lips.' },
  buttons: { label: 'Buttons / removal relief', tests: 'Button alignment, button covers or slots, and the removal relief on that side.' },
  port: { label: 'Charging port', tests: 'Charging port and the other openings on the same edge, with the plug clearance.' },
  camera: { label: 'Camera opening', tests: 'Camera / lens openings, camera clearance and surround height.' },
  lip: { label: 'Retaining lip (top edge)', tests: 'Lip retention across the full width and Z clearance over the screen.' },
};

export interface CalibrationRequest {
  kind: CalibrationKind;
  /** per-side clearance offsets (mm) added to the design's X/Y/Z precision-fit clearances */
  offsets: number[];
}

export const PIECE_COLORS = ['#ff7a1a', '#3a6df0', '#2fb36b', '#d4af37', '#7c5cff', '#e5484d', '#9aa3b5'];

export function variantLabel(kind: CalibrationKind, offset: number, i: number) {
  return `${CALIBRATION_INFO[kind].label} #${i + 1} (${offset >= 0 ? '+' : ''}${offset.toFixed(2)} mm)`;
}

function withOffset(design: Design, off: number, kind: CalibrationKind): Design {
  const f = design.fit ?? DEFAULT_FIT;
  // an open back would cut the pieces apart; it has no influence on the fit
  if (design.style === 'bumper' || design.style === 'lattice') design = { ...design, style: 'slim' };
  // the slice across the phone needs both walls whole: the removal slot and the finger notch do not change the clearance
  if (kind === 'width') design = { ...design, construction: { ...design.construction, retention: undefined, relief: { ...design.construction.relief, position: 'none', notch: false } } };
  // coupons test fit only: decorative layers, patterns and textures are left out (faster to print, nothing to confuse the fit)
  return { ...design, layers: [], params: { ...design.params, pattern: 'none', texture: 'none' }, fit: { ...f, clearanceX: f.clearanceX + off, clearanceY: f.clearanceY + off, clearanceZ: f.clearanceZ + off } };
}

interface Region { min: [number, number]; max: [number, number]; dots: [number, number]; dotDir: [number, number] }

function regionFor(kind: CalibrationKind, input: EngineInput, Wo: number, Ho: number): Region {
  const { phone } = input;
  const H = phone.body.height;
  switch (kind) {
    case 'corner':
      return { min: [-Wo / 2 - 6, -Ho / 2 - 6], max: [-Wo / 2 + 26, -Ho / 2 + 26], dots: [-Wo / 2 + 11, -Ho / 2 + 15], dotDir: [1, 0] };
    case 'buttons': {
      const count = (s: 'left' | 'right') => phone.buttons.filter((b) => b.side === s).length;
      const side = count('left') > count('right') ? 'left' : 'right';
      const bs = phone.buttons.filter((b) => b.side === side);
      const ys = bs.flatMap((b) => [H / 2 - b.fromTop - b.length / 2, H / 2 - b.fromTop + b.length / 2]);
      const y0 = (ys.length ? Math.min(...ys) : -10) - 12, y1 = (ys.length ? Math.max(...ys) : 10) + 12;
      const sg = side === 'right' ? 1 : -1;
      const xIn = sg * (Wo / 2 - 16), xOut = sg * (Wo / 2 + 6);
      return { min: [Math.min(xIn, xOut), y0], max: [Math.max(xIn, xOut), y1], dots: [sg * (Wo / 2 - 10), y0 + 5], dotDir: [0, 1] };
    }
    case 'width': {
      // where no button, opening or relief cuts the walls; below the camera
      const busy = [
        ...phone.buttons.filter((b) => b.side === 'left' || b.side === 'right').map((b) => [H / 2 - b.fromTop - b.length / 2 - 8, H / 2 - b.fromTop + b.length / 2 + 8]),
        ...phone.bottom.filter((p) => p.side === 'left' || p.side === 'right').map((p) => [p.x - p.width / 2 - 2, p.x + p.width / 2 + 2]),
        [phone.camera.v - phone.camera.height / 2 - 4, H],
      ];
      const half = 6, lo = -H / 2 + phone.body.cornerRadius + 8;
      let y = -H * 0.22;
      for (let c = lo; c < H / 2; c += 2) if (busy.every(([a, b]) => c + half < a || c - half > b)) { y = c; if (c >= -H * 0.22) break; }
      return { min: [-Wo / 2 - 6, y - half], max: [Wo / 2 + 6, y + half], dots: [-6, y], dotDir: [1, 0] };
    }
    case 'port':
      if ((phone.bottom.find((p) => p.kind === 'usb-c' || p.kind === 'lightning') ?? phone.bottom[0])?.side === 'top')
        return { min: [-Math.min(32, Wo / 2 + 6), Ho / 2 - 16], max: [Math.min(32, Wo / 2 + 6), Ho / 2 + 6], dots: [-Math.min(24, Wo / 2 - 8), Ho / 2 - 11], dotDir: [1, 0] };
      return { min: [-Math.min(32, Wo / 2 + 6), -Ho / 2 - 6], max: [Math.min(32, Wo / 2 + 6), -Ho / 2 + 16], dots: [-Math.min(24, Wo / 2 - 8), -Ho / 2 + 11], dotDir: [1, 0] };
    case 'camera': {
      const c = phone.camera;
      const cx = -c.u, cy = c.v;
      const m = 9;
      const min: [number, number] = [Math.max(-Wo / 2 - 6, cx - c.width / 2 - m), Math.max(-Ho / 2 - 6, cy - c.height / 2 - m)];
      const max: [number, number] = [Math.min(Wo / 2 + 6, cx + c.width / 2 + m), Math.min(Ho / 2 + 6, cy + c.height / 2 + m)];
      return { min, max, dots: [cx - 4, cy - c.height / 2 - 5.5], dotDir: [1, 0] };
    }
    case 'lip': {
      const camLeft = -phone.camera.u < 0;
      return { min: [-Wo / 2 - 6, Ho / 2 - 14], max: [Wo / 2 + 6, Ho / 2 + 6], dots: [camLeft ? 6 : -14, Ho / 2 - 9], dotDir: [1, 0] };
    }
  }
}

interface Piece { id: string; label: string; offset: number; color: string; m: M }

/** Must be called inside `scoped()`. */
function buildPieces(wasm: Wasm, input: EngineInput, req: CalibrationRequest, quality: 'preview' | 'final'): Piece[] {
  const q = QUALITY[quality];
  const offsets = req.offsets.slice(0, 7);
  const built = offsets.map((off) => {
    const design = withOffset(input.design, off, req.kind);
    const { resolved, dims } = resolveConstruction(design, input.phone, input.material);
    const b = buildCase(wasm, q, design, input.phone, dims, resolved, input.fonts, quality);
    return { off, dims, m: b.combined };
  });
  // one region for all variants (largest outer size), so coupons are directly comparable
  const Wo = Math.max(...built.map((b) => b.dims.Wo)), Ho = Math.max(...built.map((b) => b.dims.Ho));
  const r = regionFor(req.kind, input, Wo, Ho);
  const w = r.max[0] - r.min[0], h = r.max[1] - r.min[1];
  const cx = (r.min[0] + r.max[0]) / 2, cy = (r.min[1] + r.max[1]) / 2;
  const alongX = h > w * 1.6 || w <= 60;
  const pitch = (alongX ? w : h) + 6;
  return built.map((b, i) => {
    const B = b.dims.B;
    let piece = b.m.intersect(box(wasm, [r.min[0], r.min[1], -B - 40], [r.max[0], r.max[1], 60]));
    // engraved variant marks: i + 1 dots, 0.5 mm deep in the outer back face
    const dots: M[] = [];
    for (let k = 0; k <= i; k++) {
      dots.push(wasm.Manifold.cylinder(1.5, 0.65, 0.65, 16).translate([r.dots[0] + r.dotDir[0] * k * 2.2, r.dots[1] + r.dotDir[1] * k * 2.2, -B - 1]));
    }
    piece = piece.subtract(wasm.Manifold.union(dots));
    const shift = (i - (built.length - 1) / 2) * pitch;
    piece = piece.translate([alongX ? shift - cx : -cx, alongX ? -cy : shift - cy, 0]);
    return { id: `cal-${i}`, label: variantLabel(req.kind, b.off, i), offset: b.off, color: PIECE_COLORS[i % PIECE_COLORS.length], m: piece };
  });
}

export interface CalibrationResult {
  parts: Part[];
  pieces: { id: string; label: string; offset: number; volume: number; bbox: [number, number, number]; bodies: number }[];
}

export function generateCalibration(wasm: Wasm, input: EngineInput, req: CalibrationRequest): CalibrationResult {
  return scoped(() => {
    const pieces = buildPieces(wasm, input, req, input.quality);
    return {
      parts: pieces.map((p) => ({ id: p.id, role: 'body', color: p.color, printable: true, label: p.label, mesh: toMeshData(p.m, true) })),
      pieces: pieces.map((p) => {
        const bb = p.m.boundingBox();
        return { id: p.id, label: p.label, offset: p.offset, volume: p.m.volume(), bodies: p.m.decompose().length, bbox: [bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]] as [number, number, number] };
      }),
    };
  });
}

/** Final-quality coupons: one 3MF object per variant, combined solid for STL. */
export function exportCalibration(wasm: Wasm, input: EngineInput, req: CalibrationRequest): ExportMeshes {
  return scoped(() => {
    const pieces = buildPieces(wasm, input, req, 'final');
    return {
      combined: manufacturingMesh(wasm.Manifold.union(pieces.map((p) => p.m))),
      groups: pieces.map((p) => ({ color: p.color, name: p.label, mesh: manufacturingMesh(p.m) })),
    };
  });
}
