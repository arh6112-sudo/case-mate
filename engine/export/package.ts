/**
 * The manufacturing package: what a complete-case export downloads. One ZIP with every physical printable part in its
 * own STL (numbered in assembly order), the complete print plate as 3MF, an assembled reference 3MF (multipart only),
 * Component_Information.txt, Assembly_Guide.pdf and a machine-readable manifest.json.
 *
 * Works for both constructions: a multipart assembly (engine/assembly) and the one-piece case, which is packaged as a
 * single main body. Pure functions; access control and paywall live in services/multipartExport.ts.
 *
 * planPackage() lists the exact file names from the preview geometry (no meshes), so the export centre can show them
 * before anything is generated; buildPackage() writes exactly those names from final-quality meshes.
 */
import { strToU8, zipSync, zlibSync, type Zippable } from 'fflate';
import type { AssemblyComponent, AssemblyExport, AssemblyResult, Transform } from '@/types/assembly';
import type { ExportMeshes, MeshData } from '@/types/engine';
import { assertClosed, DEFAULT_BED, componentSTL, explodedScene, layoutPlates, multipart3MF, packPlates, stlTransform, type Plates } from './multipart';
import { textWidth, winAnsi } from '@/engine/drawing/export/pdf';
import { checkPair, PAIR_LABEL } from '@/engine/assembly/compatibility';
import { adhesiveNotice } from '@/engine/assembly/adhesive';
import type { MaterialProfile, PrinterProfile } from '@/types/profiles';
import { materialCode, printerIssues, printJobs, printSettings } from './printPlan';

export interface PackageInfo {
  /** project (design) name */
  project: string;
  brand: string;
  model: string;
  phoneId: string;
  materialName: (id: string) => string;
  /** full material data: print settings, compatibility and print jobs in the documents; left out = names only */
  material?: (id: string) => MaterialProfile;
  printer?: PrinterProfile | null;
  /** printer build volume; null = none selected (DEFAULT_BED is assumed and stated) */
  bed: [number, number, number] | null;
  /** ISO timestamp written into the documents (tests pass a fixed one) */
  generated?: string;
}

export interface PackageFile { name: string; kind: 'stl' | '3mf' | 'info' | 'guide' | 'manifest'; detail: string; componentId?: string }

// ---------------------------------------------------------------- names

const words = (s: string) => s.normalize('NFKD').replace(/[^\w\s-]/g, '').trim().split(/[\s_-]+/).filter(Boolean);
/** "Galaxy S26 Ultra" → "Galaxy_S26_Ultra" */
export const fileWords = (s: string) => words(s).map((w) => (/[A-Z]/.test(w) ? w : w[0].toUpperCase() + w.slice(1))).join('_');

/** CASEVO_<Brand>_<Model>_<Project>.zip; the brand is not repeated when the model already starts with it. */
export function packageName(info: Pick<PackageInfo, 'brand' | 'model' | 'project'>): string {
  const brand = fileWords(info.brand), model = fileWords(info.model);
  const phone = model.toLowerCase().startsWith(brand.toLowerCase()) ? model : `${brand}_${model}`;
  const project = fileWords(info.project);
  return `CASEVO_${phone}${project ? `_${project}` : ''}.zip`;
}

type Part = Pick<AssemblyComponent, 'id' | 'name' | 'size'> & { materialId?: string };
type NameOf = (materialId: string) => string;

/**
 * "01_Main_Case_Body.stl", and with several parts "02_Flash_Contour_PETG.stl"; numbers follow the parts list in the guide.
 * Names stay unique.
 */
export function partFileNames(parts: Part[], materialName?: NameOf): string[] {
  const code = (c: Part) => (parts.length > 1 && materialName && c.materialId ? `_${materialCode({ name: materialName(c.materialId) })}` : '');
  const seen = new Set<string>();
  return parts.map((c, i) => {
    let stem = fileWords(c.name) || fileWords(c.id) || 'Part';
    if (seen.has(stem.toLowerCase())) stem = `${stem}_${fileWords(c.id)}`;
    seen.add(stem.toLowerCase());
    return `${String(i + 1).padStart(2, '0')}_${stem}${code(c)}.stl`;
  });
}

