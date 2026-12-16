import { ask } from '@/components/glass-ui/ask';
import { readyToReplace } from '@/store/sync';

/** Asks only when the last changes of the open design could not be stored. true = go on. */
export async function confirmReplace(title = 'Start a new design?'): Promise<boolean> {
  if (await readyToReplace()) return true;
  return (await ask({ title, body: 'The last changes of the open design could not be saved yet. Download its project file first if you want to be sure to keep them.', confirm: 'Continue anyway', danger: true })) !== null;
}
