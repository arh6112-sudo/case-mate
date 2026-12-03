/**
 * Visual material model (rendering only). Finishes are appearance; physical textures live in the
 * geometry engine. Simulated layer lines and marble veining are shader effects, clearly separate
 * from geometry, and never imply physical performance.
 */
import * as THREE from 'three';
import type { Finish } from '@/types/design';

export interface FinishParams { roughness: number; clearcoat: number; clearcoatRoughness: number; sheen: number; metalness?: number; transmission?: number; label: string }

export const FINISH_PARAMS: Record<Finish, FinishParams> = {
  matte: { roughness: 0.82, clearcoat: 0, clearcoatRoughness: 1, sheen: 0.2, label: 'Matte' },
  satin: { roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.5, sheen: 0.1, label: 'Satin' },
  glossy: { roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, sheen: 0, label: 'Glossy' },
  silk: { roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.2, sheen: 0.7, metalness: 0.28, label: 'Silk' },
  metallic: { roughness: 0.38, clearcoat: 0.3, clearcoatRoughness: 0.3, sheen: 0, metalness: 0.7, label: 'Metallic' },
  marble: { roughness: 0.55, clearcoat: 0.15, clearcoatRoughness: 0.5, sheen: 0.1, label: 'Marble' },
  translucent: { roughness: 0.35, clearcoat: 0.4, clearcoatRoughness: 0.2, sheen: 0, transmission: 0.55, label: 'Translucent' },
};

export function makeCaseMaterial(color: string, finish: Finish, opts: { layerLines?: number; flexible?: boolean; wireframe?: boolean; vertexColors?: boolean }) {
  const f = FINISH_PARAMS[finish] ?? FINISH_PARAMS.matte;
  const m = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(color),
    roughness: opts.flexible ? Math.min(1, f.roughness + 0.08) : f.roughness,
    metalness: f.metalness ?? 0,
    clearcoat: f.clearcoat,
    clearcoatRoughness: f.clearcoatRoughness,
    sheen: f.sheen,
    sheenRoughness: 0.8,
    sheenColor: new THREE.Color('#ffffff'),
    transmission: f.transmission ?? 0,
    thickness: f.transmission ? 2.5 : 0,
    ior: 1.5,
    wireframe: !!opts.wireframe,
    vertexColors: !!opts.vertexColors,
    side: THREE.FrontSide,
  });
  const layer = opts.layerLines && opts.layerLines > 0 ? opts.layerLines : 0;
  const marble = finish === 'marble';
  if (layer || marble) {
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uLayer = { value: layer || 1 };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vEnginePos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEnginePos = position;');
      let frag = '#include <color_fragment>\n';
      if (marble) {
        // cheap procedural veining: turbulent sine bands (appearance only)
        frag += `{
  vec3 p = vEnginePos * 0.06;
  float n = sin(p.x * 3.1 + sin(p.y * 2.3) * 1.7) + sin(p.y * 5.7 + p.x * 1.3) * 0.5 + sin((p.x + p.y) * 9.0) * 0.25;
  float vein = smoothstep(0.82, 1.0, abs(sin(n * 2.2)));
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, vec3(1.0), 0.65), vein * 0.75);
}\n`;
      }
      if (layer) frag += 'float ph = fract(vEnginePos.z / uLayer);\nfloat line = smoothstep(0.0, 0.35, ph) * smoothstep(1.0, 0.65, ph);\ndiffuseColor.rgb *= mix(0.86, 1.04, line);\n';
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vEnginePos;\nuniform float uLayer;')
        .replace('#include <color_fragment>', frag);
    };
    m.customProgramCacheKey = () => `cs-${layer}-${marble ? 'marble' : ''}`;
  }
  return m;
}
