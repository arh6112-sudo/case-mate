'use client';
/** Shortcut: opens the custom phone generator of the studio (components/custom-phone). `?from=<id>` starts from a listed phone. */
import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { PageShell } from '@/components/navigation/SiteNav';
import { LockedNotice } from '@/components/release';
import { findPhone, getPhones } from '@/data/registry';
import { blankPhone, copyPhone } from '@/store/customPhone';
import { modifyAndOpen } from '@/store/openInStudio';
import { releaseState, useFeature } from '@/store/release';
import { isDeviceAvailable } from '@/engine/release/eligibility';

function Open() {
  const router = useRouter();
  const from = useSearchParams().get('from');
  useEffect(() => {
    // only released phones may be copied: a copy must not open a phone before its goal
    const src = from && getPhones().some((p) => p.id === from) && isDeviceAvailable(from, releaseState()) ? findPhone(from) : null;
    const phone = !src ? blankPhone() : src.custom ? src : copyPhone(src);
    modifyAndOpen((d) => ({ ...d, phoneId: phone.id, phone }));
    router.replace('/studio');
  }, [from, router]);
  return <PageShell title="Custom phone" subtitle="Opening the studio…"><p className="text-[13px] ink-3">One moment.</p></PageShell>;
}

export default function CustomPhonePage() {
  const available = useFeature('devices.custom');
  if (!available) return <PageShell title="Custom phone"><LockedNotice id="devices.custom" /></PageShell>;
  return <Suspense fallback={null}><Open /></Suspense>;
}
