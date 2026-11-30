'use client';
/** Store-bound controls shared by the category panels and the context-sensitive properties panel. */
import type { ReactNode } from 'react';
import { Info } from 'lucide-react';
import { useEditor } from '@/store/editor';
import type { CaseParams, Construction } from '@/types/design';
import { Segmented, Slider, Toggle, Select, cx } from '@/components/glass-ui';
import { findMaterial } from '@/data/registry';

type NumKeys = { [K in keyof CaseParams]: CaseParams[K] extends number ? K : never }[keyof CaseParams];
type StrKeys = { [K in keyof CaseParams]: CaseParams[K] extends string ? K : never }[keyof CaseParams];

export function ParamSlider({ k, label, min, max, step = 0.1, unit = 'mm', hint }: { k: NumKeys; label: string; min: number; max: number; step?: number; unit?: string; hint?: string }) {
  const value = useEditor((s) => s.design.params[k]);
  const update = useEditor((s) => s.update);
  return <Slider label={label} value={value} min={min} max={max} step={step} unit={unit} hint={hint}
    onChange={(v) => update((d) => ({ ...d, params: { ...d.params, [k]: v } }), `param:${k}`)} />;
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
  const maxTex = Math.max(0.2, Math.min(1, +(back - 0.6).toFixed(2)));
  return (
    <div className="space-y-4">
      {style === 'lattice' ? (
        <>
          <ParamSlider k="patternScale" label="Lattice cell size" min={3} max={14} step={0.5} hint="The open hexagon lattice is this style's back; other patterns are not added on top." />
        </>
      ) : (
        <>
          <ParamSelect k="pattern" label="Back pattern" options={[{ value: 'none', label: 'None' }, { value: 'hex', label: 'Hexagon' }, { value: 'diamond', label: 'Diamond' }, { value: 'waves', label: 'Waves' }]} />
          {pattern !== 'none' && (
            <>
              <ParamSlider k="patternScale" label="Pattern scale" min={3} max={14} step={0.5} />
              <ParamSegmented k="patternMode" label="Pattern geometry" options={[{ value: 'inlay', label: 'Inlay' }, { value: 'engrave', label: 'Engrave' }, { value: 'emboss', label: 'Emboss' }]} />
              {patternMode === 'inlay' && <p className="text-[11.5px] ink-3">Inlays need a second filament colour; they are flush and exported as their own 3MF object.</p>}
              {accentToggle && <AccentTarget k="pattern" label="Pattern in accent colour" />}
            </>
          )}
        </>
      )}
      <ParamSelect k="texture" label="Physical texture" options={[{ value: 'none', label: 'Smooth' }, { value: 'ribs', label: 'Ribs' }, { value: 'dots', label: 'Dots' }, { value: 'knurl', label: 'Knurl' }]} />
      {texture !== 'none' && <ParamSlider k="textureDepth" label="Texture depth" min={0.2} max={maxTex} step={0.05} hint={maxTex < 1 ? `Up to ${maxTex.toFixed(2)} mm with a ${back.toFixed(1)} mm back.` : undefined} />}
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
