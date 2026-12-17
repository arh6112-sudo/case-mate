'use client';
import { useCallback } from 'react';
import { Loader2, AlertTriangle } from 'lucide-react';
import { categoryAvailable, categoryForLayer, useEditor } from '@/store/editor';
import type { Selection } from '@/types/design';
import {  findMaterial, findPhone, findPrinter , phoneOf } from '@/data/registry';
import { useCameraLayout } from '@/components/panels/cameraUi';
import { ComponentsPanel } from '@/components/panels/ComponentsPanel';
import { useViewer } from '@/store/viewer';
import { SceneHost } from './SceneHost';
import { ViewerNotice } from './ViewerNotice';

/** Store-connected studio viewport. Fills its parent; `paused` stops rendering while it is hidden. */
export function Viewport({ paused, parts, onOpen2D }: { paused?: boolean; /** offer the Parts panel (studio only) */ parts?: boolean; /** way to the 2D editor when the 3D preview is unavailable */ onOpen2D?: () => void } = {}) {
  const viewer = useViewer((s) => s.status);
  const cameraLayout = useCameraLayout();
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
  const category = useEditor((s) => s.category);
  const measurements = useEditor((s) => s.measurements);
  const addMeasurement = useEditor((s) => s.addMeasurement);
  const calibration = useEditor((s) => s.calibration);
  const showCalibration = category === 'calibration' && !!calibration?.result;

  const phone = phoneOf(design);
  const material = findMaterial(design.materialId);
  const printer = findPrinter(design.printerId);

  const onSelect = useCallback((s: Selection) => {
    select(s);
    if (s?.kind === 'layer') {
      const l = useEditor.getState().design.layers.find((x) => x.id === s.id);
      if (l && categoryAvailable(categoryForLayer(l))) setCategory(categoryForLayer(l));
    }
  }, [select, setCategory]);
  const onMoveLayer = useCallback((id: string, pos: [number, number], gesture: string) => updateLayer(id, { position: pos }, `drag-${gesture}`), [updateLayer]);

  return (
    <div className="absolute inset-0">
      {/* soft stage glow behind the model so dark filaments never disappear into a dark page */}
      <div aria-hidden className="pointer-events-none absolute inset-0 [background:radial-gradient(ellipse_42%_48%_at_50%_48%,var(--stage-glow),transparent_70%)]" />
      <SceneHost
        viewer={useViewer}
        fallback={paused ? null : (
          <div className="absolute inset-0 grid place-items-center p-3">
            <div className="glass-strong w-full max-w-md rounded-[var(--radius-glass)]"><ViewerNotice onOpen2D={onOpen2D} /></div>
          </div>
        )}
        result={result}
        partsOverride={showCalibration ? calibration!.result!.parts : null}
        measurements={measurements}
        onMeasure={addMeasurement}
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
        cameraLayout={cameraLayout}
        paused={paused}
      />
      {parts && !paused && !showCalibration && <ComponentsPanel />}
      <div className="pointer-events-none absolute left-1/2 top-4 -translate-x-1/2" aria-live="polite">
        {showCalibration && (
          <div className="glass flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] ink-2">Calibration preview · {calibration!.result!.pieces.length} coupons</div>
        )}
        {viewer === 'lost' && (
          <div data-testid="viewer-lost" className="glass mb-2 flex items-center gap-2 rounded-full px-3 py-1.5 text-[12px] ink-2">
            <Loader2 size={13} className="shrink-0 animate-spin" /> The 3D preview was interrupted and is being restored. Your design is safe.
          </div>
        )}
        {!showCalibration && status === 'working' && (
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
