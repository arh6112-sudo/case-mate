/** The one place that says whether a case needs glue. Shown before a download, and written into every package. */
import type { AssemblyComponent } from '@/types/assembly';

export interface AdhesiveNotice { parts: string[]; title: string; text: string }

const list = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);

/** null when every part holds without glue */
export function adhesiveNotice(components: readonly Pick<AssemblyComponent, 'name' | 'attachment'>[] | undefined): AdhesiveNotice | null {
  const parts = (components ?? []).filter((c) => c.attachment?.needsAdhesive).map((c) => c.name);
  if (!parts.length) return null;
  const one = parts.length === 1;
  return {
    parts,
    title: 'You need glue for this case',
    text: `${list(parts)} ${one ? 'has' : 'have'} to be glued in; without glue ${one ? 'it falls' : 'they fall'} out. Glue is not part of the download. To avoid it, switch off separate parts: the camera contour is then printed as part of the case.`,
  };
}
