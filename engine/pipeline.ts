/**
 * Geometry pipeline: design + profiles → parts, construction, validation.
 * Runs in a Web Worker in the app and directly in Node for tests.
 */
import { loadManifold, scoped, type M, type Wasm } from './geometry/manifold';
import { QUALITY } from './geometry/shapes';
import { resolveConstruction } from './geometry/construction';
import { buildCase } from './geometry/case';
import { MOVE_MARGIN, fileDefects, overhangArea, toMeshData } from './geometry/mesh';
import { analyzeMechanics } from './validation/mechanics';
import { openingCheck } from './validation/openings';
import { validate } from './validation/validate';
import type { EngineInput, EngineResult, ExportMeshes, MeshData, Part } from '@/types/engine';
import { DENSITY } from './cost';
import { resolveCameraLayout } from './camera/layout';
import { manufacturingMesh, fileWatertight, assemblyExport, describeAssembly } from './assembly/assemble';
import { featureBoxes } from './geometry/features';


const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export async function getWasm(wasmUrl?: string): Promise<Wasm> {
  return loadManifold(wasmUrl);
}

export function generate(wasm: Wasm, input: EngineInput): EngineResult {
  const t0 = now();
  const { design, phone, material, printer } = input;
  const q = QUALITY[input.quality];
  const { resolved, dims } = resolveConstruction(design, phone, material);

  return scoped(() => {
    // one authoritative camera layout: cut by the builder, validated, returned to the UI and the 2D drawing
    const camera = resolveCameraLayout(design, phone, material, printer);
    const build = buildCase(wasm, q, design, phone, dims, resolved, input.fonts, input.quality, camera, { material, printer });
    // in multipart construction the mesh statistics and checks below describe the main body; components have their own
    const printable = build.parts.filter((p) => p.printable && !p.m.isEmpty());
    const combined = build.combined;
    const status = combined.status();
    const combinedMesh = toMeshData(combined, false);
    const bodies = combined.decompose();
    const bb = combined.boundingBox();
    const volume = combined.volume();

    // Minimum feature size: morphological opening with the extrusion width.
    const line = (printer?.nozzle ?? 0.4) * 1.125;
    const featureLoss: Record<string, number> = {};
    for (const r of build.layerReports) {
      if (!r.region || r.region.isEmpty()) continue;
      const area = r.region.area();
      const opened = r.region.offset(-line / 2, 'Round').offset(line / 2, 'Round').area();
      featureLoss[r.id] = area > 0 ? Math.max(0, 1 - opened / area) : 0;
    }

    const parts: Part[] = build.parts
      .filter((p) => !p.m.isEmpty())
      .map((p) => ({ id: p.id, role: p.role, region: p.region, layerId: p.layerId, componentId: p.componentId, color: p.color, printable: p.printable, label: p.label, mesh: toMeshData(p.m, true) }));

    const colorCount = new Set(printable.map((p) => p.color.toLowerCase())).size;
    const stats = {
      bbox: { min: bb.min as [number, number, number], max: bb.max as [number, number, number] },
      volume,
      surfaceArea: combined.surfaceArea(),
      triangles: combined.numTri(),
      bodies: bodies.length,
      genus: bodies.length === 1 ? combined.genus() : -1,
      timeMs: 0,
      overhangArea: overhangArea(combinedMesh),
      massGrams: (volume / 1000) * (DENSITY[material.family] ?? 1.2),
    };
    const watertight = fileWatertight(combined);
    const mech = analyzeMechanics(design, phone, material, printer, dims, resolved);
    const checks = [
      ...validate({ design, phone, material, printer, dims, construction: resolved, build, stats, status, watertight, featureLoss, colorCount }),
      ...mech.checks,
      ...openingCheck(design, phone, material),
    ];
    const assembly = build.assembly ? describeAssembly(build, input) : undefined;
    // every part weighs what its own material weighs
    if (assembly) stats.massGrams = assembly.components.reduce((s, c) => s + c.massGrams, 0);
    if (assembly) checks.push({
      id: 'assembly', group: 'geometry', basis: 'geometry', label: 'Separate parts',
      status: assembly.valid ? 'pass' : 'fail',
      detail: assembly.valid ? `${assembly.components.length} independent printable parts; none overlaps another part or the phone. Fit has not been tested physically.`
        : assembly.components.flatMap((c) => c.checks.filter((x) => x.status === 'fail').map((x) => `${c.name}: ${x.detail}`)).join(' '),
    });
    stats.timeMs = now() - t0;
    return { parts, assembly, construction: resolved, checks, stats, warnings: build.warnings, camera, features: featureBoxes(design, phone, dims, resolved) };
  });
}

/** Final-quality printable meshes: one combined solid (STL) and disjoint per-colour groups (3MF). */
/** File mesh of a solid; only when a strict reader would find collapsed triangles or open edges is it cleaned like the part files. */
function cleanMesh(m: M): MeshData {
  const mesh = toMeshData(m, false);
  const d = fileDefects(mesh, MOVE_MARGIN);
  return d.openEdges || d.degenerate ? manufacturingMesh(m) : mesh;
}

export function exportMeshes(wasm: Wasm, input: EngineInput): ExportMeshes {
  const { design, phone, material, printer } = input;
  const q = QUALITY.final;
  const { resolved, dims } = resolveConstruction(design, phone, material);
  return scoped(() => {
    const build = buildCase(wasm, q, design, phone, dims, resolved, input.fonts, 'final', resolveCameraLayout(design, phone, material, printer), { material, printer });
    const printable = build.parts.filter((p) => p.printable && !p.m.isEmpty());
    const assembly = build.assembly ? assemblyExport(wasm, build, input) : undefined;
    // multipart: the body STL is the cleaned main-body mesh of the assembly (identical to its part file)
    const combined = assembly ? assembly.components[0].mesh : cleanMesh(build.combined);
    // Separate physical components are never merged with the body (or each other), even in the same colour.
    // Parts of the same colour are spatially disjoint, so their union is a plain merge.
    const byColor = new Map<string, typeof printable>();
    for (const p of printable) {
      const key = p.color.toLowerCase() + (p.componentId ? `|${p.componentId}` : '');
      byColor.set(key, [...(byColor.get(key) ?? []), p]);
    }
    const groups = [...byColor.entries()].map(([key, ps]) => ({
      color: key.slice(0, 7),
      name: ps.slice(0, 3).map((p) => p.label).join(' + ') + (ps.length > 3 ? ` +${ps.length - 3}` : ''),
      mesh: cleanMesh(ps.length === 1 ? ps[0].m : wasm.Manifold.union(ps.map((p) => p.m))),
    }));
    return { combined, groups, ...(assembly ? { assembly } : {}) };
  });
}

/** Checks that must block STL / 3MF export (critical geometry or manufacturing failures). */
export { BLOCKING_CHECKS, exportBlockers } from './validation/exportBlockers';
