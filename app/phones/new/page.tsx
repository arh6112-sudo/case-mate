'use client';
/**
 * Custom phone editor: create a profile for an unsupported phone, or duplicate and modify an existing one.
 * Live orthographic drawings + a live 3D case preview. Custom profiles are always 'demonstration' level.
 */
import { Suspense, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { Plus, Trash2, Download, Upload, Save, Play } from 'lucide-react';
import { PageShell } from '@/components/navigation/SiteNav';
import { Badge, Button, Section, Select, cx } from '@/components/glass-ui';
import { Note } from '@/components/panels/controls';
import { getPhones, writeCustom } from '@/data/registry';
import { builtinPhones } from '@/data/phones';
import { createDefaultDesign } from '@/data/defaults';
import { generateGeometry } from '@/services/geometryClient';
import { hardwareErrors, hardwareParts, MEASURING_GUIDE, validatePhoneProfile } from '@/engine/validation/phoneProfile';
import { modifyAndOpen } from '@/store/openInStudio';
import { saveBlob } from '@/services/download';
import { useFeature } from '@/store/release';
import { LockedNotice } from '@/components/release';
import type { PhoneProfile, PhoneButton, BottomFeature } from '@/types/profiles';
import type { EngineResult } from '@/types/engine';
import { load } from '@/services/load';

const CaseScene = dynamic(() => load(() => import('@/components/editor/CaseScene')), { ssr: false });

const BUTTON_KINDS: PhoneButton['kind'][] = ['power', 'volume-up', 'volume-down', 'volume-rocker', 'action', 'camera-control', 'alert-slider'];
const PORT_KINDS: BottomFeature['kind'][] = ['usb-c', 'speaker', 'microphone', 'sim-tray'];
const FEATURE_KINDS: BackFeature['kind'][] = ['flash', 'sensor', 'microphone', 'lens'];
type BackFeature = NonNullable<PhoneProfile['backFeatures']>[number];
type LensSpec = NonNullable<PhoneProfile['camera']['lenses']>[number];

function blank(): PhoneProfile {
  return {
    id: `custom-phone-${Date.now().toString(36)}`, brand: 'Custom', model: 'My phone', year: new Date().getFullYear(), verification: 'demonstration', custom: true,
    sourceNote: 'User-entered profile. Not verified.',
    body: { width: 72, height: 150, thickness: 8.2, cornerRadius: 10, edgeRadius: 1.6 },
    camera: { u: -18, v: 55, width: 30, height: 32, cornerRadius: 8, bump: 2.2 },
    buttons: [{ id: 'pwr', kind: 'power', side: 'right', fromTop: 40, length: 15, height: 2.6 }, { id: 'vol', kind: 'volume-rocker', side: 'left', fromTop: 45, length: 22, height: 2.6 }],
    bottom: [{ id: 'usb', kind: 'usb-c', x: 0, width: 9.2, height: 3.6 }],
    tolerance: 0.15, uncertainty: 0.2, sources: [],
  };
}

function Num({ label, value, onChange, step = 0.1, unit = 'mm', min }: { label: string; value: number; onChange: (v: number) => void; step?: number; unit?: string; min?: number }) {
  return (
    <label className="flex flex-col gap-1 text-[11.5px] ink-3">{label}
      <span className="flex items-center gap-1">
        <input type="number" step={step} min={min} value={Number.isFinite(value) ? +value.toFixed(3) : ''} onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value))}
          className="field h-8 w-full min-w-0 rounded-lg px-2 text-[13px] tabular-nums text-[var(--ink)] outline-none" />
        {unit && <span className="shrink-0">{unit}</span>}
      </span>
    </label>
  );
}

