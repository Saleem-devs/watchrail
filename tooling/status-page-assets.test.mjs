// Run against a production web build with: node --test tooling/status-page-assets.test.mjs
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer, get } from 'node:http';
import { createRequire } from 'node:module';
import test from 'node:test';
import { URL } from 'node:url';

const web = new URL('../apps/web/', import.meta.url);
const requireWeb = createRequire(new URL('package.json', web));
const { JSDOM } = requireWeb('jsdom');

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
}

// Native HTTP preserves a custom Host header and never follows a redirect or stores cookies.
async function anonymousGet(url, host) {
  const request = get(url, {
    headers: host ? { host } : {},
    signal: globalThis.AbortSignal.timeout(10_000),
  });
  const [response] = await once(request, 'response');
  const chunks = [];
  for await (const chunk of response) chunks.push(chunk);
  return { status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) };
}

test('anonymous visitors can fetch public status assets on shared and custom hosts', async (t) => {
  const hostname = 'status.customer.example';
  const slug = 'asset-test';
  const pageId = '77777777-0000-4000-8000-000000000001';
  const bindingId = '77777777-0000-4000-8000-000000000002';
  const namespacedIcon = '/status-favicons/billflow-logo.png';
  const otherSlug = 'other-page';
  const otherPageId = '77777777-0000-4000-8000-000000000003';
  const page = {
    contractVersion: 1,
    slug,
    name: 'Public asset fixture',
    status: 'OPERATIONAL',
    components: [],
    activeIncidents: [],
    resolvedIncidents: [],
    generatedAt: '2026-01-01T00:00:00Z',
  };
  const otherPage = { ...page, slug: otherSlug, name: 'Other page', status: 'PARTIAL_OUTAGE' };
  let published = true;
  let projectionPageId = pageId;
  const api = createServer((request, response) => {
    response.setHeader('Content-Type', 'application/json');
    if (request.url === `/api/internal/status-domains/resolve?hostname=${hostname}`) {
      response.end(JSON.stringify({ data: { id: bindingId, pageId, slug } }));
    } else if (request.url === `/api/internal/status-pages/${slug}` && published) {
      response.end(JSON.stringify({ pageId: projectionPageId, data: page }));
    } else if (request.url === `/api/internal/status-pages/${otherSlug}`) {
      response.end(JSON.stringify({ pageId: otherPageId, data: otherPage }));
    } else {
      response.writeHead(404).end();
    }
  });
  const apiPort = await listen(api);
  t.after(() => api[Symbol.asyncDispose]());

  // Next needs its primary origin before it starts. Keep both servers off the development ports.
  const portReservation = createServer();
  const port = await listen(portReservation);
  await portReservation[Symbol.asyncDispose]();
  const origin = `http://127.0.0.1:${port}`;
  const next = spawn(
    process.execPath,
    [
      requireWeb.resolve('next/dist/bin/next'),
      'start',
      '--hostname',
      '0.0.0.0',
      '--port',
      String(port),
    ],
    {
      cwd: web,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        NEXT_TELEMETRY_DISABLED: '1',
        API_URL: `http://127.0.0.1:${apiPort}`,
        FRONTEND_URL: origin,
        PUBLIC_STATUS_PAGE_INTERNAL_TOKEN: 'public-assets-acceptance-fixture',
      },
      stdio: ['ignore', 'ignore', 'inherit'],
    },
  );
  const exited = once(next, 'exit');
  t.after(async () => {
    next.kill();
    await exited;
  });
  // Poll a bundled public asset so this works with Next's normal production startup.
  await t.waitFor(
    async () => {
      assert.equal((await anonymousGet(origin + '/watchrail-mark.svg')).status, 200);
    },
    { timeout: 10_000 },
  );

  const expectedImage = await readFile(new URL('public' + namespacedIcon, web));
  for (const path of ['/billflow-logo.png', namespacedIcon]) {
    page.faviconUrl = path;
    for (const customHost of [false, true]) {
      await t.test(`favicon on ${customHost ? 'custom' : 'shared'} page with ${path}`, async () => {
        const page = await anonymousGet(
          origin + (customHost ? '/' : `/status/${slug}`),
          customHost ? hostname : undefined,
        );
        assert.equal(page.status, 200);
        const doc = new JSDOM(page.body.toString()).window.document;
        const url = doc.querySelector('link[rel="icon"]')?.getAttribute('href');
        assert.equal(url, origin + path);
        const icon = await anonymousGet(url);
        assert.equal(icon.status, 200);
        assert.equal(icon.headers['content-type'], 'image/png');
        assert.deepEqual(icon.body, expectedImage);
      });
    }
  }

  const sharedBadgeUrl = origin + `/status/${slug}/badge.svg`;
  const customBadgeUrl = origin + '/badge.svg';
  async function assertBadge(url, host, label) {
    const result = await anonymousGet(url, host);
    assert.equal(result.status, 200);
    assert.match(result.headers['content-type'], /^image\/svg\+xml(?:;|$)/i);
    assert.match(result.headers['cache-control'], /\bno-store\b/);
    assert.ok([undefined, 'cross-origin'].includes(result.headers['cross-origin-resource-policy']));
    const svg = new JSDOM(result.body.toString(), { contentType: 'image/svg+xml' }).window.document;
    assert.equal(svg.documentElement.namespaceURI, 'http://www.w3.org/2000/svg');
    assert.equal(svg.querySelector('title')?.textContent, `Status: ${label}`);
    assert.ok([...svg.querySelectorAll('text')].some((text) => text.textContent === label));
  }

  await t.test('the same embed URL tracks the public status on both hosts', async () => {
    for (const [status, label] of [
      ['OPERATIONAL', 'Operational'],
      ['PARTIAL_OUTAGE', 'Partial outage'],
      ['MAJOR_OUTAGE', 'Major outage'],
      ['MAINTENANCE', 'Maintenance'],
      ['MONITORING_IMPAIRED', 'Status unavailable'],
      ['OPERATIONAL', 'Operational'],
    ]) {
      page.status = status;
      await assertBadge(sharedBadgeUrl, undefined, label);
      await assertBadge(customBadgeUrl, hostname, label);
    }
  });

  await t.test('a custom hostname only serves the badge for its bound page', async () => {
    const otherBadge = origin + `/status/${otherSlug}/badge.svg`;
    await assertBadge(otherBadge, undefined, 'Partial outage');
    assert.equal((await anonymousGet(otherBadge, hostname)).status, 404);
    assert.equal((await anonymousGet(customBadgeUrl, 'unknown.customer.example')).status, 404);

    // A slug has been reassigned since hostname resolution. The replacement is public on
    // the shared origin, but its badge must never appear on the previous owner's hostname.
    projectionPageId = otherPageId;
    page.status = 'MAJOR_OUTAGE';
    await assertBadge(sharedBadgeUrl, undefined, 'Major outage');
    assert.equal((await anonymousGet(customBadgeUrl, hostname)).status, 404);
    projectionPageId = pageId;
  });

  await t.test('unpublishing withdraws badges from their previously working URLs', async () => {
    page.status = 'MAJOR_OUTAGE';
    await assertBadge(sharedBadgeUrl, undefined, 'Major outage');
    await assertBadge(customBadgeUrl, hostname, 'Major outage');
    published = false;
    for (const [url, host] of [
      [sharedBadgeUrl, undefined],
      [customBadgeUrl, hostname],
    ]) {
      const result = await anonymousGet(url, host);
      assert.equal(result.status, 404);
      assert.match(result.headers['cache-control'], /\bno-store\b/);
      assert.doesNotMatch(result.body.toString(), /Major outage|Public asset fixture/);
    }
  });

  const dashboard = await anonymousGet(origin + '/projects');
  assert.equal(dashboard.status, 307);
  const signIn = new URL(dashboard.headers.location, origin);
  assert.equal(signIn.pathname, '/sign-in');
  assert.equal(signIn.searchParams.get('next'), '/projects');
});
