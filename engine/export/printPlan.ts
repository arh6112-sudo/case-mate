/**
 * How each part should be printed, whether the chosen printer can print it, and which parts can share one print job.
 * Recommendations are starting values from common filament datasheets, not slicer results: the filament maker's own values win.
 */
import type { MaterialFamily, MaterialProfile, PrinterProfile } from '@/types/profiles';
import type { AssemblyComponent } from '@/types/assembly';

interface FamilyPrinting { dry: { tempC: number; hours: number; need: 'recommended' | 'required' }; fan: [number, number]; speed: string; bed: string; brim: boolean }

const PRINTING: Record<MaterialFamily, FamilyPrinting> = {
  TPU: { dry: { tempC: 50, hours: 6, need: 'required' }, fan: [30, 60], speed: 'slow (20 to 40 mm/s)', bed: 'textured plate, or smooth plate with glue stick as a release layer', brim: false },
  PLA: { dry: { tempC: 45, hours: 4, need: 'recommended' }, fan: [80, 100], speed: 'normal', bed: 'any clean plate', brim: false },
  PETG: { dry: { tempC: 60, hours: 6, need: 'recommended' }, fan: [30, 50], speed: 'moderate', bed: 'textured plate (PETG can stick too firmly to smooth PEI or glass)', brim: false },
  ABS: { dry: { tempC: 70, hours: 4, need: 'recommended' }, fan: [0, 20], speed: 'normal', bed: 'smooth or textured PEI, with glue stick if the corners lift', brim: true },
  ASA: { dry: { tempC: 70, hours: 4, need: 'recommended' }, fan: [0, 20], speed: 'normal', bed: 'smooth or textured PEI, with glue stick if the corners lift', brim: true },
  PA: { dry: { tempC: 75, hours: 12, need: 'required' }, fan: [0, 30], speed: 'moderate', bed: 'glass-fibre plate or PEI with a nylon adhesive', brim: true },
  CUSTOM: { dry: { tempC: 50, hours: 6, need: 'recommended' }, fan: [30, 60], speed: 'as the filament maker recommends', bed: 'as the filament maker recommends', brim: false },
};

export interface PrintSettings {
  nozzleTemp: [number, number]; bedTemp: [number, number];
  layerHeight: number; walls: number; infill: number;
  fan: [number, number]; speed: string; bed: string; brim: boolean; supports: boolean;
  drying: { tempC: number; hours: number; need: 'recommended' | 'required' };
  enclosure: boolean;
  orientation: string;
}

/** Small contours get fine layers and solid walls; the body is printed at the printer's standard height. */
export function printSettings(material: MaterialProfile, printer: PrinterProfile | null, part: Pick<AssemblyComponent, 'type' | 'attachment'>): PrintSettings {
  const f = PRINTING[material.family] ?? PRINTING.CUSTOM;
  const body = part.type === 'main-body';
  const lh = printer?.layerHeight ?? { min: 0.08, max: 0.28, default: 0.2 };
  return {
    nozzleTemp: material.nozzleTemp, bedTemp: material.bedTemp,
    layerHeight: body ? lh.default : Math.max(lh.min, Math.min(0.12, lh.default)),
    walls: body ? 3 : 4, infill: 100,
    fan: f.fan, speed: f.speed, bed: f.bed, brim: f.brim || !body, supports: false,
    drying: f.dry, enclosure: material.requiresEnclosure,
    orientation: body ? 'back on the bed' : part.attachment?.insertFrom === 'inside' ? 'flange on the bed (the file is already turned)' : 'outer face on the bed (the file is already turned)',
  };
}

export interface PrinterIssue { level: 'fail' | 'review'; text: string }

