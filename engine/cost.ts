/**
 * Material consumption and manufacturing cost.
 *
 * Preliminary estimates use the SOLID model volume (100 % infill) and the material density, so they are an
 * upper bound for material. Print time is never invented: it comes from the user (ideally the slicer's
 * estimate). When a slicer-reported mass is entered it replaces the solid-model mass.
 */
export const DENSITY: Record<string, number> = { TPU: 1.21, PLA: 1.24, PETG: 1.27, ABS: 1.04, ASA: 1.07, PA: 1.14, CUSTOM: 1.2 };

export interface CostAssumptions {
  currency: string;
  /** price per kg of filament */
  pricePerKg: number;
  filamentDiameter: number;
  /** slicer-reported filament mass (g); null = use the solid-model estimate */
  slicerGrams: number | null;
  /** print duration in hours from the slicer; null = unknown (no time-based costs) */
  printHours: number | null;
  powerWatts: number;
  pricePerKWh: number;
  /** printer depreciation per print hour */
  depreciationPerHour: number;
  maintenancePerHour: number;
  laborHours: number;
  laborRate: number;
  /** extra allowance for failed prints (%) */
  failurePercent: number;
}

export const DEFAULT_COST: CostAssumptions = {
  currency: 'EUR', pricePerKg: 22, filamentDiameter: 1.75, slicerGrams: null, printHours: null,
  powerWatts: 120, pricePerKWh: 0.35, depreciationPerHour: 0, maintenancePerHour: 0, laborHours: 0, laborRate: 0, failurePercent: 10,
};

export interface CostBreakdown {
  massSource: 'solid-model' | 'slicer';
  grams: number;
  /** filament length in metres */
  filamentMeters: number;
  material: number;
  electricity: number | null;
  depreciation: number | null;
  maintenance: number | null;
  labor: number;
  failure: number;
  total: number;
  /** time-based items omitted because no print time was entered */
  timeUnknown: boolean;
}

/** `partsGrams`: solid mass of a case of several parts, each in its own material; without it the whole volume is `family`. */
export function estimateCost(volumeMm3: number, family: string, a: CostAssumptions, partsGrams?: number): CostBreakdown {
  const density = partsGrams && volumeMm3 > 0 ? partsGrams / (volumeMm3 / 1000) : DENSITY[family] ?? DENSITY.CUSTOM; // g/cm³
  const solidGrams = (volumeMm3 / 1000) * density;
  const grams = a.slicerGrams && a.slicerGrams > 0 ? a.slicerGrams : solidGrams;
  const area = Math.PI * (a.filamentDiameter / 2) ** 2; // mm²
  const filamentMeters = (grams / density) * 1000 / area / 1000;
  const material = (grams / 1000) * a.pricePerKg;
  const h = a.printHours && a.printHours > 0 ? a.printHours : null;
  const electricity = h === null ? null : (a.powerWatts / 1000) * h * a.pricePerKWh;
  const depreciation = h === null ? null : a.depreciationPerHour * h;
  const maintenance = h === null ? null : a.maintenancePerHour * h;
  const labor = a.laborHours * a.laborRate;
  const base = material + (electricity ?? 0) + (depreciation ?? 0) + (maintenance ?? 0);
  const failure = base * (a.failurePercent / 100);
  return {
    massSource: a.slicerGrams && a.slicerGrams > 0 ? 'slicer' : 'solid-model',
    grams, filamentMeters, material, electricity, depreciation, maintenance, labor, failure,
    total: base + failure + labor,
    timeUnknown: h === null,
  };
}