/** Orthographic drawings derived directly from the profile numbers (back, side and bottom views). */
function Drawings({ p }: { p: PhoneProfile }) {
  const { width: W, height: H, thickness: T, cornerRadius: R } = p.body;
  if (![W, H, T, R].every((v) => Number.isFinite(v) && v > 0)) return <p className="text-[12px] ink-3">Enter valid body dimensions to see the drawings.</p>;
  const c = p.camera;
  const pad = 6;
  const parts = Number.isFinite(c.width) ? hardwareParts(p) : [];
  const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 0.4 } as const;
  return (
    <div className="grid grid-cols-[auto_auto_1fr] items-start gap-4 ink-2">
      <figure>
        <svg viewBox={`${-W / 2 - pad} ${-H / 2 - pad} ${W + 2 * pad} ${H + 2 * pad}`} className="h-64" aria-label="Back view">
          <rect x={-W / 2} y={-H / 2} width={W} height={H} rx={Math.min(R, W / 2)} {...stroke} />
          <rect x={c.u - c.width / 2} y={-c.v - c.height / 2} width={c.width} height={c.height} rx={Math.min(c.cornerRadius, c.width / 2, c.height / 2)} fill="currentColor" fillOpacity={0.12} stroke="var(--color-accent)" strokeWidth={0.5} />
          {parts.map((h) => (
            <g key={h.id}>
              <circle cx={h.u} cy={-h.v} r={h.d / 2} {...stroke} fill={h.kind === 'lens' ? 'none' : 'currentColor'} fillOpacity={h.kind === 'lens' ? 0 : 0.4} />
              <text x={h.u} y={-h.v + 0.9} fontSize={2.6} textAnchor="middle" fill="currentColor">{h.id.replace('lens-', 'L').replace('flash-', 'F').replace('sensor-', 'S').replace('mic-', 'M')}</text>
            </g>
          ))}
          {/* buttons seen from the back: left side of the screen is the RIGHT edge of the back */}
          {p.buttons.map((b) => <rect key={b.id} x={b.side === 'left' ? W / 2 : -W / 2 - 1.2} y={-H / 2 + b.fromTop - b.length / 2} width={1.2} height={b.length} fill="var(--color-accent)" />)}
          {p.magnetCenter && <circle cx={p.magnetCenter[0]} cy={-p.magnetCenter[1]} r={25.5} fill="none" stroke="currentColor" strokeWidth={0.3} strokeDasharray="2 2" />}
        </svg>
        <figcaption className="text-center text-[10.5px] ink-3">Back</figcaption>
      </figure>
      <figure>
        <svg viewBox={`${-T / 2 - pad - (c.bump || 0)} ${-H / 2 - pad} ${T + 2 * pad + (c.bump || 0)} ${H + 2 * pad}`} className="h-64" aria-label="Side view">
          <rect x={-T / 2} y={-H / 2} width={T} height={H} rx={Math.min(p.body.edgeRadius, T / 2)} {...stroke} />
          {c.bump > 0 && <rect x={-T / 2 - c.bump} y={-c.v - c.height / 2} width={c.bump} height={c.height} fill="var(--color-accent)" fillOpacity={0.5} />}
          {p.buttons.filter((b) => b.side === 'right').map((b) => <rect key={b.id} x={-b.height / 2} y={-H / 2 + b.fromTop - b.length / 2} width={b.height} height={b.length} fill="var(--color-accent)" />)}
        </svg>
        <figcaption className="text-center text-[10.5px] ink-3">Right side</figcaption>
      </figure>
      <figure className="self-end">
        <svg viewBox={`${-W / 2 - pad} ${-T / 2 - pad} ${W + 2 * pad} ${T + 2 * pad}`} className="w-full max-w-[260px]" aria-label="Bottom view">
          <rect x={-W / 2} y={-T / 2} width={W} height={T} rx={Math.min(p.body.edgeRadius, T / 2)} {...stroke} />
          {p.bottom.map((f) => <rect key={f.id} x={f.x - f.width / 2} y={-f.height / 2} width={f.width} height={f.height} rx={Math.min(f.height / 2, f.width / 2)} fill={f.kind === 'usb-c' ? 'var(--color-accent)' : 'currentColor'} fillOpacity={f.kind === 'usb-c' ? 1 : 0.4} />)}
        </svg>
        <figcaption className="text-center text-[10.5px] ink-3">Bottom (screen up)</figcaption>
      </figure>
    </div>
  );
}

/**
 * Explicit hardware editing: every lens, flash, sensor and microphone is a separate component with its own centre,
 * diameter and protrusion. This is the ONLY place hardware positions change; case customisation never moves them.
 * Conflicts for a component (overlap, off the back, straddling the island edge) are shown on its row.
 */
