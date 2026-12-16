/**
 * The manufacturing package, in one of two constructions that can never be mistaken for each other:
 *
 *   one-piece       CASEVO_..._One_Piece.zip        One_Piece_Case_<material>.stl / .3mf
 *   separate parts  CASEVO_..._Separate_Parts.zip   Printable_Parts_STL/  every part on its own
 *                                                   Printable_Parts_3MF/  the same parts with colour and material
 *                                                   Print_Plates/         extra: the parts laid out, one job per material
 *                                                   Assembly_Reference/   the parts in place, for looking at only
 *
 * Both add Component_Information.txt, Assembly_Guide.pdf and a machine-readable manifest.json. A package with separate
 * parts is complete or it is not written: a part that cannot be printed is never left out silently. Pure functions; access control and paywall live in services/multipartExport.ts.
 *
 * planPackage() lists the exact file names from the preview geometry (no meshes), so the export centre can show them
 * before anything is generated; buildPackage() writes exactly those names from final-quality meshes.
 */
import { strToU8, zipSync, zlibSync, type Zippable } from 'fflate';
import type { AssemblyComponent, AssemblyExport, AssemblyResult, Transform } from '@/types/assembly';
import type { ExportMeshes, MeshData } from '@/types/engine';
import { assertClosed, component3MF, DEFAULT_BED, componentSTL, explodedScene, layoutPlates, multipart3MF, packPlates, stlTransform, type Plates } from './multipart';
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

export type Construction = 'one-piece' | 'separate-parts';
/** Folders of a package with separate parts. Only the first two hold the printable parts themselves. */
export const FOLDER = { stl: 'Printable_Parts_STL/', mf: 'Printable_Parts_3MF/', plates: 'Print_Plates/', reference: 'Assembly_Reference/' } as const;
export const REFERENCE_FILE = `${FOLDER.reference}Assembled_Reference.3mf`;

/** `name` is the path in the ZIP. role: a part on its own, an extra plate with several of them, or the assembled view. */
export interface PackageFile { name: string; kind: 'stl' | '3mf' | 'info' | 'guide' | 'manifest'; role: 'part' | 'plate' | 'reference' | 'document'; detail: string; componentId?: string }

// ---------------------------------------------------------------- names

const words = (s: string) => s.normalize('NFKD').replace(/[^\w\s-]/g, '').trim().split(/[\s_-]+/).filter(Boolean);
/** "Galaxy S26 Ultra" → "Galaxy_S26_Ultra" */
export const fileWords = (s: string) => words(s).map((w) => (/[A-Z]/.test(w) ? w : w[0].toUpperCase() + w.slice(1))).join('_');

/** CASEVO_<Brand>_<Model>_<Project>_<construction>.zip; the brand is not repeated when the model already starts with it. */
export function packageName(info: Pick<PackageInfo, 'brand' | 'model' | 'project'>, construction: Construction): string {
  const brand = fileWords(info.brand), model = fileWords(info.model);
  const phone = model.toLowerCase().startsWith(brand.toLowerCase()) ? model : `${brand}_${model}`;
  const project = fileWords(info.project);
  return `CASEVO_${phone}${project ? `_${project}` : ''}_${construction === 'one-piece' ? 'One_Piece' : 'Separate_Parts'}.zip`;
}

type Part = Pick<AssemblyComponent, 'id' | 'name' | 'size'> & { materialId?: string };
type NameOf = (materialId: string) => string;

/**
 * "01_Main_Case_Body_TPU95A.stl", "02_Flash_Contour_PETG.stl": the number follows the parts list in the guide, the material
 * is always named. Names stay unique; the file never says which folder it is in.
 */
