'use client';
/**
 * Browser-side image import: decodes PNG/JPG/WebP/SVG into a bounded RGBA raster (the engine's input
 * for silhouette / relief / multicolour conversion) and a small preview for visual display.
 */
import type { ImageLayer } from '@/types/design';
import { bytesToB64 } from '@/engine/images/raster';
import { uid } from '@/data/defaults';

export const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
const MAX_RASTER = 220; // px on the long side: enough detail for FDM, keeps contour tracing fast
const MAX_PREVIEW = 512;
const MAX_BYTES = 15 * 1024 * 1024;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('The image could not be decoded.'));
    img.src = src;
  });
}

function draw(img: HTMLImageElement, max: number) {
  const iw = img.naturalWidth || 512;
  const ih = img.naturalHeight || 512;
  const s = Math.min(1, max / Math.max(iw, ih));
  const w = Math.max(1, Math.round(iw * s));
  const h = Math.max(1, Math.round(ih * s));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  return { c, ctx, w, h };
}

export async function importImage(file: File, position: [number, number] = [0, 10]): Promise<ImageLayer> {
  if (!ACCEPTED.includes(file.type)) throw new Error('Unsupported file type. Use PNG, JPG, WebP or SVG.');
  if (file.size > MAX_BYTES) throw new Error('Image is larger than 15 MB.');
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const r = draw(img, MAX_RASTER);
    const rgba = r.ctx.getImageData(0, 0, r.w, r.h).data;
    const p = draw(img, MAX_PREVIEW);
    const preview = p.c.toDataURL('image/png');
    // Photos without transparency start with background removal enabled.
    let transparent = 0;
    for (let i = 3; i < rgba.length; i += 4) if (rgba[i] < 128) transparent++;
    const hasAlpha = transparent > (rgba.length / 4) * 0.02;
    return {
      id: uid('i'),
      type: 'image',
      name: file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Image',
      visible: true,
      locked: false,
      position,
      rotation: 0,
      depth: 0.6,
      preview,
      raster: { w: r.w, h: r.h, rgba: bytesToB64(rgba) },
      width: 40,
      crop: { left: 0, top: 0, right: 0, bottom: 0 },
      removeBackground: !hasAlpha,
      bgTolerance: 40,
      threshold: 128,
      invert: false,
      opacity: 1,
      conversion: 'silhouette',
      mode: 'engrave',
      levels: 3,
      colors: 3,
      color: '#ffffff',
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
