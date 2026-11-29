import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { themeViewport } from '../lib/theme-viewport';
import './styles.css';
import './tailwind.css';

export const metadata: Metadata = {
  title: 'Watchrail',
  description: 'Open-source uptime monitoring for developers and small teams.',
};

export const viewport: Viewport = themeViewport('system');

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
