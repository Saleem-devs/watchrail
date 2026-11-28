import type { PublicStatusPageProjectionV1 } from '@watchrail/domain';
import { cache } from 'react';
import { headers } from 'next/headers';
import { createHmac } from 'node:crypto';

interface PublicStatusPageResponse {
  pageId?: string;
  data: PublicStatusPageProjectionV1;
}

export class PublicStatusPageUnavailableError extends Error {
  constructor(readonly status: number) {
    super('The public status page is temporarily unavailable.');
    this.name = 'PublicStatusPageUnavailableError';
  }
}

export const loadPublicStatusRender = cache(async (slug: string) => {
  const incoming = await headers();
  const pageId = incoming.get('x-watchrail-bound-page-id');
  const bindingId = incoming.get('x-watchrail-bound-domain-id');
  const challenge = incoming.get('x-watchrail-domain-challenge');
  const apiUrl = process.env.API_URL ?? 'http://localhost:4000';
  const token =
    process.env.PUBLIC_STATUS_PAGE_INTERNAL_TOKEN ??
    (process.env.NODE_ENV === 'production' ? undefined : 'watchrail-development-status-page-token');
  if (!token) throw new PublicStatusPageUnavailableError(503);
  const response = await fetch(`${apiUrl}/api/internal/status-pages/${encodeURIComponent(slug)}`, {
    cache: 'no-store',
    headers: {
      'x-watchrail-internal-token': token,
      ...(pageId ? { 'x-watchrail-bound-page-id': pageId } : {}),
    },
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new PublicStatusPageUnavailableError(response.status);
  const body = (await response.json()) as PublicStatusPageResponse;
  if (!body.data || body.data.contractVersion !== 1)
    throw new PublicStatusPageUnavailableError(502);
  if (body.data.slug !== slug) throw new PublicStatusPageUnavailableError(502);
  if (pageId && body.pageId !== pageId) return null;
  const proof =
    pageId && bindingId && challenge && /^[a-f0-9]{64}$/u.test(challenge)
      ? createHmac('sha256', token)
          .update(`status-domain:${bindingId}:${body.pageId}:${challenge}`)
          .digest('hex')
      : undefined;
  return { page: body.data, proof };
});

export async function loadPublicStatusPage(
  slug: string,
): Promise<PublicStatusPageProjectionV1 | null> {
  return (await loadPublicStatusRender(slug))?.page ?? null;
}
