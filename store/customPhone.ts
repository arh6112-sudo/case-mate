/**
 * Custom phones in the studio. The profile lives in the open design (design.phone), so the panel, the 2D drawing, undo,
 * saving, other devices and every export read the same numbers. The list of own phones is a convenience copy in this
 * browser (data/registry.ts); deleting it never changes a design.
 */
import { getPhones, phoneOf, writeCustom } from '@/data/registry';
import { builtinPhones } from '@/data/phones';
import { validatePhoneProfile } from '@/engine/validation/phoneProfile';
import { phoneProfileSchema, type PhoneProfile } from '@/types/profiles';
import { useDrawing } from './drawing';
import { useEditor } from './editor';

export const CUSTOM_NOTE = 'Measured and entered by the user. Not verified: print the fit tests before a whole case.';
const newId = () => `custom-phone-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** A typical current phone as a starting point: every value is meant to be replaced by a measurement. */
export function blankPhone(): PhoneProfile {
  return phoneProfileSchema.parse({
    id: newId(), brand: 'Custom', model: 'My phone', year: new Date().getFullYear(), verification: 'demonstration', custom: true, sourceNote: CUSTOM_NOTE,
    body: { width: 74, height: 155, thickness: 8.2, cornerRadius: 10, edgeRadius: 1.6 },
    camera: {
      u: -17, v: 57, width: 32, height: 34, cornerRadius: 9, bump: 2.4, plateau: 1.6, layout: 'island',
      lenses: [{ id: 'lens-1', u: -24.5, v: 65, d: 13, protrusion: 2.4 }, { id: 'lens-2', u: -24.5, v: 49, d: 13, protrusion: 2.4 }],
    },
    backFeatures: [{ id: 'flash-1', kind: 'flash', u: -8, v: 57, d: 5, protrusion: 1.6 }],
    buttons: [{ id: 'power', kind: 'power', side: 'right', fromTop: 48, length: 12 }, { id: 'volume', kind: 'volume-rocker', side: 'left', fromTop: 48, length: 24 }],
    bottom: [{ id: 'usb', kind: 'usb-c', x: 0, width: 9.2, height: 3.6 }, { id: 'speaker', kind: 'speaker', x: 16, width: 11, height: 2.2 }, { id: 'mic', kind: 'microphone', x: -16, width: 6, height: 2.2 }],
    tolerance: 0.15, uncertainty: 0.2,
  });
}

/** An own copy of a phone with a new id; a library phone's provenance is not carried over, because the copy can be changed. */
export function copyPhone(src: PhoneProfile, model = `${src.model} (custom)`): PhoneProfile {
  const { dataStatus: _s, groupSources: _g, sources: _r, accessoryGuide: _a, ...rest } = structuredClone(src);
  return phoneProfileSchema.parse({ ...rest, id: newId(), model, verification: 'demonstration', custom: true, sourceNote: `${CUSTOM_NOTE} Started from ${src.brand} ${src.model}.` });
}

export const ownPhones = (): PhoneProfile[] => getPhones().filter((p) => p.custom && !builtinPhones.some((b) => b.id === p.id));

/** Opens a custom phone in the current design. The case style, colours and patterns stay. */
export function openCustomPhone(phone: PhoneProfile) {
  const st = useEditor.getState();
  st.update((d) => ({ ...d, phoneId: phone.id, phone: structuredClone(phone) }));
  // the phone's own measurements can be typed into the 2D drawing: show them there
  const draw = useDrawing.getState();
  if (!draw.dimCategories.includes('phone')) draw.toggleCategory('phone');
}

/**
 * One change to the open custom phone. Impossible values are refused with the reason and nothing is changed; values are
 * never corrected silently. A problem that existed before does not block a change that does not add a new one.
 */
export function editPhone(fn: (p: PhoneProfile) => PhoneProfile, key?: string): string | null {
  const st = useEditor.getState();
  const cur = st.design.phone;
  if (!cur || cur.id !== st.design.phoneId) return 'This design does not use a custom phone.';
  const next = fn(structuredClone(cur));
  const before = new Set(validatePhoneProfile(cur).errors);
  const check = validatePhoneProfile(next);
  const fresh = check.errors.find((e) => !before.has(e));
  if (!check.profile || fresh) return fresh ?? check.errors[0] ?? 'These values do not describe a phone.';
  const phone = check.profile;
  st.update((d) => ({ ...d, phone }), key ? `phone:${key}` : undefined);
  return null;
}

/** Keeps a copy in "My phones" of this browser; same id = update. */
export function keepPhone(phone: PhoneProfile): string | null {
  const r = writeCustom('phones', [...ownPhones().filter((p) => p.id !== phone.id), phone]);
  return r.ok ? null : 'This browser could not store the phone.';
}
export function forgetPhone(id: string) { writeCustom('phones', ownPhones().filter((p) => p.id !== id)); }
export const currentPhone = () => phoneOf(useEditor.getState().design);
