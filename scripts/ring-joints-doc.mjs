// Summary of docs/compatibility/ring-joints.csv (tests/joint-matrix.test.ts) as docs/compatibility/ring-joints.md: node scripts/ring-joints-doc.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const dir = new URL('../docs/compatibility/', import.meta.url);
const cells = (l) => [...l.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].slice(0, 12).map((m) => m[1].replace(/^"|"$/g, '').replace(/""/g, '"'));
const rows = readFileSync(new URL('ring-joints.csv', dir), 'utf8').trim().split('\n').slice(1).map(cells).map(([phone, part, body, ring, supported, joint, glue, calc, physical, proto, protoCalc, reason]) => ({ phone, part, body, ring, supported, joint, glue, calc, physical, proto, protoCalc, reason }));
const NAME = { pla: 'PLA', petg: 'PETG', abs: 'ABS', asa: 'ASA', pa: 'nylon', 'tpu-95a': 'TPU 95A', 'tpu-85a': 'TPU 85A' };
const phones = [...new Set(rows.map((r) => r.phone))];
const title = (id) => id.replace(/^apple-/, '').replace(/^samsung-/, '').replace(/^google-/, '').split('-').map((w) => ({ iphone: 'iPhone', oneplus: 'OnePlus', se: 'SE', fe: 'FE', xl: 'XL', mini: 'mini' }[w] ?? (/^[a-z]?\d/.test(w) ? (w.length > 1 && /^[as]\d/.test(w) ? w.toUpperCase() : w) : w[0].toUpperCase() + w.slice(1)))).join(' ');
const hard = (m) => !m.startsWith('tpu');
const SHORT = { 'pushed in from inside': 'inside', 'snaps in from outside': 'snap', 'glued from outside': '**glue**', 'none, stays part of the case': 'no ring' };
const say = (list) => { // one word when all materials agree, otherwise per case material
  const by = new Map(); for (const r of list) by.set(r.body, new Set([...(by.get(r.body) ?? []), SHORT[r.joint]]));
  const groups = new Map(); for (const [m, set] of by) { const k = [...set].sort().join(' or '); groups.set(k, [...(groups.get(k) ?? []), NAME[m]]); }
  return groups.size === 1 ? [...groups.keys()][0] : [...groups].map(([k, m]) => `${m.join(', ')}: ${k}`).join('; ');
};
const count = (f) => rows.filter(f).length;
const body = phones.map((p) => {
  const own = rows.filter((r) => r.phone === p), main = own.filter((r) => r.part === 'camera ring'), lens = own.filter((r) => r.part === 'single lens rings');
  const glued = main.filter((r) => r.glue === 'yes'), proto = [...new Set(glued.map((r) => r.proto))].join(', ');
  const lensProto = [...new Set(lens.filter((r) => hard(r.body) && hard(r.ring)).map((r) => r.proto))][0];
  const thin = main.some((r) => /too thin/.test(r.reason)) ? '**PLA not supported** (phone too thin). ' : '';
  return `| ${title(p)} | ${thin}${say(main.filter((r) => hard(r.body) && !/too thin/.test(r.reason)))} | ${say(main.filter((r) => !hard(r.body)))} | ${lens.length ? '**glue**' : 'none'} | ${[glued.length ? proto : '', lens.length ? (lensProto === 'none' ? 'lens rings: none possible' : `lens rings: ${lensProto}`) : ''].filter(Boolean).join('; ') || 'not needed'} | Not tested |`;
});
const blocked = rows.filter((r) => r.supported.startsWith('no, '));
const failed = rows.filter((r) => r.protoCalc === 'failed');
const close = [...new Set(rows.filter((r) => /to the next opening/.test(r.reason)).map((r) => title(r.phone)))];
writeFileSync(new URL('ring-joints.md', dir), `# Separate camera rings: which phone, which materials, which joint

${phones.length} phones, every case material with every ring material (7 x 7), ${rows.length} rows in [ring-joints.csv](ring-joints.csv).
Made by \`tests/joint-matrix.test.ts\` from the same code as the app.

**Physical validation: Not tested, for every row.** "Passed" below means a calculation on the 3D model, nothing more. No ring of any kind has been printed and tried.
Calculated holding forces are in [RING-JOINTS.md](../RING-JOINTS.md); they are not measured and not for customer texts.

| | Rows |
|---|---|
| Supported in the app, no glue | ${count((r) => r.supported === 'yes' && r.glue === 'no')} |
| Supported in the app, **needs glue** | ${count((r) => r.supported === 'yes' && r.glue === 'yes')} |
| Not supported, export blocked | ${blocked.length} |
| No separate ring possible, stays part of the case | ${count((r) => r.supported === 'no separate ring')} |

## Not supported

| What | Why |
|---|---|
| ${[...new Set(blocked.filter((r) => /too thin/.test(r.reason)).map((r) => title(r.phone)))].join(', ')} with a PLA case, every ring | The phone is too thin: the lip of a PLA case cannot hold it |
| TPU 85A ring that has to snap in (TPU case, ${new Set(blocked.filter((r) => /too soft/.test(r.reason)).map((r) => r.phone)).size} phones with the camera near the edge) | Too soft for a snap bead, it would slip out. TPU 95A or a hard ring works |
| No separate ring: ${count((r) => r.supported === 'no separate ring')} pairs | Too little of the ring would rest on the case with the gap of these materials. The ring stays part of the case |

## One line per phone

inside: pushed in from inside, the phone holds it. snap: snaps in from outside. glue: glued in from outside, **adhesive required**. The prototypes are **not in the app**.

| Phone | Hard case (PLA, PETG, ABS, ASA, nylon) | TPU case | Single lens rings | Glue-free prototype | Physical validation |
|---|---|---|---|---|---|
${body.join('\n')}

## Limits of the glue-free prototypes

* **Single lens rings that stay glued:** ${close.join(', ')}. Their lenses are 3.2 to 3.3 mm apart; the lock needs at least 3.9 mm. This is on purpose, not an open task.
* TPU lens rings, and lens rings in a TPU case: no prototype.
* Hook and locking plate: passed in ${count((r) => r.protoCalc === 'passed' && r.part === 'camera ring')} pairs, **failed in ${failed.length}** (${[...new Set(failed.map((r) => `${NAME[r.body]} case with ${NAME[r.ring]} ring`))].join(', ')}; ${new Set(failed.map((r) => r.phone)).size} phones). The larger gap of these
  pairs leaves only about 0.2 mm of overlap at the hook.
`);
console.log('phones', phones.length, 'rows', rows.length, 'close', close.length);
