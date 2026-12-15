// Merges docs/compatibility/matrix.<n>.csv (shards of tests/compat-matrix.test.ts) and prints the counts used in the report.
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
const dir = 'docs/compatibility/';
const head = 'phone_id,phone,phone_data,material,style,class,construction,lip,lip_layout,insertion_%_of_limit,supports,reasons';
const shards = readdirSync(dir).filter((f) => /^matrix\.\d+\.csv$/.test(f));
if (shards.length) {
  writeFileSync(dir + 'matrix.csv', [head, ...shards.flatMap((f) => readFileSync(dir + f, 'utf8').trim().split('\n')).sort()].join('\n') + '\n');
  shards.forEach((f) => rmSync(dir + f));
}
if (!existsSync(dir + 'matrix.csv')) throw new Error('no matrix');
const rows = readFileSync(dir + 'matrix.csv', 'utf8').trim().split('\n').slice(1).map((l) => l.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((x) => x.replace(/,$/, '').replace(/^"|"$/g, '')));
const count = (key) => { const o = {}; for (const r of rows) { const k = key(r); (o[k] ??= {})[r[5]] = (o[k][r[5]] ?? 0) + 1; } return o; };
console.log(rows.length); console.table(count(() => 'all')); console.table(count((r) => r[3])); console.table(count((r) => r[3] + '/' + r[4]));
const why = {}; for (const r of rows) if (r[5] !== 'Computationally validated') { const k = r[5] + ' | ' + r[3] + ' | ' + r[11]; (why[k] ??= []).push(r[0]); }
for (const [k, v] of Object.entries(why).sort((a, b) => b[1].length - a[1].length)) console.log(v.length, k, v.length < 8 ? v.join(' ') : '');
console.table(count((r) => r[2]));
