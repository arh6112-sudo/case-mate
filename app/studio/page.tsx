import type { Metadata } from 'next';
import { StudioShell } from '@/components/editor/StudioShell';

export const metadata: Metadata = { title: 'Studio' };

export default function StudioPage() {
  return <StudioShell />;
}
