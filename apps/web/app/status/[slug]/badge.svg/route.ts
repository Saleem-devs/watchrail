import { PUBLIC_STATUS_STATES, type PublicStatusState } from '@watchrail/domain';
import {
  loadPublicStatusPage,
  PublicStatusPageUnavailableError,
} from '../../../../lib/public-status-page';
import { publicStatusAppearance } from '../../../../lib/public-status-appearance';

export const dynamic = 'force-dynamic';

const headers = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; sandbox",
  'Cross-Origin-Resource-Policy': 'cross-origin',
  'X-Content-Type-Options': 'nosniff',
};

function badgeSvg(status: PublicStatusState): string {
  const { label, badgeColor } = publicStatusAppearance[status];
  const leftWidth = 52;
  // An 11px monospace glyph is about 6.6px wide. Leave side bearings on both labels.
  const rightWidth = 18 + Math.ceil(label.length * 6.7);
  const width = leftWidth + rightWidth;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="22" viewBox="0 0 ${width} 22" role="img" aria-labelledby="title">
  <title id="title">Status: ${label}</title>
  <rect width="${width}" height="22" rx="4" fill="#343434"/>
  <path d="M${leftWidth} 0H${width - 4}q4 0 4 4v14q0 4 -4 4H${leftWidth}z" fill="${badgeColor}"/>
  <g fill="#fff" font-family="ui-monospace, Menlo, Consolas, monospace" font-size="11" text-anchor="middle">
    <text x="${leftWidth / 2}" y="15">Status</text>
    <text x="${leftWidth + rightWidth / 2}" y="15">${label}</text>
  </g>
</svg>`;
}

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  try {
    const page = await loadPublicStatusPage(slug);
    if (!page) return new Response(null, { status: 404, headers });
    if (PUBLIC_STATUS_STATES.includes(page.status)) {
      return new Response(badgeSvg(page.status), {
        headers: { ...headers, 'Content-Type': 'image/svg+xml; charset=utf-8' },
      });
    }
  } catch (error) {
    if (error instanceof PublicStatusPageUnavailableError && error.status === 429) {
      return new Response(null, { status: 429, headers });
    }
  }
  return new Response(null, { status: 503, headers });
}
