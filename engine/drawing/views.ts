/**
 * Orthographic view definitions for the engineering drawing.
 *
 * Model coordinates are the engine's FRONT FRAME (mm): +X right, +Y towards the top of the phone, +Z out of the
 * screen; the phone back sits at z = 0 and the case back at z = -back.
 *
 * Each view is defined by the direction the viewer LOOKS (`f`) and the model direction that points UP on paper
 * (`u`). The paper right direction is r = f × u. A model point p maps to paper (s, t) = (p·r, p·u) with t up, and
 * depth = -p·f (larger = closer to the viewer).
 *
 *   front  : looking at the screen (viewer at +Z)        s = x,  t = y
 *   back   : looking at the back / camera (viewer at -Z) s = -x, t = y   (the back frame u, v)
 *   right  : viewer at +X                                s = -z, t = y   (screen side on the left)
 *   left   : viewer at -X                                s = z,  t = y
 *   top    : viewer at +Y, looking down                  s = x,  t = -z  (screen side towards the bottom)
 *   bottom : viewer at -Y, looking up                    s = x,  t = z
 *   iso    : viewer at back / top / left (shows the camera), true isometric axes
 *
 * Arrangement on the sheet (relative to the FRONT view):
 *   first-angle (ISO 128, default): top view BELOW, bottom view ABOVE, left view on the RIGHT, right view on the LEFT,
 *                                   back view at the far right.
 *   third-angle (ASME):             top view ABOVE, bottom view BELOW, right view on the RIGHT, left view on the LEFT,
 *                                   back view at the far right.
 */
import type { ProjectionConvention, Vec3, ViewId } from '@/types/drawing';

export interface ViewDef {
  id: ViewId;
  label: string;
  /** viewing direction (from viewer into the model) */
  f: Vec3;
  /** model direction that is up on paper */
  u: Vec3;
  /** paper right direction (f × u) */
  r: Vec3;
}

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function def(id: ViewId, label: string, f: Vec3, u: Vec3): ViewDef {
  const fn = norm(f);
  // make u orthogonal to f (iso view)
  const d = dot(u, fn);
  const un = norm([u[0] - d * fn[0], u[1] - d * fn[1], u[2] - d * fn[2]]);
  return { id, label, f: fn, u: un, r: cross(fn, un) };
}

export const VIEWS: Record<ViewId, ViewDef> = {
  front: def('front', 'FRONT VIEW', [0, 0, -1], [0, 1, 0]),
  back: def('back', 'BACK VIEW', [0, 0, 1], [0, 1, 0]),
  right: def('right', 'RIGHT VIEW', [-1, 0, 0], [0, 1, 0]),
  left: def('left', 'LEFT VIEW', [1, 0, 0], [0, 1, 0]),
  top: def('top', 'TOP VIEW', [0, -1, 0], [0, 0, -1]),
  bottom: def('bottom', 'BOTTOM VIEW', [0, 1, 0], [0, 0, 1]),
  iso: def('iso', 'ISOMETRIC VIEW', [1, -1, 1], [0, 1, 0]),
};

export const ORTHO_VIEWS: ViewId[] = ['front', 'back', 'left', 'right', 'top', 'bottom'];
export const ALL_VIEWS: ViewId[] = [...ORTHO_VIEWS, 'iso'];

/** Paper coordinates (s, t) and depth of a model point in a view. */
export function project(v: ViewDef, p: Vec3): [number, number, number] {
  return [dot(p, v.r), dot(p, v.u), -dot(p, v.f)];
}

/**
 * Grid cell of each view relative to the front view (column, row; row grows DOWN the sheet).
 * The iso view is placed to the right of the back view (same row, so it does not add a tall row).
 */
export function viewCell(view: ViewId, convention: ProjectionConvention): [number, number] {
  const first = convention === 'first-angle';
  switch (view) {
    case 'front': return [1, 1];
    case 'top': return first ? [1, 2] : [1, 0];
    case 'bottom': return first ? [1, 0] : [1, 2];
    case 'left': return first ? [2, 1] : [0, 1];
    case 'right': return first ? [0, 1] : [2, 1];
    case 'back': return [3, 1];
    case 'iso': return [4, 1];
  }
}

/** Section planes are viewed like these standard views (the viewer looks along -axis, material with coord <= pos kept). */
export const SECTION_VIEW: Record<'x' | 'y' | 'z', ViewId> = { x: 'right', y: 'top', z: 'front' };