function HardwareEditor({ p, set }: { p: PhoneProfile; set: (v: Partial<PhoneProfile>) => void }) {
  const ids = hardwareParts(p);
  const errors = hardwareErrors(p);
  const rowErrors = (id: string) => errors.filter((e) => new RegExp(`(^|\\s)${id}(\\s|$)`).test(e));
  const lenses = p.camera.lenses ?? [];
  const feats = p.backFeatures ?? [];
  const setLens = (i: number, v: Partial<LensSpec>) => set({ camera: { ...p.camera, lenses: lenses.map((x, j) => (j === i ? { ...x, ...v } : x)) } });
  const setFeat = (i: number, v: Partial<BackFeature>) => set({ backFeatures: feats.map((x, j) => (j === i ? { ...x, ...v } : x)) });
  // removing / adding renumbers by the ordering rule, so drop explicit ids
  const strip = <T extends { id?: string }>(xs: T[]) => xs.map(({ id: _id, ...rest }) => rest as T);
  const row = (key: string, id: string, title: string, fields: React.ReactNode, onRemove: () => void) => (
    <div key={key} className="field space-y-1 rounded-xl p-2">
      <div className="flex items-end gap-2">
        <span className="mb-2 w-16 shrink-0 text-[11.5px] font-semibold ink-2" title={title}>{id}</span>
        <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-4">{fields}</div>
        <button aria-label={`Remove ${id}`} onClick={onRemove} className="mb-1.5 ink-3 hover:text-[var(--ink)]"><Trash2 size={15} /></button>
      </div>
      {rowErrors(id).map((e, k) => <p key={k} className="text-[11.5px] text-[var(--color-bad)]">{e}</p>)}
    </div>
  );
  return (
    <div className="space-y-3">
      <div className="text-[12px] ink-2">Lenses on the camera {p.camera.layout === 'rings' ? 'cluster' : 'island'} <span className="ink-3">{lenses.length ? '' : '(estimated from the island until you add one)'}</span></div>
      <div className="space-y-2">
        {lenses.map((l, i) => row(`l${i}`, ids[i]?.id ?? `lens-${i + 1}`, 'Lens', (
          <>
            <Num label="Right (u)" value={l.u} onChange={(u) => setLens(i, { u })} />
            <Num label="Up (v)" value={l.v} onChange={(v) => setLens(i, { v })} />
            <Num label="Diameter" value={l.d} onChange={(d) => setLens(i, { d })} />
            <Num label="Protrusion" value={l.protrusion ?? p.camera.bump} step={0.05} onChange={(protrusion) => setLens(i, { protrusion })} />
          </>
        ), () => set({ camera: { ...p.camera, lenses: strip(lenses.filter((_, j) => j !== i)) } })))}
        <Button size="sm" variant="ghost" onClick={() => set({ camera: { ...p.camera, lenses: [...strip(lenses), { u: p.camera.u, v: p.camera.v, d: 10, protrusion: p.camera.bump }] } })}><Plus size={14} />Add lens</Button>
      </div>
      <div className="text-[12px] ink-2">Flash, sensors, microphones and lenses outside the island</div>
      <div className="space-y-2">
        {feats.map((f, i) => row(`f${i}`, ids[ids.length - feats.length + i]?.id ?? f.kind, f.kind, (
          <>
            <label className="flex flex-col gap-1 text-[11.5px] ink-3">Type
              <select value={f.kind} onChange={(e) => set({ backFeatures: strip(feats.map((x, j) => (j === i ? { ...x, kind: e.target.value as BackFeature['kind'] } : x))) })}
                className="field h-8 rounded-lg px-1 text-[12.5px] text-[var(--ink)] outline-none">{FEATURE_KINDS.map((k) => <option key={k}>{k}</option>)}</select>
            </label>
            <Num label="Right (u)" value={f.u} onChange={(u) => setFeat(i, { u })} />
            <Num label="Up (v)" value={f.v} onChange={(v) => setFeat(i, { v })} />
            <Num label="Diameter" value={f.d} onChange={(d) => setFeat(i, { d })} />
            <Num label="Protrusion" value={f.protrusion ?? (f.kind === 'lens' ? p.camera.bump : 0)} step={0.05} onChange={(protrusion) => setFeat(i, { protrusion })} />
          </>
        ), () => set({ backFeatures: strip(feats.filter((_, j) => j !== i)) })))}
        <Button size="sm" variant="ghost" onClick={() => set({ backFeatures: [...strip(feats), { kind: 'flash', u: p.camera.u + p.camera.width / 2 + 5, v: p.camera.v, d: 4.5, protrusion: 0 }] })}><Plus size={14} />Add flash / sensor / mic</Button>
      </div>
    </div>
  );
}

