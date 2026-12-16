/**
 * Component descriptions, validation and export meshes of a multipart case. Works on the manifolds buildCase produced.
 * Contact between mating faces is expected; only a shared VOLUME counts as interference.
 */
import type { M, Wasm } from '../geometry/manifold';
import { MOVE_MARGIN, checkWatertight, fileDefects, flipFlatTriangles, toMeshData } from '../geometry/mesh';
import { prism } from '../geometry/shapes';
import type { CaseBuild } from '../geometry/case';
import type { AssemblyComponent, AssemblyExport, AssemblyResult, ComponentCheck, Transform } from '@/types/assembly';
import type { EngineInput, MeshData } from '@/types/engine';
import { DENSITY } from '../cost';
import { builtinMaterials } from '@/data/materials';
import { checkPair, PAIR_LABEL } from './compatibility';
import { printerIssues } from '../export/printPlan';

/** Shared volume (mm³) below which two parts only touch. Mesh simplification (5 µm) and tessellation stay below it. */
export const CONTACT_TOLERANCE = 0.5;
const IDENTITY: Transform = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];

export const overlapVolume = (a: M, b: M) => a.intersect(b).volume();

function buildVolumeCheck(size: number[], input: EngineInput): ComponentCheck {
  const pr = input.printer;
  if (!pr) return { id: 'build-volume', label: 'Build volume', status: 'pass', detail: 'No printer selected; not checked.' };
  const [bx, by, bz] = pr.buildVolume;
  const ok = ((size[0] <= bx && size[1] <= by) || (size[1] <= bx && size[0] <= by)) && size[2] <= bz;
  return { id: 'build-volume', label: 'Build volume', status: ok ? 'pass' : 'fail', detail: ok ? `Fits the ${pr.model}.` : `Larger than the ${pr.model} build volume.` };
}

const worst = (c: ComponentCheck[]) => (c.some((k) => k.status === 'fail') ? 'fail' : c.some((k) => k.status === 'review') ? 'review' : 'pass');

type Base = Pick<AssemblyComponent, 'id' | 'type' | 'name' | 'openingIds' | 'hardwareIds' | 'color' | 'attachment' | 'tolerance' | 'width' | 'height' | 'materialId'>;

export function describeAssembly(build: CaseBuild, input: EngineInput): AssemblyResult {
  const plan = build.assembly!;
  const phone = build.parts.find((p) => p.role === 'phone')!.m;
  const opticalZone = prism(plan.holes, -60, 0);
  const describe = (m: M, base: Base, family: string, others: { name: string; m: M }[]): AssemblyComponent => {
    const bb = m.boundingBox();
    const size = [0, 1, 2].map((i) => bb.max[i] - bb.min[i]) as [number, number, number];
    const volume = m.volume();
    const wt = fileWatertight(m);
    const solids = m.decompose().length;
    const checks: ComponentCheck[] = [
      { id: 'solid', label: 'Printable solid', status: m.status() === 'NoError' && wt.ok && solids === 1 && volume > 1 ? 'pass' : 'fail',
        detail: !wt.ok ? `${wt.openEdges} open and ${wt.nonManifoldEdges} non-manifold edges.` : solids !== 1 ? `${solids} disconnected pieces.` : 'One closed, watertight solid.' },
      buildVolumeCheck(size, input),
    ];
    if (base.type !== 'main-body') {
      const clash = others.map((o) => ({ name: o.name, v: overlapVolume(m, o.m) })).filter((o) => o.v > CONTACT_TOLERANCE);
      checks.push({ id: 'interference', label: 'Interference', status: clash.length ? 'fail' : 'pass', detail: clash.length ? clash.map((o) => `Overlaps ${o.name} by ${o.v.toFixed(1)} mm³.`).join(' ') : 'Only touches the parts it joins.' });
      const optic = overlapVolume(m, opticalZone);
      checks.push({ id: 'optical', label: 'Camera and flash clearance', status: optic > 0.05 ? 'fail' : 'pass', detail: optic > 0.05 ? `Covers ${optic.toFixed(2)} mm³ of a camera opening.` : 'Every lens, flash and sensor opening is free.' });
      checks.push({ id: 'ledge', label: 'Material holding the part', status: base.attachment!.ledge >= 0.6 - 1e-6 ? 'pass' : 'fail', detail: `${base.attachment!.ledge.toFixed(2)} mm (minimum 0.60 mm).` });
      checks.push({ id: 'fit', label: 'Physical fit', status: 'review', detail: 'Clearance and retention come from design rules. No physical fit test has been done.' });
    }
    // the same material data the plan used (custom materials are only possible for the body)
    const own = base.materialId === input.material.id ? input.material : builtinMaterials.find((m) => m.id === base.materialId) ?? input.material;
    for (const [n, x] of printerIssues(own, input.printer).entries()) checks.push({ id: `printer-${n}`, label: 'Printer', status: x.level, detail: x.text });
    if (base.attachment) {
      const pair = checkPair(input.material, own, base.attachment.method);
      checks.push({ id: 'materials', label: `Materials: ${PAIR_LABEL[pair.level].toLowerCase()}`, status: pair.level === 'unsupported' ? 'fail' : pair.level === 'experimental' ? 'review' : 'pass',
        detail: pair.reasons.join(' ') || 'Clearance and hold follow the design rules for this pair. It has not been tested on a print.' });
    }
    const inside = base.attachment?.insertFrom === 'inside';
    return {
      ...base, quantity: 1, size, volume, massGrams: (volume / 1000) * (DENSITY[family] ?? 1.2), checks, status: worst(checks), exportable: worst(checks) !== 'fail',
      assembled: IDENTITY,
      // captured parts print flange-down (turned over), everything else back-down: no supports under either joint
      print: inside ? [1, 0, 0, 0, -1, 0, 0, 0, -1, 0, 0, bb.max[2]] : [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, -bb.min[2]],
      explode: base.type === 'main-body' ? 0 : inside ? 20 : base.type === 'camera-ring' ? -26 : -14,
    };
  };
  const others = (self: M) => [{ name: 'the phone', m: phone }, { name: 'the main body', m: build.combined }, ...plan.components.filter((c) => c.m !== self).map((c) => ({ name: c.name, m: c.m }))];
  const components: AssemblyComponent[] = [
    // body against phone is the phone-fit check of the ordinary validation, not an assembly check
    describe(build.combined, { id: 'main-body', type: 'main-body', name: 'Main case body', openingIds: [], hardwareIds: [], color: input.design.appearance.primary, attachment: null, tolerance: null, materialId: input.material.id }, input.material.family, []),
    ...plan.components.map((c) => describe(c.m, { id: c.id, type: c.type, name: c.name, openingIds: c.openingIds, hardwareIds: c.hardwareIds, color: c.color, attachment: c.attachment, tolerance: c.tolerance, width: c.width, height: c.height, materialId: c.material.id }, c.material.family, others(c.m))),
  ];
  // a flash on the camera island is protected by the main contour; say so, because people look for a part of its own
  const inMain = build.camera.components.some((h) => h.kind === 'flash' && plan.components.some((c) => c.type === 'main-contour' && c.hardwareIds.includes(h.id)));
  const notes = inMain ? [...plan.notes, 'The flash sits inside the main camera contour, which goes around both. There is no separate flash contour on this phone.'] : plan.notes;
  return { components, unavailable: plan.unavailable, notes, valid: components.every((c) => c.exportable) };
}

