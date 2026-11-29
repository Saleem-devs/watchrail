import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { PublicStatusPageProjectionV1 } from '@watchrail/domain';
import { afterEach, describe, expect, it, vi } from 'vitest';

const refresh = vi.fn();
vi.mock('../../../lib/public-status-page', () => ({ loadPublicStatusPage: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

import { loadPublicStatusPage } from '../../../lib/public-status-page';
import { generateMetadata, generateViewport } from './layout';
import PublicIncidentsPage from './incidents/page';
import PublicIncidentPage from './incidents/[incidentId]/page';
import SubscribePage from './subscribe/page';
import { StatusPageRefresh, STATUS_PAGE_REFRESH_INTERVAL_MS } from './status-page-refresh';
import { StatusPageView, publicStatusLabel } from './status-page-view';

describe('public status page', () => {
  afterEach(() => {
    vi.useRealTimers();
    refresh.mockReset();
    vi.mocked(loadPublicStatusPage).mockReset();
    vi.unstubAllEnvs();
  });

  it('uses the bound projection for the favicon and browser chrome on every page-scoped route', async () => {
    const page = projection('OPERATIONAL');
    page.theme = 'dark';
    page.faviconUrl = '/status-favicons/acme.png';
    page.activeIncidents = [
      {
        id: 'incident',
        status: 'OPEN',
        startedAt: page.generatedAt,
        openedAt: page.generatedAt,
        resolvedAt: null,
      },
    ];
    vi.stubEnv('FRONTEND_URL', 'https://app.watchrail.test,https://other.watchrail.test');
    vi.mocked(loadPublicStatusPage).mockResolvedValue(page);
    const props = { params: Promise.resolve({ slug: page.slug, incidentId: 'incident' }) };
    expect(await generateMetadata(props)).toEqual({
      icons: { icon: 'https://app.watchrail.test/status-favicons/acme.png' },
    });
    expect(await generateViewport(props)).toEqual({ colorScheme: 'dark', themeColor: '#121212' });
    const overview = render(<StatusPageView page={page} domainProof="bound-proof" />);
    expect(overview.getByRole('main')).toHaveAttribute(
      'data-watchrail-domain-proof',
      'bound-proof',
    );
    expect(overview.getByRole('main')).toHaveAttribute('data-status-theme', 'dark');
    for (const route of [PublicIncidentsPage, PublicIncidentPage, SubscribePage]) {
      overview.rerender(await route(props));
      expect(overview.getByRole('main')).toHaveAttribute('data-status-theme', 'dark');
    }
  });

  it('uses the Watchrail icon when cleared or invalid and accepts an external HTTPS icon', async () => {
    const page = projection('OPERATIONAL');
    const props = { params: Promise.resolve({ slug: page.slug }) };
    vi.mocked(loadPublicStatusPage).mockResolvedValue(page);
    for (const icon of [
      undefined,
      '/private/icon.png',
      '//untrusted.example/icon',
      'javascript:void(0)',
    ]) {
      if (icon) page.faviconUrl = icon;
      else delete page.faviconUrl;
      expect(await generateMetadata(props)).toEqual({ icons: { icon: '/watchrail-mark.svg' } });
    }
    page.faviconUrl = 'https://cdn.acme.example/favicon.png';
    expect(await generateMetadata(props)).toEqual({ icons: { icon: page.faviconUrl } });
    vi.mocked(loadPublicStatusPage).mockResolvedValue(null);
    expect(await generateMetadata(props)).toEqual({});
  });

  it('preserves device preference for existing and System pages and honors explicit Light', async () => {
    const page = projection('OPERATIONAL');
    const props = { params: Promise.resolve({ slug: page.slug }) };
    vi.mocked(loadPublicStatusPage).mockResolvedValue(page);
    const view = render(<StatusPageView page={page} />);
    expect(view.getByRole('main')).toHaveAttribute('data-status-theme', 'system');
    const expectedSystem = {
      colorScheme: 'light dark',
      themeColor: [
        { media: '(prefers-color-scheme: light)', color: '#ffffff' },
        { media: '(prefers-color-scheme: dark)', color: '#121212' },
      ],
    };
    expect(await generateViewport(props)).toEqual(expectedSystem);
    page.theme = 'system';
    expect(await generateViewport(props)).toEqual(expectedSystem);
    page.theme = 'light';
    view.rerender(<StatusPageView page={page} />);
    expect(view.getByRole('main')).toHaveAttribute('data-status-theme', 'light');
    expect(await generateViewport(props)).toEqual({ colorScheme: 'light', themeColor: '#ffffff' });
  });

  it.each([
    ['OPERATIONAL', 'All services operational', 'All systems operational'],
    ['PARTIAL_OUTAGE', 'Some services are degraded', 'Partial outage'],
    ['MAJOR_OUTAGE', 'Service disruption detected', 'Major outage'],
    ['MAINTENANCE', 'Planned maintenance in progress', 'Maintenance'],
    ['MONITORING_IMPAIRED', 'Service status unavailable', 'Status unavailable'],
  ] as const)('renders %s as visible text', (status, headline, label) => {
    render(<StatusPageView page={projection(status)} />);
    expect(screen.getByRole('heading', { name: headline })).toBeInTheDocument();
    expect(publicStatusLabel(status)).toBe(label);
  });

  it('preserves component ordering and renders incidents without invented lifecycle states', () => {
    const page = projection('PARTIAL_OUTAGE');
    page.components = [
      { id: 'b', displayName: 'Dashboard', position: 0, status: 'MAJOR_OUTAGE' },
      { id: 'a', displayName: 'API', position: 1, status: 'OPERATIONAL' },
    ];
    page.activeIncidents = [
      {
        id: 'open',
        componentId: 'b',
        status: 'OPEN',
        startedAt: '2026-10-10T20:00:00.000Z',
        openedAt: '2026-10-10T20:05:00.000Z',
        resolvedAt: null,
      },
    ];
    page.resolvedIncidents = [
      {
        id: 'closed',
        componentId: 'a',
        status: 'RESOLVED',
        startedAt: '2026-10-08T12:14:00.000Z',
        openedAt: '2026-10-08T12:16:00.000Z',
        resolvedAt: '2026-10-08T12:23:00.000Z',
      },
    ];
    render(<StatusPageView page={page} />);
    const section = screen.getByRole('heading', { name: 'Services' }).closest('section');
    const dashboard = within(section as HTMLElement).getByText('Dashboard');
    const api = within(section as HTMLElement).getByText('API');
    expect(dashboard.compareDocumentPosition(api) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Active incidents' })).toBeInTheDocument();
    expect(screen.getByText('Investigation in progress')).toBeInTheDocument();
  });

  it('renders a manual incident title and its public lifecycle state', () => {
    const page = projection('PARTIAL_OUTAGE');
    page.activeIncidents = [
      {
        id: 'manual-incident',
        source: 'MANUAL',
        componentIds: ['api'],
        affectedComponents: [{ id: 'api', displayName: 'API' }],
        title: 'Elevated API errors',
        lifecycleState: 'IDENTIFIED',
        severity: 'DOWN',
        status: 'OPEN',
        startedAt: '2026-10-10T20:00:00.000Z',
        openedAt: '2026-10-10T20:00:00.000Z',
        resolvedAt: null,
        updates: [
          {
            id: 'update-1',
            sequence: 1,
            state: 'INVESTIGATING',
            message: 'We are investigating elevated error rates.',
            createdAt: '2026-10-10T20:00:00.000Z',
          },
          {
            id: 'update-2',
            sequence: 2,
            state: 'IDENTIFIED',
            message: 'We identified the affected upstream service.',
            createdAt: '2026-10-10T20:10:00.000Z',
          },
        ],
      },
    ];

    render(<StatusPageView page={page} />);

    expect(screen.getByRole('link', { name: 'Elevated API errors' })).toHaveAttribute(
      'href',
      '/status/acme-status/incidents/manual-incident',
    );
    expect(screen.getByText('Identified')).toBeInTheDocument();
    expect(screen.getByText('100% uptime')).toBeInTheDocument();
  });

  it('refreshes manually and every 30 seconds while visible', () => {
    vi.useFakeTimers();
    render(<StatusPageRefresh />);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh status' }));
    expect(refresh).toHaveBeenCalledTimes(1);
    void act(() => vi.advanceTimersByTime(STATUS_PAGE_REFRESH_INTERVAL_MS));
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('pauses while hidden and refreshes immediately when visible again', () => {
    vi.useFakeTimers();
    let hidden = false;
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
    render(<StatusPageRefresh />);

    hidden = true;
    fireEvent(document, new Event('visibilitychange'));
    void act(() => vi.advanceTimersByTime(STATUS_PAGE_REFRESH_INTERVAL_MS * 2));
    expect(refresh).not.toHaveBeenCalled();

    hidden = false;
    fireEvent(document, new Event('visibilitychange'));
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

function projection(status: PublicStatusPageProjectionV1['status']): PublicStatusPageProjectionV1 {
  return {
    contractVersion: 1,
    name: 'Acme Status',
    slug: 'acme-status',
    status,
    components: [{ id: 'api', displayName: 'API', position: 0, status }],
    activeIncidents: [],
    resolvedIncidents: [],
    generatedAt: '2026-10-10T21:00:00.000Z',
  };
}
