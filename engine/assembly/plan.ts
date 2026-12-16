/**
 * Multipart construction plan: which camera contours become separate printable components, the solid of each one, and the
 * pockets cut into the main body to receive it. Both mating parts come from the SAME 2D regions here. Must run inside
 * `scoped()`; called by engine/geometry/case.ts, which cuts `bodyCuts` and adds the component solids as parts.
 *
 * A contour is a ring around its opening(s): region = outline offset by the contour width, minus EVERY camera opening, so a
 * component can never cover a lens, flash, sensor or microphone. Neighbouring contours never move phone hardware; the main
 * contour takes the material first and the others get what remains (docs/MULTIPART.md).
 *
 * Why the default joint is inserted from the INSIDE: an outside pocket would leave a ledge printed over air on the bed face
 * of the body. A through hole plus a recess on the inner face needs no support on either part, and the installed phone
 * keeps the flange in place in every material.
 */
import type { CS, M, Wasm } from '../geometry/manifold';
import { prism, rrectCorners, type Quality, type Vec2 } from '../geometry/shapes';
import type { Dimensions } from '../geometry/construction';
import { layoutExtras, isFurtherIsland } from '../camera/layout';
import { bounds, convexHull, offsetConvex, separation, signedDistConvex } from '../camera/geom2d';
import type { CameraLayoutResult, CameraOpening } from '@/types/camera';
import type { ComponentOverride, Design } from '@/types/design';
import type { MaterialProfile, PhoneProfile, PrinterProfile } from '@/types/profiles';
import type { Attachment, AttachmentMethod, ComponentTolerance, ComponentType } from '@/types/assembly';
import { builtinMaterials } from '@/data/materials';
import { AXIAL, SNAP_BEAD, resolveTolerance } from './tolerance';

export interface PlanInput {
  wasm: Wasm; q: Quality; design: Design; phone: PhoneProfile; d: Dimensions; material: MaterialProfile; printer: PrinterProfile | null;
  layout: CameraLayoutResult;
  /** every camera opening exactly as the builder cuts it (front frame) */
  holes: CS;
  /** back-frame polygon → front-frame cross-section */
  csOf: (o: Vec2[]) => CS;
  /** flat part of the outside / inside of the back */
  lipClip: CS; floor: CS;
  /** what a contour may occupy: the outer case outline, widened locally by up to CONTOUR_GROW (engine/camera/layout.ts) */
  contourClip: CS;
  /** inside of the side wall and of the retaining lip above it: a part pushed in from the inside must pass through both */
  cavity: CS;
  /** limit of the shoulder that carries contours next to the edge of the case */
  shoulderClip: CS;
  /** height of the cavity's floor rounding: a part pushed in from the inside passes it */
  cavityFillet: number;
  /** separate-lens mode: the camera island's inner pocket */
  islandPocket: CS | null; pocketDepth: number;
}

export interface PlannedComponent {
  id: string; type: ComponentType; name: string; openingIds: string[]; hardwareIds: string[];
  color: string; material: MaterialProfile; attachment: Attachment; tolerance: ComponentTolerance;
  width: number; height: number;
  m: M;
}

export interface AssemblyPlan {
  components: PlannedComponent[];
  unavailable: { id: string; name: string; reason: string }[];
  notes: string[];
  bodyCuts: M[];
  /** openings + component holes through the back / everything the components occupy, incl. inner recesses */
  throughHole: CS; footprint: CS;
  /** all camera openings (nothing printed may enter this region) */
  holes: CS;
  /** layout opening ids (and 'plate') whose integrated lip is replaced by a component */
  replaced: Set<string>;
  lipHeight?: number;
  /** where the body must stand on a full-thickness shoulder (contours next to the edge of the case); empty when not needed */
  shoulder: CS;
}

