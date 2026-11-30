import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getWasm } from '@/engine/pipeline';
import { createDefaultDesign } from '@/data/defaults';
import { builtinPhones } from '@/data/phones';
import { builtinMaterials } from '@/data/materials';
import { builtinPrinters } from '@/data/printers';
import { fonts as fontDefs } from '@/data/fonts';
import type { Design } from '@/types/design';
import type { EngineInput } from '@/types/engine';

export const wasmP = getWasm();

let fontCache: Record<string, ArrayBuffer> | null = null;
export function loadFonts(): Record<string, ArrayBuffer> {
  if (fontCache) return fontCache;
  fontCache = {};
  for (const f of fontDefs) {
    for (const w of f.weights) {
      const key = `${f.id}-${w}`;
      const b = readFileSync(join(__dirname, '..', 'public', 'fonts', `${key}.woff`));
      fontCache[key] = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    }
  }
  return fontCache;
}

export function input(design: Partial<Design> = {}, quality: 'preview' | 'final' = 'preview'): EngineInput {
  const d = { ...createDefaultDesign(), ...design };
  return {
    design: d,
    phone: builtinPhones.find((p) => p.id === d.phoneId)!,
    material: builtinMaterials.find((m) => m.id === d.materialId)!,
    printer: builtinPrinters.find((p) => p.id === d.printerId) ?? null,
    fonts: loadFonts(),
    quality,
  };
}