/** one material: the whole case on "Complete_Print_Plate"; several: one print job per material, "Print_Plate_TPU95A" */
function plateNames(plates: { id: string }[][], parts: Part[], materialName?: NameOf): string[] {
  const of = plates.map((p) => parts.find((c) => c.id === p[0]?.id)?.materialId);
  const several = new Set(of).size > 1;
  const stems = of.map((m) => (several && m ? `Print_Plate_${materialCode({ name: materialName?.(m) ?? m })}` : 'Complete_Print_Plate'));
  return stems.map((x, i) => `${x}${stems.filter((y) => y === x).length > 1 ? `_${stems.slice(0, i + 1).filter((y) => y === x).length}` : ''}.3mf`);
}

/** Exact list of files a package of these parts contains. */
export function packageFiles(parts: Part[], bed: [number, number, number] | null, materialName?: NameOf): { files: PackageFile[]; oversize: string[] } {
  const b = bed ?? DEFAULT_BED;
  const names = partFileNames(parts, materialName);
  const packed = packPlates(parts, b);
  const plates = plateNames(packed.plates, parts, materialName);
  const files: PackageFile[] = parts.map((c, i) => ({ name: names[i], kind: 'stl', componentId: c.id, detail: `${c.name}, ${c.size.map((v) => v.toFixed(1)).join(' × ')} mm` }));
  packed.plates.forEach((p, i) => files.push({ name: plates[i], kind: '3mf', detail: `${p.length} part${p.length === 1 ? '' : 's'} laid out on a ${b[0]} × ${b[1]} mm plate${bed ? '' : ' (assumed)'}` }));
  if (parts.length > 1) files.push({ name: 'Assembled_Reference.3mf', kind: '3mf', detail: 'All parts in their assembled positions, for checking in a slicer' });
  files.push({ name: 'Component_Information.txt', kind: 'info', detail: 'Parts list with materials, print settings, print jobs, attachment and warnings' });
  files.push({ name: 'Assembly_Guide.pdf', kind: 'guide', detail: 'Exploded view, printing notes and assembly order (provisional)' });
  files.push({ name: 'manifest.json', kind: 'manifest', detail: 'Machine-readable parts list with transforms' });
  return { files, oversize: packed.oversize };
}

// ---------------------------------------------------------------- one-piece case as a package

function meshVolume(m: MeshData): number {
  const p = m.positions, ix = m.indices;
  let v = 0;
  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return Math.abs(v) / 6;
}

/**
 * The one-piece case as a package of one part: the combined export mesh (exactly what the single-STL export writes)
 * with its colour groups as volumes. Prints back-down, like the multipart main body.
 */
export function onePieceAssembly(meshes: ExportMeshes, o: { color: string; materialId: string; densityGcm3: number }): AssemblyExport {
  const m = meshes.combined;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.positions.length; i++) { const k = i % 3; min[k] = Math.min(min[k], m.positions[i]); max[k] = Math.max(max[k], m.positions[i]); }
  const volume = meshVolume(m);
  const I: Transform = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
  return {
    components: [{
      id: 'main-body', type: 'main-body', name: 'Main case body', quantity: 1, openingIds: [], hardwareIds: [], materialId: o.materialId, color: o.color,
      size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]], volume, massGrams: (volume / 1000) * o.densityGcm3, attachment: null, tolerance: null,
      checks: [], status: 'pass', exportable: true, assembled: I, print: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, -min[2]], explode: 0,
      mesh: m, volumes: meshes.groups.map((g) => ({ color: g.color, mesh: g.mesh })),
    }],
    unavailable: [], notes: [], valid: true,
  };
}

/** Parts that may go into the package: exportable ones only. A failing main body refuses the whole package. */
export function packageParts<T extends Pick<AssemblyComponent, 'id' | 'name' | 'type' | 'exportable' | 'checks'>>(components: T[]): { parts: T[]; skipped: { id: string; name: string; reason: string }[]; error: string | null } {
  const body = components.find((c) => c.type === 'main-body');
  const why = (c: T) => c.checks.filter((k) => k.status === 'fail').map((k) => k.detail).join(' ') || 'it does not pass its checks';
  if (!body) return { parts: [], skipped: [], error: 'There is no main body.' };
  if (!body.exportable) return { parts: [], skipped: [], error: `The main body cannot be printed: ${why(body)}` };
  const skipped = components.filter((c) => !c.exportable).map((c) => ({ id: c.id, name: c.name, reason: why(c) }));
  return { parts: components.filter((c) => c.exportable), skipped, error: null };
}

// ---------------------------------------------------------------- documents

