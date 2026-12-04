import { generate } from '@/engine/pipeline';
import { createDefaultDesign } from '@/data/defaults';
import type { Design } from '@/types/design';
import type { DrawingContext } from '@/engine/drawing/document';
import { input, wasmP } from './helpers';

export async function build(overrides: Partial<Design> = {}, params: Partial<Design['params']> = {}) {
  const wasm = await wasmP;
  const base = createDefaultDesign(overrides);
  const design = { ...base, params: { ...base.params, ...params } };
  const inp = input(design);
  const result = generate(wasm, inp);
  const ctx: DrawingContext = { design, phone: inp.phone, material: inp.material, printer: inp.printer, result };
  return { wasm, design, inp, result, ctx, meshes: result.parts.filter((p) => p.printable).map((p) => p.mesh) };
}
