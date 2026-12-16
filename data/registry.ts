/**
 * Runtime registry: built-in databases merged with user/admin-defined custom profiles.
 * Custom entries are validated with the zod schemas so the app never consumes malformed profiles.
 */
import { z } from 'zod';
import { builtinPhones } from './phones';
import { builtinMaterials } from './materials';
import { builtinPrinters } from './printers';
import {
  materialProfileSchema,
  phoneProfileSchema,
  printerProfileSchema,
  type MaterialProfile,
  type PhoneProfile,
  type PrinterProfile,
} from '@/types/profiles';

export const CUSTOM_KEYS = {
  phones: 'casestudio.custom.phones',
  printers: 'casestudio.custom.printers',
  materials: 'casestudio.custom.materials',
} as const;

function readCustom<T>(key: string, schema: z.ZodType<T, z.ZodTypeDef, unknown>): T[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = z.array(schema).safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

export function writeCustom(kind: keyof typeof CUSTOM_KEYS, entries: unknown[]): { ok: true } | { ok: false; error: string } {
  const schema = kind === 'phones' ? phoneProfileSchema : kind === 'printers' ? printerProfileSchema : materialProfileSchema;
  const parsed = z.array(schema as z.ZodTypeAny).safeParse(entries);
  if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n') };
  try {
    window.localStorage.setItem(CUSTOM_KEYS[kind], JSON.stringify(parsed.data));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

export function getPhones(): PhoneProfile[] {
  return [...builtinPhones, ...readCustom(CUSTOM_KEYS.phones, phoneProfileSchema)];
}
export function getMaterials(): MaterialProfile[] {
  return [...builtinMaterials, ...readCustom(CUSTOM_KEYS.materials, materialProfileSchema)];
}
export function getPrinters(): PrinterProfile[] {
  return [...builtinPrinters, ...readCustom(CUSTOM_KEYS.printers, printerProfileSchema)];
}

export const isCustomId = (id: string) => id.startsWith('custom') && !builtinPhones.some((p) => p.id === id);

/**
 * A design that names a custom phone without carrying its measurements ("New design" made such designs until 2026-12-16): the
 * phone is taken from My phones of this browser, otherwise the design goes to a listed phone instead of showing wrong sizes.
 */
export function withPhone<T extends { phoneId: string; phone?: PhoneProfile }>(d: T): T {
  if (d.phone || !isCustomId(d.phoneId)) return d;
  const own = getPhones().find((p) => p.id === d.phoneId);
  return own ? { ...d, phone: own } : { ...d, phoneId: DEFAULT_PHONE };
}
const DEFAULT_PHONE = 'apple-iphone-15';

/** The phone a design is for: its own custom profile when it carries one, otherwise the library profile. */
export function phoneOf(design: { phoneId: string; phone?: PhoneProfile }): PhoneProfile {
  return design.phone && design.phone.id === design.phoneId ? design.phone : findPhone(design.phoneId);
}

export function findPhone(id: string) {
  return getPhones().find((p) => p.id === id) ?? builtinPhones[0];
}
export function findMaterial(id: string) {
  return getMaterials().find((m) => m.id === id) ?? builtinMaterials[0];
}
export function findPrinter(id: string | null) {
  if (!id) return null;
  return getPrinters().find((p) => p.id === id) ?? null;
}
