/**
 * Approximate download sizes, shown before a file is built. The final-quality mesh does not exist yet, so manufacturing
 * sizes scale the preview mesh by ratios measured on built cases (one-piece and multipart, plain and patterned); the size
 * after the download is the real one. null = nothing sensible can be said.
 */
import type { EngineResult } from '@/types/engine';

/** final triangles per preview triangle */
const FINAL = 2.5;

export function estimateBytes(format: string, g: EngineResult | null): number | null {
  if (!g) return null;
  const parts = g.parts.filter((p) => p.printable);
  const tris = parts.reduce((s, p) => s + p.mesh.indices.length / 3, 0);
  const multi = (g.assembly?.components.length ?? 1) > 1;
  if (!tris) return null;
  const final = tris * FINAL;
  switch (format) {
    case 'stl': return 84 + final * 50;
    case 'package': return 20_000 + final * (multi ? 48 : 32);
    case '3mf': case '3mf-separate': case '3mf-assembled': return 1_000 + final * 11;
    case 'obj': return 1_000 + final * (multi ? 14 : 8.5);
    case 'glb': return 2_000 + parts.reduce((s, p) => s + p.mesh.positions.length * 8 + p.mesh.indices.length * 4, 0);
    default: return null;
  }
}

/** "420 KB", "1.3 MB"; `about` rounds to two digits so an estimate does not look exact. */
export function formatBytes(n: number, about = false): string {
  if (n < 1024) return `${Math.round(n)} bytes`;
  const mb = n >= 1_000_000;
  const v = mb ? n / 1_000_000 : n / 1_000;
  const r = about ? Number(v.toPrecision(2)) : mb ? Number(v.toFixed(1)) : Math.round(v);
  return `${r} ${mb ? 'MB' : 'KB'}`;
}
