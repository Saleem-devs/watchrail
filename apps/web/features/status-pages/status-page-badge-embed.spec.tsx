import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ProjectStatusPageRoute from '../../app/projects/[projectId]/status-pages/[statusPageId]/page';
import { loadStatusPage, loadStatusPageMonitors } from './status-page-api';
import type { WorkspaceStatusPage } from './types';

vi.mock('./status-page-api', () => ({ loadStatusPage: vi.fn(), loadStatusPageMonitors: vi.fn() }));
vi.mock('./status-page-domain-panel', () => ({ StatusPageDomainPanel: () => null }));
vi.mock('./status-page-incidents-panel', () => ({ StatusPageIncidentsPanel: () => null }));
vi.mock('../../components/app-shell', () => ({
  AppShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

const page: WorkspaceStatusPage = {
  id: 'page-1',
  name: 'BillFlow [QA]',
  slug: 'billflow',
  published: true,
  theme: 'system',
  faviconUrl: null,
  logoUrl: null,
  components: [
    {
      id: 'component-1',
      monitorId: 'monitor-1',
      displayName: 'Billing',
      groupName: null,
      position: 0,
    },
  ],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};
const params = Promise.resolve({ projectId: 'project-1', statusPageId: page.id });
const publicUrl = 'https://app.watchrail.example/status/billflow';
const markdown = `[![Service status](${publicUrl}/badge.svg)](${publicUrl})`;

describe('embeddable status badge in page details', () => {
  beforeEach(() => {
    vi.stubEnv('FRONTEND_URL', 'https://app.watchrail.example,https://admin.watchrail.example');
    vi.mocked(loadStatusPage).mockResolvedValue(page);
    vi.mocked(loadStatusPageMonitors).mockResolvedValue([]);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('previews the live badge, copies a link to the primary public page, and removes it on unpublish', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(Response.json({ data: { ...page, published: false } })),
    );
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, 'writeText');
    render(await ProjectStatusPageRoute({ params }));
    const badge = within(await screen.findByRole('region', { name: 'Status badge' }));
    expect(badge.getByRole('img')).toHaveAttribute('src', publicUrl + '/badge.svg');
    expect(badge.getByRole('link', { name: 'Open public service status' })).toHaveAttribute(
      'href',
      publicUrl,
    );
    badge.getByRole('button', { name: 'Copy Markdown' }).focus();
    await user.keyboard('{Enter}');
    expect(write).toHaveBeenCalledWith(markdown);
    expect(badge.getByRole('status')).toHaveTextContent('Markdown copied.');

    await user.click(screen.getByRole('button', { name: 'Unpublish' }));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Status badge' })).toBeNull());
  });

  it('provides intact Markdown for long slugs when the browser has no Clipboard API', async () => {
    const slug = 'a'.repeat(63);
    const name = '[Billing] (EU)'.padEnd(100, '!');
    vi.mocked(loadStatusPage).mockResolvedValue({ ...page, name, slug });
    render(await ProjectStatusPageRoute({ params }));
    const badge = within(await screen.findByRole('region', { name: 'Status badge' }));
    vi.stubGlobal('navigator', { clipboard: undefined });
    fireEvent.click(badge.getByRole('button', { name: 'Copy Markdown' }));

    const pageUrl = `https://app.watchrail.example/status/${slug}`;
    expect(await badge.findByRole('textbox', { name: 'Badge Markdown' })).toHaveValue(
      `[![Service status](${pageUrl}/badge.svg)](${pageUrl})`,
    );
  });

  it('offers the badge after publishing a draft and supplies selectable Markdown if copying fails', async () => {
    vi.mocked(loadStatusPage).mockResolvedValue({ ...page, published: false });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ data: page })));
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('Clipboard denied'));
    render(await ProjectStatusPageRoute({ params }));
    const publish = await screen.findByRole('button', { name: 'Publish' });
    expect(screen.queryByRole('region', { name: 'Status badge' })).toBeNull();
    await user.click(publish);
    const badge = within(await screen.findByRole('region', { name: 'Status badge' }));
    await user.click(badge.getByRole('button', { name: 'Copy Markdown' }));
    expect(badge.getByRole('status')).toHaveTextContent('Clipboard unavailable.');
    const field = badge.getByRole<HTMLTextAreaElement>('textbox', { name: 'Badge Markdown' });
    expect(field).toHaveValue(markdown);
    expect(field).toHaveAttribute('readonly');
    await user.tab();
    expect(field).toHaveFocus();
    expect(field.selectionEnd - field.selectionStart).toBe(markdown.length);
  });
});
