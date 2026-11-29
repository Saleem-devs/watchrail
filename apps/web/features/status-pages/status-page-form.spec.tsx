import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StatusPageForm } from './status-page-form';

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('../../components/app-shell', () => ({
  AppShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

const legacyPage = {
  id: 'page-1',
  name: 'Service status',
  slug: 'service-status',
  logoUrl: '/logo.svg',
  components: [],
};

describe('status-page appearance settings', () => {
  beforeEach(() => push.mockReset());
  afterEach(() => vi.unstubAllGlobals());

  it('creates a draft with a root-relative favicon and the selected theme', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ data: [] }))
      .mockResolvedValueOnce(Response.json({ data: legacyPage }));
    vi.stubGlobal('fetch', fetcher);
    render(<StatusPageForm mode="create" projectId="project-1" />);

    expect(await screen.findByRole('radio', { name: 'System' })).toBeChecked();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Service status' } });
    fireEvent.change(screen.getByLabelText('Favicon URL'), {
      target: { value: '/status-favicons/tab.png' },
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Light' }));
    expect(screen.getByText('Service status').closest('[data-status-theme]')).toHaveAttribute(
      'data-status-theme',
      'light',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith('/projects/project-1/status-pages/page-1'),
    );
    const [url, options] = fetcher.mock.calls[1]!;
    expect(url).toBe('/api/status-pages?projectId=project-1');
    expect(options?.method).toBe('POST');
    expect(JSON.parse(options?.body as string)).toEqual({
      name: 'Service status',
      slug: 'service-status',
      logoUrl: null,
      faviconUrl: '/status-favicons/tab.png',
      theme: 'light',
      published: false,
      components: [],
    });
  });

  it('loads saved appearance and clears an existing favicon while preserving the logo', async () => {
    const page = {
      ...legacyPage,
      faviconUrl: 'https://assets.example.com/icon.png',
      theme: 'dark',
    };
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ data: [] }))
      .mockResolvedValueOnce(Response.json({ data: page }))
      .mockResolvedValueOnce(Response.json({ data: page }))
      .mockResolvedValueOnce(Response.json({ data: page }));
    vi.stubGlobal('fetch', fetcher);
    render(<StatusPageForm mode="edit" statusPageId="page-1" />);

    expect(await screen.findByRole('radio', { name: 'Dark' })).toBeChecked();
    const icon = screen.getByLabelText('Favicon URL');
    expect(icon).toHaveValue(page.faviconUrl);
    fireEvent.change(icon, { target: { value: '' } });
    fireEvent.click(screen.getByRole('radio', { name: 'System' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/status-pages/page-1'));
    const [url, options] = fetcher.mock.calls[2]!;
    expect(url).toBe('/api/status-pages/page-1/settings');
    expect(options?.method).toBe('PATCH');
    expect(JSON.parse(options?.body as string)).toEqual({
      name: page.name,
      slug: page.slug,
      logoUrl: page.logoUrl,
      faviconUrl: null,
      theme: 'system',
    });
  });

  it('can update the theme while an unchanged legacy favicon uses the public fallback', async () => {
    const page = { ...legacyPage, faviconUrl: '/brand/old.png' };
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ data: [] }))
      .mockImplementation(() => Promise.resolve(Response.json({ data: page })));
    vi.stubGlobal('fetch', fetcher);
    render(<StatusPageForm mode="edit" statusPageId={page.id} />);

    expect(await screen.findByLabelText('Favicon URL')).toHaveValue(page.faviconUrl);
    fireEvent.click(screen.getByRole('radio', { name: 'Light' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/status-pages/page-1'));
    const [, options] = fetcher.mock.calls[2]!;
    const settings = JSON.parse(options?.body as string);
    expect(settings.theme).toBe('light');
    expect(settings).not.toHaveProperty('faviconUrl');
  });

  it('defaults older pages to System and keeps edits available when validation or saving fails', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ data: [] }))
      .mockResolvedValueOnce(Response.json({ data: legacyPage }))
      .mockResolvedValueOnce(
        Response.json({ message: 'Could not save appearance.' }, { status: 500 }),
      );
    vi.stubGlobal('fetch', fetcher);
    render(<StatusPageForm mode="edit" statusPageId="page-1" />);
    expect(await screen.findByRole('radio', { name: 'System' })).toBeChecked();
    const icon = screen.getByLabelText('Favicon URL');
    const save = screen.getByRole('button', { name: 'Save changes' });
    fireEvent.change(icon, { target: { value: '/private/icon.png' } });
    fireEvent.click(save);
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter an HTTPS URL');
    expect(icon).toHaveFocus();
    expect(icon).toHaveAttribute('aria-invalid', 'true');
    expect(fetcher).toHaveBeenCalledTimes(2);

    fireEvent.change(icon, { target: { value: 'https://assets.example.com/icon.png' } });
    fireEvent.click(save);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save appearance.');
    expect(icon).toHaveValue('https://assets.example.com/icon.png');
    expect(save).toBeEnabled();
    expect(push).not.toHaveBeenCalled();
  });
});