const GAP = 0.2; // between the footprints of two neighbouring components
const OFF_GRID = 0.0173; // keeps pocket walls off the shell's tessellated edges (same value as the camera openings)
const MIN_LEDGE = 0.6; // case material that must remain under a recess
const FLANGE = 0.8; // radial reach of the captured flange
const SECONDARY_WIDTH = 1.2;
const MIN_LIP = 0.8; // outer lip thickness of joints inserted from outside
const CLUSTER = 3.0;
/** case material kept around the pocket of a part next to the edge of the case (two extrusion lines plus margin) */
const SHOULDER_SKIN = 0.9; // openings closer than this share one contour (no room for two walls, two gaps and a web)

interface Group { id: string; type: ComponentType; name: string; openings: CameraOpening[]; outline: CS; width: number; heights: { cs: CS; h: number }[]; ov: ComponentOverride; main: boolean }
type Built = { ok: true; c: PlannedComponent; through: CS; recess: CS | null; cuts: M[]; footprint: CS } | { ok: false; reason: string };

export function planAssembly(x: PlanInput): AssemblyPlan {
  // a body area that would be cut loose between two components is resolved by giving up the last one planned
  const excluded = new Map<string, string>();
  for (;;) {
    const { plan, loose } = attempt(x, excluded);
    if (!loose || !plan.components.length) return plan;
    excluded.set(plan.components[plan.components.length - 1].id, 'It would cut a loose piece out of the case back.');
  }
}

