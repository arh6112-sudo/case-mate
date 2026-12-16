'use client';
/**
 * Reference photographs as a measuring aid. A photo has no size of its own: nothing is measured before the user marks a length
 * that was measured on the real phone. Values are taken over only when the user asks for it. Photos stay in this browser tab:
 * they are not uploaded, not saved and not part of the project.
 */
import { useEffect, useRef, useState } from 'react';
import { Trash2, Upload, X } from 'lucide-react';
import { create } from 'zustand';
import { Button, IconButton, Segmented, cx } from '@/components/glass-ui';
import { Modal } from '@/components/glass-ui/Modal';
import { Note } from '@/components/panels/controls';
import { parseNumber } from '@/engine/drawing/edit';
import { moveIsland } from '@/engine/customPhone';
import { photoLength, photoScale, type Pt } from '@/engine/photoScale';
import { editPhone } from '@/store/customPhone';
import type { PhoneProfile } from '@/types/profiles';
import { Pick } from './Field';

const VIEWS = [['rear', 'Rear'], ['front', 'Front'], ['side', 'Side']] as const;
type View = (typeof VIEWS)[number][0];
interface Photo { url: string; w: number; h: number; known: { a: Pt; b: Pt; mm: number } | null; line: { a: Pt; b: Pt } | null }
/** object URLs, for this tab only */
const usePhotos = create<Partial<Record<View, Photo>>>(() => ({}));
const patch = (v: View, p: Partial<Photo>) => usePhotos.setState((s) => (s[v] ? { [v]: { ...s[v]!, ...p } } : {}));

const MAX_BYTES = 25e6;

/** what a measured length can be used for, per view */
function targets(view: View, p: PhoneProfile): [string, string, (mm: number) => string | null][] {
  const W = p.body.width, H = p.body.height;
  const r1 = (v: number) => Math.round(v * 10) / 10;
  if (view === 'front') return [['corner', 'Corner radius', (mm) => editPhone((x) => ({ ...x, body: { ...x.body, cornerRadius: r1(mm), corners: undefined } }))]];
  if (view === 'side') {
    return p.buttons.filter((b) => b.side === 'left' || b.side === 'right').flatMap((b, i): [string, string, (mm: number) => string | null][] => [
      [`${b.id}:at`, `Button ${i + 1} (${b.kind}): top edge to centre`, (mm) => editPhone((x) => ({ ...x, buttons: x.buttons.map((q) => (q.id === b.id ? { ...q, fromTop: r1(mm) } : q)) }))],
      [`${b.id}:len`, `Button ${i + 1} (${b.kind}): length`, (mm) => editPhone((x) => ({ ...x, buttons: x.buttons.map((q) => (q.id === b.id ? { ...q, length: r1(mm) } : q)) }))],
    ]);
  }
  const lens = (i: number, v: Partial<{ u: number; v: number; d: number }>) => editPhone((x) => ({ ...x, camera: { ...x.camera, lenses: x.camera.lenses?.map((l, j) => (j === i ? { ...l, ...v } : l)) } }));
  return [
    ...(p.camera.layout !== 'rings' ? [
      ['iw', 'Camera island width', (mm: number) => editPhone((x) => ({ ...x, camera: { ...x.camera, width: r1(mm) } }))],
      ['ih', 'Camera island height', (mm: number) => editPhone((x) => ({ ...x, camera: { ...x.camera, height: r1(mm) } }))],
      ['ix', 'Left edge to centre of the island', (mm: number) => editPhone((x) => moveIsland(x, r1(mm) - W / 2 - x.camera.u, 0))],
      ['iy', 'Top edge to centre of the island', (mm: number) => editPhone((x) => moveIsland(x, 0, H / 2 - r1(mm) - x.camera.v))],
    ] as [string, string, (mm: number) => string | null][] : []),
    ...(p.camera.lenses ?? []).flatMap((_, i): [string, string, (mm: number) => string | null][] => [
      [`l${i}d`, `Lens ${i + 1}: diameter`, (mm) => lens(i, { d: r1(mm) })],
      [`l${i}x`, `Lens ${i + 1}: left edge to centre`, (mm) => lens(i, { u: r1(mm) - W / 2 })],
      [`l${i}y`, `Lens ${i + 1}: top edge to centre`, (mm) => lens(i, { v: H / 2 - r1(mm) })],
    ]),
  ];
}

