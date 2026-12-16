/** What the summaries (status bar, export page, cost) say about how the case is printed: the same parts the files are made from. */
import { findMaterial } from '@/data/registry';
import type { Design } from '@/types/design';
import type { EngineResult } from '@/types/engine';

export interface CaseSummary { printedAs: string; materials: string }

export function caseSummary(design: Design, geometry: EngineResult | null): CaseSummary {
  const body = findMaterial(design.materialId).name;
  if (!design.assembly?.enabled) return { printedAs: 'One piece', materials: body };
  const parts = geometry?.assembly?.components;
  if (!parts) return { printedAs: 'Separate parts', materials: body };
  return {
    printedAs: parts.length > 1 ? `${parts.length} separate parts` : 'Only the body: no separate part',
    materials: [...new Set(parts.map((c) => findMaterial(c.materialId).name))].join(' + '),
  };
}
