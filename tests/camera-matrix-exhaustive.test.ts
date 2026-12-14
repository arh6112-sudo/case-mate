/**
 * Exhaustive camera regression MATRIX (complements tests/camera-matrix.test.ts, which covers individual-mode
 * independence and material invariance): every camera shape × every built-in phone × clearance / ring-width extremes × single /
 * separate opening × material (PLA, TPU) × nozzle (0.4, 0.6), checked against resolveCameraLayout with INDEPENDENT
 * geometry (this file re-implements the distance tests instead of reusing engine/camera/geom2d.ts), plus mesh-level
 * checks on representative architecture fixtures: the exported STL solid is sliced through the back and every
 * opening must be open just inside its layout outline and solid just outside it.
 *
 * Semantics asserted (docs/CAMERA-GEOMETRY.md):
 *  - hardware never moves: layout components are identical for every setting and match the phone data;
 *  - openings never merge implicitly: every component is in exactly one opening, combined openings only exist when
 *    design.camera.combined asks for them, and which openings exist does not depend on clearance or ring width;
 *  - valid ⇔ no error conflict; a valid layout has every pairwise wall ≥ minWall and every opening clears its
 *    hardware by ≥ MIN_CLEARANCE; conflicts are complete (every independently found violation is reported);
 *  - invalid ⇒ not exportable (exportBlockers non-empty); the default design is valid and exportable on every phone;
 *  - unavailable shapes / modes are REPORTED with a reason (separate mode is legitimately unavailable on many phones).
 */
import { describe, expect, it } from 'vitest';
import { builtinPhones } from '@/data/phones';
import { builtinMaterials } from '@/data/materials';
import { builtinPrinters } from '@/data/printers';
import { CAMERA_FIXTURES } from '@/data/phones/fixtures';
import { createDefaultDesign } from '@/data/defaults';
import { cameraComponents, cameraModeAvailability, cameraShapeAvailability, layoutExtras, MIN_CLEARANCE, minWallFor, resolveCameraLayout } from '@/engine/camera/layout';
import { hardwareParts } from '@/engine/validation/phoneProfile';
import { resolveConstruction } from '@/engine/geometry/construction';
import { exportBlockers, exportMeshes, generate } from '@/engine/pipeline';
import { CAMERA_SHAPES, type Design } from '@/types/design';
import type { CameraComponent, CameraLayoutResult, CameraOpening, Vec2 } from '@/types/camera';
import type { MaterialProfile, PhoneProfile, PrinterProfile } from '@/types/profiles';
import { appendFileSync } from 'node:fs';
import { input, wasmP } from './helpers';

// ------------------------------------------------------------------ independent 2D geometry (convex polygons)

const EPS = 1e-3;
const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
const cross = (a: Vec2, b: Vec2) => a[0] * b[1] - a[1] * b[0];

/** orientation sign of a convex polygon (+1 CCW, −1 CW) */
function orient(p: Vec2[]) {
  let s = 0;
  for (let i = 0; i < p.length; i++) s += cross(p[i], p[(i + 1) % p.length]);
  return Math.sign(s);
}

function segDist(q: Vec2, a: Vec2, b: Vec2) {
  const e = sub(b, a), w = sub(q, a);
  const t = Math.max(0, Math.min(1, (w[0] * e[0] + w[1] * e[1]) / (e[0] * e[0] + e[1] * e[1] || 1)));
  return Math.hypot(w[0] - e[0] * t, w[1] - e[1] * t);
}

/** signed distance from q to a convex polygon (negative inside) */
function sd(q: Vec2, p: Vec2[]) {
  const o = orient(p);
  let inside = true, d = Infinity;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length];
    if (o * cross(sub(b, a), sub(q, a)) < 0) inside = false;
    d = Math.min(d, segDist(q, a, b));
  }
  return inside ? -d : d;
}

/** convex polygons: separating-axis overlap test */
function overlaps(A: Vec2[], B: Vec2[]) {
  for (const P of [A, B]) {
    for (let i = 0; i < P.length; i++) {
      const e = sub(P[(i + 1) % P.length], P[i]);
      const n: Vec2 = [-e[1], e[0]];
      const proj = (Q: Vec2[]) => Q.map((q) => q[0] * n[0] + q[1] * n[1]);
      const a = proj(A), b = proj(B);
      if (Math.max(...a) < Math.min(...b) || Math.max(...b) < Math.min(...a)) return false;
    }
  }
  return true;
}