export function ReferencePhotos({ phone, onClose }: { phone: PhoneProfile; onClose: () => void }) {
  const [view, setView] = useState<View>('rear');
  const photo = usePhotos((s) => s[view]);
  const [task, setTask] = useState<'known' | 'measure'>('known');
  const [first, setFirst] = useState<Pt | null>(null);
  const [mm, setMm] = useState('');
  const [target, setTarget] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => { setFirst(null); setMessage(null); setTarget(''); setTask(usePhotos.getState()[view]?.known ? 'measure' : 'known'); }, [view]);

  const choose = (file: File) => {
    setMessage(null);
    if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type)) { setMessage('Choose a JPEG, PNG or WebP picture.'); return; }
    if (file.size > MAX_BYTES) { setMessage('The picture is larger than 25 MB. Choose a smaller one.'); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const old = usePhotos.getState()[view];
      if (old) URL.revokeObjectURL(old.url);
      usePhotos.setState({ [view]: { url, w: img.naturalWidth, h: img.naturalHeight, known: null, line: null } });
      setTask('known'); setFirst(null); setMm('');
    };
    img.onerror = () => { URL.revokeObjectURL(url); setMessage('This picture could not be opened.'); };
    img.src = url;
  };
  const point = (e: React.MouseEvent): Pt | null => {
    const m = svg.current?.getScreenCTM();
    if (!m || !photo) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [Math.min(photo.w, Math.max(0, p.x)), Math.min(photo.h, Math.max(0, p.y))];
  };
  const click = (e: React.MouseEvent) => {
    const q = point(e);
    if (!q || !photo) return;
    if (!first) { setFirst(q); return; }
    if (task === 'known') patch(view, { known: { a: first, b: q, mm: photo.known?.mm ?? 0 } }); else patch(view, { line: { a: first, b: q } });
    setFirst(null); setMessage(null);
  };
  const applyKnown = () => {
    const v = parseNumber(mm);
    if (!photo?.known) { setMessage('First mark both ends of the length in the photo.'); return; }
    if (v === null || v < 2 || v > 250) { setMessage('Enter the length you measured on the phone, in millimetres (2 to 250).'); return; }
    const known = { ...photo.known, mm: v };
    if (photoScale(known) === null) { setMessage('The two points are too close together. Mark a longer distance.'); return; }
    patch(view, { known }); setTask('measure'); setMessage(null);
  };
  const scale = photo?.known ? photoScale(photo.known) : null;
  const result = scale && photo?.line ? photoLength(photo.line, scale) : null;
  const list = targets(view, phone);
  const r = photo ? Math.max(photo.w, photo.h) / 130 : 1;
  const mark = (l: { a: Pt; b: Pt }, colour: string) => (
    <g stroke={colour} strokeWidth={r * 0.5} fill={colour}><line x1={l.a[0]} y1={l.a[1]} x2={l.b[0]} y2={l.b[1]} /><circle cx={l.a[0]} cy={l.a[1]} r={r} fillOpacity={0.35} /><circle cx={l.b[0]} cy={l.b[1]} r={r} fillOpacity={0.35} /></g>
  );
  return (
    <Modal labelledBy="photos-title" onClose={onClose} wide>
      <div className="space-y-4 p-6" data-testid="reference-photos">
        <div className="flex items-start justify-between gap-3">
          <div><h2 id="photos-title" className="text-[18px] font-semibold tracking-tight">Reference photos</h2><p className="text-[12.5px] ink-3">Photos stay on this device. They are not uploaded or saved.</p></div>
          <IconButton label="Close" onClick={onClose}><X size={16} /></IconButton>
        </div>
        <Segmented label="View" hideLabel value={view} onChange={setView} options={VIEWS.map(([value, label]) => ({ value, label }))} />
        {!photo ? (
          <label className="field grid cursor-pointer place-items-center gap-2 rounded-2xl px-6 py-14 text-center text-[13.5px] font-medium">
            <Upload size={20} />Choose a photo of the {view}
            <span className="max-w-sm text-[12px] font-normal ink-3">Hold the camera straight above the middle of the phone, at least 50 cm away, and zoom in. A photo taken at an angle gives wrong lengths.</span>
            <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" hidden data-testid="photo-file" onChange={(e) => { const f = e.target.files?.[0]; if (f) choose(f); e.target.value = ''; }} />
          </label>
        ) : (
          <>
            <div className="relative overflow-hidden rounded-2xl bg-black/5">
              <svg ref={svg} viewBox={`0 0 ${photo.w} ${photo.h}`} onClick={click} data-testid="photo-canvas" className="mx-auto block max-h-[46dvh] w-full cursor-crosshair select-none" role="img" aria-label={`${view} photo. Click two points to mark a length.`}>
                <image href={photo.url} width={photo.w} height={photo.h} />
                {photo.known && mark(photo.known, '#ff7a1a')}
                {photo.line && scale && mark(photo.line, '#3a6df0')}
                {first && <circle cx={first[0]} cy={first[1]} r={r} fill={task === 'known' ? '#ff7a1a' : '#3a6df0'} />}
              </svg>
              <button type="button" aria-label="Remove photo" onClick={() => { URL.revokeObjectURL(photo.url); usePhotos.setState({ [view]: undefined }); }} className="glass-strong absolute right-2 top-2 rounded-full p-2"><Trash2 size={14} /></button>
            </div>
            <Segmented label="Step" hideLabel value={task} onChange={(t) => { setTask(t); setFirst(null); }} options={[{ value: 'known', label: '1. Known length' }, { value: 'measure', label: '2. Measure', disabled: !scale }]} />
            {task === 'known' ? (
              <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); applyKnown(); }}>
                <p className="text-[12.5px] ink-2">Click both ends of a length that you measured on the phone with callipers, then type that length. Use the longest one you can see, for example the height ({phone.body.height} mm) or the width ({phone.body.width} mm).</p>
                <div className="flex items-center gap-2">
                  <input value={mm} onChange={(e) => setMm(e.target.value)} inputMode="decimal" aria-label="Known length in millimetres" placeholder="Length in mm" data-testid="photo-known" className="field h-9 w-36 rounded-xl px-3 text-[13px] outline-none" />
                  <Button type="submit" size="sm" variant="primary" data-testid="photo-calibrate">Calibrate photo</Button>
                </div>
              </form>
            ) : (
              <div className="space-y-2">
                <p className="text-[12.5px] ink-2">Click the two ends of what you want to measure.</p>
                {result && (
                  <>
                    <p className="text-[15px] font-semibold tabular-nums" data-testid="photo-result">About {result.mm.toFixed(1)} mm <span className="font-normal ink-3">(± {result.uncertainty.toFixed(1)} mm)</span></p>
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="min-w-52 flex-1"><Pick label="Use this length for" value={target} testId="photo-target" options={[['', 'Choose a measurement'], ...list.map(([k, l]) => [k, l] as const)]} onChange={setTarget} /></div>
                      <Button size="sm" disabled={!target} data-testid="photo-apply" onClick={() => { const t = list.find(([k]) => k === target); if (t) setMessage(t[2](result.mm) ?? `${t[1]}: ${result.mm.toFixed(1)} mm taken over. Check it with callipers.`); }}>Take over</Button>
                    </div>
                  </>
                )}
              </div>
            )}
          </>
        )}
        {message && <p role="status" className={cx('text-[12.5px]', 'ink-2')} data-testid="photo-message">{message}</p>}
        <Note tone="warn">A photo is only a help. Lengths are estimates, and parts closer to the camera, such as a raised camera island, look larger than they are. Measure openings and the body with callipers before printing.</Note>
      </div>
    </Modal>
  );
}
