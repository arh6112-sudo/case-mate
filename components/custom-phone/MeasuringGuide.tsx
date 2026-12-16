'use client';
/** Guided measuring for people without CAD experience: one drawing per step, always with the same reference edges. */
import { useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { Button, IconButton, cx } from '@/components/glass-ui';
import { Modal } from '@/components/glass-ui/Modal';

const line = { stroke: 'currentColor', strokeWidth: 1.4, fill: 'none' } as const;
const dim = { stroke: 'var(--color-accent)', strokeWidth: 1.2, fill: 'none' } as const;

/** dimension line with end ticks and a letter */
function D({ a, b, t, dx = 0, dy = 0 }: { a: [number, number]; b: [number, number]; t: string; dx?: number; dy?: number }) {
  const vert = a[0] === b[0];
  return (
    <g>
      <path d={`M${a}L${b}`} {...dim} />
      {[a, b].map((p, i) => <path key={i} d={vert ? `M${p[0] - 3} ${p[1]}h6` : `M${p[0]} ${p[1] - 3}v6`} {...dim} />)}
      <text x={(a[0] + b[0]) / 2 + dx} y={(a[1] + b[1]) / 2 + dy + 4} textAnchor="middle" fontSize="12" fontWeight="700" fill="var(--color-accent)">{t}</text>
    </g>
  );
}
const View = ({ label, children, box = '0 0 220 250' }: { label: string; children: ReactNode; box?: string }) => (
  <svg viewBox={box} role="img" aria-label={label} className="mx-auto h-60 w-full ink-2">{children}</svg>
);

export const GUIDE: { id: string; title: string; picture: ReactNode; text: ReactNode }[] = [
  {
    id: 'front', title: 'Front: width and height',
    picture: <View label="Front view"><rect x="70" y="20" width="96" height="196" rx="14" {...line} /><rect x="75" y="25" width="86" height="186" rx="10" {...line} opacity=".35" /><D a={[70, 232]} b={[166, 232]} t="W" dy={-12} /><D a={[46, 20]} b={[46, 216]} t="H" dx={-12} /></View>,
    text: <>Take the phone out of any case and remove the screen protector. Measure the width <b>W</b> and the height <b>H</b> with callipers at the widest point, but not across the buttons. Measure three times and use the average.</>,
  },
  {
    id: 'corner', title: 'Corner radius',
    picture: <View label="Corner radius"><path d="M30 210V90a60 60 0 0 1 60-60h110" {...line} /><path d="M90 90L47.6 47.6" {...dim} /><circle cx="90" cy="90" r="60" {...dim} strokeDasharray="4 4" /><circle cx="90" cy="90" r="2.5" fill="var(--color-accent)" /><text x="78" y="62" fontSize="12" fontWeight="700" fill="var(--color-accent)">R</text></View>,
    text: <>Lay the phone on paper and trace one corner with a sharp pencil held upright. Find the circle that fits the curve (coins work: a 1 euro coin has a radius of 11.6 mm). Its radius is <b>R</b>. If the corners differ, switch to <b>Advanced</b> and enter each one, looking at the screen.</>,
  },
  {
    id: 'side', title: 'Side: thickness and edges',
    picture: <View label="Left and right side view" box="0 0 240 250"><rect x="90" y="20" width="26" height="200" rx="9" {...line} /><rect x="116" y="36" width="9" height="56" rx="2" {...line} /><rect x="125" y="42" width="5" height="18" rx="2" {...line} /><rect x="125" y="66" width="5" height="18" rx="2" {...line} /><D a={[90, 236]} b={[116, 236]} t="T" dy={-11} dx={-24} /><text x="60" y="24" fontSize="10" fill="currentColor">screen</text><text x="140" y="130" fontSize="10" fill="currentColor">back</text></View>,
    text: <>The thickness <b>T</b> is the frame from the screen to the flat back, <b>without</b> the camera. The edge radius is how strongly the long edges are rounded: 0.5 mm feels sharp, half of T is completely round.</>,
  },
  {
    id: 'camera-height', title: 'Three different heights',
    picture: <View label="Phone thickness, camera island height and lens ring height" box="0 0 260 170"><path d="M20 120h220" {...line} /><path d="M20 60h60v-18h24v-12h28v12h24v18h84" {...line} /><D a={[232, 60]} b={[232, 120]} t="T" dx={-11} /><D a={[68, 42]} b={[68, 60]} t="A" dx={-11} /><D a={[170, 30]} b={[170, 60]} t="B" dx={11} /><path d="M132 30h38M80 42h-12" {...dim} strokeDasharray="3 3" /><text x="30" y="140" fontSize="10" fill="currentColor">screen</text></View>,
    text: <><b>T</b>: phone thickness, flat back to screen. <b>A</b>: camera island height, flat back to the raised plate around the lenses. <b>B</b>: lens ring height, flat back to the highest point of the lenses. B is never smaller than A. The case protects up to B.</>,
  },
  {
    id: 'rear', title: 'Rear: camera position',
    picture: <View label="Rear view"><rect x="70" y="20" width="96" height="196" rx="14" {...line} /><rect x="82" y="34" width="46" height="50" rx="12" {...line} /><circle cx="96" cy="48" r="8" {...line} /><circle cx="96" cy="70" r="8" {...line} /><circle cx="116" cy="59" r="4" {...line} /><D a={[70, 110]} b={[105, 110]} t="X" dy={12} /><D a={[190, 20]} b={[190, 59]} t="Y" dx={12} /><path d="M105 59v51M105 59h85" {...dim} strokeDasharray="3 3" /><circle cx="105" cy="59" r="2.5" fill="var(--color-accent)" /></View>,
    text: <>Look at the <b>back</b>. Every camera part has a centre: measure its distance <b>X</b> from the left edge and <b>Y</b> from the top edge. Easier: measure to both sides of the part and take the middle. Do the same for each lens, the flash and the sensors.</>,
  },
  {
    id: 'buttons', title: 'Left and right: buttons',
    picture: <View label="Button position"><path d="M100 20v200" {...line} /><path d="M70 20h30" {...line} /><rect x="100" y="70" width="8" height="46" rx="3" {...line} /><D a={[140, 20]} b={[140, 93]} t="P" dx={12} /><D a={[174, 70]} b={[174, 116]} t="L" dx={12} /><path d="M108 93h32M108 70h66M108 116h66" {...dim} strokeDasharray="3 3" /></View>,
    text: <>Hold the phone with the screen facing you. For each button, measure from the <b>top edge</b> of the phone to the middle of the button (<b>P</b>) and its length (<b>L</b>). Width is the size across the frame.</>,
  },
  {
    id: 'ends', title: 'Top and bottom: openings',
    picture: <View label="Bottom view" box="0 0 260 150"><rect x="20" y="50" width="220" height="30" rx="13" {...line} /><rect x="112" y="59" width="36" height="12" rx="6" {...line} />{[176, 186, 196, 206].map((x) => <circle key={x} cx={x} cy="65" r="3" {...line} />)}<path d="M130 30v70" {...line} strokeDasharray="6 3" opacity=".5" /><D a={[130, 116]} b={[191, 116]} t="X" dy={-11} /><D a={[112, 36]} b={[148, 36]} t="W" dy={-12} dx={14} /></View>,
    text: <>Openings in the top and bottom are measured from the <b>middle</b> of the phone, with the screen facing you: to the right is positive. A USB-C port is almost always exactly in the middle (0). Openings in the left and right side are measured from the top edge.</>,
  },
];

export function MeasuringGuide({ onClose, start = 0 }: { onClose: () => void; start?: number }) {
  const [i, setI] = useState(start);
  const s = GUIDE[i];
  return (
    <Modal labelledBy="guide-title" onClose={onClose}>
      <div className="space-y-4 p-6" data-testid="measuring-guide">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-[11.5px] font-semibold ink-3">Step {i + 1} of {GUIDE.length}</div>
            <h2 id="guide-title" className="text-[18px] font-semibold tracking-tight">{s.title}</h2>
          </div>
          <IconButton label="Close" onClick={onClose}><X size={16} /></IconButton>
        </div>
        <div className="field rounded-2xl p-3">{s.picture}</div>
        <p className="text-[13.5px] leading-relaxed ink-2">{s.text}</p>
        <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" disabled={i === 0} onClick={() => setI(i - 1)}>Back</Button>
          <div className="flex gap-1.5">{GUIDE.map((g, j) => <button key={g.id} type="button" aria-label={g.title} aria-current={j === i} onClick={() => setI(j)} className={cx('h-2 w-2 rounded-full', j === i ? 'bg-[var(--color-accent)]' : 'bg-[var(--field-hover)]')} />)}</div>
          {i < GUIDE.length - 1 ? <Button variant="primary" onClick={() => setI(i + 1)}>Next</Button> : <Button variant="primary" onClick={onClose}>Done</Button>}
        </div>
      </div>
    </Modal>
  );
}
