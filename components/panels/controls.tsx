'use client';
/** Store-bound controls shared by the category panels and the context-sensitive properties panel. */
import { useMemo, useState, type ReactNode } from 'react';
import { Info } from 'lucide-react';
import { useEditor } from '@/store/editor';
import { useFeature, useRelease } from '@/store/release';
import { isAvailable, patternFeature } from '@/engine/release/eligibility';
import { LockedGroup } from '@/components/release';
import { PATTERNS, type CameraShape, type CaseParams, type Construction } from '@/types/design';
import { PATTERN_INFO } from '@/engine/geometry/patterns';
import { defaultParams } from '@/data/case-styles';
import { Segmented, Slider, Toggle, Select, cx } from '@/components/glass-ui';
import { findMaterial, findPhone, findPrinter } from '@/data/registry';
import { cameraModeAvailability, cameraShapeAvailability } from '@/engine/camera/layout';
import { guardEdit } from '@/engine/validation/editGuard';

type NumKeys = { [K in keyof CaseParams]: CaseParams[K] extends number ? K : never }[keyof CaseParams];
type StrKeys = { [K in keyof CaseParams]: CaseParams[K] extends string ? K : never }[keyof CaseParams];

export function ParamSlider({ k, label, min, max, step = 0.1, unit = 'mm', hint, onSet }: { k: NumKeys; label: string; min: number; max: number; step?: number; unit?: string; hint?: string; onSet?: (values: Partial<CaseParams>, coalesce?: string) => void }) {
  const value = useEditor((s) => s.design.params[k]);
  const update = useEditor((s) => s.update);
  return <Slider label={label} value={value} min={min} max={max} step={step} unit={unit} hint={hint} reset={defaultParams[k] as number}
    onChange={(v) => (onSet ? onSet({ [k]: v } as Partial<CaseParams>, `param:${k}`) : update((d) => ({ ...d, params: { ...d.params, [k]: v } }), `param:${k}`))} />;
}

/**
 * Camera parameter edits pass the same edit guard as dimension edits (store.setValue): an edit that INTRODUCES a
 * camera conflict (overlapping openings, unprintable walls, an opening off the back) is refused, the last valid
 * design stays, and the reason is shown.
 */
function useGuardedParams() {
  const update = useEditor((s) => s.update);
  const [rejected, setRejected] = useState<string | null>(null);
  const set = (values: Partial<CaseParams>, coalesce?: string) => {
    const before = useEditor.getState().design;
    const after = { ...before, params: { ...before.params, ...values } };
    const g = guardEdit(before, after);
    if (!g.ok) { setRejected(g.error); return; }
    setRejected(null);
    update(() => after, coalesce);
  };
  return { set, rejected };
}

export function ParamSegmented<K extends StrKeys>({ k, label, options }: { k: K; label?: string; options: { value: CaseParams[K]; label: ReactNode }[] }) {
  const value = useEditor((s) => s.design.params[k]);
  const update = useEditor((s) => s.update);
  return <Segmented label={label} value={value as string} options={options as { value: string; label: ReactNode }[]}
    onChange={(v) => update((d) => ({ ...d, params: { ...d.params, [k]: v } }))} />;
}

export function ParamSelect<K extends StrKeys>({ k, label, options }: { k: K; label?: string; options: { value: CaseParams[K]; label: string }[] }) {
  const value = useEditor((s) => s.design.params[k]);
  const update = useEditor((s) => s.update);
  return <Select label={label} value={value as string} options={options as { value: string; label: string }[]}
    onChange={(v) => update((d) => ({ ...d, params: { ...d.params, [k]: v } }))} />;
}

export function useConstruction() {
  const construction = useEditor((s) => s.design.construction);
  const update = useEditor((s) => s.update);
  const set = (values: Partial<Omit<Construction, 'relief'>>) => update((d) => ({ ...d, construction: { ...d.construction, ...values } }));
  const setRelief = (values: Partial<Construction['relief']>, key?: string) =>
    update((d) => ({ ...d, construction: { ...d.construction, relief: { ...d.construction.relief, ...values } } }), key ? `relief:${key}` : undefined);
  return { construction, set, setRelief };
}