/** boundary distance between two convex polygons; negative (−1) when they overlap */
function gapBetween(A: Vec2[], B: Vec2[]) {
  if (overlaps(A, B)) return -1;
  let d = Infinity;
  for (const q of A) for (let i = 0; i < B.length; i++) d = Math.min(d, segDist(q, B[i], B[(i + 1) % B.length]));
  for (const q of B) for (let i = 0; i < A.length; i++) d = Math.min(d, segDist(q, A[i], A[(i + 1) % A.length]));
  return d;
}

/** closed, finite, strictly convex-or-collinear, non-degenerate */
function polygonProblem(p: Vec2[]): string | null {
  if (p.length < 3) return 'fewer than 3 points';
  if (!p.every((q) => Number.isFinite(q[0]) && Number.isFinite(q[1]))) return 'non-finite point';
  const o = orient(p);
  if (!o) return 'zero area';
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], c = p[(i + 2) % p.length];
    if (o * cross(sub(b, a), sub(c, b)) < -1e-6) return `not convex at vertex ${i + 1}`;
  }
  return null;
}

/** boundary sample points of a hardware component (back frame) */
function hardwarePoints(c: CameraComponent, n = 48): Vec2[] {
  const [cx, cy] = c.center;
  if (c.shape === 'circle') return Array.from({ length: n }, (_, i) => [cx + (c.width / 2) * Math.cos((2 * Math.PI * i) / n), cy + (c.width / 2) * Math.sin((2 * Math.PI * i) / n)] as Vec2);
  const r = Math.min(c.cornerRadius, c.width / 2, c.height / 2), hx = c.width / 2 - r, hy = c.height / 2 - r;
  const out: Vec2[] = [];
  for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]] as const)
    for (let k = 0; k <= n / 4; k++) {
      const a = ((a0 + (90 * k) / (n / 4)) * Math.PI) / 180;
      out.push([cx + sx * hx + r * Math.cos(a), cy + sy * hy + r * Math.sin(a)]);
    }
  return out;
}

// ------------------------------------------------------------------ matrix definition

const pla = builtinMaterials.find((m) => m.id === 'pla')!;
const tpu = builtinMaterials.find((m) => m.id === 'tpu-95a')!;
const p04 = builtinPrinters[0];
const p06: PrinterProfile = { ...p04, id: 'test-0.6-nozzle', model: '0.6 mm nozzle (test)', nozzle: 0.6 };
const COMBOS: { tag: string; material: MaterialProfile; printer: PrinterProfile }[] = [
  { tag: 'PLA/0.4', material: pla, printer: p04 },
  { tag: 'TPU/0.4', material: tpu, printer: p04 },
  { tag: 'PLA/0.6', material: pla, printer: p06 },
];
const CLEARANCES = [0.2, 0.8, 3];
const RING_WIDTHS = [0.8, 4];
const MODES = ['single', 'separate'] as const;

function designFor(phone: PhoneProfile, material: MaterialProfile, printer: PrinterProfile, p: Partial<Design['params']>): Design {
  const d = createDefaultDesign({ phoneId: phone.id, materialId: material.id, printerId: printer.id });
  return { ...d, params: { ...d.params, ...p } };
}

const membership = (l: CameraLayoutResult) => l.openings.map((o) => `${o.id}=${[...o.componentIds].sort().join('+')}`).sort().join(' ');