/**
 * Is the solid closed as a file? Where two walls touch along one edge the raw mesh of the kernel is not, although the export
 * cleans it (manufacturingMesh): then the cleaned mesh, the one that would be written, is judged.
 */
export function fileWatertight(m: M) {
  const raw = checkWatertight(toMeshData(m, false));
  return raw.ok ? raw : checkWatertight(manufacturingMesh(m));
}

/** Clean-up tolerances (mm) for manufacturing meshes, tried in order. 5 µm is what the one-piece case uses. */
const CLEAN_STEPS = [0.005, 0.01, 0.02];

const clean = (mesh: MeshData, margin = 1) => { const d = fileDefects(mesh, margin); return !d.openEdges && !d.degenerate; };

/**
 * Manufacturing mesh of a solid. Where offsets and pockets meet, the kernel leaves slivers thinner than a file can
 * express; strict readers then see collapsed triangles or an open edge. They are merged away, remaining flat triangles are
 * turned over, and the result is checked
 * the way a file reader sees it. If no step is clean the last one is returned and the export refuses it when not closed.
 */
export function manufacturingMesh(m: M): MeshData {
  let mesh: MeshData | null = null, fallback: MeshData | null = null;
  for (const tol of CLEAN_STEPS) {
    mesh = toMeshData(m.asOriginal().simplify(tol), false);
    if (clean(mesh, MOVE_MARGIN)) return mesh;
    if (!fallback && clean(mesh)) fallback = mesh;
    mesh = flipFlatTriangles(mesh);
    if (clean(mesh, MOVE_MARGIN)) return mesh;
    if (!fallback && clean(mesh)) fallback = mesh;
  }
  return fallback ?? mesh!;
}

export function assemblyExport(wasm: Wasm, build: CaseBuild, input: EngineInput): AssemblyExport {
  const r = describeAssembly(build, input);
  return {
    ...r,
    components: r.components.map((c) => {
      const body = c.id === 'main-body';
      const mesh = manufacturingMesh(body ? build.combined : build.assembly!.components.find((k) => k.id === c.id)!.m);
      if (!body) return { ...c, mesh, volumes: [{ color: c.color, mesh }] };
      const byColor = new Map<string, M[]>();
      for (const p of build.parts) if (p.printable && !p.componentId && !p.m.isEmpty()) byColor.set(p.color.toLowerCase(), [...(byColor.get(p.color.toLowerCase()) ?? []), p.m]);
      const volumes = [...byColor].map(([color, ms]) => ({ color, mesh: manufacturingMesh(ms.length === 1 ? ms[0] : wasm.Manifold.union(ms)) }));
      return { ...c, mesh, volumes };
    }),
  };
}