export function Note({ children, tone = 'info', className }: { children: ReactNode; tone?: 'info' | 'warn' | 'accent'; className?: string }) {
  return (
    <div className={cx('flex gap-2 rounded-2xl p-3 text-[12px] leading-relaxed',
      tone === 'info' && 'field ink-2',
      tone === 'warn' && 'bg-[var(--color-warn)]/12 text-[var(--ink)]',
      tone === 'accent' && 'bg-[var(--color-accent)]/12 text-[var(--ink)]', className)}>
      <Info size={14} className={cx('mt-0.5 shrink-0', tone === 'warn' ? 'text-[var(--color-warn)]' : tone === 'accent' ? 'text-[var(--color-accent)]' : 'ink-3')} />
      <div>{children}</div>
    </div>
  );
}

export function AccentTarget({ k, label }: { k: 'camera' | 'buttons' | 'bumpers' | 'pattern'; label: string }) {
  const value = useEditor((s) => s.design.appearance.accentTargets[k]);
  const update = useEditor((s) => s.update);
  return <Toggle label={label} checked={value}
    onChange={(v) => update((d) => ({ ...d, appearance: { ...d.appearance, accentTargets: { ...d.appearance.accentTargets, [k]: v } } }))} />;
}

/** Small SVG glyphs for the pattern picker (illustrative thumbnails; the real geometry comes from the engine). */
const PATTERN_GLYPH: Record<string, ReactNode> = {
  none: <rect x="5" y="5" width="14" height="14" rx="3" />,
  hex: <path d="M8 5l4-2 4 2v5l-4 2-4-2zM4 12l4-2M16 10l4 2v5l-4 2M8 17l4 2 4-2" />,
  hexagonal: <><path d="M5 6l3-2 3 2v4l-3 2-3-2z" /><path d="M13 6l3-2 3 2v4l-3 2-3-2z" /><path d="M9 14l3-2 3 2v4l-3 2-3-2z" /></>,
  diamond: <path d="M4 4l16 16M4 12l8 8M12 4l8 8M20 4L4 20M12 4L4 12M20 12l-8 8" />,
  waves: <path d="M3 8c3-3 6 3 9 0s6-3 9 0M3 14c3-3 6 3 9 0s6-3 9 0M3 20c3-3 6 3 9 0s6-3 9 0" />,
  voronoi: <path d="M4 9l6-3 5 4-2 6-7 1zM15 10l5-2M13 16l3 4M10 6l-1-3M6 17l-2 3" />,
  grid: <path d="M4 8h16M4 14h16M8 4v16M14 4v16" />,
  ripple: <><circle cx="12" cy="12" r="3" /><circle cx="12" cy="12" r="6" /><circle cx="12" cy="12" r="9" /></>,
  dots: <path d="M6 6h.01M12 6h.01M18 6h.01M9 11h.01M15 11h.01M6 16h.01M12 16h.01M18 16h.01" strokeWidth="2.6" strokeLinecap="round" />,
  ribbed: <path d="M6 4v16M10 4v16M14 4v16M18 4v16" />,
  striped: <path d="M3 12l9-9M3 20L20 3M11 20l9-9" />,
  kumiko: <path d="M4 8h16M4 16h16M6 4l8 16M10 4l8 16M18 4l-8 16M14 4L6 20" />,
  topographic: <path d="M4 12c2-6 8-6 10-2s6 4 6-1M6 17c3-2 6 1 9-1s5-3 5-3M8 7c2-2 5-1 7 0" />,
  gyroid: <path d="M4 8c4 0 4 8 8 8s4-8 8-8M4 16c4 0 4-8 8-8s4 8 8 8" />,
  carbon: <path d="M4 4h6v3H4zM10 7h3v6h-3zM13 4h7v3h-7zM4 10h6v3H4zM14 13h6v3h-6zM7 16h3v4H7z" />,
  artdeco: <path d="M4 14a4 4 0 018 0M12 14a4 4 0 018 0M8 20a4 4 0 018 0M6 14a2 2 0 014 0M14 14a2 2 0 014 0" />,
  geometric: <path d="M12 3l5 5-5 5-5-5zM12 6l2 2-2 2-2-2zM6 13l4 4-4 4-4-4M18 13l4 4-4 4-4-4" />,
};

/**
 * Back pattern + physical texture. Dependent settings appear only when they have an effect, and
 * recess depths are limited to what the back thickness allows (the engine keeps a 0.6 mm floor).
 */
