import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import {
  loadPublicStatusRender,
  loadPublicStatusPage,
  PublicStatusPageUnavailableError,
} from './public-status-page';

const { requestHeaders } = vi.hoisted(() => ({ requestHeaders: vi.fn() }));
vi.mock('next/headers', () => ({ headers: requestHeaders }));
describe('loadPublicStatusPage', () => {
  beforeEach(() => requestHeaders.mockResolvedValue(new Headers()));
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('uses the internal server token and disables the Next data cache', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            contractVersion: 1,
            name: 'Acme',
            slug: 'loader-success',
            status: 'OPERATIONAL',
            components: [],
            activeIncidents: [],
            resolvedIncidents: [],
            generatedAt: '2026-10-10T00:00:00.000Z',
          },
        }),
        { status: 200 },
      ),
    );
    await expect(loadPublicStatusPage('loader-success')).resolves.toMatchObject({ name: 'Acme' });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/internal/status-pages/loader-success'),
      expect.objectContaining({
        cache: 'no-store',
        headers: expect.objectContaining({ 'x-watchrail-internal-token': expect.any(String) }),
      }),
    );
  });

  it('signs the matched rendering only after loading a projection pinned to the page ID', async () => {
    vi.stubEnv('PUBLIC_STATUS_PAGE_INTERNAL_TOKEN', 'test-render-secret');
    const challenge = 'a'.repeat(64);
    requestHeaders.mockResolvedValue(
      new Headers({
        'x-watchrail-bound-page-id': 'page-a',
        'x-watchrail-bound-domain-id': 'binding-a',
        'x-watchrail-domain-challenge': challenge,
      }),
    );
    const fetchPage = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        Response.json({
          pageId: 'page-a',
          data: { contractVersion: 1, slug: 'qa-page', name: 'Page A' },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 404 }));
    await expect(loadPublicStatusRender('qa-page')).resolves.toMatchObject({
      page: { name: 'Page A' },
      proof: createHmac('sha256', 'test-render-secret')
        .update(`status-domain:binding-a:page-a:${challenge}`)
        .digest('hex'),
    });
    expect(fetchPage).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        headers: expect.objectContaining({ 'x-watchrail-bound-page-id': 'page-a' }),
      }),
    );
    await expect(loadPublicStatusRender('qa-page')).resolves.toBeNull();
  });
  it.each([undefined, 'page-b'])(
    'rejects a projection with missing or mismatched bound page identity (%s)',
    async (pageId) => {
      requestHeaders.mockResolvedValue(
        new Headers({
          'x-watchrail-bound-page-id': 'page-a',
          'x-watchrail-bound-domain-id': 'binding-a',
          'x-watchrail-domain-challenge': 'b'.repeat(64),
        }),
      );
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        Response.json({
          pageId,
          data: { contractVersion: 1, slug: 'qa-page', name: 'Other page' },
        }),
      );
      await expect(loadPublicStatusRender('qa-page')).resolves.toBeNull();
    },
  );

  it('distinguishes not found from transient failure', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 429 }));
    await expect(loadPublicStatusPage('loader-missing')).resolves.toBeNull();
    await expect(loadPublicStatusPage('loader-throttled')).rejects.toBeInstanceOf(
      PublicStatusPageUnavailableError,
    );
  });
});
