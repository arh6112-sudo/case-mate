/** Viewport lighting environments (rendering only). */
import type { LightingPreset } from '@/store/editor';

/** Lighting environments. Every preset keeps a rim light so dark filaments stay readable on dark backgrounds. */
export const LIGHTING: Record<LightingPreset, { env: number; key: number; fill: number; rim: number; ambient: number; tint: string; label: string }> = {
  neutral: { env: 1, key: 1.1, fill: 0.45, rim: 1.1, ambient: 0.28, tint: '#ffffff', label: 'Neutral studio' },
  bright: { env: 1.5, key: 1.4, fill: 0.8, rim: 0.9, ambient: 0.5, tint: '#ffffff', label: 'Bright studio' },
  cinematic: { env: 0.55, key: 1.6, fill: 0.15, rim: 2.2, ambient: 0.12, tint: '#ffd9bf', label: 'Dark cinematic' },
  daylight: { env: 1.2, key: 1.3, fill: 0.6, rim: 0.7, ambient: 0.4, tint: '#fff4e0', label: 'Soft daylight' },
  product: { env: 1.3, key: 2, fill: 0.25, rim: 1.8, ambient: 0.18, tint: '#ffffff', label: 'High-contrast product' },
  inspection: { env: 0.9, key: 0.9, fill: 0.9, rim: 0.6, ambient: 0.75, tint: '#ffffff', label: 'Engineering inspection' },
};
export const LIGHTING_OPTIONS = (Object.keys(LIGHTING) as LightingPreset[]).map((k) => ({ value: k, label: LIGHTING[k].label }));

