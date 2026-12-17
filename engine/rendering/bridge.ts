/**
 * Connects UI actions (PNG render) to the live three.js scene without coupling
 * components to the canvas. The viewport registers itself; export code calls these functions.
 */
import type { Scene, WebGLRenderer, Camera } from 'three';

interface Bridge {
  gl: WebGLRenderer;
  scene: Scene;
  camera: Camera;
}

let bridge: Bridge | null = null;
export const registerRenderBridge = (b: Bridge | null) => { bridge = b; };
const drawing = () => (bridge && !bridge.gl.getContext().isContextLost() ? bridge : null);
export const hasRenderBridge = () => drawing() !== null;

/** Largest picture in pixels: above this the multisampled buffers need more than half a gigabyte and can cost the context. */
const MAX_PIXELS = 24e6;
export const pngRatio = (ratio: number, width: number, height: number, maxSide: number) =>
  Math.min(ratio, maxSide / Math.max(width, height, 1), Math.sqrt(MAX_PIXELS / Math.max(width * height, 1)));

/** High-resolution PNG product render of the current view. */
export async function renderPNG(scale = 2): Promise<Blob> {
  const b = drawing();
  if (!b) throw new Error('This picture needs the 3D preview, which is not available right now. All other files can be downloaded.');
  const { gl, scene, camera } = b;
  const size = gl.getSize(new (await import('three')).Vector2());
  const prevRatio = gl.getPixelRatio();
  try {
    gl.setPixelRatio(pngRatio(prevRatio * scale, size.x, size.y, gl.capabilities.maxTextureSize));
    gl.render(scene, camera);
    const blob = await new Promise<Blob>((res, rej) => gl.domElement.toBlob((p) => (p ? res(p) : rej(new Error('The picture could not be made.'))), 'image/png'));
    if (gl.getContext().isContextLost()) throw new Error('The 3D preview stopped while the picture was made. Please try again.');
    return blob;
  } finally {
    gl.setPixelRatio(prevRatio);
    gl.render(scene, camera); // resizing clears the canvas, and a still view is not drawn again by itself
  }
}
