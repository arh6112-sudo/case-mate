/** Surface values per finish (appearance only), shared by the 3D view and the GLB export. */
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
