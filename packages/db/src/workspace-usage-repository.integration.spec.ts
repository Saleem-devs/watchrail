import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { MONITOR_TYPES } from '@watchrail/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseConnection, type DatabaseConnection } from './client.js';
import { migrateDatabase } from './migration.js';
import {
  authInvitation,
  authMember,
  authOrganization,
  authUser,
  monitors,
  probeLocations,
  projects,
  statusPages,
  statusPageSubscribers,
} from './schema.js';
import { WorkspaceUsageRepository } from './workspace-usage-repository.js';

describe('workspace usage', () => {
  let container: StartedPostgreSqlContainer;
  let connection: DatabaseConnection;
  let usage: WorkspaceUsageRepository;
  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:18.0-alpine').start();
    const url = new URL(container.getConnectionUri());
    url.searchParams.set('options', '-c timezone=Pacific/Chatham');
    connection = createDatabaseConnection(url.href);
    await migrateDatabase(connection, resolve(process.cwd(), 'drizzle'));
    usage = new WorkspaceUsageRepository(connection.db);
  }, 60_000);
  afterAll(async () => {
    await connection?.pool.end();
    await container?.stop();
  });

  it('returns zero metrics for an empty workspace and reports a UTC calendar month', async () => {
    const result = await usage.get(randomUUID());
    const now = new Date(result.asOf);
    const month = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
    const nextMonth = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
    expect(result).toEqual({
      asOf: now.toISOString(),
      period: {
        startsAt: new Date(month).toISOString(),
        endsAt: new Date(nextMonth).toISOString(),
      },
      monitors: { total: 0, byType: Object.fromEntries(MONITOR_TYPES.map((type) => [type, 0])) },
      probeLocations: 0,
      teamSeats: 0,
      subscribers: 0,
      deliveries: { channels: 0, statusPageUpdates: 0, total: 0 },
    });
  });

  it('counts current resources across all owned projects and keeps tenants isolated', async () => {
    const org = randomUUID();
    const foreign = randomUUID();
    const actor = randomUUID();
    await connection.db.insert(authOrganization).values([
      { id: org, name: 'Main workspace' },
      { id: foreign, name: 'Other workspace' },
    ]);
    await connection.db
      .insert(authUser)
      .values({ id: actor, name: 'Operator', email: 'operator@example.test' });
    await connection.db.insert(authMember).values([
      { organizationId: org, userId: actor, role: 'owner' },
      { organizationId: foreign, userId: actor, role: 'viewer' },
    ]);
    await connection.db.insert(authInvitation).values({
      organizationId: org,
      inviterId: actor,
      email: 'invitee@example.test',
      expiresAt: new Date('2099-01-01'),
    });
    const projectId = randomUUID();
    const otherProjectId = randomUUID();
    const foreignProjectId = randomUUID();
    await connection.db.insert(projects).values([
      { id: projectId, organizationId: org, name: 'Main', slug: 'main' },
      { id: otherProjectId, organizationId: org, name: 'Staging', slug: 'staging' },
      { id: foreignProjectId, organizationId: foreign, name: 'Main', slug: 'main' },
    ]);
    const http = {
      organizationId: org,
      projectId,
      name: 'API',
      url: 'https://example.test',
      nextCheckAt: new Date(),
    };
    await connection.db.insert(monitors).values([
      http,
      { ...http, organizationId: foreign, projectId: foreignProjectId },
      { ...http, name: 'Retired', lifecycleState: 'ARCHIVED', nextCheckAt: null },
      {
        ...http,
        projectId: otherProjectId,
        name: 'Expiry',
        type: 'DOMAIN_EXPIRY',
        domainName: 'example.test',
        domainWarningDays: 30,
        lifecycleState: 'PAUSED',
        nextCheckAt: null,
      },
      {
        ...http,
        name: 'Cron',
        type: 'HEARTBEAT',
        heartbeat: {
          schedule: { type: 'INTERVAL', intervalSeconds: 300, graceSeconds: 60 },
          maximumRuntimeSeconds: null,
        },
        heartbeatTokenHash: 'a'.repeat(64),
      },
    ]);
    await connection.db.insert(probeLocations).values([
      { organizationId: org, name: 'Lagos', slug: 'lagos' },
      { organizationId: org, name: 'Boston', slug: 'boston', status: 'DISABLED' },
      { organizationId: foreign, name: 'Lagos', slug: 'lagos' },
    ]);
    const page = randomUUID();
    const otherPage = randomUUID();
    const foreignPage = randomUUID();
    await connection.db.insert(statusPages).values([
      {
        id: page,
        organizationId: org,
        projectId,
        name: 'Public',
        slug: 'primary-page',
        published: true,
      },
      {
        id: otherPage,
        organizationId: org,
        projectId: otherProjectId,
        name: 'Internal',
        slug: 'second-page',
      },
      {
        id: foreignPage,
        organizationId: foreign,
        projectId: foreignProjectId,
        name: 'Other',
        slug: 'foreign-page',
      },
    ]);
    const subscriber = (
      organizationId: string,
      statusPageId: string,
      state: string,
      emailHash: string,
    ) => ({
      organizationId,
      statusPageId,
      state,
      emailHash,
      encryptedDetails: {},
      generation: randomUUID(),
      verificationHash: randomUUID(),
      unsubscribeHash: randomUUID(),
      expiresAt: new Date('2099-01-01'),
      confirmedAt: state === 'ACTIVE' ? new Date() : null,
    });
    await connection.db
      .insert(statusPageSubscribers)
      .values([
        subscriber(org, page, 'ACTIVE', 'first'),
        subscriber(org, otherPage, 'ACTIVE', 'first'),
        subscriber(org, page, 'PENDING', 'second'),
        subscriber(org, page, 'UNSUBSCRIBED', 'third'),
        subscriber(foreign, foreignPage, 'ACTIVE', 'first'),
      ]);
    expect(await usage.get(org)).toMatchObject({
      monitors: { total: 3, byType: { HTTP: 1, DOMAIN_EXPIRY: 1, HEARTBEAT: 1 } },
      probeLocations: 1,
      teamSeats: 1,
      subscribers: 2,
    });
    expect(await usage.get(foreign)).toMatchObject({
      monitors: { total: 1, byType: { HTTP: 1, DOMAIN_EXPIRY: 0, HEARTBEAT: 0 } },
      probeLocations: 1,
      teamSeats: 1,
      subscribers: 1,
    });
  });

  it('selects only this workspace’s counter for the UTC reporting month', async () => {
    const org = randomUUID();
    const foreign = randomUUID();
    const result = await connection.pool.query<{
      month: string;
      channels: string;
      updates: string;
    }>(
      `with current_month as (select date_trunc('month', now() at time zone 'UTC') as start)
       insert into workspace_monthly_notification_usage (organization_id, month_start, channels, status_page_updates)
       select $1, (start + offset_month * interval '1 month')::date, 10 + offset_month, 4 + offset_month
       from current_month cross join generate_series(-1, 1) as offset_month
       returning month_start::text as month, channels, status_page_updates as updates`,
      [org],
    );
    await connection.pool.query(
      `insert into workspace_monthly_notification_usage (organization_id, month_start, channels, status_page_updates)
       select $1, month_start, 99, 50 from workspace_monthly_notification_usage where organization_id = $2`,
      [foreign, org],
    );
    const snapshot = await usage.get(org);
    const expected = result.rows.find((r) => r.month === snapshot.period.startsAt.slice(0, 10))!;
    expect(snapshot.deliveries).toEqual({
      channels: Number(expected.channels),
      statusPageUpdates: Number(expected.updates),
      total: Number(expected.channels) + Number(expected.updates),
    });
    expect((await usage.get(foreign)).deliveries).toEqual({
      channels: 99,
      statusPageUpdates: 50,
      total: 149,
    });
  });
});
