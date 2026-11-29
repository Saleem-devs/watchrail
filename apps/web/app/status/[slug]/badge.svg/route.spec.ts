import { type PublicStatusPageProjectionV1, type PublicStatusState } from '@watchrail/domain';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';

const { requestHeaders } = vi.hoisted(() => ({ requestHeaders: vi.fn(() => new Headers()) }));
vi.mock('next/headers', () => ({ headers: requestHeaders }));

const slug = 'acme-status';
const get = () =>
  GET(new Request(`https://watchrail.example/status/${slug}/badge.svg`), {
    params: Promise.resolve({ slug }),
  });

function projection(status: PublicStatusState): PublicStatusPageProjectionV1 {
  return {
    contractVersion: 1,
    slug,
    name: 'Acme public page',
    status,
    components: [{ id: 'api', displayName: 'Acme API', position: 0, status: 'OPERATIONAL' }],
    activeIncidents: [],
    resolvedIncidents: [],
    generatedAt: '2026-01-01T00:00:00Z',
  };
}

describe('public status badge', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    requestHeaders.mockReset();
  });

  it.each([
    ['OPERATIONAL', 'Operational'],
    ['MAINTENANCE', 'Maintenance'],
    ['PARTIAL_OUTAGE', 'Partial outage'],
    ['MAJOR_OUTAGE', 'Major outage'],
    ['MONITORING_IMPAIRED', 'Status unavailable'],
  ] as const)('renders the public projection’s %s state', async (status, label) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ data: projection(status) }));
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toMatch(/^image\/svg\+xml/);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('Cross-Origin-Resource-Policy')).toBe('cross-origin');
    const body = await response.text();
    const svg = new DOMParser().parseFromString(body, 'image/svg+xml');
    expect(svg.documentElement.localName).toBe('svg');
    expect(svg.documentElement.getAttribute('role')).toBe('img');
    expect(
      svg.getElementById(svg.documentElement.getAttribute('aria-labelledby')!)?.textContent,
    ).toBe(`Status: ${label}`);
    expect(Array.from(svg.querySelectorAll('text'), (node) => node.textContent)).toEqual([
      'Status',
      label,
    ]);
    expect(body).not.toContain('Acme');
  });

  it('rechecks publication and bound identity before serving an image', async () => {
    requestHeaders.mockReturnValue(new Headers({ 'x-watchrail-bound-page-id': 'page-a' }));
    const data = projection('MAJOR_OUTAGE');
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ pageId: 'page-a', data }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ pageId: 'page-b', data }));
    expect((await get()).status).toBe(200);
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await get();
      expect(response.status).toBe(404);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(await response.text()).toBe('');
    }
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(fetcher).toHaveBeenLastCalledWith(
      expect.stringContaining(`/api/internal/status-pages/${slug}`),
      expect.objectContaining({
        cache: 'no-store',
        headers: expect.objectContaining({ 'x-watchrail-bound-page-id': 'page-a' }),
      }),
    );
  });

  it('returns errors without status evidence when throttled or unable to read a valid projection', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockRejectedValueOnce(new Error('API offline'))
      .mockResolvedValueOnce(
        Response.json({ data: { ...projection('OPERATIONAL'), status: 'INVALID' } }),
      );
    for (const expected of [429, 503, 503]) {
      const response = await get();
      expect(response.status).toBe(expected);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(await response.text()).toBe('');
    }
  });
});
