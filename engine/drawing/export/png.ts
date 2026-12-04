/** PNG export (browser only): rasterises the vector SVG at the requested resolution. */
import { toSVG, type VectorPage } from './svg';

export async function toPNG(page: VectorPage, dpi = 200): Promise<Blob> {
  const svg = toSVG(page, { background: '#ffffff' });
  const px = (mm: number) => Math.round((mm / 25.4) * dpi);
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('SVG could not be rasterised')); img.src = url; });
    const canvas = document.createElement('canvas');
    canvas.width = px(page.width); canvas.height = px(page.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('PNG encoding failed'))), 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}