export function partFileNames(parts: Part[], materialName?: NameOf): string[] {
  const code = (c: Part) => (materialName && c.materialId ? `_${materialCode({ name: materialName(c.materialId) })}` : '');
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

const DOCUMENTS: PackageFile[] = [
  { name: 'Component_Information.txt', kind: 'info', role: 'document', detail: 'Parts list with materials, print settings, print jobs, attachment and warnings' },
  { name: 'Assembly_Guide.pdf', kind: 'guide', role: 'document', detail: 'Picture, printing notes and assembly order (provisional)' },
  { name: 'manifest.json', kind: 'manifest', role: 'document', detail: 'Machine-readable parts list with transforms' },
];

/** Exact list of files a package of these parts contains. */
export function packageFiles(parts: Part[], bed: [number, number, number] | null, materialName?: NameOf, construction: Construction = 'separate-parts'): { files: PackageFile[]; oversize: string[] } {
  const b = bed ?? DEFAULT_BED;
  if (construction === 'one-piece') {
    const c = parts[0], code = materialName && c.materialId ? `_${materialCode({ name: materialName(c.materialId) })}` : '', size = `${c.size.map((v) => v.toFixed(1)).join(' × ')} mm`;
    return { oversize: packPlates(parts, b).oversize, files: [
      { name: `One_Piece_Case${code}.stl`, kind: 'stl', role: 'part', componentId: c.id, detail: `The complete case as one model, ${size}` },
      { name: `One_Piece_Case${code}.3mf`, kind: '3mf', role: 'plate', componentId: c.id, detail: 'The same case with its colours, on the print plate' },
      ...DOCUMENTS,
    ] };
  }
  const names = partFileNames(parts, materialName);
  const packed = packPlates(parts, b);
  const plates = plateNames(packed.plates, parts, materialName);
  const files: PackageFile[] = parts.map((c, i) => ({ name: FOLDER.stl + names[i], kind: 'stl', role: 'part', componentId: c.id, detail: `${c.name} only, ${c.size.map((v) => v.toFixed(1)).join(' × ')} mm` }));
  parts.forEach((c, i) => files.push({ name: FOLDER.mf + names[i].replace(/\.stl$/, '.3mf'), kind: '3mf', role: 'part', componentId: c.id, detail: `${c.name} only, with its colour and material` }));
  packed.plates.forEach((p, i) => files.push({ name: FOLDER.plates + plates[i], kind: '3mf', role: 'plate', detail: `${p.length} part${p.length === 1 ? '' : 's'} laid out on a ${b[0]} × ${b[1]} mm plate${bed ? '' : ' (assumed)'}` }));
  files.push({ name: REFERENCE_FILE, kind: '3mf', role: 'reference', detail: 'All parts in place, to look at. Not for printing' });
  return { files: [...files, ...DOCUMENTS], oversize: packed.oversize };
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
      id: 'main-body', type: 'main-body', name: 'One-piece case', quantity: 1, openingIds: [], hardwareIds: [], materialId: o.materialId, color: o.color,
      size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]], volume, massGrams: (volume / 1000) * o.densityGcm3, attachment: null, tolerance: null,
      checks: [], status: 'pass', exportable: true, assembled: I, print: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, -min[2]], explode: 0,
      mesh: m, volumes: meshes.groups.map((g) => ({ color: g.color, mesh: g.mesh })),
    }],
    unavailable: [], notes: [], valid: true,
  };
}

export const NOTHING_SEPARATE = 'No part of this case can be printed separately on this phone with these settings.';

/**
 * Why these parts cannot be packaged, or null. The body has a pocket for every part, so a package without one of them is not a
 * case: one failing part refuses the package. Separate parts that are only a body are refused as well, because that file would
 * be a one-piece case under the wrong name.
 */
