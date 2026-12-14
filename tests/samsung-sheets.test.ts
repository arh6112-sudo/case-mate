import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { builtinPhones } from '@/data/phones';
import evidence from '../docs/samsung/evidence.json';
import { createDefaultDesign } from '@/data/defaults';
import { generate } from '@/engine/pipeline';
import { input, wasmP } from './helpers';

/*
 * Samsung verification sheets (docs/samsung/*.md), written from docs/samsung/evidence.json (read from the drawings) and
 * the profiles the app uses. The tests fail when a profile leaves the drawing or a sheet is out of date.
 * Write the sheets again with SAMSUNG_SHEETS=1.
 */
const getPhone = (id: string) => builtinPhones.find((p) => p.id === id)!;
type Ring = number[];
interface Ev {
  doc: 'S25' | 'S26'; page: number; body: number[]; corner: number[]; cornerX: Record<string, number>; island: number[] | null; mainRings: Ring[]; sideRings: Record<string, Ring>; flash: Ring;
  planes: [string, number][]; islandTop: number | null; ringTop: number; sideRingTop?: number; vol: number[]; pwr: number[]; keyOffset: number; usb: number[]; portOffset: number; speaker: number[]; mic: number[]; pen?: number[]; open: string[];
}
const phones = Object.entries(evidence.phones as unknown as Record<string, Ev>);
const DIR = join(__dirname, '..', 'docs', 'samsung');
const n = (v: number, d = 2) => v.toFixed(d);
/** sideways inset of an arc of radius r, `y` below the top edge */
const arc = (r: number, y: number) => (y >= r ? 0 : r - Math.sqrt(r * r - (r - y) ** 2));

describe('Samsung profiles follow the drawings', () => {
  it.each(phones)('%s', (id, e) => {
    const p = getPhone(id), c = p.camera, { width: W, height: H, thickness: T } = p.body;
    const near = (a: number, b: number, tol = 0.02) => expect(Math.abs(a - b), `${a} vs ${b}`).toBeLessThanOrEqual(tol);
    [W, H, T].forEach((v, i) => near(v, e.body[i], 0.061));
    near(c.bump, e.ringTop);
    if (e.islandTop !== null) {
      near(c.plateau!, e.islandTop);
      near(c.u - c.width / 2 + W / 2, e.island![0]); near(c.u + c.width / 2 + W / 2, e.island![1]);
      near(H / 2 - c.v - c.height / 2, e.island![2]); near(H / 2 - c.v + c.height / 2, e.island![3]);
    }
    const all = [...(c.lenses ?? []), ...(p.backFeatures ?? [])] as { id?: string; u: number; v: number; d: number; kind?: string; protrusion?: number }[];
    const at = (x: number, y: number) => all.find((l) => Math.hypot(l.u + W / 2 - x, H / 2 - l.v - y) < 0.03);
    for (const [x, y, d] of e.mainRings) { const l = at(x, y); expect(l, `ring at ${x}, ${y}`).toBeTruthy(); near(l!.d, d); near(l!.protrusion ?? c.bump, e.ringTop); }
    for (const [x, y, d] of Object.values(e.sideRings)) { const l = at(x, y); expect(l).toBeTruthy(); near(l!.d, d); near(l!.protrusion!, e.sideRingTop!); }
    const f = at(e.flash[0], e.flash[1]); expect(f?.kind).toBe('flash'); near(f!.d, e.flash[2]);
    const key = (k: string) => p.buttons.find((b) => b.id === k)!;
    for (const k of ['vol', 'pwr'] as const) { near(key(k).fromTop, e[k][0]); near(key(k).length, e[k][1]); near(key(k).height, e[k][2]); expect(key(k).side).toBe('right'); }
    const usb = p.bottom.find((b) => b.kind === 'usb-c')!; near(usb.x, 0); near(usb.width, e.usb[0]); near(usb.height, e.usb[1]);
    // the owner approves these after a test print; nothing here may do it
    expect((p as { verification?: string }).verification ?? 'unverified').not.toBe('verified');
  });
});