/** Every invariant for one layout; returns human-readable violations (empty = fine). */
function check(l: CameraLayoutResult, design: Design, phone: PhoneProfile, baseline: CameraComponent[]): string[] {
  const bad: string[] = [];
  const separate = design.params.cameraOpening === 'separate';
  const errors = l.conflicts.filter((c) => c.severity === 'error');
  // hardware never moves
  if (JSON.stringify(l.components) !== JSON.stringify(baseline)) bad.push('hardware components changed with a case setting');
  // valid ⇔ no error conflicts; conflicts are well-formed
  if (l.valid !== (errors.length === 0)) bad.push(`valid=${l.valid} but ${errors.length} error conflicts`);
  for (const c of l.conflicts) if (!c.message || !c.location.every(Number.isFinite)) bad.push(`malformed conflict ${c.id}`);
  // no implicit merging
  const seen = new Map<string, string>();
  for (const o of l.openings) for (const id of o.componentIds) {
    if (seen.has(id)) bad.push(`${id} is in two openings (${seen.get(id)}, ${o.id})`);
    seen.set(id, o.id);
  }
  for (const c of l.components) {
    if (separate && c.kind === 'module') { if (seen.has(c.id)) bad.push('separate mode cut the module as an opening'); continue; }
    if (!seen.has(c.id)) bad.push(`${c.id} has no opening (would be covered by the case)`);
  }
  if (!(design.camera?.combined?.length) && l.openings.some((o) => o.kind === 'combined')) bad.push('combined opening without design.camera.combined');
  for (const o of l.openings) {
    if (o.componentIds.length > 1 && o.kind !== 'module' && o.kind !== 'combined') bad.push(`${o.id} merges ${o.componentIds.join('+')}`);
    if (separate && o.componentIds.length > 1 && o.kind !== 'combined') bad.push(`separate mode merged ${o.componentIds.join('+')} into ${o.id}`);
  }
  if (new Set(l.openings.map((o) => o.id)).size !== l.openings.length) bad.push('duplicate opening ids');
  // outlines are valid convex polygons
  for (const o of l.openings) {
    const pr = polygonProblem(o.outline);
    if (pr) bad.push(`${o.id} outline: ${pr}`);
    if (o.surround) { const ps = polygonProblem(o.surround.outline); if (ps) bad.push(`${o.id} surround: ${ps}`); }
  }
  // independent wall / overlap check, and conflict completeness
  const reported = new Set(errors.filter((c) => c.kind === 'opening-overlap' || c.kind === 'min-wall').map((c) => [...c.openings].sort().join('|')));
  for (let i = 0; i < l.openings.length; i++) for (let j = i + 1; j < l.openings.length; j++) {
    const A = l.openings[i], B = l.openings[j];
    const g = gapBetween(A.outline, B.outline);
    if (g < l.minWall - EPS) {
      if (l.valid) bad.push(`valid layout but ${A.id}/${B.id} wall ${g.toFixed(3)} < ${l.minWall}`);
      if (!reported.has([A.id, B.id].sort().join('|'))) bad.push(`unreported thin wall ${A.id}/${B.id} (${g.toFixed(3)} mm)`);
    }
  }
  // every opening clears its own hardware
  const byId = new Map(l.components.map((c) => [c.id, c]));
  for (const o of l.openings) {
    let clear = Infinity;
    for (const id of o.componentIds) for (const q of hardwarePoints(byId.get(id)!)) clear = Math.min(clear, -sd(q, o.outline));
    if (clear < MIN_CLEARANCE - EPS) {
      if (l.valid) bad.push(`valid layout but ${o.id} clears its hardware by only ${clear.toFixed(3)} mm`);
      if (!errors.some((c) => c.kind === 'enclosure' && c.openings.includes(o.id))) bad.push(`unreported enclosure problem on ${o.id} (${clear.toFixed(3)} mm)`);
    }
  }
  // stays on the phone back (weak, independent sanity bound)
  const { width: W, height: H } = phone.body;
  for (const o of l.openings) if (o.outline.some(([u, v]) => Math.abs(u) > W / 2 + 0.5 || Math.abs(v) > H / 2 + 0.5)) bad.push(`${o.id} extends past the phone body`);
  return bad;
}

/** yield to the event loop so vitest's worker RPC is not starved by long synchronous geometry loops */
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

// ------------------------------------------------------------------ known engine defects

/**
 * Engine defects found by this matrix (reported to the geometry workstream, NOT fixed here). Each has a minimal
 * reproduction below as `it.fails`: when the engine is fixed that test starts failing; then delete the entry here and
 * the reproduction. The matrix filters ONLY these exact signatures, so every other violation still fails it.
 */
const KNOWN_DEFECTS: { id: string; match: (phoneId: string, problem: string) => boolean }[] = [
  // D1 (module clearance past the body edge) and D2 (membership depended on clearance) were fixed in
  // engine/camera/layout.ts on ws/multipart; their reproductions are now ordinary regression tests below.
];
const knownDefect = (phoneId: string, problem: string) => KNOWN_DEFECTS.find((k) => k.match(phoneId, problem))?.id;