export function SurfaceControls({ accentToggle }: { accentToggle?: boolean }) {
  const style = useEditor((s) => s.design.style);
  const pattern = useEditor((s) => s.design.params.pattern);
  const patternMode = useEditor((s) => s.design.params.patternMode);
  const texture = useEditor((s) => s.design.params.texture);
  const back = useEditor((s) => s.design.params.back);
  const update = useEditor((s) => s.update);
  const maxTex = Math.max(0.2, Math.min(1, +(back - 0.6).toFixed(2)));
  const maxDepth = Math.max(0.2, Math.min(2, +(back - 0.6).toFixed(2)));
  const network = pattern !== 'none' && PATTERN_INFO[pattern].network;
  const relief = useFeature('geometry.engrave-emboss');
  const perforated = useFeature('patterns.perforated');
  const release = useRelease((s) => s.state);
  const patterns = PATTERNS.filter((id) => isAvailable(patternFeature(id), release));
  return (
    <div className="space-y-4">
      {style === 'lattice' ? (
        <ParamSlider k="patternScale" label="Lattice cell size" min={3} max={14} step={0.5} hint="The open hexagon lattice is this style's back; other patterns are not added on top." />
      ) : (
        <>
          <div className="space-y-1.5">
            <div className="text-[13px] ink-2">Back pattern</div>
            <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Back pattern">
              {patterns.map((id) => (
                <button key={id} role="radio" aria-checked={pattern === id} title={id === 'none' ? 'None' : PATTERN_INFO[id].label}
                  onClick={() => update((d) => ({ ...d, params: { ...d.params, pattern: id, patternMode: d.params.patternMode === 'perforate' && id !== 'none' && !PATTERN_INFO[id].network ? 'engrave' : d.params.patternMode } }))}
                  className={cx('field flex flex-col items-center gap-0.5 rounded-xl px-0.5 py-2 text-[10px] leading-tight transition-colors',
                    pattern === id ? 'ring-2 ring-inset ring-[var(--color-accent)] !bg-[var(--glass-strong)] text-[var(--ink)]' : 'ink-2')}>
                  <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>{PATTERN_GLYPH[id]}</svg>
                  <span className="w-full truncate text-center">{id === 'none' ? 'None' : PATTERN_INFO[id].label.split(' ')[0]}</span>
                </button>
              ))}
            </div>
          </div>
          {pattern !== 'none' && (
            <>
              {(relief || perforated) && <Segmented label="Pattern geometry" value={patternMode} onChange={(patternMode) => update((d) => ({ ...d, params: { ...d.params, patternMode } }))}
                options={[...(relief ? [{ value: 'engrave' as const, label: 'Engrave' }, { value: 'emboss' as const, label: 'Emboss' }] : []), { value: 'inlay' as const, label: 'Inlay' }, ...(network && perforated ? [{ value: 'perforate' as const, label: 'Perforate' }] : [])]} />}
              {patternMode === 'inlay' && <p className="text-[11.5px] ink-3">A flush inlay in a second filament colour.</p>}
              {patternMode === 'perforate' && <p className="text-[11.5px] ink-3">Cells between the lines are cut through the back. The web and the solid border keep the back in one piece; tiny cells are dropped.</p>}
              <ParamSlider k="patternScale" label="Scale" min={3} max={14} step={0.5} />
              <ParamSlider k="patternLine" label="Line width" min={0.4} max={3} step={0.05} hint="Keep at least 2 extrusion widths (about 0.9 mm with a 0.4 mm nozzle)." />
              <ParamSlider k="patternRotation" label="Rotation" min={-180} max={180} step={1} unit="°" />
              {patternMode !== 'perforate' && <ParamSlider k="patternDepth" label={patternMode === 'emboss' ? 'Height' : 'Depth'} min={0.2} max={patternMode === 'emboss' ? 1.5 : maxDepth} step={0.05} hint={patternMode !== 'emboss' ? `Up to ${maxDepth.toFixed(2)} mm with a ${back.toFixed(1)} mm back.` : undefined} />}
              <ParamSlider k="patternBorder" label="Border clearance" min={1} max={12} step={0.5} />
              {(pattern === 'voronoi' || pattern === 'topographic' || pattern === 'ripple' || pattern === 'gyroid') && <ParamSlider k="patternSeed" label="Random seed" min={0} max={999} step={1} unit="" />}
              {(pattern === 'topographic' || pattern === 'artdeco') && <p className="text-[11.5px] ink-3">Sampled pattern: regenerating takes a few seconds.</p>}
              {accentToggle && <AccentTarget k="pattern" label="Pattern in accent colour" />}
            </>
          )}
        </>
      )}
      <ParamSelect k="texture" label="Physical texture" options={[{ value: 'none', label: 'Smooth' }, { value: 'ribs', label: 'Ribs' }, { value: 'dots', label: 'Dots' }, { value: 'knurl', label: 'Knurl' }]} />
      <LockedGroup ids={['patterns.extended']} title="More back patterns" />
      <LockedGroup ids={['geometry.engrave-emboss']} title="Engraved and raised patterns" />
      <LockedGroup ids={['effects.carbon-fiber', 'effects.galaxy', 'effects.starry', 'effects.diamond']} title="Premium surface effects" />
      {texture !== 'none' && relief && <ParamSlider k="textureDepth" label="Texture depth" min={0.2} max={maxTex} step={0.05} hint={maxTex < 1 ? `Up to ${maxTex.toFixed(2)} mm with a ${back.toFixed(1)} mm back.` : undefined} />}
    </div>
  );
}

