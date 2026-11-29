import { type NextRequest, NextResponse } from 'next/server';

/** Unknown Host headers never fall through to the authenticated application. */
export async function routeStatusDomain(request: NextRequest): Promise<NextResponse | null> {
  const primary = (process.env.FRONTEND_URL ?? 'http://localhost:3010')
    .split(',')
    .map((origin) => new URL(origin.trim()).host.toLowerCase());
  const host = (request.headers.get('host') ?? '').toLowerCase();
  if (primary.includes(host)) return null;
  const denied = () =>
    new NextResponse('Status page not found.', {
      status: 404,
      headers: { 'Cache-Control': 'no-store' },
    });
  if (!/^[a-z0-9.-]+$/u.test(host)) return denied();
  const token =
    process.env.PUBLIC_STATUS_PAGE_INTERNAL_TOKEN ??
    (process.env.NODE_ENV === 'production' ? '' : 'watchrail-development-status-page-token');
  if (!token) return denied();
  let binding: { id: string; pageId: string; slug: string };
  try {
    const response = await fetch(
      `${process.env.API_URL ?? 'http://localhost:4000'}/api/internal/status-domains/resolve?hostname=${encodeURIComponent(host)}`,
      {
        headers: { 'x-watchrail-internal-token': token },
        cache: 'no-store',
        signal: AbortSignal.timeout(3000),
      },
    );
    if (!response.ok) return denied();
    binding = ((await response.json()) as { data: typeof binding }).data;
    if (!binding?.id || !binding.pageId || !/^[a-z0-9-]+$/u.test(binding.slug)) return denied();
  } catch {
    return new NextResponse('Status page temporarily unavailable.', {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
  const path = request.nextUrl.pathname;
  const base = `/status/${binding.slug}`;
  const rewrite = path === '/' || path === '/badge.svg';
  const allowed =
    rewrite ||
    path === base ||
    path.startsWith(`${base}/`) ||
    path === '/status/subscriptions/manage' ||
    path === '/api/public/status-subscriptions' ||
    path === '/api/public/status-subscriptions/verify' ||
    path === '/api/public/status-subscriptions/unsubscribe' ||
    path.startsWith('/_next/static/') ||
    path.startsWith('/_next/image') ||
    path === '/watchrail-mark.svg' ||
    path === '/favicon.ico';
  if (!allowed) return denied();
  const url = request.nextUrl.clone();
  if (rewrite) url.pathname = path === '/' ? base : `${base}${path}`;
  const headers = new Headers(request.headers);
  headers.set('x-watchrail-bound-page-id', binding.pageId);
  headers.set('x-watchrail-bound-domain-id', binding.id);
  const init = { request: { headers } };
  const result = rewrite ? NextResponse.rewrite(url, init) : NextResponse.next(init);
  result.headers.set('Cache-Control', 'no-store');
  return result;
}
