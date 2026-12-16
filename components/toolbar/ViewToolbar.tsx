'use client';
import { Box, Eye, EyeOff, Layers2, Maximize, Minimize, RotateCcw, Rotate3D, Smartphone, Grid3x3, Printer, Scissors, Ruler, Ghost, Square } from 'lucide-react';
import { useEditor } from '@/store/editor';
import { useAssemblyView } from '@/store/assembly';
import { useFeature } from '@/store/release';
import { IconButton, cx } from '@/components/glass-ui';

const PRESETS = [
  { name: 'back', label: 'Back', key: '1' },
  { name: 'front', label: 'Front', key: '2' },
  { name: 'side', label: 'Side', key: '3' },
  { name: 'three-quarter', label: '3/4', key: '4' },
];
const MORE = [
  { name: 'left', label: 'Left' }, { name: 'right', label: 'Right' }, { name: 'top', label: 'Top' }, { name: 'bottom', label: 'Bottom' }, { name: 'iso', label: 'Isometric' }, { name: 'camera-detail', label: 'Camera close-up' },
];

export function ViewToolbar({ fullscreen, onFullscreen, className }: { fullscreen: boolean; onFullscreen: () => void; className?: string }) {
  const view = useEditor((s) => s.view);
  const setView = useEditor((s) => s.setView);
  const presetCamera = useEditor((s) => s.presetCamera);
  const workspace = useEditor((s) => s.workspace);
  const inspection = useFeature('engineering.inspection');
  // with separate parts the exploded view pulls apart exactly the parts that are exported; a one-piece case stays in one piece
  const separate = useEditor((s) => !!s.design.assembly?.enabled);
  const partsExploded = useAssemblyView((s) => s.exploded);
  const setParts = useAssemblyView((s) => s.set);
  const exploded = separate ? partsExploded : view.exploded;
  const ic = { size: 17, strokeWidth: 1.7 };
  return (
    <div className={cx('glass flex max-w-[calc(100vw-24px)] items-center gap-0.5 overflow-x-auto rounded-full p-1 scroll-thin', className)} role="toolbar" aria-label="View controls">
      <div className="hidden items-center sm:flex lg:hidden xl:flex">
        {PRESETS.map((p) => (
          <button key={p.name} title={`${p.label} view (${p.key})`} onClick={() => presetCamera(p.name)}
            className="h-8 shrink-0 rounded-full px-2.5 text-[12px] font-medium ink-2 hover:bg-[var(--field)] hover:text-[var(--ink)]">{p.label}</button>
        ))}
        <select aria-label="More camera views" value="" onChange={(e) => e.target.value && presetCamera(e.target.value)}
          className="h-8 shrink-0 rounded-full bg-transparent px-1 text-[12px] font-medium ink-2 outline-none hover:bg-[var(--field)]">
          <option value="">More…</option>
          {MORE.map((m) => <option key={m.name} value={m.name}>{m.label}</option>)}
        </select>
        <span className="mx-1 h-5 w-px shrink-0 bg-[var(--field-hover)]" />
      </div>
      <IconButton label="Reset camera" onClick={() => presetCamera('three-quarter')}><RotateCcw {...ic} /></IconButton>
      <IconButton label="Auto-rotate" active={view.autoRotate} onClick={() => setView({ autoRotate: !view.autoRotate })}><Rotate3D {...ic} /></IconButton>
      <IconButton label={view.showPhone ? 'Case-only view' : 'Show phone'} active={!view.showPhone} onClick={() => setView({ showPhone: !view.showPhone })}>
        {view.showPhone ? <Smartphone {...ic} /> : <Box {...ic} />}
      </IconButton>
      <IconButton label="Transparent phone" active={view.ghostPhone} onClick={() => setView({ ghostPhone: !view.ghostPhone, showPhone: true })}><Ghost {...ic} /></IconButton>
      <IconButton label={separate ? 'Exploded view' : 'Lift the phone out'} active={exploded} onClick={() => (separate ? setParts({ exploded: !exploded }) : setView({ exploded: !exploded }))}><Layers2 {...ic} /></IconButton>
      <IconButton label="Wireframe" active={view.wireframe} onClick={() => setView({ wireframe: !view.wireframe })}><Grid3x3 {...ic} /></IconButton>
      <IconButton label="Print preview: printable geometry only, simulated layer lines" active={view.printPreview} onClick={() => setView({ printPreview: !view.printPreview })}><Printer {...ic} /></IconButton>
      {workspace === 'advanced' && inspection && <>
        <IconButton label="Section view" active={view.section.enabled} onClick={() => setView({ section: { ...view.section, enabled: !view.section.enabled } })}><Scissors {...ic} /></IconButton>
        <IconButton label="Measure (click two points)" active={view.measure} onClick={() => setView({ measure: !view.measure })}><Ruler {...ic} /></IconButton>
        <IconButton label={view.ortho ? 'Perspective camera' : 'Orthographic camera'} active={view.ortho} onClick={() => setView({ ortho: !view.ortho })}><Square {...ic} /></IconButton>
      </>}
      <IconButton label={view.showHelpers ? 'Hide construction helpers' : 'Show construction helpers'} active={!view.showHelpers} onClick={() => setView({ showHelpers: !view.showHelpers })}>
        {view.showHelpers ? <Eye {...ic} /> : <EyeOff {...ic} />}
      </IconButton>
      <IconButton label={fullscreen ? 'Exit focus mode (F)' : 'Focus mode (F)'} active={fullscreen} onClick={onFullscreen}>
        {fullscreen ? <Minimize {...ic} /> : <Maximize {...ic} />}
      </IconButton>
    </div>
  );
}