const METHOD = { captured: 'Inserted from inside, held by the phone', snap: 'Snaps in from outside', bonded: 'Glued in from outside' } as const;
const rank = (c: AssemblyComponent) => (!c.attachment ? -1 : c.attachment.host !== 'Main case body' ? 0 : c.attachment.insertFrom === 'inside' ? 1 : 2);
const mm = (v: number) => v.toFixed(1);

function printSize(c: AssemblyComponent): [number, number, number] { return c.size; }

const GENERAL_WARNINGS = [
  'Nothing in this package has been physically printed or tested. Sizes, clearances and attachment come from design rules.',
  'Masses are for solid parts (volume × material density). Infill and walls in your slicer change the real mass.',
  'In the 3MF files every colour is a named part with its own filament number (1, 2, 3 ...). Load the matching filaments in your slicer or change the numbers there.',
];

/** Print jobs of a package; null without material data. */
const jobsOf = (a: AssemblyExport, info: PackageInfo) => (info.material ? printJobs(a.components.map((c) => ({ id: c.id, name: c.name, color: c.color, materialId: c.materialId, colors: c.volumes.map((v) => v.color) })), info.material, info.printer ?? null) : null);

export function componentInformation(a: AssemblyExport, info: PackageInfo, files: PackageFile[], skipped: { name: string; reason: string }[] = []): string {
  const L: string[] = [];
  const stl = (id: string) => files.find((f) => f.componentId === id)?.name ?? '';
  L.push('CASEVO manufacturing package', '============================', '');
  L.push(`Project:   ${info.project}`, `Phone:     ${info.brand} ${info.model} (${info.phoneId})`, `Generated: ${info.generated ?? new Date().toISOString()}`, 'Units:     millimetres', `Parts:     ${a.components.length}`, 'Physically tested: no', '');
  L.push('Parts', '-----');
  a.components.forEach((c, i) => {
    L.push(`${String(i + 1).padStart(2, '0')}  ${c.name}  [${c.id}]`);
    L.push(`    File:       ${stl(c.id)}`);
    L.push(`    Material:   ${info.materialName(c.materialId)}`);
    L.push(`    Quantity:   ${c.quantity}`, `    Colour:     ${c.color}`);
    L.push(`    Size:       ${printSize(c).map(mm).join(' × ')} mm (width × height × depth, as worn)`);
    L.push(`    Mass:       ${c.massGrams.toFixed(1)} g estimated (solid)`);
    if (c.attachment) {
      L.push(`    Attachment: ${METHOD[c.attachment.method]}, in the ${c.attachment.host.toLowerCase()}${c.attachment.needsAdhesive ? ', needs adhesive' : ''}${c.attachment.removable ? ', removable' : ''}`);
      L.push(`                pocket depth ${c.attachment.pocketDepth.toFixed(2)} mm, material under the pocket ${c.attachment.ledge.toFixed(2)} mm, retention ${c.attachment.retention.toFixed(2)} mm${c.attachment.keys ? `, ${c.attachment.keys} locating keys` : ''}`);
    } else L.push('    Attachment: none (this is the part the others attach to)');
    if (c.tolerance) L.push(`    Gap:        ${c.tolerance.radial.toFixed(2)} mm per side (assembly ${c.tolerance.assembly.toFixed(2)} + printer ${c.tolerance.printer.toFixed(2)} + shrinkage ${c.tolerance.shrinkage.toFixed(2)}), ${c.tolerance.axial.toFixed(2)} mm behind${c.tolerance.interference ? `, ${c.tolerance.interference.toFixed(2)} mm snap interference` : ''}`);
    if (info.material) {
      const m = info.material(c.materialId), set = printSettings(m, info.printer ?? null, c);
      L.push(`    Print:      ${set.orientation}; layers ${set.layerHeight} mm, ${set.walls} walls, ${set.infill} % infill, ${set.brim ? 'brim' : 'no brim'}, no supports`);
      L.push(`                nozzle ${set.nozzleTemp.join('-')} °C, bed ${set.bedTemp.join('-')} °C, fan ${set.fan.join('-')} %, speed ${set.speed}${set.enclosure ? ', closed printer' : ''}`);
      L.push(`                plate: ${set.bed}; drying ${set.drying.need}: ${set.drying.hours} h at ${set.drying.tempC} °C`);
      const host = a.components[0];
      if (c.attachment && host) { const p = checkPair(info.material(host.materialId), m, c.attachment.method); L.push(`    Materials:  ${PAIR_LABEL[p.level]}, not tested on a print${p.reasons.length ? `. ${p.reasons.join(' ')}` : ''}`); }
      for (const x of printerIssues(m, info.printer ?? null)) L.push(`    Printer:    ${x.text}`);
    }
    const review = c.checks.filter((k) => k.status !== 'pass');
    for (const k of review) L.push(`    ${k.status === 'fail' ? 'FAIL' : 'Check'}:      ${k.label}: ${k.detail}`);
    L.push('');
  });
  const jobs = jobsOf(a, info);
  if (jobs) {
    L.push('Print jobs', '----------', jobs.reason);
    jobs.jobs.forEach((j, i) => L.push(`${i + 1}. ${j.materialName}${j.colors.length > 1 ? ` (${j.colors.length} colours)` : ''}: ${j.parts.map((x) => x.name).join(', ')}`));
    L.push('The settings above are starting values from material data sheets, not slicer results. The values on your filament win.', '');
  }
  if (a.unavailable.length || skipped.length) {
    L.push('Not separate parts', '------------------');
    for (const u of a.unavailable) L.push(`- ${u.name}: kept in the case. ${u.reason}`);
    for (const u of skipped) L.push(`- ${u.name}: left out of this package. ${u.reason}`);
    L.push('');
  }
  L.push('Warnings', '--------');
  for (const w of [...GENERAL_WARNINGS, ...a.notes]) L.push(`- ${w}`);
  if (a.components.some((c) => c.attachment)) L.push('- The attachment mechanisms are provisional. Print the smallest part first and test its fit before printing the case.');
  const glue = adhesiveNotice(a.components);
  if (glue) L.push(`- ${glue.title}. ${glue.text}`, '- Glued parts: choose an adhesive that suits both materials (TPU and PETG bond poorly with many glues); test on a scrap piece.');
  L.push('', 'Files', '-----');
  for (const f of files) L.push(`${f.name.padEnd(34)} ${f.detail}`);
  return L.join('\r\n') + '\r\n';
}

