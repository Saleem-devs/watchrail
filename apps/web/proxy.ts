import { isStatusPageFaviconPath } from '@watchrail/domain';
import { routeStatusDomain } from './lib/status-domain-routing';
/**
 * Next.js 16 proxy — route-level authentication guard.
 *
 * In Next.js 16 the middleware file is named proxy.ts (not middleware.ts) and
 * the exported function is named `proxy` (not `middleware`).
 *
 * This proxy checks for the presence (not validity) of a Better Auth session
 * cookie when protecting pages. Only the NestJS API validates credentials.
 * Sign-in routes must remain reachable even with an expired or revoked cookie.
 */

import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/** Routes that do not require authentication. */
function isPublicPath(pathname: string): boolean {
  return (
    pathname.startsWith('/sign-in') ||
    pathname === '/' ||
    pathname.startsWith('/status/') ||
    pathname === '/status'
  );
}

export async function proxy(request: NextRequest): Promise<NextResponse | undefined> {
  const customDomain = await routeStatusDomain(request);
  if (customDomain) return customDomain;
  // Bound identity is supplied by the custom-domain resolver only.
  let forwarded: NextResponse | undefined;
  if (
    request.headers.has('x-watchrail-bound-page-id') ||
    request.headers.has('x-watchrail-bound-domain-id')
  ) {
    const headers = new Headers(request.headers);
    headers.delete('x-watchrail-bound-page-id');
    headers.delete('x-watchrail-bound-domain-id');
    forwarded = NextResponse.next({ request: { headers } });
  }
  const { pathname } = request.nextUrl;

  if (
    (request.method === 'GET' || request.method === 'HEAD') &&
    isStatusPageFaviconPath(pathname)
  ) {
    return forwarded;
  }

  // Let Next.js internals and existing public assets pass through.
  if (
    pathname.startsWith('/_next/') ||
    pathname.startsWith('/api/') ||
    pathname === '/watchrail-mark.svg' ||
    pathname === '/favicon.ico' ||
    pathname === '/sitemap.xml' ||
    pathname === '/robots.txt'
  ) {
    return forwarded;
  }

  const sessionCookie =
    request.cookies.get('better-auth.session_token') ??
    request.cookies.get('__Secure-better-auth.session_token');

  const authenticated = sessionCookie != null;

  if (!authenticated && !isPublicPath(pathname)) {
    // Unauthenticated user trying to access a protected page.
    const url = request.nextUrl.clone();
    url.pathname = '/sign-in';
    url.searchParams.set('next', `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(url);
  }

  return forwarded;
}

export const config = {
  // Include assets and API routes: unknown hosts must never reach the application.
  matcher: ['/:path*'],
};
