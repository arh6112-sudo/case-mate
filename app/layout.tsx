import type { Metadata, Viewport } from 'next';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/montserrat/400.css';
import '@fontsource/montserrat/700.css';
import '@fontsource/playfair-display/400.css';
import '@fontsource/playfair-display/700.css';
import '@fontsource/roboto-mono/400.css';
import '@fontsource/bebas-neue/400.css';
import '@fontsource/pacifico/400.css';
import './globals.css';
import { themeScript } from '@/hooks/useTheme';
import { PaywallHost } from '@/components/billing/PaywallHost';

export const metadata: Metadata = {
  title: { default: 'CaseStudio', template: '%s · CaseStudio' },
  description: 'Design parametric, material-aware, 3D-printable phone cases.',
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#eef0f5' },
    { media: '(prefers-color-scheme: dark)', color: '#0b0d12' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="ambient min-h-dvh">{children}<PaywallHost /></body>
    </html>
  );
}
