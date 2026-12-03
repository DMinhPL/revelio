import type { Metadata } from 'next';
import { Be_Vietnam_Pro } from 'next/font/google';
import { Backdrop } from '@/components/layout/backdrop';
import './globals.css';

const font = Be_Vietnam_Pro({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-app',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'Revelio', template: '%s · Revelio' },
  description: 'Reveal every đồng.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={font.variable}>
      <body className="app min-h-screen font-sans antialiased">
        <Backdrop />
        {children}
      </body>
    </html>
  );
}