function attempt(x: PlanInput, excluded: Map<string, string>): { plan: AssemblyPlan; loose: boolean } {
  const { wasm, q, design, d, layout, csOf, lipClip, floor } = x;
  const p = design.params;
  const lx = layoutExtras(layout);
  const B = d.B;
  const separate = !!lx.separate;
  const line = (x.printer?.nozzle ?? 0.4) * 1.125;
  const minW = 2 * line * 0.96;
  const round = (cs: CS, v: number) => cs.offset(v, 'Round', 2, q.circle);
  const poly = (pts: Vec2[]): CS => wasm.CrossSection.ofPolygons([pts] as unknown as Vec2[][], 'NonZero');
  const none = (() => { const s = wasm.CrossSection.square(1); return s.subtract(s); })();
  const union = (l: CS[]) => (l.length ? wasm.CrossSection.union(l) : none);
  // Boundaries are never redrawn: near-coincident walls (microns apart) become non-manifold slivers in the meshes. The
  // cleanups below therefore only cut away (or fill) the offending spots and leave every other wall exactly where it was.
  /** real outline of the case, front frame */
  const outerOutline = rrectCorners(wasm, -d.xL, d.xR, -d.yB, d.yT, d.outerCorners, q);
  /** removes everything narrower than two extrusion lines */
  const printable = (cs: CS, w = minW) => {
    if (cs.isEmpty()) return cs;
    const thin = pieces(cs.subtract(round(round(cs, -w / 2), w / 2 + 0.04))).filter((t) => t.area() > 0.01);
    return thin.length ? cs.subtract(round(union(thin), 0.05)) : cs;
  };
  /** fills webs thinner than 0.8 mm that would stand between two pockets */
  const closeGaps = (cs: CS) => {
    const gaps = pieces(round(round(cs, 0.42), -0.46).subtract(cs)).filter((t) => t.area() > 0.01);
    return gaps.length ? cs.add(round(union(gaps), 0.05)) : cs;
  };
  /** contours stop 0.02 mm short of the openings, so a rounding error can never put material into an optical path */
  const holes = round(x.holes, 0.02).simplify(0.01);
  const pieces = (cs: CS) => (cs.isEmpty() ? [] : cs.decompose().sort((a, b) => b.area() - a.area()));
  const raw = (o: CameraOpening) => lx.raw?.[o.id] ?? o.outline;
  // Contours keep their full width next to the edge of the case (the body grows a shoulder there, see engine/geometry/case.ts).
  // They used to be clipped to the flat part of the back, which left the ring open on the side next to the edge.
  const outlineOf = (o: Vec2[], w: number) => csOf(offsetConvex(o, w)).intersect(x.contourClip);
  /** the opening as it is cut (a trimmed single opening is smaller than its untrimmed shape) */
  const cutOutline = (o: CameraOpening) => (separate ? raw(o) : o.outline);
  const overrides = design.assembly?.components ?? {};
  const bodyFlexible = x.material.flexibility === 'flexible';
  const label = (o: CameraOpening) => lx.labels?.[o.id] ?? o.id;

  const plan: AssemblyPlan = { components: [], unavailable: [], notes: [], bodyCuts: [], throughHole: x.holes, footprint: x.holes, holes: x.holes, replaced: new Set(), shoulder: none };
  const deny = (g: { id: string; name: string }, reason: string) => { plan.unavailable.push({ id: g.id, name: g.name, reason }); };

  // ---------------------------------------------------------------- which contours exist on THIS phone
  const isMain = (o: CameraOpening) => !separate && ((o.kind === 'module' && !isFurtherIsland(o.id)) || (o.kind === 'combined' && !!o.surround));
  const mainOpenings = separate ? (lx.plate ? [lx.plate] : []) : layout.openings.filter(isMain);
  const plateMembers = separate && lx.plate ? layout.openings.filter((o) => !isFurtherIsland(o.id) && signedDistConvex(o.center, lx.plate!.outline) < 0) : [];
  const outside = layout.openings.filter((o) => !isMain(o) && !plateMembers.includes(o));
  const groups: Group[] = [];

  if (mainOpenings.length) {
    const ov = overrides['main-contour'] ?? {};
    // never narrower than two printed lines: a thinner separate ring would lose sections of it to the printability clean-up
    const width = Math.max(ov.width ?? mainOpenings[0].surround?.width ?? p.cameraRingWidth, 2 * line);
    const h = ov.height ?? (separate ? lx.lipHeight ?? 0 : mainOpenings[0].surround?.height ?? 0);
    const outline = union(mainOpenings.map((o) => outlineOf(cutOutline(o), width))).simplify(0.01);
    groups.push({ id: 'main-contour', type: 'main-contour', name: separate ? 'Camera plate' : 'Main camera contour', openings: separate ? [lx.plate!, ...plateMembers] : mainOpenings, outline, width, heights: [{ cs: outline, h }], ov, main: true });
  }

  // openings outside the main contour, clustered when they are too close together for separate walls
  const clusters: CameraOpening[][] = [];
  for (const o of outside) {
    if (o.kind === 'microphone') continue;
    const hit = clusters.filter((c) => c.some((k) => separation(k.outline, o.outline).gap < CLUSTER));
    for (const h of hit) clusters.splice(clusters.indexOf(h), 1);
    clusters.push([o, ...hit.flat()]);
  }
  for (const c of clusters) {
    c.sort((a, b) => layout.openings.indexOf(a) - layout.openings.indexOf(b));
    const lenses = c.filter((o) => o.kind === 'lens' || o.kind === 'combined' || o.kind === 'module');
    const island = c.find((o) => o.kind === 'module');
    const flash = c.some((o) => o.kind === 'flash');
    const id = `contour-${c[0].id.replace(/^cam:/, '')}`;
    const ov = overrides[id] ?? {};
    const type: ComponentType = lenses.length ? 'secondary-contour' : flash ? 'flash-contour' : 'sensor-contour';
    const name = island ? `Camera contour ${island.id.replace('cam:module-', '')}` : type === 'flash-contour' ? 'Flash contour' : type === 'sensor-contour' ? 'Sensor contour' : flash ? 'Secondary camera and flash contour' : 'Secondary camera contour';
    if (type === 'sensor-contour' && !ov.enabled) { deny({ id, name }, 'Optional: a sensor window does not need a contour. Switch it on if you want one.'); continue; }
    if (c.length > 1) plan.notes.push(`${c.map(label).join(', ')} are less than ${CLUSTER} mm apart, so they share one contour with separate openings.`);
    const width = ov.width ?? (island ? Math.max(p.cameraRingWidth, 2 * line) : SECONDARY_WIDTH);
    const prot = Math.max(0, ...lenses.flatMap((o) => o.componentIds).map((k) => layout.components.find((m) => m.id === k)?.protrusion ?? 0)) + (design.fit?.cameraProtector ?? 0);
    const h = ov.height ?? (lenses.length ? Math.max(0, prot - B + p.cameraProtection) : 0);
    const outline = outlineOf(convexHull(c.flatMap(raw)), width).simplify(0.01);
    // only lens contours stand above the back; around a flash or sensor the contour stays flush
    groups.push({ id, type, name, openings: c, width, ov, main: false, outline, heights: lenses.length ? lenses.map((o) => ({ cs: outlineOf(raw(o), width), h })) : [{ cs: outline, h }] });
  }

  // ---------------------------------------------------------------- contour regions (2D, mutually disjoint)
  // Raised material is bevelled at 45° away from the edge of a flash opening, so light leaving the whole opening passes it. It
  // used to be left out beside the flash, which opened the contour there.
  const flashCones = layout.openings.filter((o) => o.kind === 'flash').map((o) => {
    const far = 12, r = Math.max(o.diameter ?? 0, o.width, o.height) / 2 / Math.cos(Math.PI / q.circle) + 0.03;
    return wasm.Manifold.cylinder(far, r + far * Math.tan((45.5 * Math.PI) / 180), r, q.circle).translate([-o.center[0], o.center[1], -B - far]);
  });
  const bevel = (m: M) => (flashCones.length ? m.subtract(wasm.Manifold.union(flashCones)) : m);
  const regions: { g: Group; suffix: string; region: CS }[] = [];
  let taken: CS = none;
  for (const g of groups) {
    if (g.ov.enabled === false) { deny(g, 'Kept in the main body.'); continue; }
    if (excluded.has(g.id)) { deny(g, excluded.get(g.id)!); continue; }
    // the camera island itself stands in its pocket (separate-lens mode): other contours stay clear of it
    const ideal = g.main || !x.islandPocket ? g.outline.subtract(holes) : g.outline.subtract(holes).subtract(round(x.islandPocket, 0.1));
    let region = printable(taken.isEmpty() ? ideal : ideal.subtract(round(taken, GAP)));
    if (g.main) {
      // leave room for a neighbouring contour when the main one stays in one piece anyway
      const mine = new Set(g.openings.map((o) => o.id));
      const others = layout.openings.filter((o) => !mine.has(o.id) && o.kind !== 'microphone' && o.kind !== 'sensor').map((o) => csOf(o.outline));
      if (others.length) {
        const yielded = printable(region.subtract(round(union(others), 0.9 + GAP)));
        const a = pieces(region), b = pieces(yielded);
        if (b.length === a.length && b.length && b[0].numContour() >= a[0].numContour()) region = yielded;
      }
    }
    const total = ideal.area();
    const keep = pieces(region).filter((r, i) => (g.main ? r.area() >= Math.max(8, 0.15 * total) : i === 0 && r.area() >= 0.5 * total));
    if (!keep.length) { deny(g, `There is not enough flat case material around this opening for a contour at least ${minW.toFixed(1)} mm wide.`); continue; }
    keep.forEach((r, i) => {
      const suffix = i ? `-${i + 1}` : '';
      const gone = suffix ? excluded.get(g.id + suffix) : undefined;
      if (gone) { deny({ id: g.id + suffix, name: `${g.name} ${i + 1}` }, gone); return; }
      regions.push({ g, suffix, region: r });
      taken = taken.add(r);
    });
  }

  // ---------------------------------------------------------------- solids and pockets
  let through: CS = x.holes, recesses: CS = none, footprints: CS = none, shoulder: CS = none;
  // What later parts keep clear of: each footprint grown to the LARGEST clearance its part can be given (0.5 mm
  // override), so changing one part's clearance never trims a neighbour (parts stay independent within the range).
  let reserved: CS = none;
  const cuts: M[] = [];
  const base = design.appearance.accentTargets.camera ? design.appearance.accent : design.appearance.primary;

  for (const { g, suffix, region } of regions) {
    const id = g.id + suffix;
    const own = overrides[id] ?? g.ov;
    const material = builtinMaterials.find((m) => m.id === own.materialId) ?? x.material;
    const name = g.name + (suffix ? ` ${suffix.slice(1)}` : '');
    const bb = region.bounds();
    const size = Math.max(bb.max[0] - bb.min[0], bb.max[1] - bb.min[1]);
    const closed = region.numContour() >= 2;
    const othersCS = union(regions.filter((r) => r.region !== region).map((r) => r.region));
    const blocked = [othersCS, reserved].filter((c) => !c.isEmpty()).reduce((s, c) => s.add(round(c, GAP + 0.1)), g.main || !x.islandPocket ? holes : holes.add(round(x.islandPocket, 0.1)));
    const tall = g.heights.filter((h) => h.h > 0.05).map((h) => h.cs);
    const height = Math.max(0, ...g.heights.map((h) => h.h));
    const raised = !tall.length ? none : g.main ? region : printable(union(tall).intersect(region));

    /** true when the shorter collar still stops the part from sliding in x and y, and is at least 30 % of the whole one */
    const locates = (part: CS, whole: CS) => {
      const free = round(part, 0.02);
      return part.area() >= 0.3 * whole.area() && ([[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]] as [number, number][]).every((v) => part.translate(v).subtract(free).subtract(holes).area() > 0.35);
    };
    const build = (method: AttachmentMethod): Built => {
      const tol = resolveTolerance(design, x.material, material, size, method, own);
      const rc = tol.radial;
      const solids: M[] = [];
      const outCuts: M[] = [];
      let attachment: Attachment, hole: CS, recess: CS | null = null, footprint: CS;
      if (method === 'captured') {
        // pushed in from the inside: the whole part has to pass through the inside of the side wall
        if (!round(region, rc).subtract(x.cavity).isEmpty()) return { ok: false, reason: 'The contour reaches under the side wall or the lip next to the edge of the phone, so it cannot be pushed in from the inside.' };
        const fd = Math.min(0.8, B - MIN_LEDGE);
        if (fd < 0.5) return { ok: false, reason: `The ${B.toFixed(2)} mm back is too thin for an inner flange (needs 1.1 mm).` };
        let flange = pieces(printable(round(region, FLANGE).intersect(floor).subtract(blocked).add(region)))[0] ?? region;
        const ideal = round(region, FLANGE).subtract(holes).area() - region.area();
        const got = flange.subtract(region).area() / Math.max(0.01, ideal);
        if (got < 0.4) return { ok: false, reason: `Only ${(got * 100).toFixed(0)}% of the contour has room for an inner flange.` };
        let keys = 0;
        if (!closed) {
          const keepOff = [othersCS, reserved].filter((c) => !c.isEmpty()).reduce((s, c) => s.add(round(c, 0.9)), round(holes, 0.9));
          const spots = keyShapes(region, (pts) => {
            const grown = round(poly(pts), rc + 0.05);
            return grown.subtract(region).subtract(floor).isEmpty() && grown.intersect(keepOff).area() < 0.01;
          });
          keys = spots.length;
          if (keys < 2) return { ok: false, reason: 'The open contour has no room for the two keys that stop it from sliding.' };
          for (const s of spots) flange = flange.add(poly(s));
        }
        solids.push(prism(region, -B, -AXIAL), prism(flange, -fd, -AXIAL));
        if (!raised.isEmpty()) solids.push(prism(raised, -B - height, -B + 0.2));
        hole = round(region, rc + OFF_GRID);
        recess = round(flange, rc + OFF_GRID);
        outCuts.push(prism(recess, -fd, 0.5));
        // where the contour lies under the floor rounding, a channel through the rounding lets it pass on the way in
        if (!hole.subtract(floor).isEmpty()) outCuts.push(prism(hole, 0.3, x.cavityFillet + 0.3));
        footprint = recess;
        attachment = { method, host: 'Main case body', insertFrom: 'inside', pocketDepth: fd, ledge: B - fd, retention: FLANGE, keys, closed, removable: true, needsAdhesive: false,
          instructions: `Push it in from the inside of the case until the flange sits flush in its recess${keys ? ' and the keys drop into their slots' : ''}. The phone then holds it in place. A dot of adhesive on the flange keeps it in when the phone is out.` };
      } else {
        if (method === 'snap' && !bodyFlexible) return { ok: false, reason: `A snap bead needs a flexible case body; ${x.material.name} could crack.` };
        if (g.type === 'flash-contour' || g.type === 'sensor-contour') return { ok: false, reason: 'A contour inserted from outside would stand up next to the flash or sensor.' };
        const collarW = Math.max(0.9, g.width - 0.8);
        const ring = round(union(g.openings.map((o) => csOf(o.outline))), collarW).intersect(region);
        const whole = pieces(printable(ring, 0.8))[0];
        let collar = whole;
        if (method === 'bonded' && whole) {
          // A glued part only has to be located, so the collar is left out where its pocket would push the case further out
          // than the ring itself does. What stays must be enough to fix the part in every direction.
          const solidAround = round(outerOutline.add(round(region.hull(), OFF_GRID).intersect(x.shoulderClip)), -(rc + OFF_GRID + SHOULDER_SKIN));
          const inside = pieces(printable(ring.intersect(solidAround), 0.8))[0];
          if (inside && locates(inside, whole)) collar = inside;
        }
        if (!collar || collar.area() < 5) return { ok: false, reason: 'There is no room for a locating collar.' };
        if (region.subtract(round(collar, rc)).area() < 0.25 * region.area()) return { ok: false, reason: 'The contour is too narrow for an outer lip to rest on the case; make it at least 1.7 mm wide.' };
        const h = Math.max(MIN_LIP, height);
        solids.push(prism(region, -B - h, -B), prism(collar, -B - h / 2, -AXIAL));
        hole = round(collar, rc + OFF_GRID);
        footprint = region.add(hole);
        if (method === 'snap') {
          if (B - 0.6 < MIN_LEDGE) return { ok: false, reason: `The ${B.toFixed(2)} mm back is too thin for a snap bead.` };
          // the bead sits inside the back plate (below the cavity floor), so next to the edge of the case its groove runs under the
          // side wall or the shoulder; only neighbouring parts and openings limit it
          const bead = round(collar, SNAP_BEAD).intersect(x.shoulderClip.offset(-SHOULDER_SKIN, 'Round', 2, q.circle)).subtract(blocked).add(collar);
          const share = bead.subtract(collar).area() / Math.max(0.01, round(collar, SNAP_BEAD).subtract(collar).area());
          if (share < 0.4) return { ok: false, reason: `Only ${(share * 100).toFixed(0)}% of the snap bead has floor to hold on to next to the edge of the case.` };
          solids.push(prism(bead, -0.6, -AXIAL));
          recess = round(bead, rc + OFF_GRID);
          outCuts.push(prism(recess, -0.6, 0.5));
          footprint = footprint.add(recess);
        }
        attachment = { method, host: 'Main case body', insertFrom: 'outside', pocketDepth: B, ledge: method === 'snap' ? B - 0.6 : B, retention: method === 'snap' ? SNAP_BEAD : 0, keys: 0, closed, removable: method === 'snap', needsAdhesive: method === 'bonded',
          instructions: method === 'snap' ? 'Press it in from the outside until the bead passes through the soft case back. To remove it, push the collar out from inside.' : 'Put a thin line of adhesive under the outer lip, press it in from the outside and hold until set. Keep adhesive away from the lens openings.' };
      }
      let m = bevel(wasm.Manifold.union(solids));
      if (x.islandPocket && g.main) {
        // the island pocket can cut slivers off the flange; they are dropped (the body recess then just leaves a gap there)
        m = m.subtract(prism(x.islandPocket, -x.pocketDepth, 0.5));
        const parts = m.decompose().map((k) => ({ k, v: k.volume() })).sort((a, b) => b.v - a.v);
        if (parts.length > 1) {
          if (parts.slice(1).reduce((s, q) => s + q.v, 0) > 0.05 * parts[0].v) return { ok: false, reason: 'The camera island pocket splits this contour into separate pieces.' };
          m = parts[0].k;
        }
      }
      return { ok: true, through: hole, recess, cuts: outCuts, footprint, c: { id, type: g.type, name, openingIds: g.openings.map((o) => o.id), hardwareIds: [...new Set(g.openings.flatMap((o) => o.componentIds))], color: own.color ?? base, material, attachment, tolerance: tol, width: g.width, height: method === 'captured' ? (raised.isEmpty() ? 0 : height) : Math.max(MIN_LIP, height), m } };
    };

    const wanted = own.method ?? 'auto';
    const order: AttachmentMethod[] = wanted !== 'auto' ? [wanted] : bodyFlexible ? ['captured', 'snap', 'bonded'] : ['captured', 'bonded'];
    const tried: string[] = [];
    let built: Built | null = null;
    for (const m of order) { const b = build(m); if (b.ok) { built = b; break; } tried.push(b.reason); }
    if (!built || !built.ok) { deny({ id, name }, tried.join(' ')); continue; }
    through = through.add(built.through);
    // full-thickness case under the whole contour, and SHOULDER_SKIN of it around the pocket
    shoulder = shoulder.add(union([round(built.recess ? built.through.add(built.recess) : built.through, SHOULDER_SKIN), round(region, OFF_GRID)]).hull().intersect(x.shoulderClip));
    if (built.recess) recesses = recesses.add(built.recess);
    footprints = footprints.add(built.footprint);
    const rcMax = resolveTolerance(design, x.material, built.c.material, size, built.c.attachment.method, { ...own, clearance: Math.max(own.clearance ?? 0, 0.5) }).radial;
    const spare = rcMax - built.c.tolerance.radial;
    reserved = reserved.add(spare > 1e-4 ? round(built.footprint, spare) : built.footprint);
    cuts.push(...built.cuts);
    plan.components.push(built.c);
    if (g.main) {
      if (separate) plan.replaced.add('plate');
      else for (const o of mainOpenings) plan.replaced.add(o.id);
      plan.lipHeight = Math.max(plan.lipHeight ?? 0, built.c.height);
    }
  }

  // ---------------------------------------------------------------- individual lens rings on the plate (separate-lens mode)
  if (separate) {
    const host = plan.components.find((c) => c.id === 'main-contour');
    const zOut = -B - (host?.height ?? lx.plate?.surround?.height ?? 0), // an island stands in the pocket, so the collar stops above it; without one it fills its hole down to the phone's back
      zIn = x.phone.camera.layout === 'rings' ? -AXIAL : -x.pocketDepth;
    const collarW = 0.9;
    for (const o of plateMembers.filter((k) => k.kind === 'lens')) {
      const id = `ring-${o.id.replace(/^cam:/, '')}`, name = `${label(o)} ring`, ov = overrides[id] ?? {};
      if (ov.enabled === false) { deny({ id, name }, 'Kept in the camera plate.'); continue; }
      if (excluded.has(id)) { deny({ id, name }, excluded.get(id)!); continue; }
      if (o.surround) { deny({ id, name }, 'This lens already has its own raised ring built into the case.'); continue; }
      const lip = Math.max(1.4, ov.width ?? 1.4);
      const gap = Math.min(...layout.openings.filter((k) => k !== o).map((k) => separation(k.outline, o.outline).gap), Infinity);
      const material = builtinMaterials.find((m) => m.id === ov.materialId) ?? x.material;
      const tol = resolveTolerance(design, host?.material ?? x.material, material, bounds(o.outline).w, 'bonded', ov);
      const need = Math.max(2 * (collarW + tol.radial) + layout.minWall, 2 * lip + GAP);
      if (gap < need) { deny({ id, name }, `Only ${gap.toFixed(1)} mm between this opening and the next; two separate rings need ${need.toFixed(1)} mm.`); continue; }
      if (zIn - zOut < 0.6) { deny({ id, name }, 'The plate under the ring is too thin to hold it.'); continue; }
      const hole = csOf(o.outline);
      const plateCS = lx.plate?.surround ? csOf(lx.plate.surround.outline) : none;
      if (!round(hole, lip).subtract(plateCS).isEmpty()) { deny({ id, name }, 'The ring would run off the edge of the camera plate.'); continue; }
      const collar = round(hole, collarW).subtract(holes), ring = round(hole, lip).subtract(holes);
      const h = Math.max(MIN_LIP, ov.height ?? 0);
      const m = wasm.Manifold.union([prism(ring, zOut - h, zOut), prism(collar, zOut - h / 2, zIn)]);
      // only as deep as the collar: below it a wider cut would leave a notch in the wall of the camera pocket
      const cut = prism(round(collar, tol.radial), zOut - 1, zIn > -d.B ? 0.5 : zIn + 0.05);
      if (host) host.m = host.m.subtract(cut);
      else cuts.push(cut);
      plan.components.push({ id, type: 'camera-ring', name, openingIds: [o.id], hardwareIds: o.componentIds, color: ov.color ?? base, material, tolerance: tol, width: lip, height: h, m,
        attachment: { method: 'bonded', host: host?.name ?? 'Main case body', insertFrom: 'outside', pocketDepth: zIn - zOut, ledge: zIn - zOut, retention: 0, keys: 0, closed: true, removable: false, needsAdhesive: true,
          instructions: `Put a thin line of adhesive under the lip and press the ring into the ${host ? 'camera plate' : 'case'} from outside. Keep adhesive away from the lens.` } });
    }
  } else if (mainOpenings.some((o) => o.componentIds.filter((k) => k.startsWith('lens')).length > 1)) {
    plan.unavailable.push({ id: 'ring-lens', name: 'Individual lens rings', reason: 'This design has one opening around all lenses, so there is no case material between them to hold rings. Choose separate lens openings in the Camera panel.' });
  }

  plan.shoulder = shoulder;
  if (!plan.components.length) return { plan, loose: false };
  // close hair-thin webs the pockets would leave, then cut
  through = closeGaps(through);
  plan.throughHole = through;
  plan.footprint = closeGaps(through.add(recesses)).add(footprints);
  plan.bodyCuts = [prism(plan.throughHole, -B - 20, 0.5), ...cuts];
  const rim = lipClip.subtract(round(lipClip, -0.4));
  const loose = pieces(lipClip.subtract(through)).some((r) => r.area() > 0.05 && r.intersect(rim).area() < 0.01);
  return { plan, loose };
}

