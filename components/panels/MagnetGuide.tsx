'use client';
import { Fragment } from 'react';
import { useEditor } from '@/store/editor';
import { findPhone } from '@/data/registry';
import { guideRecommendation, magnetRecessRadii } from '@/engine/validation/magnetGuide';
import { Button } from '@/components/glass-ui';
import { Note } from './controls';

const mm = (x: number) => `${+x.toFixed(3)} mm`;
const range = (r: { min: number; max: number }) => (r.min === r.max ? mm(r.min) : `${+r.min.toFixed(3)}–${mm(r.max)}`);

/** Magnetic-style insert: manufacturer guide values for the selected phone, and a button to apply them. */
export function MagnetGuideSection() {
  const phoneId = useEditor((s) => s.design.phoneId);
  const back = useEditor((s) => s.design.params.back);
  const depth = useEditor((s) => s.design.params.magnetRecessDepth);
  const update = useEditor((s) => s.update);
  const phone = findPhone(phoneId);
  const g = phone.accessoryGuide;
  if (!g) return <Note>The recess is sized for a common self-adhesive magnet ring. Check the ring you will use before printing.</Note>;
  const m = g.magnet;
  const r = magnetRecessRadii(phone);
  const rec = guideRecommendation(m);
  const ok = Math.abs(back - rec.back) < 1e-3 && Math.abs(depth - rec.depth) < 1e-3;
  const rows: [string, string][] = [
    ['Ring centre (d_shift)', `${mm(m.shift)} below the phone centre`],
    ['Slit / A magnet (θ_tilt)', `${m.tilt}° from 12 o’clock (±${m.tiltTolerance}°)`],
    ['Cover thickness (d_z,1)', `${range(m.coverThickness)}${m.coverIncludesAirGap ? ' incl. air gap' : ''}${m.airGap !== undefined ? ` + air gap ${mm(m.airGap)}` : ''}`],
    ['Magnet ↔ surface (d_z,2)', range(m.magnetToSurface)],
    ['Magnet A', `R ${m.a.rIn}–${m.a.rOut}, ${m.a.thickness} thick, ${m.a.grade}`],
    ['Magnet B', `R ${m.b.rIn}–${m.b.rOut}, ${m.b.thickness} thick, ${m.b.grade}`],
    ['Shield', `${m.shield.material}, R ${m.shield.rIn}–${m.shield.rOut}, ${m.shield.thickness} thick, slit ${m.shield.slit}°`],
    ['Stack (T_tt)', `${mm(m.stack)} · ${m.pieces} pieces`],
    ['Recess cut', `R ${r.rIn}–${r.rOut} (guide envelope ± 0.15)`],
    ['Coil / NFC centre', `Ø${g.coil.d} at ${g.coil.fromTop} from top · NFC ${g.nfc.fromTop} from top, ${g.nfc.fromRight} from right`],
  ];
  return (
    <div className="space-y-2" data-testid="magnet-guide">
      <Note tone="accent">Recess, position and checks follow Samsung’s magnetic-cover guide for the {phone.model}.</Note>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11.5px] tabular-nums">
        {rows.map(([k, v]) => (<Fragment key={k}><dt className="ink-3">{k}</dt><dd className="ink-2">{v}</dd></Fragment>))}
      </dl>
      <Button size="sm" disabled={ok} data-testid="magnet-guide-apply"
        onClick={() => update((d) => ({ ...d, params: { ...d.params, back: rec.back, magnetRecessDepth: rec.depth } }))}>
        {ok ? 'Guide values applied' : `Apply guide: back ${rec.back} mm, recess ${rec.depth} mm (floor ${rec.floor} mm)`}
      </Button>
    </div>
  );
}
