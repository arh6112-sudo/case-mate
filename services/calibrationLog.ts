/**
 * Calibration records: what the user observed when test-fitting printed calibration coupons.
 * Stored per browser (local mode). A record documents ONE configuration (phone profile, material,
 * printer, nozzle); it never upgrades a phone profile's verification level by itself.
 */
import { z } from 'zod';
import type { CalibrationKind } from '@/engine/calibration';

const KEY = 'casestudio.calibration.records';

export const calibrationRecordSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  kind: z.enum(['corner', 'width', 'lip', 'camera', 'buttons', 'port']),
  phoneId: z.string(),
  materialId: z.string(),
  printerId: z.string().nullable(),
  nozzle: z.number().nullable(),
  /** per-side offsets that were printed */
  offsets: z.array(z.number()),
  /** index into offsets of the best-fitting coupon, or null when none fitted */
  best: z.number().int().nullable(),
  installation: z.enum(['easy', 'firm', 'too-tight', 'not-tested']),
  removal: z.enum(['easy', 'firm', 'too-tight', 'not-tested']),
  retention: z.enum(['secure', 'loose', 'not-tested']),
  alignment: z.enum(['aligned', 'offset', 'not-tested']),
  cracking: z.boolean(),
  notes: z.string().max(2000),
});
export type CalibrationRecord = z.infer<typeof calibrationRecordSchema>;

export function listRecords(): CalibrationRecord[] {
  try {
    const parsed = z.array(calibrationRecordSchema).safeParse(JSON.parse(localStorage.getItem(KEY) ?? '[]'));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

export function saveRecord(r: Omit<CalibrationRecord, 'id' | 'createdAt'>): CalibrationRecord {
  const rec = calibrationRecordSchema.parse({ ...r, id: `cal_${Date.now().toString(36)}`, createdAt: new Date().toISOString() });
  localStorage.setItem(KEY, JSON.stringify([rec, ...listRecords()].slice(0, 200)));
  return rec;
}

export function deleteRecord(id: string) {
  localStorage.setItem(KEY, JSON.stringify(listRecords().filter((r) => r.id !== id)));
}

/** Best recorded per-side offset for this phone + material (+ printer), newest first. */
export function recommendedOffset(phoneId: string, materialId: string, printerId: string | null, kind?: CalibrationKind): CalibrationRecord | null {
  return listRecords().find((r) => r.phoneId === phoneId && r.materialId === materialId && r.printerId === printerId && r.best !== null && !r.cracking && (!kind || r.kind === kind)) ?? null;
}