// ---------------------------------------------------------------- guide (PDF)

type Block =
  | { k: 'h1' | 'h2' | 'p' | 'note'; text: string }
  | { k: 'list'; items: string[]; ordered?: boolean }
  | { k: 'table'; head: string[]; widths: number[]; rows: { cells: string[]; swatch?: string }[] }
  | { k: 'figure'; caption: string };

function guideBlocks(a: AssemblyExport, info: PackageInfo, plates: Plates, files: PackageFile[]): Block[] {
  const multi = a.components.length > 1;
  const order = a.components.slice(1).sort((p, q) => rank(p) - rank(q));
  const bed = plates.bed;
  const stl = (id: string) => files.find((f) => f.componentId === id)?.name ?? '';
  const B: Block[] = [
    { k: 'h1', text: 'Assembly guide' },
    { k: 'p', text: `${info.project}, for the ${info.brand} ${info.model}. Generated ${info.generated ?? new Date().toISOString()}.` },
    { k: 'note', text: multi
      ? 'Provisional. These instructions come from the digital model. The fit, the hold and repeated assembly of these parts have not been physically tested. Print the smallest part first and check it before printing the case.'
      : 'This case is one piece. It has not been physically tested; check the fit of a first print before printing more.' },
    { k: 'figure', caption: multi
      ? (a.components.some((c) => c.attachment?.insertFrom === 'inside') ? 'Exploded view, seen from the inside of the case where the phone goes. Parts drawn above the case go in from this side; parts behind it go in from the back.' : 'Exploded view, seen from the back of the case. All parts go in from this side.') + ' The numbers match the parts list.'
      : 'The case, seen from the back.' },
    { k: 'h2', text: 'Parts' },
    { k: 'table', head: ['#', 'Part / file', 'Material', 'Colour', 'Size (mm)', 'Mass', 'Attachment'], widths: [8, 58, 26, 22, 26, 14, 36],
      rows: a.components.map((c, i) => ({ swatch: c.color, cells: [String(i + 1), `${c.name}\n${stl(c.id)}`, info.materialName(c.materialId), c.color, c.size.map(mm).join(' × '), `${c.massGrams.toFixed(1)} g`, c.attachment ? `${METHOD[c.attachment.method]}${c.tolerance ? `; gap ${c.tolerance.radial.toFixed(2)} mm` : ''}` : 'Base part'] })) },
    ...(info.material ? [{ k: 'h2' as const, text: 'Print settings' }, {
      k: 'table' as const, head: ['#', 'Material', 'Nozzle / bed (°C)', 'Layer', 'Walls', 'Drying', 'On the bed'], widths: [8, 28, 34, 16, 14, 34, 46],
      rows: a.components.map((c, i) => { const t = printSettings(info.material!(c.materialId), info.printer ?? null, c); return { cells: [String(i + 1), info.materialName(c.materialId), `${t.nozzleTemp.join('-')} / ${t.bedTemp.join('-')}`, `${t.layerHeight} mm`, `${t.walls}, ${t.infill} %`, `${t.drying.hours} h at ${t.drying.tempC} °C${t.drying.need === 'required' ? ' (required)' : ''}`, t.orientation] }; }),
    }, { k: 'p' as const, text: `${jobsOf(a, info)!.reason} These are starting values from data sheets, not slicer results.` }] : []),
    { k: 'h2', text: 'Printing' },
    { k: 'list', items: [
      'The STL files are already turned to their print orientation and stand on the bed. The main body prints with its back on the bed.' + (multi ? ' Parts inserted from inside print turned over, flange on the bed; the others print with their outer face on the bed.' : ''),
      ...(multi ? ['With one nozzle: print each STL on its own and change filament between prints.'] : []),
      `With several filaments: open ${files.filter((x) => x.kind === '3mf' && x.name !== 'Assembled_Reference.3mf').map((x) => x.name).join(', ')}. Its parts are numbered 1, 2, 3 and so on; put the matching filament in each slot and check that your printer can combine the materials you picked.`,
      ...(multi ? ['Assembled_Reference.3mf shows the parts in place for checking. Do not print it as one object: where a part rests on the case the two can fuse.'] : []),
      `Layout: ${plates.plates.length} plate${plates.plates.length === 1 ? '' : 's'} of ${bed[0]} × ${bed[1]} mm${info.bed ? '' : ' (assumed, because no printer is selected)'}.${plates.oversize.length ? ` Too large for this bed: ${plates.oversize.join(', ')}.` : ''}`,
    ] },
  ];
  if (multi) {
    const glue = adhesiveNotice(a.components);
    if (glue) { B.push({ k: 'h2', text: glue.title }); B.push({ k: 'list', items: [glue.text, 'Choose a glue that suits both materials and test it on a scrap piece first.'] }); }
    B.push({ k: 'h2', text: 'Assembly order' });
    B.push({ k: 'list', ordered: true, items: [
      'Remove strings and elephant-foot edges from every part and from the openings in the case.',
      'Lay the main body with its back facing down on a soft surface. Keep the phone out of the case.',
      ...order.map((c) => `${c.name} (part ${a.components.indexOf(c) + 1}): ${c.attachment!.instructions}`),
      'Check that nothing covers a lens, the flash or a sensor, then insert the phone. Take a photo with flash to check for reflections.',
    ] });
    B.push({ k: 'h2', text: 'If a part does not fit' });
    B.push({ k: 'list', items: [
      'Too tight: increase its assembly clearance by 0.05 mm, or sand the part. Never force it; rigid parts and bodies crack.',
      'Too loose: decrease the clearance by 0.05 mm, or add a dot of adhesive to the flange.',
      ...(a.components.some((c) => c.attachment?.needsAdhesive) ? ['Choose an adhesive that suits both materials. TPU and PETG bond poorly with many glues; test on a scrap piece.'] : []),
    ] });
  }
  const about = [...a.notes, ...a.unavailable.map((u) => `${u.name}, not a separate part: ${u.reason}`)];
  if (about.length) { B.push({ k: 'h2', text: 'About this phone' }); B.push({ k: 'list', items: about }); }
  B.push({ k: 'h2', text: 'Not yet verified' });
  B.push({ k: 'list', items: [...GENERAL_WARNINGS, ...(multi ? ['Untested attachment: every joint in this package (flange recesses, keys, snap beads, glued collars) is provisional until a physical test print confirms it.'] : [])] });
  return B;
}

