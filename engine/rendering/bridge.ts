/**
 * Connects UI actions (PNG render, GLB export) to the live three.js scene without coupling
 * components to the canvas. The viewport registers itself; export code calls these functions.
 */
import type { Scene, WebGLRenderer, Camera, Object3D } from 'three';

interface Bridge {
  gl: WebGLRenderer;
  scene: Scene;
  camera: Camera;
  /** group with the printable case parts only */
  caseGroup: () => Object3D | null;
}

let bridge: Bridge | null = null;
export const registerRenderBridge = (b: Bridge | null) => { bridge = b; };
export const hasRenderBridge = () => bridge !== null;

/** High-resolution PNG product render of the current view. */
export async function renderPNG(scale = 2): Promise<Blob> {
  if (!bridge) throw new Error('3D viewport is not ready');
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

/** GLB of the visual case (colours + PBR materials) for visualisation tools — not for printing. */
export async function exportGLB(): Promise<ArrayBuffer> {
  if (!bridge) throw new Error('3D viewport is not ready');
  const target = bridge.caseGroup();
  if (!target) throw new Error('No geometry yet');
  const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
  const exporter = new GLTFExporter();
  const clone = target.clone(true);
  clone.scale.setScalar(0.001); // glTF units are metres
  clone.updateMatrixWorld(true);
  return new Promise((res, rej) => exporter.parse(clone, (r) => res(r as ArrayBuffer), (e) => rej(e), { binary: true }));
}