function Editor() {
  const router = useRouter();
  const params = useSearchParams();
  const [p, setP] = useState<PhoneProfile>(blank);
  const [sourceId, setSourceId] = useState('');
  const [result, setResult] = useState<EngineResult | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const phones = useMemo(() => getPhones(), []);
  useEffect(() => {
    const from = params.get('from');
    const src = from ? getPhones().find((x) => x.id === from) : null;
    if (src) setP(src.custom ? { ...src } : { ...src, id: `custom-${src.id}-${Date.now().toString(36)}`, model: `${src.model} (custom)`, verification: 'demonstration', custom: true, sourceNote: `Duplicated from ${src.brand} ${src.model}. User-modified, not verified.` });
  }, [params]);
  const check = useMemo(() => validatePhoneProfile(p), [p]);
  const design = useMemo(() => createDefaultDesign({ phoneId: p.id }), [p.id]);
  useEffect(() => {
    if (!check.profile || check.errors.length) return;
    const t = setTimeout(() => { generateGeometry(design, check.profile!).then((r) => r && setResult(r)).catch(() => setResult(null)); }, 350);
    return () => clearTimeout(t);
  }, [check, design]);

  const set = (v: Partial<PhoneProfile>) => { setP({ ...p, ...v }); setSaved(null); };
  const body = (k: keyof PhoneProfile['body'], v: number) => set({ body: { ...p.body, [k]: v } });
  const cam = (k: keyof PhoneProfile['camera'], v: number) => set({ camera: { ...p.camera, [k]: v } });
  const duplicate = (id: string) => {
    setSourceId(id);
    const src = phones.find((x) => x.id === id);
    if (src) set({ ...src, id: `custom-${src.id}-${Date.now().toString(36)}`, model: `${src.model} (custom)`, verification: 'demonstration', custom: true, sourceNote: `Duplicated from ${src.brand} ${src.model}. User-modified, not verified.` });
  };
  const save = () => {
    if (!check.profile || check.errors.length) return;
    const others = getPhones().filter((x) => x.custom && x.id !== p.id && !builtinPhones.some((b) => b.id === x.id));
    const r = writeCustom('phones', [...others, { ...check.profile, verification: 'demonstration', custom: true }]);
    setSaved(r.ok ? 'Saved to this browser.' : `Could not save: ${r.error}`);
  };
  const exportJson = () => saveBlob(JSON.stringify({ format: 'casestudio.phone', version: 1, profile: p }, null, 2), `${p.id}.phone.json`, 'application/json', 'export.phone-profile');
  const importJson = async (f: File) => {
    setImportError(null);
    if (f.size > 200_000) { setImportError('File is too large for a phone profile.'); return; }
    try {
      const json = JSON.parse(await f.text());
      const r = validatePhoneProfile({ ...(json.profile ?? json), verification: 'demonstration', custom: true });
      if (!r.profile) { setImportError(r.errors.join('\n')); return; }
      setP(r.profile);
    } catch (e) { setImportError(`Invalid JSON: ${(e as Error).message}`); }
  };

  const list = <T extends { id: string }>(items: T[], k: 'buttons' | 'bottom', render: (it: T, upd: (v: Partial<T>) => void) => React.ReactNode, add: () => T) => (
    <div className="space-y-2">
      {items.map((it, i) => (
        <div key={it.id + i} className="field flex items-end gap-2 rounded-xl p-2">
          <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-4">{render(it, (v) => set({ [k]: items.map((x, j) => (j === i ? { ...x, ...v } : x)) } as Partial<PhoneProfile>))}</div>
          <button aria-label="Remove" onClick={() => set({ [k]: items.filter((_, j) => j !== i) } as Partial<PhoneProfile>)} className="mb-1.5 ink-3 hover:text-[var(--ink)]"><Trash2 size={15} /></button>
        </div>
      ))}
      <Button size="sm" variant="ghost" onClick={() => set({ [k]: [...items, add()] } as Partial<PhoneProfile>)}><Plus size={14} />Add</Button>
    </div>
  );

  return (
    <PageShell title="Custom phone" subtitle="Enter a phone that is not in the library, or duplicate and adjust an existing profile. Custom profiles are never marked as verified."
      actions={<div className="flex flex-wrap gap-2">
        <Button onClick={exportJson}><Download size={14} />Export</Button>
        <label className="field inline-flex h-9 cursor-pointer items-center gap-2 rounded-full px-4 text-sm font-medium"><Upload size={14} />Import
          <input type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importJson(f); e.target.value = ''; }} />
        </label>
        <Button variant="primary" disabled={!check.profile || check.errors.length > 0} onClick={save}><Save size={14} />Save profile</Button>
      </div>}>
      <div className="grid gap-5 xl:grid-cols-[1fr_1fr]">
        <div className="space-y-5">
          <section className="glass space-y-4 rounded-[24px] p-5">
            <Select label="Start from an existing phone (optional)" value={sourceId} onChange={duplicate}
              options={[{ value: '', label: 'Blank profile' }, ...phones.map((x) => ({ value: x.id, label: `${x.brand} ${x.model}` }))]} />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <label className="col-span-1 flex flex-col gap-1 text-[11.5px] ink-3">Brand<input value={p.brand} onChange={(e) => set({ brand: e.target.value })} className="field h-8 rounded-lg px-2 text-[13px] text-[var(--ink)] outline-none" /></label>
              <label className="col-span-1 flex flex-col gap-1 text-[11.5px] ink-3 sm:col-span-2">Model<input value={p.model} onChange={(e) => set({ model: e.target.value })} className="field h-8 rounded-lg px-2 text-[13px] text-[var(--ink)] outline-none" /></label>
              <Num label="Year" value={p.year} step={1} unit="" onChange={(v) => set({ year: Math.round(v) })} />
              <label className="col-span-2 flex flex-col gap-1 text-[11.5px] ink-3">Variant<input value={p.variant ?? ''} onChange={(e) => set({ variant: e.target.value || undefined })} className="field h-8 rounded-lg px-2 text-[13px] text-[var(--ink)] outline-none" /></label>
              <Num label="Measurement uncertainty ±" value={p.uncertainty ?? 0.2} step={0.05} onChange={(v) => set({ uncertainty: v })} />
            </div>
          </section>
          <section className="glass space-y-3 rounded-[24px] p-5">
            <Section title="Body"><p className="text-[11.5px] ink-3">{MEASURING_GUIDE.body}</p></Section>
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
              <Num label="Width" value={p.body.width} onChange={(v) => body('width', v)} />
              <Num label="Height" value={p.body.height} onChange={(v) => body('height', v)} />
              <Num label="Thickness" value={p.body.thickness} step={0.05} onChange={(v) => body('thickness', v)} />
              <Num label="Corner radius" value={p.body.cornerRadius} onChange={(v) => body('cornerRadius', v)} />
              <Num label="Edge radius" value={p.body.edgeRadius} onChange={(v) => body('edgeRadius', v)} />
            </div>
            <p className="text-[11.5px] ink-3">{MEASURING_GUIDE.corner}</p>
          </section>
          <section className="glass space-y-3 rounded-[24px] p-5">
            <Section title="Camera"><p className="text-[11.5px] ink-3">{MEASURING_GUIDE.camera}</p></Section>
            <div className="grid grid-cols-3 gap-3">
              <Num label="Centre right (u)" value={p.camera.u} onChange={(v) => cam('u', v)} />
              <Num label="Centre up (v)" value={p.camera.v} onChange={(v) => cam('v', v)} />
              <Num label="Bump height" value={p.camera.bump} step={0.05} onChange={(v) => cam('bump', v)} />
              <Num label="Island width" value={p.camera.width} onChange={(v) => cam('width', v)} />
              <Num label="Island height" value={p.camera.height} onChange={(v) => cam('height', v)} />
              <Num label="Island corner radius" value={p.camera.cornerRadius} onChange={(v) => cam('cornerRadius', v)} />
            </div>
            <label className="flex flex-col gap-1 text-[11.5px] ink-3">Camera structure
              <select value={p.camera.layout ?? 'island'} onChange={(e) => set({ camera: { ...p.camera, layout: e.target.value as 'island' | 'rings' } })}
                className="field h-8 rounded-lg px-1 text-[12.5px] text-[var(--ink)] outline-none">
                <option value="island">Lenses on a raised island / plateau</option>
                <option value="rings">Separate protruding lens rings (no island)</option>
              </select>
            </label>
            <HardwareEditor p={p} set={set} />
            <p className="text-[11.5px] ink-3">{MEASURING_GUIDE.hardware}</p>
          </section>
          <section className="glass space-y-3 rounded-[24px] p-5">
            <Section title="Buttons"><p className="text-[11.5px] ink-3">{MEASURING_GUIDE.buttons}</p></Section>
            {list(p.buttons, 'buttons', (b, upd) => (
              <>
                <label className="flex flex-col gap-1 text-[11.5px] ink-3">Type
                  <select value={b.kind} onChange={(e) => upd({ kind: e.target.value as PhoneButton['kind'] })} className="field h-8 rounded-lg px-1 text-[12.5px] text-[var(--ink)] outline-none">{BUTTON_KINDS.map((k) => <option key={k}>{k}</option>)}</select>
                </label>
                <label className="flex flex-col gap-1 text-[11.5px] ink-3">Side
                  <select value={b.side} onChange={(e) => upd({ side: e.target.value as PhoneButton['side'] })} className="field h-8 rounded-lg px-1 text-[12.5px] text-[var(--ink)] outline-none"><option value="left">left</option><option value="right">right</option></select>
                </label>
                <Num label="From top" value={b.fromTop} onChange={(v) => upd({ fromTop: v })} />
                <Num label="Length" value={b.length} onChange={(v) => upd({ length: v })} />
              </>
            ), () => ({ id: `b${Date.now().toString(36)}`, kind: 'power', side: 'right', fromTop: 40, length: 12, height: 2.6 }))}
          </section>
          <section className="glass space-y-3 rounded-[24px] p-5">
            <Section title="Bottom openings"><p className="text-[11.5px] ink-3">{MEASURING_GUIDE.ports}</p></Section>
            {list(p.bottom, 'bottom', (f, upd) => (
              <>
                <label className="flex flex-col gap-1 text-[11.5px] ink-3">Type
                  <select value={f.kind} onChange={(e) => upd({ kind: e.target.value as BottomFeature['kind'] })} className="field h-8 rounded-lg px-1 text-[12.5px] text-[var(--ink)] outline-none">{PORT_KINDS.map((k) => <option key={k}>{k}</option>)}</select>
                </label>
                <Num label="Centre x" value={f.x} onChange={(v) => upd({ x: v })} />
                <Num label="Width" value={f.width} onChange={(v) => upd({ width: v })} />
                <Num label="Height" value={f.height} onChange={(v) => upd({ height: v })} />
              </>
            ), () => ({ id: `p${Date.now().toString(36)}`, kind: 'speaker', x: 15, width: 10, height: 2.2 }))}
          </section>
        </div>
        <div className="space-y-5 xl:sticky xl:top-24 xl:self-start">
          <section className="glass space-y-3 rounded-[24px] p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold">{p.brand} {p.model}</h2>
              <Badge tone="warn">Demonstration · custom</Badge>
            </div>
            <Drawings p={p} />
          </section>
          <section className="glass relative h-[380px] overflow-hidden rounded-[24px]">
            {check.profile && !check.errors.length
              ? <CaseScene result={result} design={design} phone={check.profile} view={{ autoRotate: true }} layerHeight={0.2} flexible initialView="three-quarter" />
              : <p className="p-5 text-[12.5px] ink-3">Fix the errors to see the 3D case preview.</p>}
          </section>
          <section className={cx('space-y-2 rounded-[24px] p-5', check.errors.length ? 'bg-[var(--color-bad)]/10' : 'glass')}>
            <h2 className="text-[13px] font-semibold">Validation</h2>
            {!check.errors.length && !check.warnings.length && <p className="text-[12.5px] text-[var(--color-ok)]">No impossible or implausible values found.</p>}
            {check.errors.map((e, i) => <p key={i} className="text-[12.5px] text-[var(--color-bad)]">{e}</p>)}
            {check.warnings.map((w, i) => <p key={`w${i}`} className="text-[12.5px] text-[var(--color-warn)]">{w}</p>)}
            {importError && <p className="whitespace-pre-wrap text-[12.5px] text-[var(--color-bad)]">{importError}</p>}
            {saved && <p className="text-[12.5px] text-[var(--color-ok)]">{saved}</p>}
            <Note>Plausible numbers are not verified numbers. Print the calibration coupons before printing a full case from a custom profile.</Note>
            <Button variant="primary" disabled={!saved || saved.startsWith('Could')} onClick={() => { modifyAndOpen((d) => ({ ...d, phoneId: p.id })); router.push('/studio'); }}><Play size={14} />Design a case for this phone</Button>
          </section>
        </div>
      </div>
    </PageShell>
  );
}

export default function CustomPhonePage() {
  const available = useFeature('devices.custom');
  if (!available) return <PageShell title="Custom phone"><LockedNotice id="devices.custom" /></PageShell>;
  return <Suspense fallback={null}><Editor /></Suspense>;
}