const A4: [number, number] = [210, 297];
const MARGIN = 16;
const f3 = (v: number) => (Math.round(v * 1000) / 1000).toString();
const pdfText = (s: string) => winAnsi(s.replace(/•/g, '\x95')).map((c) => (c === 0x28 || c === 0x29 || c === 0x5c ? '\\' + String.fromCharCode(c) : c < 32 || c > 126 ? '\\' + c.toString(8).padStart(3, '0') : String.fromCharCode(c))).join('');

function wrap(text: string, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const t = line ? `${line} ${w}` : w;
      if (textWidth(t, size) * 0.3528 > width && line) { out.push(line); line = w; } else line = t;
    }
    out.push(line);
  }
  return out;
}

/** Multi-page A4 PDF (Helvetica, mm coordinates, Flate-compressed content). */
export function guidePDF(a: AssemblyExport, info: PackageInfo, plates: Plates, files: PackageFile[]): Uint8Array {
  const pages: string[][] = [];
  let ops: string[] = [];
  let y = 0;
  const W = A4[0] - 2 * MARGIN;
  const newPage = () => {
    ops = [`${f3(72 / 25.4)} 0 0 ${f3(72 / 25.4)} 0 0 cm`, '1 J 1 j'];
    pages.push(ops);
    y = A4[1] - MARGIN;
    const footer = `CASEVO · ${info.brand} ${info.model} · ${info.project} · page ${pages.length}`;
    ops.push(`0.45 g BT /F1 2.6 Tf 1 0 0 1 ${MARGIN} 8 Tm (${pdfText(footer)}) Tj ET 0 g`);
  };
  const need = (h: number) => { if (y - h < MARGIN) newPage(); };
  // pt → mm for font sizes: Tf takes the size in user units (mm here)
  const text = (s: string, x: number, size: number, bold = false) => ops.push(`BT /${bold ? 'F2' : 'F1'} ${f3(size * 0.3528)} Tf 1 0 0 1 ${f3(x)} ${f3(y)} Tm (${pdfText(s)}) Tj ET`);
  const para = (s: string, size: number, x = MARGIN, width = W, bold = false, lead = 1.35) => {
    for (const line of wrap(s, size, width)) { need(size * 0.3528 * lead); y -= size * 0.3528 * lead; text(line, x, size, bold); }
  };
  newPage();
  for (const b of guideBlocks(a, info, plates, files)) {
    if (b.k === 'h1') { y -= 4; para(b.text, 20, MARGIN, W, true); y -= 2; }
    else if (b.k === 'h2') { need(16); y -= 5; para(b.text, 13, MARGIN, W, true); y -= 1.5; }
    else if (b.k === 'p') { para(b.text, 10); y -= 2; }
    else if (b.k === 'note') {
      const lines = wrap(b.text, 10, W - 8);
      const h = lines.length * 10 * 0.3528 * 1.35 + 6;
      need(h + 2);
      ops.push(`1 0.96 0.9 rg ${MARGIN} ${f3(y - h)} ${W} ${f3(h)} re f 0 g`);
      y -= 3;
      for (const line of lines) { y -= 10 * 0.3528 * 1.35; text(line, MARGIN + 4, 10); }
      y -= 5;
    } else if (b.k === 'list') {
      b.items.forEach((it, i) => {
        const lines = wrap(it, 10, W - 8);
        lines.forEach((line, j) => { need(4.8); y -= 4.8; if (j === 0) text(b.ordered ? `${i + 1}.` : '•', MARGIN + 1, 10); text(line, MARGIN + 7, 10); });
        y -= 1.2;
      });
    } else if (b.k === 'table') {
      const head = () => { need(7); y -= 5; let x = MARGIN; b.head.forEach((h, i) => { text(h, x + 1, 8.5, true); x += b.widths[i]; }); y -= 1.5; ops.push(`0.2 w ${MARGIN} ${f3(y)} m ${MARGIN + W} ${f3(y)} l S`); };
      head();
      for (const r of b.rows) {
        const cells = r.cells.map((c, i) => wrap(c, 8.5, b.widths[i] - 2));
        const h = Math.max(...cells.map((c) => c.length)) * 3.8 + 2;
        if (y - h < MARGIN) { newPage(); head(); }
        let x = MARGIN;
        const top = y;
        cells.forEach((c, i) => {
          y = top;
          if (i === 3 && r.swatch) { const rgb = [1, 3, 5].map((k) => parseInt(r.swatch!.slice(k, k + 2), 16) / 255); ops.push(`${rgb.map(f3).join(' ')} rg 0.1 w ${f3(x + 1)} ${f3(top - 4.3)} 3 3 re B 0 g`); }
          c.forEach((line) => { y -= 3.8; text(line, x + 1 + (i === 3 && r.swatch ? 4.5 : 0), 8.5); });
          x += b.widths[i];
        });
        y = top - h;
        ops.push(`0.1 w 0.8 G ${MARGIN} ${f3(y)} m ${MARGIN + W} ${f3(y)} l S 0 G`);
      }
    } else if (b.k === 'figure') {
      const sc = explodedScene(a, a.components.length > 1);
      const [x0, y0, x1, y1] = sc.box;
      const s = Math.min(W / (x1 - x0 + 16), 150 / (y1 - y0 + 16));
      const h = (y1 - y0 + 16) * s;
      need(h + 12);
      const ox = MARGIN + (W - (x1 - x0 + 16) * s) / 2, top = y - 2;
      const P = (px: number, py: number) => `${f3(ox + (px - x0 + 8) * s)} ${f3(top - (py - y0 + 8) * s)}`;
      let last = '';
      for (const t of sc.tris) {
        const col = t.rgb.map((k) => f3(k / 255)).join(' ');
        if (col !== last) { ops.push(`${col} rg ${col} RG 0.05 w`); last = col; }
        ops.push(`${P(...t.pts[0])} m ${P(...t.pts[1])} l ${P(...t.pts[2])} l h B`);
      }
      ops.push('0 g 0 G 0.15 w');
      for (const l of sc.labels) {
        const [cx, cy] = P(l.x, l.y).split(' ').map(Number);
        const r = 3, k = 0.5523 * r;
        ops.push(`1 g ${f3(cx + r)} ${f3(cy)} m ${f3(cx + r)} ${f3(cy + k)} ${f3(cx + k)} ${f3(cy + r)} ${f3(cx)} ${f3(cy + r)} c ${f3(cx - k)} ${f3(cy + r)} ${f3(cx - r)} ${f3(cy + k)} ${f3(cx - r)} ${f3(cy)} c ${f3(cx - r)} ${f3(cy - k)} ${f3(cx - k)} ${f3(cy - r)} ${f3(cx)} ${f3(cy - r)} c ${f3(cx + k)} ${f3(cy - r)} ${f3(cx + r)} ${f3(cy - k)} ${f3(cx + r)} ${f3(cy)} c B 0 g`);
        const lab = String(l.n), lw = textWidth(lab, 9) * 0.3528;
        ops.push(`BT /F2 ${f3(9 * 0.3528)} Tf 1 0 0 1 ${f3(cx - lw / 2)} ${f3(cy - 1.1)} Tm (${lab}) Tj ET`);
      }
      y = top - h;
      para(b.caption, 9);
      y -= 2;
    }
  }
  // assemble the PDF: catalog, pages, fonts, then one page + content object per page
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let len = 0;
  const push = (u: Uint8Array) => { chunks.push(u); len += u.length; };
  const ascii = (s: string) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff; return b; };
  const n = pages.length;
  const pageObj = (i: number) => 6 + i * 2, contentObj = (i: number) => 7 + i * 2;
  const title = `Assembly guide: ${info.brand} ${info.model}, ${info.project}`.replace(/[()\\]/g, '');
  const objs: (string | Uint8Array)[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${pageObj(i)} 0 R`).join(' ')}] /Count ${n} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    `<< /Title (${pdfText(title)}) /Producer (CASEVO) >>`,
  ];
  pages.forEach((p, i) => {
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f3(A4[0] * 72 / 25.4)} ${f3(A4[1] * 72 / 25.4)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObj(i)} 0 R >>`);
    const z = zlibSync(ascii(p.join('\n')), { level: 6 });
    const headPart = ascii(`<< /Length ${z.length} /Filter /FlateDecode >>\nstream\n`);
    const out = new Uint8Array(headPart.length + z.length + 10);
    out.set(headPart); out.set(z, headPart.length); out.set(ascii('\nendstream'), headPart.length + z.length);
    objs.push(out);
  });
  push(ascii('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'));
  objs.forEach((o, i) => {
    offsets.push(len);
    push(ascii(`${i + 1} 0 obj\n`));
    push(typeof o === 'string' ? ascii(o) : o);
    push(ascii('\nendobj\n'));
  });
  const xref = len;
  push(ascii(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  void enc;
  const all = new Uint8Array(len);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.length; }
  return all;
}

