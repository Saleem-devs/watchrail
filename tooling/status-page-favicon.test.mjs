// Run against a production web build with: node --test tooling/status-page-favicon.test.mjs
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

test('shared and custom status pages emit favicons that anonymous visitors can fetch', async (t) => {
  const hostname = 'status.customer.example';
  const slug = 'favicon-test';
  const pageId = '77777777-0000-4000-8000-000000000001';
  const bindingId = '77777777-0000-4000-8000-000000000002';
  const namespacedIcon = '/status-favicons/billflow-logo.png';
  let faviconUrl;
  const api = createServer((request, response) => {
    response.setHeader('Content-Type', 'application/json');
    if (request.url === `/api/internal/status-domains/resolve?hostname=${hostname}`) {
      response.end(JSON.stringify({ data: { id: bindingId, pageId, slug } }));
    } else if (request.url === `/api/internal/status-pages/${slug}`) {
      response.end(
        JSON.stringify({
          pageId,
          data: {
            contractVersion: 1,
            slug,
            name: 'Favicon test',
            faviconUrl,
            status: 'OPERATIONAL',
            components: [],
            activeIncidents: [],
            resolvedIncidents: [],
            generatedAt: '2026-01-01T00:00:00Z',
          },
        }),
      );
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
        PUBLIC_STATUS_PAGE_INTERNAL_TOKEN: 'favicon-acceptance-fixture',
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
    faviconUrl = path;
    for (const customHost of [false, true]) {
      await t.test(`${customHost ? 'custom' : 'shared'} page with ${path}`, async () => {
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

  const dashboard = await anonymousGet(origin + '/projects');
  assert.equal(dashboard.status, 307);
  const signIn = new URL(dashboard.headers.location, origin);
  assert.equal(signIn.pathname, '/sign-in');
  assert.equal(signIn.searchParams.get('next'), '/projects');
});
