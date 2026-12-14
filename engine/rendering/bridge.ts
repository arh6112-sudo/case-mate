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
export const hasRenderBridge = () => bridge !== null;

/** High-resolution PNG product render of the current view. */
export async function renderPNG(scale = 2): Promise<Blob> {
  if (!bridge) throw new Error('The 3D view is not ready yet. Open the 3D view and try again.');
  const { gl, scene, camera } = bridge;
  const size = gl.getSize(new (await import('three')).Vector2());
  const prevRatio = gl.getPixelRatio();
  gl.setPixelRatio(prevRatio * scale);
  gl.setSize(size.x, size.y, false);
  gl.render(scene, camera);
  const blob = await new Promise<Blob>((res, rej) => gl.domElement.toBlob((b) => (b ? res(b) : rej(new Error('Render failed'))), 'image/png'));
  gl.setPixelRatio(prevRatio);
  gl.setSize(size.x, size.y, false);
  return blob;
}