export function packageProblem(components: Pick<AssemblyComponent, 'name' | 'type' | 'exportable' | 'checks'>[], construction: Construction, unavailable: { name: string; reason: string }[] = []): string | null {
  if (!components.some((c) => c.type === 'main-body')) return 'There is no main body.';
  const bad = components.filter((c) => !c.exportable);
  if (bad.length) return bad.map((c) => `${c.name} cannot be printed: ${c.checks.filter((k) => k.status === 'fail').map((k) => k.detail).join(' ') || 'it does not pass its checks'}`).join(' ');
  if (construction === 'separate-parts' && components.length < 2) return [NOTHING_SEPARATE, ...unavailable.map((u) => `${u.name}: ${u.reason}`), 'Choose the one-piece case instead.'].join(' ');
  return null;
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

export function componentInformation(a: AssemblyExport, info: PackageInfo, files: PackageFile[]): string {
  const L: string[] = [];
  const of = (id: string, kind: PackageFile['kind']) => files.find((f) => f.componentId === id && f.kind === kind)?.name ?? '';
  const multi = files.some((f) => f.role === 'reference');
  L.push('CASEVO manufacturing package', '============================', '');
  L.push(`Project:   ${info.project}`, `Phone:     ${info.brand} ${info.model} (${info.phoneId})`, `Generated: ${info.generated ?? new Date().toISOString()}`, 'Units:     millimetres', `Type:      ${multi ? 'separate parts, each printed on its own and then assembled' : 'one-piece case, printed as one model'}`, `Parts:     ${a.components.length}`, 'Physically tested: no', '');
  L.push('Parts', '-----');
  a.components.forEach((c, i) => {
    L.push(`${String(i + 1).padStart(2, '0')}  ${c.name}  [${c.id}]`);
    L.push(`    File:       ${of(c.id, 'stl')}`, `                ${of(c.id, '3mf')}`);
    L.push(`    Material:   ${info.materialName(c.materialId)}`);
    L.push(`    Quantity:   ${c.quantity}`, `    Colour:     ${c.color}`);
    L.push(`    Size:       ${printSize(c).map(mm).join(' × ')} mm (width × height × depth, as worn)`);
    L.push(`    Mass:       ${c.massGrams.toFixed(1)} g estimated (solid)`);
    if (c.attachment) {
      L.push(`    Attachment: ${METHOD[c.attachment.method]}, in the ${c.attachment.host.toLowerCase()}${c.attachment.needsAdhesive ? ', needs adhesive' : ''}${c.attachment.removable ? ', removable' : ''}`);
      L.push(`                pocket depth ${c.attachment.pocketDepth.toFixed(2)} mm, material under the pocket ${c.attachment.ledge.toFixed(2)} mm, retention ${c.attachment.retention.toFixed(2)} mm${c.attachment.keys ? `, ${c.attachment.keys} locating keys` : ''}`);
      L.push(`    Assembly:   ${c.attachment.instructions}`);
    } else L.push(`    Attachment: ${multi && c.type === 'main-body' ? 'none (this is the part the others attach to)' : 'none'}`);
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
  if (a.unavailable.length) {
    L.push('Not separate parts', '------------------');
    for (const u of a.unavailable) L.push(`- ${u.name}: kept in the case. ${u.reason}`);
    L.push('');
  }
  L.push('Warnings', '--------');
  for (const w of [...GENERAL_WARNINGS, ...a.notes]) L.push(`- ${w}`);
  if (a.components.some((c) => c.attachment)) L.push('- The attachment mechanisms are provisional. Print the smallest part first and test its fit before printing the case.');
  const glue = adhesiveNotice(a.components);
  if (glue) L.push(`- ${glue.title}. ${glue.text}`, '- Glued parts: choose an adhesive that suits both materials (TPU and PETG bond poorly with many glues); test on a scrap piece.');
  L.push('', 'Files', '-----');
  for (const f of files) L.push(`${f.name.padEnd(58)} ${f.detail}`);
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
  const stl = (id: string) => files.find((f) => f.componentId === id && f.kind === 'stl')?.name.split('/').pop() ?? '';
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
      rows: a.components.map((c, i) => ({ swatch: c.color, cells: [String(i + 1), `${c.name}\n${stl(c.id)}`, info.materialName(c.materialId), c.color, c.size.map(mm).join(' × '), `${c.massGrams.toFixed(1)} g`, c.attachment ? `${METHOD[c.attachment.method]}${c.tolerance ? `; gap ${c.tolerance.radial.toFixed(2)} mm` : ''}` : c.type === 'main-body' ? 'Base part' : 'Not attached'] })) },
    ...(info.material ? [{ k: 'h2' as const, text: 'Print settings' }, {
      k: 'table' as const, head: ['#', 'Material', 'Nozzle / bed (°C)', 'Layer', 'Walls', 'Drying', 'On the bed'], widths: [8, 28, 34, 16, 14, 34, 46],
      rows: a.components.map((c, i) => { const t = printSettings(info.material!(c.materialId), info.printer ?? null, c); return { cells: [String(i + 1), info.materialName(c.materialId), `${t.nozzleTemp.join('-')} / ${t.bedTemp.join('-')}`, `${t.layerHeight} mm`, `${t.walls}, ${t.infill} %`, `${t.drying.hours} h at ${t.drying.tempC} °C${t.drying.need === 'required' ? ' (required)' : ''}`, t.orientation] }; }),
    }, { k: 'p' as const, text: `${jobsOf(a, info)!.reason} These are starting values from data sheets, not slicer results.` }] : []),
    { k: 'h2', text: 'Printing' },
    { k: 'list', items: [
      'The STL files are already turned to their print orientation and stand on the bed. The main body prints with its back on the bed.' + (multi ? ' Parts inserted from inside print turned over, flange on the bed; the others print with their outer face on the bed.' : ''),
      ...(multi ? [`Every part has its own file: as STL in ${FOLDER.stl} and, with its colour and material, as 3MF in ${FOLDER.mf}. Print them one by one, each with its own filament.`] : []),
      `${multi ? 'Optional, several parts at once' : 'With several filaments'}: open ${files.filter((x) => x.role === 'plate').map((x) => x.name).join(', ')}. Its parts are numbered 1, 2, 3 and so on; put the matching filament in each slot and check that your printer can combine the materials you picked.`,
      ...(multi ? [`${REFERENCE_FILE} shows the parts in place for checking. Do not print it as one object: where a part rests on the case the two can fuse.`] : []),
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
      ...order.map((c) => `${c.name} (part ${a.components.indexOf(c) + 1}): ${c.attachment?.instructions ?? 'a part of its own, it is not attached to the case.'}`),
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

export interface BuiltPackage { name: string; data: Uint8Array; files: PackageFile[] }

/**
 * The ZIP. One part that fails or does not fit the printer refuses the whole package. Throws an Error with the reason.
 */
export function buildPackage(a: AssemblyExport, info: PackageInfo, construction: Construction): BuiltPackage {
  const problem = packageProblem(a.components, construction, a.unavailable);
  if (problem) throw new Error(problem);
  const bed = info.bed ?? DEFAULT_BED;
  const { files, oversize } = packageFiles(a.components, info.bed, info.materialName, construction);
  if (oversize.length) throw new Error(`Too large for the ${bed[0]} × ${bed[1]} × ${bed[2]} mm build volume: ${oversize.join(', ')}.`);
  assertClosed(a.components);
  const plates = layoutPlates(a, bed);
  const z: Zippable = {};
  const fileOf = (id: string, kind: '3mf' | 'stl') => files.find((f) => f.role === 'part' && f.kind === kind && f.componentId === id)?.name;
  const title = `${info.project} (${info.brand} ${info.model})`;
  for (const c of a.components) {
    z[fileOf(c.id, 'stl')!] = new Uint8Array(componentSTL(c));
    const own = fileOf(c.id, '3mf');
    if (own) z[own] = [component3MF(a, c, { title: `${c.name}, ${title}`, bed, materialName: info.materialName }), { level: 0 }];
  }
  const plateFiles = files.filter((f) => f.role === 'plate');
  plates.plates.forEach((plate, i) => {
    z[plateFiles[i].name] = [multipart3MF(a, { title, mode: 'separate', plate, bed, materialName: info.materialName }), { level: 0 }];
  });
  if (construction === 'separate-parts') z[REFERENCE_FILE] = [multipart3MF(a, { title, mode: 'assembled', bed, materialName: info.materialName }), { level: 0 }];
  z['Component_Information.txt'] = strToU8(componentInformation(a, info, files));
  z['Assembly_Guide.pdf'] = [guidePDF(a, info, plates, files), { level: 0 }];
  z['manifest.json'] = strToU8(JSON.stringify({
    format: 'casevo-package/2', construction, units: 'mm', project: info.project, phone: `${info.brand} ${info.model}`, phoneId: info.phoneId, generated: info.generated ?? null, physicallyTested: false, needsAdhesive: !!adhesiveNotice(a.components),
    printer: info.printer ? `${info.printer.brand} ${info.printer.model}` : null,
    // starting values from material data sheets, not slicer results
    printJobs: jobsOf(a, info),
    components: a.components.map((c) => ({ id: c.id, name: c.name, type: c.type, quantity: 1, materialName: info.materialName(c.materialId),
      ...(info.material ? { printSettings: printSettings(info.material(c.materialId), info.printer ?? null, c), printerNotes: printerIssues(info.material(c.materialId), info.printer ?? null).map((x) => x.text),
        ...(c.attachment ? { materialPair: checkPair(info.material(a.components[0].materialId), info.material(c.materialId), c.attachment.method), assembly: c.attachment.instructions } : {}) } : {}),
      file: fileOf(c.id, 'stl')!, file3mf: fileOf(c.id, '3mf') ?? plateFiles[0].name, material: c.materialId, color: c.color, size: c.size.map((v) => +v.toFixed(2)), massGrams: +c.massGrams.toFixed(2), attachment: c.attachment?.method ?? null, needsAdhesive: !!c.attachment?.needsAdhesive, tolerance: c.tolerance, assembledTransform: c.assembled, printTransform: c.print, /** from the assembled position to the STL file (row-major 3x4, mm) */ stlTransform: stlTransform(c).map((v) => +v.toFixed(5)) })),
    notSeparate: a.unavailable, notes: a.notes,
    printPlates: plates.plates.map((p, i) => ({ file: plateFiles[i].name, material: a.components.find((c) => c.id === p[0].id)!.materialId, parts: p.map((x) => x.id) })),
    // for looking at only, never a file to print
    assemblyReference: construction === 'separate-parts' ? REFERENCE_FILE : null,
    files: files.map((f) => f.name),
  }, null, 2));
  return { name: packageName(info, construction), data: zipSync(z), files };
}

/** Plan from preview geometry (AssemblyResult, or the one-piece body size): the exact files a download writes. */
export function planFromComponents(components: (Pick<AssemblyComponent, 'id' | 'name' | 'type' | 'size' | 'exportable' | 'checks'> & { materialId?: string })[], bed: [number, number, number] | null, materialName: NameOf | undefined, construction: Construction, unavailable: { name: string; reason: string }[] = []) {
  const problem = packageProblem(components, construction, unavailable);
  if (problem) return { files: [] as PackageFile[], oversize: [] as string[], error: problem };
  const { files, oversize } = packageFiles(components, bed, materialName, construction);
  return { files, oversize, error: oversize.length ? `Too large for the build volume: ${oversize.join(', ')}.` : null };
}

export type { AssemblyResult };
