import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { isStatusPageFaviconUrl } from '@watchrail/domain';
import { loadPublicStatusPage } from '../../../lib/public-status-page';
import { themeViewport } from '../../../lib/theme-viewport';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const page = await loadPublicStatusPage(slug);
  if (!page) return {};

  const icon = page.faviconUrl;
  if (!icon || !isStatusPageFaviconUrl(icon)) return { icons: { icon: '/watchrail-mark.svg' } };
  // Root-relative assets live at the configured Watchrail origin, including on custom domains.
  const primary = process.env.FRONTEND_URL?.split(',')[0]?.trim() || 'http://localhost:3010';
  return { icons: { icon: new URL(icon, primary).href } };
}

export async function generateViewport({ params }: Props): Promise<Viewport> {
  const { slug } = await params;
  const page = await loadPublicStatusPage(slug);
  return themeViewport(page?.theme ?? 'system');
}

export default function PublicStatusLayout({ children }: { children: ReactNode }) {
  return children;
}
