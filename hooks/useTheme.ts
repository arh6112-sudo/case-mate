'use client';
import { useCallback, useEffect, useState } from 'react';

export type Theme = 'light' | 'dark' | 'system';
const KEY = 'casestudio.theme';

function apply(theme: Theme) {
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
}

export function useTheme() {
  const [theme, setThemeState] = useState<Theme>('system');
  useEffect(() => {
    let t: Theme = 'system';
    try { t = (localStorage.getItem(KEY) as Theme) || 'system'; } catch { /* ignore */ }
    setThemeState(t);
    apply(t);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = () => apply((localStorage.getItem(KEY) as Theme) || 'system');
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const setTheme = useCallback((t: Theme) => {
    setThemeState(t);
    try { localStorage.setItem(KEY, t); } catch { /* ignore */ }
    apply(t);
  }, []);
  return { theme, setTheme };
}

/** Inline script for <head> to avoid a flash of the wrong theme. */
export const themeScript = `(function(){try{var t=localStorage.getItem('${KEY}')||'system';var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark')}catch(e){}})()`;
