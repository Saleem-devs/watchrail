'use client';

import Image from 'next/image';
import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/button';
import { Textarea } from '../../components/ui/form-control';

export function StatusPageBadgeEmbed({
  slug,
  publicOrigin,
}: {
  slug: string;
  publicOrigin: string;
}) {
  const [copyResult, setCopyResult] = useState<'copied' | 'manual'>();
  const publicUrl = new URL(`/status/${encodeURIComponent(slug)}`, publicOrigin).href;
  const badgeUrl = `${publicUrl}/badge.svg`;
  const markdown = `[![Service status](${badgeUrl})](${publicUrl})`;

  async function copyMarkdown() {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopyResult('copied');
    } catch {
      setCopyResult('manual');
    }
  }

  return (
    <section aria-labelledby="status-badge-title" className="border-t border-rail-border p-5">
      <h3 id="status-badge-title" className="m-0 text-sm font-medium text-rail-text">
        Status badge
      </h3>
      <p className="mt-1 mb-3 text-sm leading-5 text-rail-subtle">
        Embed this page’s current status in your README or docs.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <a
          href={publicUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex max-w-full rounded-rail-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rail-accent"
        >
          <Image
            src={badgeUrl}
            unoptimized
            alt="Open public service status"
            width={160}
            height={24}
            className="block h-6 w-auto max-w-full"
          />
        </a>
        <Button size="compact" onClick={() => void copyMarkdown()}>
          {copyResult === 'copied' ? (
            <Check size={14} aria-hidden />
          ) : (
            <Copy size={14} aria-hidden />
          )}
          Copy Markdown
        </Button>
      </div>
      <p role="status" className={copyResult ? 'mt-2 mb-0 text-xs text-rail-subtle' : 'sr-only'}>
        {copyResult === 'copied' && 'Markdown copied.'}
        {copyResult === 'manual' && 'Clipboard unavailable. Select and copy the Markdown below.'}
      </p>
      {copyResult === 'manual' && (
        <Textarea
          aria-label="Badge Markdown"
          className="mt-2 !h-auto resize-y py-2 font-mono text-xs"
          rows={4}
          readOnly
          value={markdown}
          onFocus={(event) => event.currentTarget.select()}
        />
      )}
    </section>
  );
}
