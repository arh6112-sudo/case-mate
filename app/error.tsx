'use client';
import { useEffect, useState } from 'react';
import { Button } from '@/components/glass-ui';
import { isLoadError } from '@/services/load';

const KEY = 'casestudio.reloaded';

/** Instead of a blank page. After an update of the website the old scripts are gone, so a page that misses one reloads once by itself. */
export default function ErrorPage({ error }: { error: Error }) {
  const missing = isLoadError(error);
  const [waiting, setWaiting] = useState(missing);
  useEffect(() => {
    if (!missing) { console.error(error); return; }
    let last = Date.now(); // without sessionStorage: no automatic reload, so never a loop
    try { last = Number(sessionStorage.getItem(KEY)) || 0; sessionStorage.setItem(KEY, String(Date.now())); } catch { /* blocked */ }
    if (Date.now() - last > 60_000) location.reload(); else setWaiting(false);
  }, [error, missing]);
  if (waiting) return null;
  return (
    <main className="grid min-h-dvh place-items-center p-6" data-testid="error-page">
      <div className="glass max-w-md space-y-4 rounded-[28px] p-8 text-center" role="alert">
        <h1 className="text-[22px] font-semibold tracking-tight">{missing ? 'Part of the page did not load' : 'Something went wrong'}</h1>
        <p className="text-[14px] leading-relaxed ink-2">{missing ? 'Please check your internet connection and reload the page.' : 'Please reload the page.'} Your design is kept in this browser.</p>
        <Button onClick={() => location.reload()}>Reload</Button>
      </div>
    </main>
  );
}