describe('formerly known engine defects D1 / D2 (regression)', () => {
  const run = (id: string, p: Partial<Design['params']>) => {
    const phone = builtinPhones.find((x) => x.id === id)!;
    const d = designFor(phone, pla, p04, p);
    return { phone, d, l: resolveCameraLayout(d, phone, pla, p04) };
  };
  it('D1: iPhone 16 Pro, single, clearance 3: the module opening stays inside the phone outline (or the layout is invalid)', () => {
    const { phone, l } = run('apple-iphone-16-pro', { cameraClearance: 3 });
    const m = l.openings.find((o) => o.id === 'cam:module')!;
    const over = Math.max(...m.outline.map(([u, v]) => Math.max(Math.abs(u) - phone.body.width / 2, Math.abs(v) - phone.body.height / 2)));
    // measured 1.97 mm past the body edge with valid = true; in the exported STL the side wall is cut through at z = 0.3 mm
    expect(l.valid === false || over <= 0.5).toBe(true);
  });
  it('D2: S26 Ultra, single, triangle: the same openings exist at clearance 0.2 and 3', () => {
    expect(membership(run('samsung-galaxy-s26-ultra', { cameraShape: 'triangle', cameraClearance: 0.2 }).l)).toBe(membership(run('samsung-galaxy-s26-ultra', { cameraShape: 'triangle', cameraClearance: 3 }).l));
  });
  // D3 (trimmed circle used the analytic circle gap) was fixed in ba7d4d9; its regression test is in the next block

});

describe('fixed engine defects (regression)', () => {
  it('D3: Xperia 1 VI, single, circle, clearance 3: a trimmed circle module is measured on its real outline', () => {
    const phone = builtinPhones.find((x) => x.id === 'sony-xperia-1-vi')!;
    const l = resolveCameraLayout(designFor(phone, pla, p04, { cameraShape: 'circle', cameraClearance: 3 }), phone, pla, p04);
    const m = l.openings.find((o) => o.id === 'cam:module')!, f = l.openings.find((o) => o.id === 'cam:flash-1');
    if (f && gapBetween(m.outline, f.outline) < l.minWall) expect(l.conflicts.some((c) => c.severity === 'error' && c.openings.includes('cam:flash-1'))).toBe(true);
    else expect(l.valid || l.conflicts.some((c) => c.severity === 'error')).toBe(true);
  });
});

// ------------------------------------------------------------------ layout matrix (pure TypeScript)

describe('camera layout matrix', () => {
  it('minimum wall follows nozzle and material, never below two extrusion lines', () => {
    for (const { material, printer } of COMBOS) {
      const { minWall } = minWallFor(material, printer);
      expect(minWall).toBeGreaterThanOrEqual(2 * 1.125 * printer.nozzle - 1e-9);
      expect(minWall).toBeGreaterThanOrEqual(0.5 * material.minWall - 1e-9);
    }
    expect(minWallFor(pla, p06).minWall).toBeGreaterThan(minWallFor(pla, p04).minWall);
  });

  it('engine hardware matches the phone data (same ids, positions, diameters)', () => {
    for (const phone of builtinPhones) {
      const eng = cameraComponents(phone).filter((c) => c.kind !== 'module');
      const data = hardwareParts(phone);
      expect(eng.map((c) => c.id).sort(), phone.id).toEqual(data.map((h) => h.id).sort());
      for (const h of data) {
        const c = eng.find((x) => x.id === h.id)!;
        expect([c.center[0], c.center[1], c.width], `${phone.id} ${h.id}`).toEqual([h.u, h.v, h.d]);
      }
    }
  });

  it.each(builtinPhones.map((p) => [p.id, p] as const))('%s: every shape × mode × clearance × ring width × material × nozzle', async (_, phone) => {
    const baseline = cameraComponents(phone);
    const problems: string[] = [];
    let n = 0, known = 0;
    for (const { tag, material, printer } of COMBOS) {
      for (const cameraOpening of MODES) {
        await tick();
        for (const cameraShape of CAMERA_SHAPES) {
          const sets = new Set<string>();
          for (const cameraClearance of CLEARANCES) {
            for (const cameraRingWidth of RING_WIDTHS) {
              const design = designFor(phone, material, printer, { cameraShape, cameraOpening, cameraClearance, cameraRingWidth });
              const l = resolveCameraLayout(design, phone, material, printer);
              n++;
              for (const b of check(l, design, phone, baseline)) {
                const msg = `${tag} ${cameraOpening} ${cameraShape} clr=${cameraClearance} ring=${cameraRingWidth}: ${b}`;
                if (knownDefect(phone.id, msg)) known++; else problems.push(msg);
              }
              sets.add(membership(l));
            }
          }
          if (sets.size > 1) {
            const msg = `${tag} ${cameraOpening} ${cameraShape}: which openings exist changes with clearance / ring width:\n    ${[...sets].join('\n    ')}`;
            if (knownDefect(phone.id, msg)) known++; else problems.push(msg);
          }
        }
      }
    }
    if (known) console.info(`${phone.id}: ${known} matrix cases hit known engine defects (see KNOWN_DEFECTS)`);
    if (process.env.MATRIX_DUMP) appendFileSync(process.env.MATRIX_DUMP, problems.map((x) => `${phone.id} ${x}
`).join(''));
    expect(n).toBe(COMBOS.length * MODES.length * CAMERA_SHAPES.length * CLEARANCES.length * RING_WIDTHS.length);
    expect(problems.slice(0, 15)).toEqual([]);
  });
});

