/**
 * One export at a time, for the whole app. Every download button runs through `trackExport`, so two clicks or two panels
 * can never build files side by side.
 */
import { create } from 'zustand';

/** busy: format of the export being prepared · step: what is happening now, for the progress line */
export const useExports = create<{ busy: string | null; step: string | null }>(() => ({ busy: null, step: null }));
export const exportStep = (step: string) => useExports.setState({ step });

export class ExportBusyError extends Error { constructor() { super('Another file is still being prepared. Please wait until it is finished.'); this.name = 'ExportBusyError'; } }

/** `fn` builds and saves the file and returns its size; 0 = the user was not granted the export (nothing happened). */
export async function trackExport(format: string, fn: () => Promise<number>): Promise<number> {
  if (useExports.getState().busy) throw new ExportBusyError();
  useExports.setState({ busy: format, step: null });
  try { return await fn(); } finally { useExports.setState({ busy: null, step: null }); }
}
