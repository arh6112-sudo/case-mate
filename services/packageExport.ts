/**
 * The complete-case manufacturing package (owner decision 2026-12-14): one ZIP with an STL per physical part, the complete
 * multipart 3MF, component information and assembly instructions. Feature 'multipart.export'; one package is one export
 * (proposed counting, supabase/migrations/005_commerce.sql › package_unit).
 *
 * The files are built by the multipart engine (services/multipartExport.ts, ws/multipart), which registers itself here.
 * That builder checks the release gate, asks the export paywall for a 'package' permit (server: authorize_export), builds
 * from final-quality geometry of the current design, and completes or cancels the permit. This module only describes the
 * package for the export center and forwards the download, so the release branch builds without the multipart engine.
 */
import type { Design } from '@/types/design';
import type { EngineResult } from '@/types/engine';
import { findMaterial } from '@/data/registry';
import { can, showComingSoon } from '@/store/release';

export interface PackagePart { id: string; name: string; materialId: string; materialName: string; color: string; massGrams: number | null; size?: [number, number, number]; ok: boolean; problem?: string }
export interface PackageFile { name: string; kind: 'stl' | '3mf' | 'info' | 'guide'; role?: 'part' | 'plate' | 'reference' | 'document'; detail: string }
export interface PackagePlan { parts: PackagePart[]; files: PackageFile[]; massGrams: number | null; ready: boolean; problems: string[]; /** areas that stay in the main body, with the reason */ notSeparate?: { name: string; reason: string }[]; /** the ZIP's file name */ archive?: string }

export interface PackageBuilder {
  /** the exact file list the builder will write (replaces the description below) */
  plan?: (design: Design, geometry: EngineResult | null) => PackagePlan;
  /** builds and downloads the ZIP; resolves with its size, 0 when the user did not get a permit */
  download: (design: Design) => Promise<number>;
}

let builder: PackageBuilder | null = null;
export function registerPackageBuilder(b: PackageBuilder | null) { builder = b; }
export const packageBuilderAvailable = () => builder !== null;

const slug = (s: string) => s.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');

/** What the package will contain, from the geometry on screen (structural: works with and without separate parts). */
export function describePackage(design: Design, geometry: EngineResult | null): PackagePlan {
  if (builder?.plan) return builder.plan(design, geometry);
  type Comp = { id: string; name: string; materialId: string; color: string; massGrams?: number; exportable?: boolean; checks?: { status: string; detail: string }[] };
  const assembly = (geometry as (EngineResult & { assembly?: { components: Comp[] } }) | null)?.assembly;
  const comps: Comp[] = assembly?.components?.length
    ? assembly.components
    : [{ id: 'main-body', name: 'Main case body', materialId: design.materialId, color: design.appearance.primary, massGrams: geometry?.stats.massGrams }];
  const parts: PackagePart[] = comps.map((c) => ({
    id: c.id, name: c.name, materialId: c.materialId, materialName: findMaterial(c.materialId).name, color: c.color,
    massGrams: typeof c.massGrams === 'number' ? c.massGrams : null,
    ok: c.exportable !== false,
    problem: c.exportable === false ? c.checks?.filter((k) => k.status === 'fail').map((k) => k.detail).join(' ') || 'Not printable as it is.' : undefined,
  }));
  const files: PackageFile[] = [
    ...parts.map((p, i) => ({ name: `${String(i + 1).padStart(2, '0')}_${slug(p.name)}.stl`, kind: 'stl' as const, detail: `${p.name} · ${p.materialName}` })),
    { name: 'Complete_Print_Plate.3mf', kind: '3mf', detail: 'All parts with their colours, for multicolour slicers' },
    { name: 'Component_Information.txt', kind: 'info', detail: 'Parts, materials, colours, sizes and tolerances' },
    { name: 'Assembly_Guide.pdf', kind: 'guide', detail: 'Print orientation and assembly order' },
  ];
  const masses = parts.map((p) => p.massGrams);
  const problems = parts.filter((p) => !p.ok).map((p) => `${p.name}: ${p.problem}`);
  return { parts, files, massGrams: masses.every((m) => m !== null) ? masses.reduce((s, m) => s + (m as number), 0) : null, ready: !!geometry && !problems.length, problems };
}

export class PackageUnavailableError extends Error {}

/** Downloads the complete package through the registered builder (which performs every check itself). */
export async function downloadPackage(design: Design): Promise<number> {
  if (!can('multipart.export')) { showComingSoon('multipart.export'); return 0; }
  if (!builder) throw new PackageUnavailableError('The complete case package is not part of this build yet.');
  return builder.download(design);
}
