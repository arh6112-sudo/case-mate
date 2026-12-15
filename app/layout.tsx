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
import { ReleaseHost } from '@/components/release';
import { AccountHost } from '@/components/account/AccountHost';
import { AskHost } from '@/components/glass-ui/ask';

export const metadata: Metadata = {
  title: { default: 'CASEVO: design your own phone case in 3D', template: '%s · CASEVO' },
  description: 'Design your own phone case in 3D: pick your phone, colours, pattern and material. Download the files and print it yourself.',
  applicationName: 'CASEVO',
  openGraph: { title: 'CASEVO', description: 'Design your own phone case in 3D.', siteName: 'CASEVO', type: 'website' },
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
      {/* No explicit <head>: rendering it makes React 19.1 hydrate the scoped head singleton, and when hydration yields
          for a late chunk the body cursor can resume inside <head> (React #418 on meta charSet). The theme script runs first in
          <body>, still before any content paints. */}
      <body className="ambient min-h-dvh">
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {children}<PaywallHost /><ReleaseHost /><AccountHost /><AskHost /></body>
    </html>
  );
}