// ------------------------------------------------------------------ availability (reported, consistent)

describe('shape and mode availability', () => {
  it.each(builtinPhones.map((p) => [p.id, p] as const))('%s: default design is valid; unavailable shapes / modes carry a reason that matches the layout', async (_, phone) => {
    for (const { tag, material, printer } of COMBOS) {
      await tick();
      const d = designFor(phone, material, printer, {});
      const l = resolveCameraLayout(d, phone, material, printer);
      const modes = cameraModeAvailability(d, phone, material, printer);
      if (printer.nozzle <= 0.4) {
        // every built-in printer: the default design is buildable
        expect(l.conflicts.filter((c) => c.severity === 'error').map((c) => c.message), `${tag} default`).toEqual([]);
        expect(modes.single.available, `${tag} single`).toBe(true);
      } else if (!l.valid) {
        // a coarser nozzle raises the minimum wall: the default may be unbuildable, but it must be REPORTED
        expect(modes.single.available, `${tag} single`).toBe(false);
        expect(modes.single.reason, `${tag} single`).toBeTruthy();
      }
      for (const m of MODES) {
        const lm = resolveCameraLayout({ ...d, params: { ...d.params, cameraOpening: m } }, phone, material, printer);
        expect(modes[m].available, `${tag} ${m}`).toBe(lm.valid);
        if (!modes[m].available) expect(modes[m].reason, `${tag} ${m}`).toBeTruthy();
      }
      const shapes = cameraShapeAvailability(d, phone, material, printer);
      if (l.valid) expect(shapes.match.available, `${tag} fitted shape`).toBe(true);
      for (const s of CAMERA_SHAPES) {
        const a = shapes[s];
        if (!a.available) { expect(a.reason, `${tag} ${s}`).toBeTruthy(); continue; }
        // an available shape must not produce an error on the module opening
        const ls = resolveCameraLayout({ ...d, params: { ...d.params, cameraShape: s } }, phone, material, printer);
        const errs = ls.conflicts.filter((c) => c.severity === 'error' && c.openings.includes('cam:module'));
        expect(errs.map((c) => c.message), `${tag} ${s} marked available`).toEqual([]);
      }
    }
  });

  it('separate mode is reported as unavailable (with the conflicting openings) where lenses are too close', () => {
    const summary: string[] = [];
    for (const phone of builtinPhones) {
      const d = designFor(phone, pla, p04, {});
      const sep = cameraModeAvailability(d, phone, pla, p04).separate;
      if (!sep.available) summary.push(phone.id);
    }
    // the tight-spacing fixtures can never fit separate holes at default clearances
    for (const id of ['samsung-galaxy-s23-fe', 'google-pixel-8', 'google-pixel-8-pro']) expect(summary, id).toContain(id);
    console.info(`separate mode unavailable at defaults (PLA, 0.4 nozzle) on ${summary.length}/${builtinPhones.length} phones`);
  });
});

// ------------------------------------------------------------------ explicit combining