/** Up to two dovetail keys on the free sides of an open contour, as far apart as possible. */
function keyShapes(region: CS, fits: (poly: Vec2[]) => boolean): Vec2[][] {
  const found: { at: Vec2; poly: Vec2[] }[] = [];
  for (const contour of region.toPolygons() as unknown as Vec2[][]) {
    let next = 1;
    let walked = 0;
    for (let i = 0; i < contour.length; i++) {
      const a = contour[i], b = contour[(i + 1) % contour.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1e-6) continue;
      const t: Vec2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const n: Vec2 = [t[1], -t[0]]; // outward of the region
      for (; next < walked + len; next += 2.5) {
        const s = next - walked;
        const at: Vec2 = [a[0] + t[0] * s, a[1] + t[1] * s];
        const pt = (along: number, out: number): Vec2 => [at[0] + t[0] * along + n[0] * out, at[1] + t[1] * along + n[1] * out];
        const poly = [pt(-1.1, -0.4), pt(-1.1, 1.4), pt(-1.9, 2.8), pt(1.9, 2.8), pt(1.1, 1.4), pt(1.1, -0.4)].reverse();
        if (fits(poly)) found.push({ at, poly });
      }
      walked += len;
    }
  }
  let best: [number, number] | null = null, dist = 8;
  for (let i = 0; i < found.length; i++) {
    for (let j = i + 1; j < found.length; j++) {
      const dd = Math.hypot(found[i].at[0] - found[j].at[0], found[i].at[1] - found[j].at[1]);
      if (dd > dist) { dist = dd; best = [i, j]; }
    }
  }
  return best ? [found[best[0]].poly, found[best[1]].poly] : found.slice(0, 1).map((f) => f.poly);
}
