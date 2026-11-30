/**
 * Visual material model (rendering only). Finishes are appearance; physical textures live in the
 * geometry engine. Optional simulated layer lines are a shader effect, clearly separate from geometry.
 */
import * as THREE from 'three';
import type { Finish } from '@/types/design';

export const FINISH_PARAMS: Record<Finish, { roughness: number; clearcoat: number; clearcoatRoughness: number; sheen: number }> = {
  matte: { roughness: 0.82, clearcoat: 0, clearcoatRoughness: 1, sheen: 0.2 },
  satin: { roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.5, sheen: 0.1 },
  glossy: { roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, sheen: 0 },
};

export function makeCaseMaterial(color: string, finish: Finish, opts: { layerLines?: number; flexible?: boolean; wireframe?: boolean; vertexColors?: boolean }) {
  const f = FINISH_PARAMS[finish];
  const m = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(color),
    roughness: opts.flexible ? Math.min(1, f.roughness + 0.08) : f.roughness,
    metalness: 0,
    clearcoat: f.clearcoat,
    clearcoatRoughness: f.clearcoatRoughness,
    sheen: f.sheen,
    sheenRoughness: 0.8,
    sheenColor: new THREE.Color('#ffffff'),
    wireframe: !!opts.wireframe,
    vertexColors: !!opts.vertexColors,
    side: THREE.FrontSide,
  });
  if (opts.layerLines && opts.layerLines > 0) {
    const h = opts.layerLines;
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uLayer = { value: h };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vEngineZ;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEngineZ = position.z;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vEngineZ;\nuniform float uLayer;')
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\nfloat ph = fract(vEngineZ / uLayer);\nfloat line = smoothstep(0.0, 0.35, ph) * smoothstep(1.0, 0.65, ph);\ndiffuseColor.rgb *= mix(0.86, 1.04, line);',
        );
    };
    m.customProgramCacheKey = () => `layers-${h}`;
  }
  return m;
}
