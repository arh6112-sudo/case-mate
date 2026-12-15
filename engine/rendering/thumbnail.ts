/** Small preview picture of the 3D view for the project library (browser only); null when there is no 3D view. */
import { hasRenderBridge, renderPNG } from './bridge';

export async function captureThumbnail(width = 480): Promise<Blob | null> {
  if (!hasRenderBridge()) return null;
  try {
    const bmp = await createImageBitmap(await renderPNG(1));
    if (bmp.width < 50 || bmp.height < 50) return null; // hidden behind the 2D view
    // the middle of the view in 4:3, so the case is large whatever the shape of the window
    // (an upright phone screen is narrower than that: the sides of the picture stay empty there)
    const h = bmp.height > bmp.width ? bmp.height * 0.8 : Math.min(bmp.height, (bmp.width * 3) / 4), w = (h * 4) / 3;
    const c = document.createElement('canvas');
    c.width = width; c.height = Math.round((width * 3) / 4);
    c.getContext('2d')!.drawImage(bmp, (bmp.width - w) / 2, (bmp.height - h) / 2, w, h, 0, 0, c.width, c.height);
    return await new Promise((ok) => c.toBlob(ok, 'image/webp', 0.85));
  } catch {
    return null;
  }
}