// ---------------------------------------------------------------- the package

export interface BuiltPackage { name: string; data: Uint8Array; files: PackageFile[]; skipped: { id: string; name: string; reason: string }[] }

/**
 * The ZIP. Only exportable parts go in; a failing main body (or any oversize part) refuses the whole package.
 * Throws an Error with the reason.
 */
export function buildPackage(full: AssemblyExport, info: PackageInfo): BuiltPackage {
  const sel = packageParts(full.components);
  if (sel.error) throw new Error(sel.error);
  const a: AssemblyExport = { ...full, components: sel.parts };
  const bed = info.bed ?? DEFAULT_BED;
  const { files, oversize } = packageFiles(a.components, info.bed, info.materialName);
  if (oversize.length) throw new Error(`Too large for the ${bed[0]} × ${bed[1]} × ${bed[2]} mm build volume: ${oversize.join(', ')}.`);
  assertClosed(a.components);
  const plates = layoutPlates(a, bed);
  const z: Zippable = {};
  const stls = files.filter((f) => f.kind === 'stl');
  for (const f of stls) z[f.name] = new Uint8Array(componentSTL(a.components.find((c) => c.id === f.componentId)!));
  const title = `${info.project} (${info.brand} ${info.model})`;
  const names3mf = plateNames(plates.plates, a.components, info.materialName);
  plates.plates.forEach((plate, i) => {
    z[names3mf[i]] = [multipart3MF(a, { title, mode: 'separate', plate, bed, materialName: info.materialName }), { level: 0 }];
  });
  if (a.components.length > 1) z['Assembled_Reference.3mf'] = [multipart3MF(a, { title, mode: 'assembled', bed, materialName: info.materialName }), { level: 0 }];
  z['Component_Information.txt'] = strToU8(componentInformation(a, info, files, sel.skipped));
  z['Assembly_Guide.pdf'] = [guidePDF(a, info, plates, files), { level: 0 }];
  z['manifest.json'] = strToU8(JSON.stringify({
    format: 'casevo-package/1', units: 'mm', project: info.project, phone: `${info.brand} ${info.model}`, phoneId: info.phoneId, generated: info.generated ?? null, physicallyTested: false, needsAdhesive: !!adhesiveNotice(a.components),
    printer: info.printer ? `${info.printer.brand} ${info.printer.model}` : null,
    // starting values from material data sheets, not slicer results
    printJobs: jobsOf(a, info),
    components: a.components.map((c) => ({ id: c.id, name: c.name, type: c.type, quantity: 1, materialName: info.materialName(c.materialId),
      ...(info.material ? { printSettings: printSettings(info.material(c.materialId), info.printer ?? null, c), printerNotes: printerIssues(info.material(c.materialId), info.printer ?? null).map((x) => x.text),
        ...(c.attachment ? { materialPair: checkPair(info.material(a.components[0].materialId), info.material(c.materialId), c.attachment.method), assembly: c.attachment.instructions } : {}) } : {}),
      file: stls.find((f) => f.componentId === c.id)!.name, material: c.materialId, color: c.color, size: c.size.map((v) => +v.toFixed(2)), massGrams: +c.massGrams.toFixed(2), attachment: c.attachment?.method ?? null, needsAdhesive: !!c.attachment?.needsAdhesive, tolerance: c.tolerance, assembledTransform: c.assembled, printTransform: c.print, /** from the assembled position to the STL file (row-major 3x4, mm) */ stlTransform: stlTransform(c).map((v) => +v.toFixed(5)) })),
    notSeparate: a.unavailable, leftOut: sel.skipped,
    files: files.map((f) => f.name),
  }, null, 2));
  return { name: packageName(info), data: zipSync(z), files, skipped: sel.skipped };
}

/** Plan from preview geometry (AssemblyResult, or the one-piece body size): the exact files a download writes. */
export function planFromComponents(components: (Pick<AssemblyComponent, 'id' | 'name' | 'type' | 'size' | 'exportable' | 'checks'> & { materialId?: string })[], bed: [number, number, number] | null, materialName?: NameOf) {
  const sel = packageParts(components);
  if (sel.error) return { files: [] as PackageFile[], skipped: sel.skipped, oversize: [] as string[], error: sel.error };
  const { files, oversize } = packageFiles(sel.parts, bed, materialName);
  return { files, skipped: sel.skipped, oversize, error: oversize.length ? `Too large for the build volume: ${oversize.join(', ')}.` : null };
}

export type { AssemblyResult };
