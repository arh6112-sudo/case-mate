import { designSchema, type Design } from '@/types/design';

export const PROJECT_FORMAT = 'casestudio.project';

export function serializeProject(design: Design): string {
  return JSON.stringify({ format: PROJECT_FORMAT, version: 1, savedAt: new Date().toISOString(), design }, null, 2);
}

export function parseProject(text: string): { ok: true; design: Design } | { ok: false; error: string } {
  try {
    const json = JSON.parse(text);
    if (json?.format !== PROJECT_FORMAT) return { ok: false, error: 'Not a CaseStudio project file.' };
    const r = designSchema.safeParse(json.design);
    if (!r.success) return { ok: false, error: r.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`).join('\n') };
    return { ok: true, design: r.data };
  } catch (e) {
    return { ok: false, error: `Invalid JSON: ${(e as Error).message}` };
  }
}
