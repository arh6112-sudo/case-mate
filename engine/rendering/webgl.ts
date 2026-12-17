/**
 * Can this browser draw the 3D preview? Three.js (since r163) needs WebGL 2 and has no WebGL 1 path, so that is the only
 * requirement. The answer is asked once per page with a context that is released immediately; `fresh` asks again.
 */
export type WebGLSupport = { ok: true } | { ok: false; detail: string };

let known: WebGLSupport | null = null;

export function webglSupport(fresh = false): WebGLSupport {
  if (known && !fresh) return known;
  return (known = probe());
}

function probe(): WebGLSupport {
  if (typeof document === 'undefined') return { ok: false, detail: 'No browser' };
  if (typeof WebGL2RenderingContext === 'undefined') return { ok: false, detail: 'This browser has no WebGL 2.' };
  const canvas = document.createElement('canvas');
  let detail = 'The browser refused a WebGL 2 context.';
  const why = (e: Event) => { const m = (e as WebGLContextEvent).statusMessage; if (m) detail = m; };
  canvas.addEventListener('webglcontextcreationerror', why);
  try {
    const gl = canvas.getContext('webgl2');
    if (!gl || gl.isContextLost()) return { ok: false, detail };
    gl.getExtension('WEBGL_lose_context')?.loseContext(); // browsers allow only a few contexts at a time
    return { ok: true };
  } catch (e) {
    return { ok: false, detail: (e as Error).message || detail };
  } finally {
    canvas.removeEventListener('webglcontextcreationerror', why);
  }
}
