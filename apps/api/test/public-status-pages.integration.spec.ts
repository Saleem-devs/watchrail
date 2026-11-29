import 'reflect-metadata';
import { resolve } from 'node:path';
import { type INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { Test } from '@nestjs/testing';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import {
  createDatabaseConnection,
  migrateDatabase,
  MonitorRepository,
  PublicStatusPageRepository,
  StatusPageRepository,
  type WatchrailDatabase,
} from '@watchrail/db';
import { createMonitor } from '@watchrail/domain';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { APP_CONFIG, type AppConfig } from '../src/config/config.js';
import { decryptAuthEmail, statusPageEmailDeliveries, statusPageSubscribers } from '@watchrail/db';
import { AppModule } from '../src/app.module.js';
import {
  InternalStatusPageRateLimiter,
  PUBLIC_STATUS_PAGE_RATE_LIMIT_DEFAULTS,
} from '../src/common/rate-limiting/public-status-page-rate-limiter.js';

const organizationId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

describe('public status page API', () => {
  let app: INestApplication;
  let container: StartedPostgreSqlContainer;
  let database: WatchrailDatabase;

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:18.0-alpine').start();
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = container.getConnectionUri();
    process.env.DEV_IDENTITY_ENABLED = 'false';
    process.env.PUBLIC_STATUS_PAGE_INTERNAL_TOKEN = 'test-internal-status-page-token-0001';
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
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(InternalStatusPageRateLimiter)
      .useValue(
        new InternalStatusPageRateLimiter({
          ...PUBLIC_STATUS_PAGE_RATE_LIMIT_DEFAULTS,
          globalCapacity: 2,
        }),
      )
      .compile();
    database = module.get<WatchrailDatabase>(getDrizzleToken());
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
    await app.listen(0, '127.0.0.1');
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await container?.stop();
  });

  it('verifies public subscriptions without exposing addresses and supports unsubscribe', async () => {
    const monitor = await new MonitorRepository(database).create(
      organizationId,
      createMonitor({ name: 'Subscriber API', url: 'https://example.com' }),
    );
    await new StatusPageRepository(database).create(organizationId, {
      name: 'Subscriber status',
      slug: 'subscriber-status',
      published: true,
      components: [{ displayName: 'API', monitorId: monitor.id, position: 0 }],
    });
    for (const email of [
      'Alice<victim@example.com>',
      'Bob<victim@example.com>',
      '<victim@example.com>',
      'victim@example.com(test)',
      'a@example.com,b@example.com',
    ]) {
      await request(app.getHttpServer())
        .post('/api/public/status-subscriptions')
        .send({ slug: 'subscriber-status', email })
        .expect(400);
    }
    // A form from a custom host must never subscribe a visitor to the new holder of its old slug.
    await request(app.getHttpServer())
      .post('/api/public/status-subscriptions')
      .set('x-watchrail-bound-page-id', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')
      .send({ slug: 'subscriber-status', email: 'visitor@example.com' })
      .expect(202);
    expect(await database.select().from(statusPageSubscribers)).toHaveLength(0);
    expect(await database.select().from(statusPageEmailDeliveries)).toHaveLength(0);
    const subscribed = await request(app.getHttpServer())
      .post('/api/public/status-subscriptions')
      .send({ slug: 'subscriber-status', email: 'subscriber@example.com' })
      .expect(202);
    const missing = await request(app.getHttpServer())
      .post('/api/public/status-subscriptions')
      .send({ slug: 'missing-status', email: 'other@example.com' })
      .expect(202);
    expect(subscribed.body).toEqual(missing.body);
    expect(subscribed.headers['cache-control']).toBe('no-store');
    expect(JSON.stringify(subscribed.body)).not.toContain('subscriber@example.com');
    const [subscriber] = await database.select().from(statusPageSubscribers);
    const [delivery] = await database.select().from(statusPageEmailDeliveries);
    const keyring = app.get<AppConfig>(APP_CONFIG).authEmailKeyring;
    const verification = decryptAuthEmail(
      delivery!.encryptedPayload,
      `status-verification:${delivery!.id}`,
      keyring,
    ) as { verification: string };
    const details = decryptAuthEmail(
      subscriber!.encryptedDetails,
      `subscriber:${subscriber!.id}:${subscriber!.generation}`,
      keyring,
    ) as { unsubscribe: string };
    await request(app.getHttpServer())
      .post('/api/public/status-subscriptions/verify')
      .send({ token: verification.verification })
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/public/status-subscriptions/unsubscribe')
      .send({ token: details.unsubscribe })
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/public/status-subscriptions/verify')
      .send({ token: verification.verification })
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/public/status-subscriptions')
      .send({ slug: 'subscriber-status', email: 'not-an-email' })
      .expect(400);
  });

  it('serves only published allow-listed data without authentication', async () => {
    const monitor = await new MonitorRepository(database).create(
      organizationId,
      createMonitor({ name: 'Private monitor', url: 'https://secret.example.com/health' }),
    );
    const configured = await new StatusPageRepository(database).create(organizationId, {
      name: 'Acme Status',
      slug: 'acme-status',
      published: true,
      components: [{ displayName: 'API', monitorId: monitor.id, position: 0 }],
    });
    const response = await request(app.getHttpServer())
      .get('/api/public/status-pages/acme-status')
      .expect(200);
    expect(response.headers['cache-control']).toBe('public, max-age=30, stale-while-revalidate=30');
    expect(response.headers.etag).toMatch(/^W\/"[A-Za-z0-9_-]+"$/u);
    expect(response.body.data).toEqual({
      contractVersion: 1,
      name: 'Acme Status',
      theme: 'system',
      slug: 'acme-status',
      status: 'MONITORING_IMPAIRED',
      components: [
        {
          id: configured.components[0]!.id,
          displayName: 'API',
          groupName: null,
          monitoringStartedAt: expect.any(String),
          position: 0,
          status: 'MONITORING_IMPAIRED',
        },
      ],
      activeIncidents: [],
      resolvedIncidents: [],
      generatedAt: expect.any(String),
    });
    const serialized = JSON.stringify(response.body);
    for (const forbidden of [organizationId, monitor.id, 'secret.example.com', 'monitorId']) {
      expect(serialized).not.toContain(forbidden);
    }
    const notModified = await request(app.getHttpServer())
      .get('/api/public/status-pages/acme-status')
      .set('If-None-Match', response.headers.etag as string)
      .expect(304);
    expect(notModified.text).toBe('');
    expect(notModified.headers['cache-control']).toBe(
      'public, max-age=30, stale-while-revalidate=30',
    );
    expect(notModified.headers.etag).toBe(response.headers.etag);
    await request(app.getHttpServer()).get('/api/status-pages').expect(401);
  });

  it('returns the same not-found contract for unpublished, missing, and invalid slugs', async () => {
    await new StatusPageRepository(database).create(organizationId, {
      name: 'Hidden',
      slug: 'hidden-page',
      components: [],
    });
    const hidden = await request(app.getHttpServer())
      .get('/api/public/status-pages/hidden-page')
      .expect(404);
    const missing = await request(app.getHttpServer())
      .get('/api/public/status-pages/missing-page')
      .expect(404);
    const invalid = await request(app.getHttpServer())
      .get('/api/public/status-pages/INVALID')
      .expect(404);
    expect(hidden.body).toEqual(missing.body);
    expect(invalid.body).toEqual(missing.body);
    expect(missing.body).toMatchObject({ code: 'STATUS_PAGE_NOT_FOUND' });
    for (const response of [hidden, missing, invalid]) {
      expect(response.headers['cache-control']).toBe('no-store');
    }
  });

  it('serves SSR through a server-authenticated global-only limiter path', async () => {
    const snapshot = await new PublicStatusPageRepository(database).findPublishedSnapshot(
      'acme-status',
    );
    const matched = await request(app.getHttpServer())
      .get('/api/internal/status-pages/acme-status')
      .set('x-watchrail-internal-token', 'test-internal-status-page-token-0001')
      .set('x-watchrail-bound-page-id', snapshot!.pageId)
      .expect(200)
      .expect('Cache-Control', 'no-store');
    expect(matched.body).toMatchObject({ pageId: snapshot!.pageId, data: { slug: 'acme-status' } });
    await request(app.getHttpServer())
      .get('/api/internal/status-pages/acme-status')
      .set('x-watchrail-internal-token', 'test-internal-status-page-token-0001')
      .set('x-watchrail-bound-page-id', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')
      .expect(404)
      .expect('Cache-Control', 'no-store');
    await request(app.getHttpServer())
      .get('/api/internal/status-pages/acme-status')
      .set('x-watchrail-internal-token', 'test-internal-status-page-token-0001')
      .expect(429)
      .expect('Cache-Control', 'no-store');
    await request(app.getHttpServer()).get('/api/public/status-pages/acme-status').expect(200);
    await request(app.getHttpServer())
      .get('/api/internal/status-pages/acme-status')
      .expect(401)
      .expect('Cache-Control', 'no-store');
  });

  it('marks projection failures no-store', async () => {
    const repository = app.get(PublicStatusPageRepository);
    const failure = vi
      .spyOn(repository, 'findPublishedSnapshot')
      .mockRejectedValueOnce(new Error('synthetic projection failure'));
    const response = await request(app.getHttpServer())
      .get('/api/public/status-pages/failing-page')
      .expect(500);
    expect(response.headers['cache-control']).toBe('no-store');
    failure.mockRestore();
  });

  it('throttles before lookup with a bounded Retry-After and no-store response', async () => {
    let throttled = false;
    for (let index = 0; index < 31; index += 1) {
      const response = await request(app.getHttpServer()).get(
        `/api/public/status-pages/missing-${index}`,
      );
      if (response.status === 429) {
        throttled = true;
        expect(response.body).toEqual({
          code: 'PUBLIC_RATE_LIMIT_EXCEEDED',
          message: 'Too many requests.',
        });
        expect(response.headers['cache-control']).toBe('no-store');
        expect(Number(response.headers['retry-after'])).toBeGreaterThanOrEqual(1);
        expect(Number(response.headers['retry-after'])).toBeLessThanOrEqual(60);
        break;
      }
    }
    expect(throttled).toBe(true);
  });
});
