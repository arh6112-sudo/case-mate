'use client';
import { Box, Eye, EyeOff, Layers2, Maximize, Minimize, RotateCcw, Rotate3D, Smartphone, Grid3x3, Printer } from 'lucide-react';
import { useEditor } from '@/store/editor';
import { IconButton, cx } from '@/components/glass-ui';

const PRESETS = [
  { name: 'back', label: 'Back', key: '1' },
  { name: 'front', label: 'Front', key: '2' },
  { name: 'side', label: 'Side', key: '3' },
  { name: 'three-quarter', label: '3/4', key: '4' },
];

export function ViewToolbar({ fullscreen, onFullscreen, className }: { fullscreen: boolean; onFullscreen: () => void; className?: string }) {
  const view = useEditor((s) => s.view);
  const setView = useEditor((s) => s.setView);
  const presetCamera = useEditor((s) => s.presetCamera);
  const ic = { size: 17, strokeWidth: 1.7 };
  return (
    <div className={cx('glass flex items-center gap-0.5 rounded-full p-1', className)} role="toolbar" aria-label="View controls">
      <div className="hidden items-center sm:flex lg:hidden xl:flex">
        {PRESETS.map((p) => (
          <button key={p.name} title={`${p.label} view (${p.key})`} onClick={() => presetCamera(p.name)}
            className="h-8 rounded-full px-2.5 text-[12px] font-medium ink-2 hover:bg-[var(--field)] hover:text-[var(--ink)]">{p.label}</button>
        ))}
        <span className="mx-1 h-5 w-px bg-[var(--field-hover)]" />
      </div>
      <IconButton label="Reset camera" onClick={() => presetCamera('three-quarter')}><RotateCcw {...ic} /></IconButton>
      <IconButton label="Auto-rotate" active={view.autoRotate} onClick={() => setView({ autoRotate: !view.autoRotate })}><Rotate3D {...ic} /></IconButton>
      <IconButton label={view.showPhone ? 'Case-only view' : 'Show phone'} active={!view.showPhone} onClick={() => setView({ showPhone: !view.showPhone })}>
        {view.showPhone ? <Smartphone {...ic} /> : <Box {...ic} />}
      </IconButton>
      <IconButton label="Exploded view" active={view.exploded} onClick={() => setView({ exploded: !view.exploded })}><Layers2 {...ic} /></IconButton>
      <IconButton label="Wireframe" active={view.wireframe} onClick={() => setView({ wireframe: !view.wireframe })}><Grid3x3 {...ic} /></IconButton>
      <IconButton label="Print preview: printable geometry only, simulated layer lines" active={view.printPreview} onClick={() => setView({ printPreview: !view.printPreview })}><Printer {...ic} /></IconButton>
      <IconButton label={view.showHelpers ? 'Hide construction helpers' : 'Show construction helpers'} active={!view.showHelpers} onClick={() => setView({ showHelpers: !view.showHelpers })}>
        {view.showHelpers ? <Eye {...ic} /> : <EyeOff {...ic} />}
      </IconButton>
      <IconButton label={fullscreen ? 'Exit focus mode (F)' : 'Focus mode (F)'} active={fullscreen} onClick={onFullscreen}>
        {fullscreen ? <Minimize {...ic} /> : <Maximize {...ic} />}
      </IconButton>
    </div>
  );
}
