import 'reflect-metadata';
import { resolve } from 'node:path';
import { type INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { Test } from '@nestjs/testing';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import {
  createDatabaseConnection,
  ensureDefaultProject,
  migrateDatabase,
  MonitorRepository,
  StatusPageRepository,
  StatusPageDomainRepository,
  type WatchrailDatabase,
} from '@watchrail/db';
import { createMonitor } from '@watchrail/domain';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { DEVELOPMENT_REQUEST_CONTEXT } from '../src/auth/request-context.js';

const organizationB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

describe('status page settings API', () => {
  let app: INestApplication;
  let container: StartedPostgreSqlContainer;
  let database: WatchrailDatabase;
  let monitors: MonitorRepository;
  let projectId: string;

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:18.0-alpine').start();
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = container.getConnectionUri();
    process.env.DEV_IDENTITY_ENABLED = 'true';
    process.env.HTTP_HEADER_ACTIVE_KEY_ID = 'test';
    process.env.HTTP_HEADER_ENCRYPTION_KEYS = JSON.stringify({
      test: Buffer.alloc(32).toString('base64'),
    });
    process.env.ASSERTION_ACTIVE_KEY_ID = 'test';
    process.env.ASSERTION_ENCRYPTION_KEYS = JSON.stringify({
      test: Buffer.alloc(32).toString('base64'),
    });
    process.env.WEBHOOK_SIGNING_SECRET_ACTIVE_KEY_ID = 'test';
    process.env.WEBHOOK_SIGNING_SECRET_ENCRYPTION_KEYS = JSON.stringify({
      test: Buffer.alloc(32).toString('base64'),
    });
    const migration = createDatabaseConnection(container.getConnectionUri());
    await migrateDatabase(migration, resolve(process.cwd(), '../../packages/db/drizzle'));
    await migration.pool.end();
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    database = module.get<WatchrailDatabase>(getDrizzleToken());
    projectId = (await ensureDefaultProject(database, DEVELOPMENT_REQUEST_CONTEXT.organizationId))
      .id;
    monitors = new MonitorRepository(database);
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
    await app.listen(0, '127.0.0.1');
  }, 60_000);

  beforeEach(async () => {
    await database.$client.query('truncate status_pages, monitors cascade');
  });

  afterAll(async () => {
    await app?.close();
    await container?.stop();
  });

  it('creates, lists, reads, updates, publishes, and replaces private settings', async () => {
    const api = await createMonitorFor(DEVELOPMENT_REQUEST_CONTEXT.organizationId, 'API');
    const created = (
      await request(app.getHttpServer())
        .post('/api/status-pages')
        .query({ projectId })
        .send({
          name: 'Acme Status',
          slug: 'acme',
          components: [{ displayName: 'API', monitorId: api.id, position: 0 }],
        })
        .expect(201)
    ).body.data;
    expect(created).toMatchObject({
      name: 'Acme Status',
      slug: 'acme',
      published: false,
      theme: 'system',
      faviconUrl: null,
      components: [{ displayName: 'API', monitorId: api.id, position: 0 }],
    });
    expect(created).not.toHaveProperty('organizationId');
    expect(
      (await request(app.getHttpServer()).get('/api/status-pages').query({ projectId }).expect(200))
        .body.data,
    ).toEqual([created]);
    expect(
      (await request(app.getHttpServer()).get(`/api/status-pages/${created.id}`).expect(200)).body
        .data,
    ).toEqual(created);
    const renamed = (
      await request(app.getHttpServer())
        .patch(`/api/status-pages/${created.id}/settings`)
        .send({ name: 'Acme Services', slug: 'acme-services' })
        .expect(200)
    ).body.data;
    expect(renamed).toMatchObject({ name: 'Acme Services', slug: 'acme-services' });
    const emptied = (
      await request(app.getHttpServer())
        .put(`/api/status-pages/${created.id}/components`)
        .send({ components: [] })
        .expect(200)
    ).body.data;
    expect(emptied.components).toEqual([]);
    const published = (
      await request(app.getHttpServer())
        .patch(`/api/status-pages/${created.id}/publication`)
        .send({ published: true })
        .expect(200)
    ).body.data;
    expect(published).toMatchObject({ published: true, components: [] });
  });

  it('persists appearance, preserves omitted settings, and revalidates published appearance changes', async () => {
    const server = app.getHttpServer();
    const settings = { name: 'Design Status', slug: 'design-status' };
    const appearance = {
      theme: 'light',
      faviconUrl: 'https://cdn.example.com/icon.png',
      logoUrl: '/logo.svg',
    };
    const created = (
      await request(server)
        .post('/api/status-pages')
        .query({ projectId })
        .send({ ...settings, ...appearance, components: [], published: true })
        .expect(201)
    ).body.data;
    expect(created).toMatchObject(appearance);
    const settingsPath = '/api/status-pages/' + created.id + '/settings';
    const publicPath = '/api/public/status-pages/' + settings.slug;
    const renamed = { ...settings, name: 'Design Services' };
    const update = await request(server).patch(settingsPath).send(renamed).expect(200);
    expect(update.body.data).toMatchObject({ ...renamed, ...appearance });

    for (const invalid of [
      { theme: 'auto' },
      { theme: null },
      { faviconUrl: 'http://cdn.example.com/icon' },
      { faviconUrl: '//invalid.example/icon' },
      { faviconUrl: '/assets/icon.png' },
      { faviconUrl: '/status-favicons/nested/icon.png' },
    ]) {
      await request(server)
        .patch(settingsPath)
        .send({ ...renamed, name: 'Invalid edit', ...invalid })
        .expect(400);
    }
    const before = await request(server).get(publicPath).expect(200);
    expect(before.body.data).toMatchObject({ ...renamed, ...appearance });

    await request(server)
      .patch(settingsPath)
      .send({ ...renamed, theme: 'dark' })
      .expect(200);
    const themed = await request(server)
      .get(publicPath)
      .set('If-None-Match', before.headers.etag!)
      .expect(200);
    expect(themed.body.data).toMatchObject({ ...appearance, theme: 'dark' });
    const localIcon = '/status-favicons/acme.png?v=2';
    await request(server)
      .patch(settingsPath)
      .send({ ...renamed, faviconUrl: localIcon })
      .expect(200);
    const branded = await request(server)
      .get(publicPath)
      .set('If-None-Match', themed.headers.etag!)
      .expect(200);
    expect(branded.body.data.faviconUrl).toBe(localIcon);

    const cleared = await request(server)
      .patch(settingsPath)
      .send({ ...renamed, faviconUrl: null })
      .expect(200);
    expect(cleared.body.data).toMatchObject({
      faviconUrl: null,
      theme: 'dark',
      logoUrl: appearance.logoUrl,
    });
    const after = await request(server)
      .get(publicPath)
      .set('If-None-Match', branded.headers.etag!)
      .expect(200);
    expect(after.body.data).not.toHaveProperty('faviconUrl');
    expect(after.body.data).toMatchObject({ theme: 'dark', logoUrl: appearance.logoUrl });
    await request(server).get(publicPath).set('If-None-Match', after.headers.etag!).expect(304);
  });

  it('returns an explicit conflict for a globally reserved unpublished slug', async () => {
    await new StatusPageRepository(database).create(organizationB, {
      name: 'Other',
      slug: 'reserved',
      components: [],
    });
    const response = await request(app.getHttpServer())
      .post('/api/status-pages')
      .query({ projectId })
      .send({ name: 'Acme', slug: 'reserved', components: [] })
      .expect(409);
    expect(response.body).toMatchObject({ code: 'STATUS_PAGE_SLUG_TAKEN' });
  });

  it('uses request context ownership and hides foreign pages as not found', async () => {
    const foreign = await new StatusPageRepository(database).create(organizationB, {
      name: 'Foreign',
      slug: 'foreign',
      components: [],
    });
    await request(app.getHttpServer()).get(`/api/status-pages/${foreign.id}`).expect(404);
    await request(app.getHttpServer())
      .get(`/api/status-pages/${foreign.id}/incidents`)
      .expect(404)
      .expect(({ body }) => {
        expect(body).toMatchObject({ code: 'STATUS_PAGE_INCIDENT_NOT_FOUND' });
      });
    await request(app.getHttpServer())
      .get('/api/status-pages/cccccccc-cccc-4ccc-8ccc-cccccccccccc/incidents')
      .expect(404)
      .expect(({ body }) => {
        expect(body).toMatchObject({ code: 'STATUS_PAGE_INCIDENT_NOT_FOUND' });
      });
    await request(app.getHttpServer())
      .post('/api/status-pages')
      .query({ projectId })
      .send({
        organizationId: organizationB,
        name: 'Injected',
        slug: 'injected',
        components: [],
      })
      .expect(400);
    expect(await new StatusPageRepository(database).listForOrganization(organizationB)).toEqual([
      foreign,
    ]);
  });

  it('lists an owned status page with no incidents as an empty collection', async () => {
    const page = (
      await request(app.getHttpServer())
        .post('/api/status-pages')
        .query({ projectId })
        .send({ name: 'Quiet Status', slug: 'quiet-status', components: [] })
        .expect(201)
    ).body.data;

    const response = await request(app.getHttpServer())
      .get(`/api/status-pages/${page.id}/incidents`)
      .expect(200);

    expect(response.body.data).toEqual([]);
  });

  it('rejects invalid component replacement without changing the prior configuration', async () => {
    const api = await createMonitorFor(DEVELOPMENT_REQUEST_CONTEXT.organizationId, 'API');
    const created = (
      await request(app.getHttpServer())
        .post('/api/status-pages')
        .query({ projectId })
        .send({
          name: 'Acme',
          slug: 'acme',
          components: [{ displayName: 'API', monitorId: api.id, position: 0 }],
        })
        .expect(201)
    ).body.data;
    await request(app.getHttpServer())
      .put(`/api/status-pages/${created.id}/components`)
      .send({
        components: [
          {
            displayName: 'Missing',
            monitorId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
            position: 0,
          },
        ],
      })
      .expect(400);
    const current = (
      await request(app.getHttpServer()).get(`/api/status-pages/${created.id}`).expect(200)
    ).body.data;
    expect(current.components).toEqual(created.components);
  });

  it('creates and advances a manual incident through the status-page lifecycle', async () => {
    const api = await createMonitorFor(DEVELOPMENT_REQUEST_CONTEXT.organizationId, 'IncidentAPI');
    const page = (
      await request(app.getHttpServer())
        .post('/api/status-pages')
        .query({ projectId })
        .send({
          name: 'Incident Status',
          slug: 'incident-status',
          components: [{ displayName: 'Public API', monitorId: api.id, position: 0 }],
        })
        .expect(201)
    ).body.data;
    const created = (
      await request(app.getHttpServer())
        .post(`/api/status-pages/${page.id}/incidents`)
        .send({
          title: 'API requests are failing',
          impact: 'DOWN',
          message: 'We are investigating failed requests.',
          componentIds: [page.components[0].id],
        })
        .expect(201)
    ).body.data;
    expect(created).toMatchObject({
      state: 'INVESTIGATING',
      components: [{ displayName: 'Public API' }],
      updates: [{ sequence: 1, state: 'INVESTIGATING' }],
    });
    const investigating = (
      await request(app.getHttpServer())
        .post(`/api/status-pages/${page.id}/incidents/${created.id}/updates`)
        .send({
          state: 'INVESTIGATING',
          message: 'The investigation is continuing while we gather more evidence.',
        })
        .expect(201)
    ).body.data;
    expect(investigating.updates).toHaveLength(2);
    const monitoring = (
      await request(app.getHttpServer())
        .post(`/api/status-pages/${page.id}/incidents/${created.id}/updates`)
        .send({ state: 'MONITORING', message: 'A fix is deployed and metrics are recovering.' })
        .expect(201)
    ).body.data;
    expect(monitoring).toMatchObject({
      state: 'MONITORING',
      updates: [
        { sequence: 1, state: 'INVESTIGATING' },
        { sequence: 2, state: 'INVESTIGATING' },
        { sequence: 3, state: 'MONITORING' },
      ],
    });
    await request(app.getHttpServer())
      .post(`/api/status-pages/${page.id}/incidents/${created.id}/updates`)
      .send({ state: 'IDENTIFIED', message: 'This transition moves backwards.' })
      .expect(409);
    expect(
      (await request(app.getHttpServer()).get(`/api/status-pages/${page.id}/incidents`).expect(200))
        .body.data,
    ).toEqual([monitoring]);
  });

  it('keeps transport and domain validation fields compatible', async () => {
    const transportError = await request(app.getHttpServer())
      .post('/api/status-pages')
      .query({ projectId })
      .send({ name: 42, slug: 'acme', components: [] })
      .expect(400);

    expect(transportError.body).toMatchObject({
      code: 'VALIDATION_FAILED',
      fields: { statusPage: [expect.any(String)] },
    });
    expect(transportError.body.fields.statusPage).toEqual(
      expect.not.arrayContaining([expect.any(Object)]),
    );

    const domainError = await request(app.getHttpServer())
      .post('/api/status-pages')
      .query({ projectId })
      .send({ name: 'Acme', slug: 'Invalid Slug', components: [] })
      .expect(400);

    expect(domainError.body).toMatchObject({
      code: 'VALIDATION_FAILED',
      fields: { statusPage: [expect.any(String)] },
    });
    expect(domainError.body.fields.statusPage).toEqual(
      expect.not.arrayContaining([expect.any(Object)]),
    );
  });

  it('scopes domain management and gates internal mapping and certificate issuance', async () => {
    process.env.STATUS_DOMAIN_CNAME_TARGET = 'status.watchrail.dev';
    process.env.STATUS_DOMAIN_CADDY_ASK_SECRET = 'integration-test-certificate-secret-32-chars';
    const org = DEVELOPMENT_REQUEST_CONTEXT.organizationId;
    const monitor = await createMonitorFor(org, 'Domains');
    const page = await new StatusPageRepository(database).create(org, {
      name: 'Domains',
      slug: 'domains',
      published: true,
      components: [{ monitorId: monitor.id, displayName: 'API', position: 0 }],
    });
    const foreign = await new StatusPageRepository(database).create(organizationB, {
      name: 'Foreign',
      slug: 'foreign-domain',
      published: false,
      components: [],
    });
    const path = `/api/status-pages/${page.id}/domain`;
    await request(app.getHttpServer())
      .post(path)
      .set('Authorization', 'Bearer invalid')
      .send({ hostname: 'unauthorized.example.com' })
      .expect(401);
    expect((await request(app.getHttpServer()).get(path).expect(200)).body.data.domain).toBeNull();
    await request(app.getHttpServer()).post(path).send({ hostname: 'example.com' }).expect(400);
    await request(app.getHttpServer())
      .post(`/api/status-pages/${foreign.id}/domain`)
      .send({ hostname: 'foreign.example.com' })
      .expect(404);
    await request(app.getHttpServer())
      .post(path)
      .send({ hostname: 'status.example.com' })
      .expect(201);
    const routing = '/api/internal/status-domains';
    await request(app.getHttpServer())
      .get(`${routing}/resolve?hostname=status.example.com`)
      .expect(401);
    await request(app.getHttpServer()).get(`${routing}/ask?domain=status.example.com`).expect(401);
    const secret = process.env.STATUS_DOMAIN_CADDY_ASK_SECRET;
    await request(app.getHttpServer())
      .get(`${routing}/ask`)
      .query({ domain: 'status.example.com', key: secret })
      .expect(404);
    const domains = new StatusPageDomainRepository(database);
    const pending = await domains.attach(organizationB, foreign.id, 'status.example.com');
    const owned = (await request(app.getHttpServer()).get(path).expect(200)).body.data;
    expect(owned.domain.verificationToken).not.toBe(pending.verificationToken);
    expect(owned.httpsReady).toBe(false);
    const claim = (await domains.claimCheck(org, page.id))!;
    await domains.recordCheck(claim, true, true, null);
    await request(app.getHttpServer())
      .get(`${routing}/ask`)
      .query({ domain: 'status.example.com', key: secret })
      .expect(200);
    const resolved = await request(app.getHttpServer())
      .get(`${routing}/resolve?hostname=status.example.com`)
      .set('x-watchrail-internal-token', 'watchrail-development-status-page-token')
      .expect(200);
    expect(resolved.body.data).toMatchObject({
      pageId: page.id,
      slug: page.slug,
      httpsReady: false,
    });
    await request(app.getHttpServer()).delete(`/api/status-pages/${foreign.id}/domain`).expect(404);
    await request(app.getHttpServer())
      .patch(`/api/status-pages/${page.id}/publication`)
      .send({ published: false })
      .expect(200);
    await request(app.getHttpServer())
      .get(`${routing}/ask`)
      .query({ domain: 'status.example.com', key: secret })
      .expect(404);
    await request(app.getHttpServer()).delete(path).expect(200);
    expect((await request(app.getHttpServer()).get(path).expect(200)).body.data.domain).toBeNull();
    delete process.env.STATUS_DOMAIN_CNAME_TARGET;
    delete process.env.STATUS_DOMAIN_CADDY_ASK_SECRET;
  });

  async function createMonitorFor(organizationId: string, name: string) {
    return monitors.create(
      organizationId,
      createMonitor({ name, url: `https://${name.toLowerCase()}.example.com/health` }),
    );
  }
});