describe('combined openings exist only on request', () => {
  it('S23 FE: separate holes conflict; combining the touching lenses on purpose resolves it', () => {
    const phone = builtinPhones.find((p) => p.id === 'samsung-galaxy-s23-fe')!;
    const base = designFor(phone, pla, p04, { cameraOpening: 'separate' });
    const before = resolveCameraLayout(base, phone, pla, p04);
    expect(before.valid).toBe(false);
    expect(before.openings.some((o) => o.kind === 'combined')).toBe(false);
    const comb: Design = { ...base, camera: { ...base.camera, combined: [['lens-1', 'lens-2', 'lens-3']] } };
    const after = resolveCameraLayout(comb, phone, pla, p04);
    const c = after.openings.find((o) => o.kind === 'combined')!;
    expect(c.componentIds.sort()).toEqual(['lens-1', 'lens-2', 'lens-3']);
    expect(check(after, comb, phone, cameraComponents(phone))).toEqual([]);
    expect(after.conflicts.filter((x) => x.severity === 'error' && x.openings.includes(c.id)).filter((x) => x.kind !== 'min-wall' && x.kind !== 'opening-overlap')).toEqual([]);
  });
});

// ------------------------------------------------------------------ mesh level (WASM)

/** z-slice of a triangle mesh → segments; parity point-in-solid test */
function sliceSegments(positions: Float32Array, indices: Uint32Array, z: number): [Vec2, Vec2][] {
  const segs: [Vec2, Vec2][] = [];
  const P = (i: number): [number, number, number] => [positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]];
  for (let t = 0; t < indices.length; t += 3) {
    const v = [P(indices[t]), P(indices[t + 1]), P(indices[t + 2])];
    const pts: Vec2[] = [];
    for (let k = 0; k < 3; k++) {
      const a = v[k], b = v[(k + 1) % 3];
      if ((a[2] - z) * (b[2] - z) < 0) {
        const s = (z - a[2]) / (b[2] - a[2]);
        pts.push([a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1])]);
      }
    }
    if (pts.length === 2) segs.push([pts[0], pts[1]]);
  }
  return segs;
}
function solidAt(segs: [Vec2, Vec2][], q: Vec2) {
  // ray in +x with a tiny slope so it never runs exactly through a vertex
  let n = 0;
  const y = q[1] + 1.37e-7;
  for (const [a, b] of segs) {
    if ((a[1] > y) === (b[1] > y)) continue;
    const x = a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
    if (x > q[0]) n++;
  }
  return n % 2 === 1;
}

/** points just inside (d < 0) or outside (d > 0) a convex outline, along vertex bisectors */
function offsetSamples(p: Vec2[], d: number): Vec2[] {
  const o = orient(p);
  return p.map((q, i) => {
    const a = p[(i - 1 + p.length) % p.length], b = p[(i + 1) % p.length];
    const e1 = sub(q, a), e2 = sub(b, q);
    const n1: Vec2 = [o * e1[1], -o * e1[0]], n2: Vec2 = [o * e2[1], -o * e2[0]];
    const l1 = Math.hypot(...n1) || 1, l2 = Math.hypot(...n2) || 1;
    const n: Vec2 = [n1[0] / l1 + n2[0] / l2, n1[1] / l1 + n2[1] / l2];
    const ln = Math.hypot(...n) || 1;
    return [q[0] + (d * n[0]) / ln, q[1] + (d * n[1]) / ln] as Vec2;
  });
}

const MESH_FIXTURES = ['vertical-ring-column', 'separated-groups', 'triangular', 'horizontal-visor', 'custom'] as const;

