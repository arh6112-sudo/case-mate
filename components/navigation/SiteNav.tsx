'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Moon, Sun, Monitor, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import { useTheme, type Theme } from '@/hooks/useTheme';
import { useAuth } from '@/store/auth';
import { Button, cx, spring } from '@/components/glass-ui';
import { PreviewBadge } from '@/components/release';
import { SiteFooter } from '@/components/public/SiteFooter';

const LINKS = [
  { href: '/templates', label: 'Templates' },
  { href: '/phones', label: 'Phones' },
  { href: '/projects', label: 'My Designs' },
  { href: '/roadmap', label: 'Roadmap' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/help', label: 'Help' },
];

export function Logo({ compact }: { compact?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
      <span className="relative grid h-7 w-7 place-items-center rounded-[9px] bg-[var(--ink)] text-[var(--bg-1)] shadow-md">
        <span className="h-3.5 w-2.5 rounded-[3px] border-[1.8px] border-current" />
      </span>
      {!compact && <span className="text-[15px]">CASEVO</span>}
    </Link>
  );
}

export function ThemeSwitch() {
  const { theme, setTheme } = useTheme();
  const next: Record<Theme, Theme> = { system: 'light', light: 'dark', dark: 'system' };
  const Icon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;
  return (
    <button aria-label={`Theme: ${theme}`} title={`Theme: ${theme}`} onClick={() => setTheme(next[theme])}
      className="inline-flex h-9 w-9 items-center justify-center rounded-full ink-2 hover:bg-[var(--field)] hover:text-[var(--ink)]">
      <Icon size={17} strokeWidth={1.75} />
    </button>
  );
}

export function SiteNav() {
  const path = usePathname();
  const guest = useAuth((s) => s.status === 'guest');
  return (
    <header className="sticky top-3 z-40 mx-auto w-full max-w-6xl px-4">
      <nav className="glass flex h-14 items-center gap-2 rounded-full pl-5 pr-2">
        <Logo />
        <PreviewBadge className="hidden xl:inline" />
        <div className="mx-auto hidden items-center gap-0.5 whitespace-nowrap lg:flex">
          {LINKS.map((l) => {
            const active = path?.startsWith(l.href);
            return (
              <Link key={l.href} href={l.href} className={cx('relative rounded-full px-3.5 py-1.5 text-[13.5px] transition-colors', active ? 'text-[var(--ink)]' : 'ink-2 hover:text-[var(--ink)]')}>
                {active && <motion.span layoutId="nav-pill" transition={spring} className="absolute inset-0 -z-10 rounded-full bg-[var(--field-hover)]" />}
                {l.label}
              </Link>
            );
          })}
        </div>
        <div className="ml-auto flex items-center gap-1 whitespace-nowrap lg:ml-0">
          <ThemeSwitch />
          <Link href="/account" data-testid="nav-account" className="rounded-full px-2 py-1.5 text-[13.5px] ink-2 hover:text-[var(--ink)] sm:px-3">{guest ? 'Sign in' : 'Account'}</Link>
          {guest && <Link href="/account?new" data-testid="nav-signup" className="field hidden rounded-full px-3 py-1.5 text-[13.5px] hover:bg-[var(--field-hover)] sm:inline-flex">Sign up</Link>}
          <Link href="/studio"><Button variant="primary" size="sm"><Sparkles size={14} />Studio</Button></Link>
        </div>
      </nav>
      <div className="scroll-thin mt-2 flex gap-1 overflow-x-auto lg:hidden">
        <PreviewBadge className="self-center" />
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className={cx('glass shrink-0 rounded-full px-3 py-1 text-[12.5px]', path?.startsWith(l.href) ? 'text-[var(--ink)]' : 'ink-2')}>{l.label}</Link>
        ))}
      </div>
    </header>
  );
}

export function PageShell({ title, subtitle, children, actions }: { title: string; subtitle?: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <SiteNav />
      <main className="mx-auto mt-10 w-full max-w-6xl px-4">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
            {subtitle && <p className="mt-2 max-w-2xl text-[15px] ink-2">{subtitle}</p>}
          </div>
          {actions}
        </motion.div>
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
