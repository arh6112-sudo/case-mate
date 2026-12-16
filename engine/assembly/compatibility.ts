/**
 * Which materials may be combined in a case with separate parts. One rule set for listed and custom phones, used by the
 * assembly check, the material panel, the component information and the manifest.
 *
 *   tested        printed, assembled and tried on a phone, with a documented result. Nothing is in this list yet.
 *   computed      geometry, clearance and hold follow the design rules without reservations. NOT the same as tested.
 *   experimental  can be built, but something about the pair is uncertain; the reason is always given.
 *   unsupported   the joint cannot work mechanically; the part is refused.
 *
 * The rules come from material properties (flexibility, stiffness, shrinkage, strain limit) in data/materials, not from
 * experience with printed parts.
 */
import type { MaterialProfile } from '@/types/profiles';
import type { AttachmentMethod } from '@/types/assembly';

export type PairLevel = 'tested' | 'computed' | 'experimental' | 'unsupported';
export const PAIR_LABEL: Record<PairLevel, string> = { tested: 'Tested', computed: 'Calculated', experimental: 'Experimental', unsupported: 'Not possible' };
export interface PairResult { level: PairLevel; reasons: string[] }

/** Documented physical tests: `${body}|${part}|${method}`. Only add an entry together with its test record in docs/physical-testing. */
export const TESTED_PAIRS: ReadonlySet<string> = new Set<string>();

/** shrinkage difference (percentage points) from which the calculated gap gets unreliable */
const SHRINK_DIFF = 0.4;
/** below this stiffness (MPa) a 0.3 mm snap bead gives way instead of holding */
const SOFT = 30;
/** plastics that common glues hold poorly */
const HARD_TO_GLUE: Record<string, string> = { TPU: 'TPU', PETG: 'PETG', PA: 'nylon' };

export function checkPair(body: MaterialProfile, part: MaterialProfile, method: AttachmentMethod): PairResult {
  if (TESTED_PAIRS.has(`${body.id}|${part.id}|${method}`)) return { level: 'tested', reasons: [] };
  const no: string[] = [], why: string[] = [];
  if (method === 'snap') {
    if (body.flexibility !== 'flexible') no.push(`A snap bead has to pass through the case, and ${body.name} does not stretch.`);
    if (part.flexModulus < SOFT) no.push(`${part.name} is too soft for a snap bead: it would slip out again.`);
  }
  if (method === 'captured' && part.flexibility === 'flexible' && body.flexibility !== 'flexible') {
    why.push(part.flexModulus < SOFT
      ? `The thin flange of ${part.name} is very soft. The phone holds it, but without the phone the part can be pulled out.`
      : `The flange of ${part.name} can bend. It holds while the phone is in the case.`);
  }
  if (method === 'bonded') {
    const bad = [...new Set([body, part].map((m) => HARD_TO_GLUE[m.family]).filter(Boolean))];
    if (bad.length) why.push(`${bad.join(' and ')} ${bad.length > 1 ? 'are' : 'is'} hard to glue. Use a glue made for ${bad.length > 1 ? 'them' : 'it'} and test it on a scrap piece.`);
  }
  const ds = Math.abs(body.shrinkage - part.shrinkage);
  if (ds >= SHRINK_DIFF) why.push(`The two materials shrink differently (${body.shrinkage} % and ${part.shrinkage} %). The gap is corrected for this, but real prints vary.`);
  if (no.length) return { level: 'unsupported', reasons: no };
  if (body.family === 'CUSTOM' || part.family === 'CUSTOM') why.push('A material of your own: its values are not checked.');
  return { level: why.length ? 'experimental' : 'computed', reasons: why };
}

const RANK: PairLevel[] = ['tested', 'computed', 'experimental', 'unsupported'];
export const worstPair = (l: PairResult[]): PairLevel | null => (l.length ? l.reduce((a, b) => (RANK.indexOf(b.level) > RANK.indexOf(a) ? b.level : a), l[0].level) : null);
