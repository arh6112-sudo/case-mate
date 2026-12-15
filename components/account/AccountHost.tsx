'use client';
/** Mounted once in the root layout: finds out who is signed in, and brings people from an email link to the right page. */
import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { startAuth, useAuth } from '@/store/auth';

export function AccountHost() {
  const router = useRouter();
  const path = usePathname();
  const needsPage = useAuth((s) => s.recovery || !!s.linkError || s.linkHalf);
  useEffect(() => { void startAuth(); }, []);
  // a new password is chosen on the account page, wherever the link led
  useEffect(() => { if (needsPage && !path?.startsWith('/account')) router.replace('/account'); }, [needsPage, path, router]);
  return null;
}