describe('Samsung verification sheets', () => {
  it.each(phones)('%s: sheet is up to date', async (id, e) => {
    const p = getPhone(id), doc = evidence.documents[e.doc], w = await wasmP;
    const T = e.body[2], R = p.body.cornerRadius;
    const r = generate(w, input(createDefaultDesign({ phoneId: id, materialId: 'tpu-95a' })));
    const rim = /lip rises ([\d.]+) mm/.exec(r.checks.find((x) => x.id === 'camera')!.detail)![1];
    const ringRow = (name: string, [x, y, d]: Ring, h: number) => `| ${name} | ${n(x)} | ${n(y)} | ${n(d)} | ${n(h)} |`;
    const key = (name: string, k: number[]) => `| ${name} | ${n(k[0])} | ${n(k[0] - k[1] / 2)} to ${n(k[0] + k[1] / 2)} | ${n(k[1])} | ${n(k[2])} |`;
    const s26 = /s26(-plus)?$/.test(id);
    const md = `# ${p.model}: measurement sheet

Values read from Samsung's drawing and used by the CASEVO profile. **No phone was measured and no case was printed.** All
values in mm.

## Drawing

| | |
|---|---|
| Document | ${doc.title} |
| File | ${doc.file} |
| Page | ${e.page}, "${p.model}", dated ${doc.date} |
| Type | 1:1 vector drawing, A3 |
| Printed or measured | Samsung prints no dimensions for cameras, keys or openings. These values are measured from the drawn lines. Repeated lines agree to about 0.05 mm. |

## Body

| | Published by Samsung, used in the profile | Drawn |
|---|---|---|
| Width | ${n(p.body.width, 1)} | ${n(e.body[0])} |
| Height | ${n(p.body.height, 1)} | ${n(e.body[1])} |
| Thickness without camera | ${n(p.body.thickness, 1)} | ${n(T)} |

## Corners

Profile radius: ${n(R, 1)}. Drawn radius on the corner diagonal, four corners: ${e.corner.map((v) => n(v)).join(', ')}.

The drawn corner is not a single arc. The table compares it with the arc the profile uses.

| Distance from the top edge | Drawn outline, inset from the side | Arc of ${n(R, 1)} | Difference |
|---|---|---|---|
${Object.entries(e.cornerX).sort((a, b) => +a[0] - +b[0]).map(([y, x]) => `| ${n(+y, 1)} | ${n(x)} | ${n(arc(R, +y))} | ${n(x - arc(R, +y))} |`).join('\n')}

A positive difference means the phone is slightly smaller there than the case assumes (a small gap). The largest negative
difference is ${n(Math.abs(Math.min(0, ...Object.entries(e.cornerX).map(([y, x]) => x - arc(R, +y)))))} mm.

## Camera

${e.island ? `Raised camera island: x ${n(e.island[0])} to ${n(e.island[1])}, y ${n(e.island[2])} to ${n(e.island[3])} (${n(e.island[1] - e.island[0])} × ${n(e.island[3] - e.island[2])}), outer outline.` : 'No camera island: the rings stand directly on the back.'}

x from the left edge and y from the top edge, looking at the back. Height from the flat back to the highest point.

| Part | x | y | Outer diameter | Height |
|---|---|---|---|---|
${e.mainRings.map((m, i) => ringRow(`Main ring ${i + 1}`, m, e.ringTop)).join('\n')}
${Object.entries(e.sideRings).map(([k, m]) => ringRow(k.startsWith('sensor') ? 'Sensor ring (two small windows, not a lens)' : 'Lens 4', m, e.sideRingTop!)).concat(`| Flash | ${n(e.flash[0])} | ${n(e.flash[1])} | ${n(e.flash[2])} | flush |`).join('\n')}

Heights found in the side views:

| Plane | Above the flat back |
|---|---|
${e.planes.map(([l, h]) => `| ${l} | ${n(h)} |`).join('\n')}
${id.endsWith('s26-ultra') ? `
### What the 4.44 mm refers to

**The top of the metal rings around the three main lenses, measured from the flat back of the phone.** It is not the
height of the camera island, and it is not the glass.

* Source: ${doc.title}, p. ${e.page}, dated ${doc.date}, both side views. Measured from the drawn lines, not printed by Samsung.
* Reference: the line that runs the full height of the phone, i.e. the flat back.
* The island itself ends at 2.65. The rings stand ${n(4.44 - 2.65)} above the island. Their straight wall ends at 4.24; the last
  0.20 is the rounded or chamfered edge.
* The drawing shows no separate line for the lens glass, so its height inside the ring is unknown.
* The two rings on the right are 1.53 high.
* A calliper check: lay the phone face down, measure from the flat back to the top of a main ring. Expect about 4.4.
` : ''}${s26 ? `
### Correction on 2026-12-14

Until this date the profile held 1.06 for the island and 2.34 for the rings. They had been measured from a step of the island
that happens to lie one phone thickness from another line of the drawing. The flat back is the line that runs the full
height of the phone, 0.86 mm lower. Both side views give 1.92 and 3.20 from there.

Cases made with the old values have a camera rim about ${n(0.86 - 0.6)} mm **lower** than the lenses, although the app stated 0.60 mm
of protection. Do not use files exported for this phone before the correction.
` : ''}
In the default one-piece case the camera rim stands ${n(+rim)} above the highest ring.

## Keys (right side, looking at the screen)

| Key | Centre from the top edge | Range | Length | Width across the side |
|---|---|---|---|---|
${key('Volume', e.vol)}
${key('Power', e.pwr)}

${e.keyOffset > 0.05 ? `The keys sit ${n(e.keyOffset)} closer to the screen than the middle of the side. The app centres the openings. The default opening
leaves 0.80 above and below the key, so ${n(0.8 - e.keyOffset)} remains on the tight side.` : 'The keys sit in the middle of the side, as the app assumes.'}

## Bottom edge

Measured from the centre line, positive to the right looking at the screen.

| Opening | Centre | Width × height |
|---|---|---|
| USB-C | 0.00 | ${n(e.usb[0])} × ${n(e.usb[1])} |
| Speaker | ${n(e.speaker[0])} | ${n(e.speaker[1])} × ${n(e.speaker[2])} |
| Microphone | ${n(e.mic[0])} | Ø ${n(e.mic[1])} |
${e.pen ? `| S Pen | ${n(e.pen[0])} | ${n(e.pen[1])} × ${n(e.pen[2])} |\n` : ''}
${e.portOffset > 0.05 ? `The port centre is ${n(e.portOffset)} off the middle of the thickness in the drawing; the app centres it. This is within the room around the port.` : 'The port sits in the middle of the thickness, as the app assumes.'}

## Still uncertain

${[...e.open, 'Height of the lens glass inside the rings.', 'Sides and back edges: the app uses one rounding for the whole edge; the drawn edge was not compared point by point.', 'Top microphones and SIM tray are in the drawing but not in the profile. The case does not open for them on its own: check on the phone whether covering them matters.', 'Production tolerance of the real phone. The drawing gives nominal sizes.'].map((x) => `* ${x}`).join('\n')}

## To be filled in by hand

| Check on the phone | Expected | Measured | Initials, date |
|---|---|---|---|
| Width × height | ${n(p.body.width, 1)} × ${n(p.body.height, 1)} | | |
| Thickness without camera | ${n(p.body.thickness, 1)} | | |
| Flat back to top of a main ring | ${n(e.ringTop)} | | |
${e.islandTop ? `| Flat back to top of the island | ${n(e.islandTop)} | | |\n` : ''}| Main ring diameter | ${n(e.mainRings[0][2])} | | |
| Left edge to the near side of main ring 1 | ${n(e.mainRings[0][0] - e.mainRings[0][2] / 2)} | | |
| Top edge to the near side of main ring 1 | ${n(e.mainRings[0][1] - e.mainRings[0][2] / 2)} | | |
| Top edge to the upper end of the volume key | ${n(e.vol[0] - e.vol[1] / 2)} | | |
| Top edge to the upper end of the power key | ${n(e.pwr[0] - e.pwr[1] / 2)} | | |
`.replace(/\n{3,}/g, '\n\n');
    const file = join(DIR, `${id.replace('samsung-', '')}.md`);
    if (process.env.SAMSUNG_SHEETS) writeFileSync(file, md);
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, 'utf8').replace(/\r/g, '')).toBe(md);
  });
});