describe('manufacturing meshes match the camera layout', () => {
  it.each(MESH_FIXTURES.map((a) => [a, CAMERA_FIXTURES.find((f) => f.architecture === a)!.profile] as const))('%s: watertight single body; STL openings follow the layout outlines', async (_, phone) => {
    const wasm = await wasmP;
    const variants: Partial<Design['params']>[] = [{}, { cameraShape: 'pill' }, { cameraOpening: 'separate', cameraClearance: 0.3 }];
    for (const v of variants) {
      await new Promise((r) => setTimeout(r, 0)); // let vitest's worker RPC run between heavy WASM builds
      const base = input({ phoneId: phone.id });
      const design = { ...base.design, params: { ...base.design.params, ...v } };
      const inp = { ...base, design, phone };
      const layout = resolveCameraLayout(design, phone, inp.material, inp.printer);
      const tag = `${phone.id} ${JSON.stringify(v)}`;
      const r = generate(wasm, inp);
      const blockers = exportBlockers(r);
      if (!layout.valid) {
        // invalid ⇒ not exportable, and the export refuses
        expect(blockers.length, tag).toBeGreaterThan(0);
        continue;
      }
      expect(blockers, tag).toEqual([]);
      expect(r.checks.find((c) => c.id === 'watertight')?.status, tag).toBe('pass');
      expect(r.stats.bodies, tag).toBe(1);
      // the pipeline reports the same layout that was validated here
      expect(r.camera?.openings.map((o) => o.id).sort(), tag).toEqual(layout.openings.map((o) => o.id).sort());

      const { dims } = resolveConstruction(design, phone, inp.material);
      const sep = design.params.cameraOpening === 'separate';
      const pocketDepth = phone.camera.bump + (design.fit?.cameraProtector ?? 0) + 0.2;
      const plate = layoutExtras(layout).plate;
      // Openings in the separate-mode pocket are checked in the solid part of the raised plate (below the pocket floor)
      // when the pocket reaches through the back; everything else in the back skin just above the outer face.
      const lip = layoutExtras(layout).lipHeight ?? 0;
      const plateZ = -(pocketDepth + Math.min(0.1, (dims.B + lip - pocketDepth) / 2)), skinZ = -dims.B + 0.05;
      const usePlate = (o: CameraOpening) => sep && !!plate && pocketDepth > dims.B - 0.15 && o.componentIds.every((id) => plate.componentIds.includes(id));
      const mesh = exportMeshes(wasm, inp).combined;
      const slices = { plate: sliceSegments(mesh.positions, mesh.indices, plateZ), skin: sliceSegments(mesh.positions, mesh.indices, skinZ) };
      const front = (q: Vec2): Vec2 => [-q[0], q[1]]; // back frame → front frame
      // the back's rounded outer edge: no flat material to test against there
      const edgeZone = (q: Vec2) => Math.abs(q[0]) > phone.body.width / 2 - 4 || Math.abs(q[1]) > phone.body.height / 2 - 4;
      const misses: string[] = [];
      for (const o of layout.openings) {
        const inPlate = usePlate(o);
        const segs = inPlate ? slices.plate : slices.skin;
        for (const q of offsetSamples(o.outline, -0.12)) if (solidAt(segs, front(q))) misses.push(`${o.id}: material 0.12 mm INSIDE the outline at (${q.map((x) => x.toFixed(2))})`);
        const others = layout.openings.filter((x) => x !== o);
        for (const q of offsetSamples(o.outline, 0.15)) {
          if (others.some((x) => sd(q, x.outline) < 0.2)) continue; // next to another opening
          if (edgeZone(q)) continue;
          if (inPlate && plate?.surround && sd(q, plate.surround.outline) > -0.2) continue; // beyond the plate: air
          if (!inPlate && plate && sep && pocketDepth > dims.B - 0.15 && sd(q, plate.outline) < 0.3) continue; // over the through-pocket
          if (!solidAt(segs, front(q))) misses.push(`${o.id}${inPlate ? ' (plate)' : ''}: hole 0.15 mm OUTSIDE the outline at (${q.map((x) => x.toFixed(2))})`);
        }
      }
      expect(misses.slice(0, 8), tag).toEqual([]);
    }
  }, 240000);

  it('D1 (mesh): iPhone 16 Pro at clearance 3 keeps its side wall beside the camera, or refuses export', async () => {
    const wasm = await wasmP;
    const base = input({ phoneId: 'apple-iphone-16-pro' });
    const inp = { ...base, design: { ...base.design, params: { ...base.design.params, cameraClearance: 3 } } };
    const r = generate(wasm, inp);
    const { dims } = resolveConstruction(inp.design, inp.phone, inp.material);
    const m = exportMeshes(wasm, inp).combined;
    const segs = sliceSegments(m.positions, m.indices, 0.3); // just above the cavity floor, inside the side wall
    const y = inp.phone.camera.v;
    const wallSolid = [dims.Wc / 2 + 0.3, dims.Wc / 2 + dims.t / 2, dims.Wo / 2 - 0.3].every((x) => solidAt(segs, [x, y]));
    // measured: wall open at all three points (solid at clearance 0.8) while exportBlockers(r) is empty
    expect(wallSolid || exportBlockers(r).length > 0).toBe(true);
  }, 120000);
});
