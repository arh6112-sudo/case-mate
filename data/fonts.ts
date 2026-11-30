export interface FontDef {
  id: string;
  label: string;
  category: 'sans' | 'serif' | 'mono' | 'display' | 'script';
  weights: (400 | 500 | 700)[];
  css: string;
}

/** Font library. Files are copied to /public/fonts by scripts/copy-assets.mjs (SIL OFL fonts from Fontsource). */
export const fonts: FontDef[] = [
  { id: 'inter', label: 'Inter', category: 'sans', weights: [400, 500, 700], css: 'Inter, system-ui, sans-serif' },
  { id: 'montserrat', label: 'Montserrat', category: 'sans', weights: [400, 500, 700], css: 'Montserrat, sans-serif' },
  { id: 'playfair-display', label: 'Playfair Display', category: 'serif', weights: [400, 700], css: '"Playfair Display", serif' },
  { id: 'roboto-mono', label: 'Roboto Mono', category: 'mono', weights: [400, 700], css: '"Roboto Mono", monospace' },
  { id: 'bebas-neue', label: 'Bebas Neue', category: 'display', weights: [400], css: '"Bebas Neue", sans-serif' },
  { id: 'pacifico', label: 'Pacifico', category: 'script', weights: [400], css: 'Pacifico, cursive' },
];

export function resolveFontWeight(fontId: string, weight: number): 400 | 500 | 700 {
  const f = fonts.find((x) => x.id === fontId) ?? fonts[0];
  return f.weights.reduce((best, w) => (Math.abs(w - weight) < Math.abs(best - weight) ? w : best), f.weights[0]);
}

export function fontKey(fontId: string, weight: number) {
  return `${fontId}-${resolveFontWeight(fontId, weight)}`;
}

export function fontUrl(key: string) {
  return `/fonts/${key}.woff`;
}
