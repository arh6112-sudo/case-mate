// Copies runtime binary assets (Manifold WASM, font files) from node_modules
// into public/ so the browser and the geometry worker can fetch them.
import { copyFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const nm = join(root, 'node_modules');

function copy(from, to) {
  const src = join(nm, from);
  const dst = join(root, 'public', to);
  if (!existsSync(src)) {
    console.warn(`[assets] missing ${from}`);
    return;
  }
  mkdirSync(dirname(dst), { recursive: true });
  copyFileSync(src, dst);
}

copy('manifold-3d/manifold.wasm', 'wasm/manifold.wasm');

// Fonts: WOFF (not WOFF2) because opentype.js can parse WOFF directly.
const fonts = [
  ['inter', [400, 500, 700]],
  ['montserrat', [400, 500, 700]],
  ['playfair-display', [400, 700]],
  ['roboto-mono', [400, 700]],
  ['bebas-neue', [400]],
  ['pacifico', [400]],
];
for (const [family, weights] of fonts) {
  for (const w of weights) {
    copy(`@fontsource/${family}/files/${family}-latin-${w}-normal.woff`, `fonts/${family}-${w}.woff`);
  }
}
console.log('[assets] copied wasm + fonts to public/');