/** Can this printer print this material at all? Without a printer nothing is claimed. */
export function printerIssues(material: MaterialProfile, printer: PrinterProfile | null): PrinterIssue[] {
  if (!printer) return [];
  const out: PrinterIssue[] = [];
  const name = `${printer.brand} ${printer.model}`;
  if (printer.maxNozzleTemp < material.nozzleTemp[0]) out.push({ level: 'fail', text: `${material.name} needs at least ${material.nozzleTemp[0]} °C; the nozzle of the ${name} reaches ${printer.maxNozzleTemp} °C.` });
  if (printer.maxBedTemp < material.bedTemp[0]) out.push({ level: 'fail', text: `${material.name} needs a ${material.bedTemp[0]} °C bed; the ${name} reaches ${printer.maxBedTemp} °C.` });
  if (material.family !== 'CUSTOM' && !printer.materials.includes(material.family)) out.push({ level: 'review', text: `${material.name} is not on the material list of the ${name}.` });
  if (material.requiresEnclosure && !printer.enclosed) out.push({ level: 'review', text: `${material.name} needs an enclosed printer; the ${name} is open, so parts can warp or split.` });
  if (material.prefersDirectDrive && printer.extruder === 'bowden') out.push({ level: 'review', text: `Flexible ${material.name} feeds badly through a Bowden tube.` });
  if (material.flexModulus < 30 && printer.nozzle < 0.4) out.push({ level: 'review', text: `Very soft ${material.name} clogs easily in a ${printer.nozzle} mm nozzle.` });
  return out;
}

export interface PrintJob { materialId: string; materialName: string; parts: { id: string; name: string; color: string }[]; /** filament changes: the job has more than one colour */ colors: string[] }
export interface PrintJobs { jobs: PrintJob[]; /** may everything be printed together on this printer? */ together: boolean; reason: string }

const overlap = (a: [number, number], b: [number, number]) => Math.min(a[1], b[1]) - Math.max(a[0], b[0]);

/**
 * One job per material is always right, and is what the files in the package are made for. Printing several materials in one
 * job is only called possible when the printer can switch filament AND the materials can share bed and nozzle temperature,
 * chamber and feeding.
 */
export function printJobs(parts: { id: string; name: string; color: string; materialId: string; colors?: string[] }[], find: (id: string) => MaterialProfile, printer: PrinterProfile | null): PrintJobs {
  const jobs: PrintJob[] = [];
  for (const p of parts) {
    let j = jobs.find((x) => x.materialId === p.materialId);
    if (!j) jobs.push((j = { materialId: p.materialId, materialName: find(p.materialId).name, parts: [], colors: [] }));
    j.parts.push({ id: p.id, name: p.name, color: p.color });
    for (const c of p.colors ?? [p.color]) if (!j.colors.includes(c.toLowerCase())) j.colors.push(c.toLowerCase());
  }
  const mats = jobs.map((j) => find(j.materialId));
  if (mats.length < 2) return { jobs, together: true, reason: 'All parts use the same material and can be printed together.' };
  const separate = (reason: string): PrintJobs => ({ jobs, together: false, reason: `${reason} Print one job per material and assemble the parts afterwards.` });
  if (!printer) return separate('No printer is selected, so it is not known whether these materials can be printed together.');
  const name = `${printer.brand} ${printer.model}`;
  if (!printer.multicolor.supported) return separate(`The ${name} cannot change filament by itself.`);
  if (mats.length > printer.multicolor.maxColors) return separate(`The ${name} holds ${printer.multicolor.maxColors} filaments; this case needs ${mats.length} materials.`);
  if (mats.some((m) => m.flexibility === 'flexible')) return separate('Flexible filament usually cannot be fed by an automatic filament changer.');
  for (const [i, a] of mats.entries()) for (const b of mats.slice(i + 1)) {
    if (overlap(a.bedTemp, b.bedTemp) < 0) return separate(`${a.name} and ${b.name} need different bed temperatures.`);
    if (overlap(a.nozzleTemp, b.nozzleTemp) < -20) return separate(`${a.name} and ${b.name} need very different nozzle temperatures.`);
    if (a.requiresEnclosure !== b.requiresEnclosure) return separate(`${a.requiresEnclosure ? a.name : b.name} needs a warm closed chamber, which softens ${a.requiresEnclosure ? b.name : a.name}.`);
  }
  return { jobs, together: true, reason: `The ${name} may print these materials in one job. Use a purge tower, because leftovers of one material weaken the other.` };
}

/** "TPU 95A" → "TPU95A", "PA (Nylon)" → "PA" for file names. */
export const materialCode = (m: Pick<MaterialProfile, 'name'>) => m.name.replace(/\(.*?\)/g, '').replace(/[^A-Za-z0-9]+/g, '') || 'Material';
