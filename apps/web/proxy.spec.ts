import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
vi.mock('./lib/status-domain-routing', () => ({ routeStatusDomain: () => Promise.resolve(null) }));
import { proxy } from './proxy';

describe('Next.js sign-in proxy', () => {
  it.each(['/sign-in', '/', '/sign-in/verify?email=test%40example.com', '/sign-in/complete'])(
    'keeps %s accessible with a stale session cookie',
    async (path) => {
      const request = new NextRequest(`https://watchrail.example.test${path}`, {
        headers: { cookie: 'better-auth.session_token=expired' },
      });
      expect(await proxy(request)).toBeUndefined();
    },
  );

  it('clears client-supplied bound IDs on the primary site before a public page loads', async () => {
    const url = 'https://watchrail.example.test/status/example';
    const response = await proxy(
      new NextRequest(url, {
        headers: {
          'x-watchrail-bound-page-id': 'untrusted',
          'x-watchrail-bound-domain-id': 'untrusted',
        },
      }),
    );
    expect(response?.headers.get('x-middleware-next')).toBe('1');
    expect(response?.headers.get('x-middleware-override-headers')).not.toContain(
      'x-watchrail-bound',
    );
  });
  it('redirects protected pages for requests without a session cookie', async () => {
    const request = new NextRequest('https://watchrail.example.test/settings/organization');
    const response = await proxy(request);
    expect(response?.status).toBe(307);
    expect(response?.headers.get('location')).toContain('/sign-in?next=');
  });

  it('serves the sign-in brand mark without a session cookie', async () => {
    const request = new NextRequest('https://watchrail.example.test/watchrail-mark.svg');
    expect(await proxy(request)).toBeUndefined();
  });

  it.each(['/billflow-logo.png', '/status-favicons/brand.png?v=2'])(
    'allows anonymous image reads for %s',
    async (path) => {
      for (const method of ['GET', 'HEAD']) {
        expect(
          await proxy(new NextRequest(`https://watchrail.example.test${path}`, { method })),
        ).toBeUndefined();
      }
    },
  );

  it.each(['/private/logo.png', '/settings/logo.svg', '/status-favicons/notes.txt'])(
    'keeps %s behind sign-in',
    async (path) => {
      const response = await proxy(new NextRequest(`https://watchrail.example.test${path}`));
      expect(response?.status).toBe(307);
      expect(response?.headers.get('location')).toContain('/sign-in?next=');
    },
  );

  it('serves the public home page without a session cookie', async () => {
    expect(await proxy(new NextRequest('https://watchrail.example.test/'))).toBeUndefined();
  });
});
