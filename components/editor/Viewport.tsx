'use client';
import dynamic from 'next/dynamic';
import { useCallback } from 'react';
import { Loader2, AlertTriangle } from 'lucide-react';
import { useEditor } from '@/store/editor';
import type { Selection } from '@/types/design';
import { findMaterial, findPhone, findPrinter } from '@/data/registry';

const CaseScene = dynamic(() => import('./CaseScene'), { ssr: false });

/** Store-connected studio viewport. */
export function Viewport() {
  const design = useEditor((s) => s.design);
  const result = useEditor((s) => s.geometry);
  const status = useEditor((s) => s.geometryStatus);
  const error = useEditor((s) => s.geometryError);
  const view = useEditor((s) => s.view);
  const selection = useEditor((s) => s.selection);
  const hovered = useEditor((s) => s.hovered);
  const cameraPreset = useEditor((s) => s.cameraPreset);
  const select = useEditor((s) => s.select);
  const setHovered = useEditor((s) => s.setHovered);
  const updateLayer = useEditor((s) => s.updateLayer);
  const setCategory = useEditor((s) => s.setCategory);

  const phone = findPhone(design.phoneId);
  const material = findMaterial(design.materialId);
  const printer = findPrinter(design.printerId);

  const onSelect = useCallback((s: Selection) => {
    select(s);
    if (s?.kind === 'layer') {
      const l = useEditor.getState().design.layers.find((x) => x.id === s.id);
      if (l) setCategory(l.type === 'text' ? 'text' : 'images');
    }
  }, [select, setCategory]);
  const onMoveLayer = useCallback((id: string, pos: [number, number]) => updateLayer(id, { position: pos }, 'drag'), [updateLayer]);

  return (
    <div className="absolute inset-0">
      <CaseScene
        result={result}
        design={design}
        phone={phone}
        view={view}
        layerHeight={printer?.layerHeight.default ?? 0.2}
        flexible={material.flexibility === 'flexible'}
        interactive
        selection={selection}
        hovered={hovered}
        cameraPreset={cameraPreset}
        onSelect={onSelect}
        onHover={setHovered}
        onMoveLayer={onMoveLayer}
        registerBridge
      />
      <div className="pointer-events-none absolute left-1/2 top-4 -translate-x-1/2" aria-live="polite">
        {status === 'working' && (
          <div className="glass flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] ink-2">
            <Loader2 size={13} className="animate-spin" /> {result ? 'Regenerating geometry' : 'Building case geometry'}
          </div>
        )}
        {status === 'error' && (
          <div className="glass flex max-w-md items-center gap-2 rounded-full px-3 py-1.5 text-[12px] text-[var(--color-bad)]">
            <AlertTriangle size={13} /> Geometry failed: {error}
          </div>
        )}
      </div>
    </div>
  );
}