const CAMERA_SHAPE_OPTIONS: { id: CameraShape; label: string; icon: ReactNode }[] = [
  { id: 'match', label: 'Fit', icon: <rect x="5" y="6" width="14" height="12" rx="4" /> },
  { id: 'rectangle', label: 'Rectangle', icon: <rect x="4" y="7" width="16" height="10" rx="1.5" /> },
  { id: 'square', label: 'Square', icon: <rect x="6" y="6" width="12" height="12" rx="1.5" /> },
  { id: 'circle', label: 'Circle', icon: <circle cx="12" cy="12" r="7" /> },
  { id: 'pill', label: 'Pill', icon: <rect x="3.5" y="8" width="17" height="8" rx="4" /> },
  { id: 'triangle', label: 'Triangle', icon: <path d="M4.5 6.5h15L12 19.5z" strokeLinejoin="round" /> },
  { id: 'hexagon', label: 'Hexagon', icon: <path d="M12 4.5l6.5 3.75v7.5L12 19.5l-6.5-3.75v-7.5z" strokeLinejoin="round" /> },
];

/** Camera opening: single shaped opening or separate lens holes, plus lip/clearance. */
export function CameraControls() {
  const shape = useEditor((s) => s.design.params.cameraShape);
  const opening = useEditor((s) => s.design.params.cameraOpening);
  const { set: setP, rejected } = useGuardedParams();
  const angular = shape === 'rectangle' || shape === 'square' || shape === 'triangle' || shape === 'hexagon';
  const design = useEditor((s) => s.design);
  // shapes that would collide with outside lenses / flash / sensors, run off the back or leave unprintable walls
  const availability = useMemo(() => {
    try { return cameraShapeAvailability(design, findPhone(design.phoneId), findMaterial(design.materialId), findPrinter(design.printerId)); } catch { return null; }
  }, [design]);
  const modes = useMemo(() => {
    try { return cameraModeAvailability(design, findPhone(design.phoneId), findMaterial(design.materialId), findPrinter(design.printerId)); } catch { return null; }
  }, [design]);
  const modeOff = (m: 'single' | 'separate') => !!modes && !modes[m].available && opening !== m;
  const currentBlocked = availability && availability[shape] && !availability[shape].available ? availability[shape].reason ?? 'Not compatible with this phone.' : null;
  return (
    <div className="space-y-4">
      <Segmented label="Opening" value={opening} onChange={(cameraOpening) => setP({ cameraOpening })}
        options={([['single', 'One opening'], ['separate', 'Separate lenses']] as const).map(([value, label]) => ({ value, label, disabled: modeOff(value), title: modeOff(value) ? `${label}: ${modes?.[value].reason ?? 'not compatible with this phone'}` : undefined }))} />
      {modes && !modes.separate.available && opening !== 'separate' && <p className="text-[11px] ink-3">Separate lenses do not fit this phone: {modes.separate.reason}</p>}
      <div className="space-y-1.5">
        <div className="text-[13px] ink-2">{opening === 'separate' ? 'Surround shape' : 'Opening shape'}</div>
        <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Camera shape">
          {CAMERA_SHAPE_OPTIONS.map((o) => {
            const av = availability?.[o.id];
            const off = !!av && !av.available && shape !== o.id;
            return (
            <button key={o.id} role="radio" aria-checked={shape === o.id} aria-disabled={off} disabled={off} data-testid={`camera-shape-${o.id}`}
              title={off ? `${o.label}: ${av?.reason ?? 'not compatible with this phone'}` : o.label} onClick={() => setP({ cameraShape: o.id })}
              className={cx('field flex flex-col items-center gap-0.5 rounded-xl py-2 text-[10.5px] transition-colors',
                shape === o.id ? 'ring-2 ring-inset ring-[var(--color-accent)] !bg-[var(--glass-strong)] text-[var(--ink)]' : 'ink-2', off && 'cursor-not-allowed opacity-35')}>
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>{o.icon}</svg>
              {o.label}
            </button>
            );
          })}
        </div>
        {availability && Object.values(availability).some((a) => !a.available) && (
          <p className="text-[11px] ink-3">Dimmed shapes do not fit this phone's camera layout. Hover them for the reason.</p>
        )}
        {rejected && <p data-testid="camera-edit-rejected" role="status" className="text-[11.5px] text-[var(--color-bad)]">Change not applied: {rejected}</p>}
        {currentBlocked && <p data-testid="camera-conflict" className="text-[11.5px] text-[var(--color-bad)]">The selected shape does not fit: {currentBlocked}</p>}
      </div>
      {angular && <ParamSlider k="cameraCornerRadius" label="Corner rounding" min={0} max={12} step={0.5} onSet={setP} />}
      <p className="text-[11.5px] ink-3">
        {opening === 'separate'
          ? 'Each lens gets its own hole. The camera bump sits in a pocket inside the case, and a raised surround is added outside where the back is too thin to cover it.'
          : 'Every shape is sized to fully enclose the camera plus clearance, so the case always clears the lenses. Large shapes are trimmed at the edge of the back.'}
      </p>
      <ParamSlider k="cameraProtection" label={opening === 'separate' ? 'Surround height above lenses' : 'Lip above lenses'} min={0} max={2} step={0.05} onSet={setP} />
      <ParamSlider k="cameraClearance" label="Clearance around camera" min={0.2} max={3} step={0.05} onSet={setP} />
      <ParamSlider k="cameraRingWidth" label={opening === 'separate' ? 'Surround margin' : 'Ring width'} min={0.8} max={4} step={0.1} onSet={setP} />
      <AccentTarget k="camera" label="Accent colour" />
    </div>
  );
}

