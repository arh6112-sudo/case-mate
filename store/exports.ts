/**
 * One export at a time, for the whole app. Every download button runs through `trackExport`, so two clicks or two panels
 * can never build files side by side, and every outcome (also a failure) lands in the account's export history.
 */
import { create } from 'zustand';
import { recordExport } from '@/services/exportHistory';
import { useEditor } from './editor';
import { cloudLink } from './sync';

/** busy: format of the export being prepared · step: what is happening now, for the progress line */
export const useExports = create<{ busy: string | null; step: string | null }>(() => ({ busy: null, step: null }));
export const exportStep = (step: string) => useExports.setState({ step });

export class ExportBusyError extends Error { constructor() { super('Another file is still being prepared. Please wait until it is finished.'); this.name = 'ExportBusyError'; } }

/** `fn` builds and saves the file and returns its size; 0 = the user was not granted the export (nothing happened). */
export async function trackExport(format: string, fn: () => Promise<number>): Promise<number> {
  if (useExports.getState().busy) throw new ExportBusyError();
  useExports.setState({ busy: format, step: null });
  const link = cloudLink();
  const about = { design: useEditor.getState().design, projectId: link?.id ?? null, revision: link?.revision ?? null };
  try {
    const bytes = await fn();
    if (bytes > 0) void recordExport({ ...about, format, status: 'completed' });
    return bytes;
  } catch (e) {
    void recordExport({ ...about, format, status: 'failed', error: (e as Error).message });
    throw e;
  } finally { useExports.setState({ busy: null, step: null }); }
}