/** Construction / removal controls (material-aware). */
export function ConstructionControls({ compact }: { compact?: boolean }) {
  const { construction: k, set, setRelief } = useConstruction();
  const resolved = useEditor((s) => s.geometry?.construction);
  const rigid = resolved?.mode === 'rigid';
  const reliefActive = !!resolved && resolved.relief !== 'none';
  const lipOverhang = useEditor((s) => s.design.params.lipOverhang);
  const maxLip = findMaterial(useEditor((s) => s.design.materialId)).maxLipOverhang;
  const lipCapped = rigid && k.lip === 'auto' && lipOverhang > maxLip ? maxLip.toFixed(2) : null;
  return (
    <div className="space-y-4">
      {!compact && (
        <Segmented label="Construction mode" value={k.mode} onChange={(mode) => set({ mode })}
          options={[{ value: 'auto', label: 'From material' }, { value: 'flexible', label: 'Flexible' }, { value: 'rigid', label: 'Rigid' }]} />
      )}
      <Segmented label="Button handling" value={k.buttons} onChange={(buttons) => set({ buttons })}
        options={[{ value: 'auto', label: 'Auto' }, { value: 'covers', label: 'Covers' }, { value: 'cutouts', label: 'Cutouts' }]} />
      <Segmented label="Retaining lip" value={k.lip} onChange={(lip) => set({ lip })}
        options={[{ value: 'auto', label: 'Auto' }, { value: 'continuous', label: 'Full' }, { value: 'partial', label: 'Partial' }, { value: 'interrupted', label: 'Split' }]} />
      {resolved?.cornerRelief && (
        <div className="space-y-1.5">
          <Segmented label="Hold in hard materials" value={k.retention ?? 'auto'} onChange={(retention) => set({ retention: retention === 'auto' ? undefined : retention })}
            options={[{ value: 'auto', label: 'Fixed lips' }, { value: 'spring-arms', label: 'Spring arms (experimental)' }]} />
          {k.retention === 'spring-arms' && <p className="text-[11.5px] ink-3">{resolved.springArms ? 'Two arms in the long sides flex each time the phone goes in or out. PLA can tire and crack. Not tested on a print. The slots show on the back.' : 'There is no room for the arms on this phone with these buttons and walls. The case uses fixed lips.'}</p>}
        </div>
      )}
      <div className={cx('space-y-4 rounded-2xl p-3', rigid ? 'bg-[var(--color-accent)]/8 ring-1 ring-[var(--color-accent)]/25' : 'field')}>
        <div className="flex items-center justify-between text-[13px] font-medium">
          Removal relief
          <span className="text-[11px] font-normal ink-3">{resolved ? (resolved.relief === 'none' ? 'off' : `active · ${resolved.relief}`) : ''}</span>
        </div>
        <Select label="Slot position" value={k.relief.position} onChange={(position) => setRelief({ position })}
          options={[{ value: 'auto', label: 'Automatic (from material)' }, { value: 'volume', label: 'Volume buttons' }, { value: 'power', label: 'Power button' }, { value: 'both', label: 'Both sides' }, { value: 'none', label: 'None' }]} />
        {resolved && !reliefActive && (
          <p className="text-[11.5px] ink-3">
            {k.relief.position === 'none' ? 'Relief is switched off.' : k.relief.position === 'auto' ? 'Not needed: this material is flexible enough to stretch over the phone. Pick a slot position to add one anyway.' : 'This phone has no buttons on that side to open up.'}
          </p>
        )}
        <div className={cx('space-y-4', !reliefActive && 'pointer-events-none opacity-40')} aria-disabled={!reliefActive}>
          <Slider label="Slot length margin" value={k.relief.margin} min={0} max={20} step={0.5} onChange={(margin) => setRelief({ margin }, 'margin')} hint="Extra opening beyond the buttons on each end." />
          <Slider label="Slot depth" value={k.relief.depth * 100} min={20} max={100} step={1} unit="%" onChange={(v) => setRelief({ depth: v / 100 }, 'depth')} hint="Share of the sidewall height that is opened." />
          <Slider label="Edge radius" value={k.relief.edgeRadius} min={0.3} max={6} step={0.1} onChange={(edgeRadius) => setRelief({ edgeRadius }, 'radius')} hint="Larger radii reduce stress concentrations." />
          <Toggle label="Local reinforcement" hint="Thickens the frame next to the openings." checked={k.relief.reinforcement} onChange={(reinforcement) => setRelief({ reinforcement })} />
        </div>
        <div className={cx('space-y-4', !rigid && 'pointer-events-none opacity-40')} aria-disabled={!rigid}>
          <Toggle label="Removal notch" hint={rigid ? 'Finger access to lift the phone out.' : 'Only used in rigid construction.'} checked={k.relief.notch} onChange={(notch) => setRelief({ notch })} />
          {k.relief.notch && <Slider label="Notch width" value={k.relief.notchWidth} min={6} max={20} step={0.5} onChange={(notchWidth) => setRelief({ notchWidth }, 'notch')} />}
        </div>
      </div>
      <ParamSlider k="clearanceAdjust" label="Fit clearance adjustment" min={-0.3} max={0.6} step={0.05} hint="Added to the material's recommended clearance." />
      <ParamSlider k="lipOverhang" label="Lip overhang" min={0} max={3} step={0.1}
        hint={lipCapped ? `Capped to ${lipCapped} mm for this rigid material while the lip is on Auto.` : 'How far the lip reaches over the screen edge.'} />
    </div>
  );
}

export function ConstructionSummary() {
  const r = useEditor((s) => s.geometry?.construction);
  if (!r) return null;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5 text-[11px]">
        <span className={cx('rounded-full px-2 py-0.5 font-medium', r.mode === 'rigid' ? 'bg-[var(--color-accent)]/15 text-[var(--color-accent)]' : 'bg-[var(--color-ok)]/15 text-[var(--color-ok)]')}>{r.mode} mode{r.modeSource === 'material' ? ' · from material' : ' · manual'}</span>
        <span className="field rounded-full px-2 py-0.5 ink-2">buttons: {r.buttons}</span>
        <span className="field rounded-full px-2 py-0.5 ink-2">lip: {r.lip}</span>
        <span className="field rounded-full px-2 py-0.5 ink-2">relief: {r.relief}</span>
        <span className="field rounded-full px-2 py-0.5 ink-2">clearance {r.clearance.toFixed(2)} mm</span>
      </div>
      {r.notes.map((n, i) => <p key={i} className="text-[12px] leading-relaxed ink-2">{n}</p>)}
    </div>
  );
}
