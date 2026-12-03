import { resolve } from 'node:path';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { sql } from 'drizzle-orm';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { createDatabaseConnection, type DatabaseConnection } from './client.js';
import { StatusPageDomainRepository } from './status-page-domain-repository.js';

const existingMonitor = {
  id: '11111111-1111-4111-8111-111111111111',
  organizationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
} as const;

const existingPausedMonitorId = '55555555-5555-4555-8555-555555555555';
const existingArchivedMonitorId = '66666666-6666-4666-8666-666666666666';
const legacyRemoteLocationId = 'abcdefab-cdef-4abc-8def-abcdefabcdef';
const legacyUppercaseRemoteLocationId = legacyRemoteLocationId.toUpperCase();
const legacyAuthUserId = '77777777-7777-4777-8777-777777777777';
const legacyAuthOrganizationId = '88888888-8888-4888-8888-888888888888';
const legacyAuthApiKeyId = '99999999-9999-4999-8999-999999999999';
const legacyWebhookEndpointId = '12121212-1212-4121-8121-121212121212';
const legacyIncidentId = '13131313-1313-4131-8131-131313131313';
const legacyNotificationEventId = '14141414-1414-4141-8141-141414141414';
const legacyNotificationDeliveryId = '15151515-1515-4151-8151-151515151515';
const upgradedNotificationEventId = '16161616-1616-4161-8161-161616161616';
const upgradedNotificationDeliveryId = '17171717-1717-4171-8171-171717171717';

const existingRound = {
  id: '22222222-2222-4222-8222-222222222222',
  assignmentId: '44444444-4444-4444-8444-444444444444',
  outboxId: '33333333-3333-4333-8333-333333333333',
} as const;

describe('database migrations', () => {
  let container: StartedPostgreSqlContainer;
  let connection: DatabaseConnection;

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:18.0-alpine').start();
    connection = createDatabaseConnection(container.getConnectionUri());
  }, 60_000);

  afterAll(async () => {
    await connection?.pool.end();
    await container?.stop();
  });

  it('upgrades the existing schema and backfills immutable monitor configuration', async () => {
    const migrations = readMigrationFiles({
      migrationsFolder: resolve(process.cwd(), 'drizzle'),
    });

    await applyMigration(migrations, 0);

    await connection.db.execute(sql`
      insert into monitors (id, organization_id, name, url, lifecycle_state)
      values
        (
          ${existingMonitor.id},
          ${existingMonitor.organizationId},
          'Existing monitor',
          'https://example.com/health',
          'ENABLED'
        ),
        (
          ${existingPausedMonitorId},
          ${existingMonitor.organizationId},
          'Existing paused monitor',
          'https://paused.example.com/health',
          'PAUSED'
        ),
        (
          ${existingArchivedMonitorId},
          ${existingMonitor.organizationId},
          'Existing archived monitor',
          'https://archived.example.com/health',
          'ARCHIVED'
        )
    `);

    await applyMigration(migrations, 1);

    const configuration = await connection.db.execute<{ id: string }>(sql`
      select id
      from monitor_configuration_versions
      where monitor_id = ${existingMonitor.id}
    `);

    await connection.db.execute(sql`
      insert into check_rounds (
        id,
        organization_id,
        monitor_id,
        monitor_configuration_version_id
      )
      values (
        ${existingRound.id},
        ${existingMonitor.organizationId},
        ${existingMonitor.id},
        ${configuration.rows[0]!.id}
      )
    `);

    await connection.db.execute(sql`
      insert into check_round_outbox (id, round_id, payload)
      values (
        ${existingRound.outboxId},
        ${existingRound.id},
        ${JSON.stringify({ contractVersion: 1, roundId: existingRound.id })}::jsonb
      )
    `);

    await applyMigration(migrations, 2);

    await connection.db.execute(sql`
      insert into check_execution_assignments (
        id,
        organization_id,
        round_id
      )
      values (
        ${existingRound.assignmentId},
        ${existingMonitor.organizationId},
        ${existingRound.id}
      )
    `);

    await applyMigration(migrations, 3);
    const multiLocationMigrationIndex = migrations.findIndex((migration) =>
      migration.sql.some((statement) => statement.includes('check_round_locations')),
    );
    expect(multiLocationMigrationIndex).toBeGreaterThan(3);
    for (let index = 4; index < multiLocationMigrationIndex; index += 1) {
      await applyMigration(migrations, index);
    }

    await connection.db.execute(sql`
      insert into probe_locations (id, organization_id, name, slug)
      values (
        ${legacyRemoteLocationId},
        ${existingMonitor.organizationId},
        'Legacy remote',
        'legacy-remote'
      )
    `);
    await connection.db.execute(sql`
      update monitors
      set locations = jsonb_build_array(${legacyUppercaseRemoteLocationId}::text)
      where id = ${existingMonitor.id}
    `);
    await connection.db.execute(sql`
      update monitor_configuration_versions
      set locations = jsonb_build_array(${legacyUppercaseRemoteLocationId}::text)
      where monitor_id = ${existingMonitor.id}
    `);
    await connection.db.execute(sql`
      update check_execution_assignments
      set
        location = ${legacyRemoteLocationId},
        probe_location_id = ${legacyRemoteLocationId}
      where id = ${existingRound.assignmentId}
    `);

    const identityRepairMigrationIndex = migrations.findIndex((migration) =>
      migration.sql.some((statement) => statement.includes('Legacy API credentials')),
    );
    expect(identityRepairMigrationIndex).toBeGreaterThan(multiLocationMigrationIndex);
    for (
      let index = multiLocationMigrationIndex;
      index < identityRepairMigrationIndex;
      index += 1
    ) {
      await applyMigration(migrations, index);
    }

    // Recreate the original 0029 identity shape to prove the additive repair
    // migration upgrades databases that applied it before the follow-up edits.
    await connection.db.execute(sql`
      drop index if exists api_key_organization_idx;
      alter table api_key drop constraint if exists api_key_organization_id_organization_id_fk;
      alter table api_key drop column if exists organization_id;

      drop index if exists account_provider_account_unique;
      create index account_provider_idx on account (provider_id, account_id);

      alter table member drop constraint member_role_valid;
      alter table member alter column role set default 'member';
      alter table member add constraint member_role_valid
        check (role in ('owner', 'admin', 'editor', 'viewer', 'member'));
    `);
    await connection.db.execute(sql`
      insert into "user" (id, name, email)
      values (${legacyAuthUserId}, '', 'legacy-auth@example.test');
    `);
    await connection.db.execute(sql`
      insert into organization (id, name, slug)
      values (${legacyAuthOrganizationId}, 'Legacy auth', 'legacy-auth');
    `);
    await connection.db.execute(sql`
      insert into member (organization_id, user_id, role)
      values (${legacyAuthOrganizationId}, ${legacyAuthUserId}, 'member');
    `);
    await connection.db.execute(sql`
      insert into api_key (id, key, user_id)
      values (${legacyAuthApiKeyId}, 'legacy-api-key-hash', ${legacyAuthUserId});
    `);

    const webhookPolicyMigrationIndex = migrations.findIndex((migration) =>
      migration.sql.some((statement) => statement.includes('ADD COLUMN "notify_on_incident"')),
    );
    expect(webhookPolicyMigrationIndex).toBeGreaterThan(identityRepairMigrationIndex);
    for (
      let index = identityRepairMigrationIndex;
      index < webhookPolicyMigrationIndex;
      index += 1
    ) {
      await applyMigration(migrations, index);
    }
    await connection.db.execute(sql`
      insert into webhook_endpoints (id, organization_id, name)
      values (${legacyWebhookEndpointId}, ${existingMonitor.organizationId}, 'Legacy recovery only')
    `);
    await connection.db.execute(sql`
      insert into webhook_endpoint_monitor_routes (
        organization_id,
        endpoint_id,
        monitor_id,
        notify_on_incident,
        notify_on_recovery
      ) values (
        ${existingMonitor.organizationId},
        ${legacyWebhookEndpointId},
        ${existingMonitor.id},
        false,
        true
      )
    `);
    await applyMigration(migrations, webhookPolicyMigrationIndex);
    const incidentSeverityMigrationIndex = migrations.findIndex((migration) =>
      migration.sql.some((statement) => statement.includes('ADD COLUMN "group_key"')),
    );
    const notificationV2MigrationIndex = migrations.findIndex((migration) =>
      migration.sql.some((statement) => statement.includes("contractVersion' in ('1', '2')")),
    );
    expect(incidentSeverityMigrationIndex).toBeGreaterThan(webhookPolicyMigrationIndex);
    expect(notificationV2MigrationIndex).toBe(incidentSeverityMigrationIndex + 1);
    for (
      let index = webhookPolicyMigrationIndex + 1;
      index < incidentSeverityMigrationIndex;
      index += 1
    ) {
      await applyMigration(migrations, index);
    }

    await connection.db.execute(sql`
      insert into webhook_endpoint_versions (
        organization_id,
        endpoint_id,
        version_number,
        url,
        signing_secret_envelope
      ) values (
        ${existingMonitor.organizationId},
        ${legacyWebhookEndpointId},
        1,
        'https://example.test/watchrail',
        '{}'::jsonb
      )
      on conflict do nothing
    `);
    const endpointVersion = await connection.db.execute<{ id: string }>(sql`
      select id
      from webhook_endpoint_versions
      where organization_id = ${existingMonitor.organizationId}
        and endpoint_id = ${legacyWebhookEndpointId}
        and version_number = 1
    `);
    expect(endpointVersion.rows).toHaveLength(1);

    const incidentOpenedAt = new Date('2026-11-07T12:00:00.000Z');
    const legacyPayload = {
      contractVersion: 1,
      eventId: legacyNotificationEventId,
      eventType: 'INCIDENT_OPENED',
      occurredAt: incidentOpenedAt.toISOString(),
      organizationId: existingMonitor.organizationId,
      monitor: { id: existingMonitor.id, name: 'Existing monitor' },
      incident: {
        id: legacyIncidentId,
        status: 'OPEN',
        startedAt: incidentOpenedAt.toISOString(),
        openedAt: incidentOpenedAt.toISOString(),
        resolvedAt: null,
      },
      triggeringRoundId: existingRound.id,
    };
    await connection.db.execute(sql`
      insert into incidents (
        id,
        organization_id,
        monitor_id,
        status,
        started_at,
        opened_at,
        started_by_round_id,
        opened_by_round_id,
        severity
      ) values (
        ${legacyIncidentId},
        ${existingMonitor.organizationId},
        ${existingMonitor.id},
        'OPEN',
        ${incidentOpenedAt},
        ${incidentOpenedAt},
        ${existingRound.id},
        ${existingRound.id},
        null
      )
    `);
    await connection.db.execute(sql`
      insert into notification_events (
        id,
        organization_id,
        monitor_id,
        incident_id,
        event_type,
        occurred_at,
        triggering_round_id,
        payload
      ) values (
        ${legacyNotificationEventId},
        ${existingMonitor.organizationId},
        ${existingMonitor.id},
        ${legacyIncidentId},
        'INCIDENT_OPENED',
        ${incidentOpenedAt},
        ${existingRound.id},
        ${JSON.stringify(legacyPayload)}::jsonb
      )
    `);
    await connection.db.execute(sql`
      insert into notification_deliveries (
        id,
        organization_id,
        event_id,
        endpoint_id,
        endpoint_version_id
      ) values (
        ${legacyNotificationDeliveryId},
        ${existingMonitor.organizationId},
        ${legacyNotificationEventId},
        ${legacyWebhookEndpointId},
        ${endpointVersion.rows[0]!.id}
      )
    `);

    await applyMigration(migrations, incidentSeverityMigrationIndex);
    await expect(
      connection.db.execute(sql`
        insert into incidents (
          organization_id,
          monitor_id,
          status,
          started_at,
          opened_at,
          started_by_round_id,
          opened_by_round_id
        ) values (
          ${existingMonitor.organizationId},
          ${existingPausedMonitorId},
          'OPEN',
          ${incidentOpenedAt},
          ${incidentOpenedAt},
          ${existingRound.id},
          ${existingRound.id}
        )
      `),
    ).rejects.toMatchObject({
      cause: expect.objectContaining({ code: '23502', column: 'severity' }),
    });

    await applyMigration(migrations, notificationV2MigrationIndex);
    const escalationPolicyMigrationIndex = migrations.findIndex((migration) =>
      migration.sql.some((statement) => statement.includes('incident_escalation_steps')),
    );
    expect(escalationPolicyMigrationIndex).toBeGreaterThan(notificationV2MigrationIndex);
    for (
      let index = notificationV2MigrationIndex + 1;
      index < escalationPolicyMigrationIndex;
      index += 1
    ) {
      await applyMigration(migrations, index);
    }
    await connection.db.execute(sql`
      update projects
      set incident_reminder_delays_minutes = '[15, 60]'::jsonb
      where organization_id = ${existingMonitor.organizationId}
    `);
    await applyMigration(migrations, escalationPolicyMigrationIndex);
    const verifiedHostIndex = migrations.findIndex((migration) =>
      migration.sql.some((statement) =>
        statement.includes('CREATE UNIQUE INDEX "status_page_domains_verified_hostname_unique"'),
      ),
    );
    expect(verifiedHostIndex).toBeGreaterThan(escalationPolicyMigrationIndex);
    for (let index = escalationPolicyMigrationIndex + 1; index < verifiedHostIndex; index += 1) {
      await applyMigration(migrations, index);
    }
    const installedDomain = await connection.db.execute<{ status_page_id: string }>(sql`
      with page as (
        insert into status_pages (organization_id, project_id, name, slug, published)
        select organization_id, id, 'Existing status page', 'existing-domain', true from projects
        where organization_id = ${existingMonitor.organizationId} limit 1
        returning id, organization_id
      )
      insert into status_page_domains (
        organization_id, status_page_id, hostname, verification_token, check_token,
        last_checked_at, verified_at, routing_verified_at, https_verified_at
      )
      select organization_id, id, 'status.example.com', gen_random_uuid()::text, gen_random_uuid(),
        now(), now(), now(), now() from page
      returning *
    `);
    expect(installedDomain.rows).toHaveLength(1);
    const domainRepo = new StatusPageDomainRepository(connection.db);
    const installed = installedDomain.rows[0]!;
    const previousAttempt = (await domainRepo.find(
      existingMonitor.organizationId,
      installed.status_page_id,
    ))!;
    expect(previousAttempt.httpsVerifiedAt).toBeInstanceOf(Date);

    await applyMigration(migrations, verifiedHostIndex);
    const upgradedDomain = await connection.db.execute(sql`
      select * from status_page_domains where hostname = 'status.example.com'
    `);
    expect(upgradedDomain.rows).toEqual([
      {
        ...installed,
        check_token: null,
        last_checked_at: null,
        https_verified_at: null,
      },
    ]);
    expect(await domainRepo.recordHttps(previousAttempt, true)).toBeNull();
    expect(await domainRepo.resolve(previousAttempt.hostname)).toMatchObject({
      id: previousAttempt.id,
      pageId: installed.status_page_id,
      httpsReady: false,
    });
    expect(await domainRepo.dueChecks()).toContainEqual({
      organizationId: existingMonitor.organizationId,
      statusPageId: installed.status_page_id,
    });
    const auditIndex = migrations.findIndex((migration) =>
      migration.sql.some((statement) =>
        statement.includes('CREATE TABLE "workspace_audit_events"'),
      ),
    );
    expect(auditIndex).toBeGreaterThan(verifiedHostIndex);
    for (let index = verifiedHostIndex + 1; index < auditIndex; index += 1) {
      await applyMigration(migrations, index);
    }
    await connection.db.execute(sql`
      insert into incident_action_events (organization_id, incident_id, actor_id, action, occurred_at)
      values (${existingMonitor.organizationId}, ${legacyIncidentId}, ${legacyAuthUserId},
        'ACKNOWLEDGED', '2026-11-01 12:00:00.123456+00')
    `);
    await applyMigration(migrations, auditIndex);
    const migratedAudit = await connection.db.execute(sql`
      select resource_type, resource_id, action, actor_type, actor_name, actor_id,
        occurred_at = timestamptz '2026-11-01 12:00:00.123+00' as kept_source_time
      from workspace_audit_events where organization_id = ${existingMonitor.organizationId}
        and resource_id = ${legacyIncidentId} and action = 'acknowledged'
    `);
    expect(migratedAudit.rows).toEqual([
      {
        resource_type: 'incident',
        resource_id: legacyIncidentId,
        action: 'acknowledged',
        actor_type: 'principal',
        actor_name: null,
        actor_id: legacyAuthUserId,
        kept_source_time: true,
      },
    ]);
    const usageIndex = migrations.findIndex((migration) =>
      migration.sql.some((statement) =>
        statement.includes('CREATE TABLE "workspace_monthly_notification_usage"'),
      ),
    );
    expect(usageIndex).toBeGreaterThan(auditIndex);
    for (let index = auditIndex + 1; index < usageIndex; index += 1) {
      await applyMigration(migrations, index);
    }
    await verifyDeliveryUsageUpgrade(installed.status_page_id, () =>
      applyMigration(migrations, usageIndex),
    );
    for (let index = usageIndex + 1; index < migrations.length; index += 1) {
      await applyMigration(migrations, index);
    }
    const appearance = await connection.db.execute(sql`
      select theme, favicon_url from status_pages where id = ${installed.status_page_id}
    `);
    expect(appearance.rows).toEqual([{ theme: 'system', favicon_url: null }]);

    await expect(
      connection.db.execute(sql`
        update monitors
        set
          type = 'DOMAIN_EXPIRY',
          url = '',
          domain_name = null,
          domain_warning_days = null
        where id = ${existingMonitor.id}
      `),
    ).rejects.toMatchObject({
      cause: expect.objectContaining({
        code: '23514',
        constraint: 'monitors_protocol_configuration',
      }),
    });
    await expect(
      connection.db.execute(sql`
        update monitor_configuration_versions
        set
          type = 'DOMAIN_EXPIRY',
          url = '',
          domain_name = null,
          domain_warning_days = null
        where monitor_id = ${existingMonitor.id}
      `),
    ).rejects.toMatchObject({
      cause: expect.objectContaining({
        code: '23514',
        constraint: 'monitor_configuration_versions_protocol_configuration',
      }),
    });

    const migratedEscalationPolicy = await connection.db.execute<{
      incident_escalation_steps: Array<{ delayMinutes: number; channelIds: null }>;
    }>(sql`
      select incident_escalation_steps
      from projects
      where organization_id = ${existingMonitor.organizationId}
    `);
    expect(migratedEscalationPolicy.rows[0]?.incident_escalation_steps).toEqual([
      { delayMinutes: 15, channelIds: null },
      { delayMinutes: 60, channelIds: null },
    ]);

    const migratedIncident = await connection.db.execute<{
      group_key: string;
      severity: string;
    }>(sql`
      select group_key, severity
      from incidents
      where id = ${legacyIncidentId}
    `);
    expect(migratedIncident.rows).toEqual([
      {
        group_key: `availability:${existingMonitor.id}`,
        severity: 'DOWN',
      },
    ]);
    const retainedV1Delivery = await connection.db.execute<{
      contract_version: string;
      dead_at: Date | null;
      delivered_at: Date | null;
    }>(sql`
      select
        notification_events.payload->>'contractVersion' as contract_version,
        notification_deliveries.dead_at,
        notification_deliveries.delivered_at
      from notification_deliveries
      inner join notification_events
        on notification_events.organization_id = notification_deliveries.organization_id
       and notification_events.id = notification_deliveries.event_id
      where notification_deliveries.id = ${legacyNotificationDeliveryId}
    `);
    expect(retainedV1Delivery.rows).toEqual([
      { contract_version: '1', dead_at: null, delivered_at: null },
    ]);

    const incidentResolvedAt = new Date('2026-11-07T12:05:00.000Z');
    await connection.db.execute(sql`
      update incidents
      set
        status = 'RESOLVED',
        resolved_at = ${incidentResolvedAt},
        resolved_by_round_id = ${existingRound.id}
      where id = ${legacyIncidentId}
    `);
    const upgradedPayload = {
      contractVersion: 2,
      eventId: upgradedNotificationEventId,
      eventType: 'INCIDENT_RESOLVED',
      occurredAt: incidentResolvedAt.toISOString(),
      organizationId: existingMonitor.organizationId,
      monitor: { id: existingMonitor.id, name: 'Existing monitor' },
      incident: {
        id: legacyIncidentId,
        groupKey: `availability:${existingMonitor.id}`,
        severity: 'DOWN',
        status: 'RESOLVED',
        startedAt: incidentOpenedAt.toISOString(),
        openedAt: incidentOpenedAt.toISOString(),
        resolvedAt: incidentResolvedAt.toISOString(),
      },
      triggeringRoundId: existingRound.id,
    };
    await connection.db.execute(sql`
      insert into notification_events (
        id,
        organization_id,
        monitor_id,
        incident_id,
        event_type,
        occurred_at,
        triggering_round_id,
        payload
      ) values (
        ${upgradedNotificationEventId},
        ${existingMonitor.organizationId},
        ${existingMonitor.id},
        ${legacyIncidentId},
        'INCIDENT_RESOLVED',
        ${incidentResolvedAt},
        ${existingRound.id},
        ${JSON.stringify(upgradedPayload)}::jsonb
      )
    `);
    await connection.db.execute(sql`
      insert into notification_deliveries (
        id,
        organization_id,
        event_id,
        endpoint_id,
        endpoint_version_id
      ) values (
        ${upgradedNotificationDeliveryId},
        ${existingMonitor.organizationId},
        ${upgradedNotificationEventId},
        ${legacyWebhookEndpointId},
        ${endpointVersion.rows[0]!.id}
      )
    `);
    const newV2Delivery = await connection.db.execute<{
      contract_version: string;
      dead_at: Date | null;
      delivered_at: Date | null;
    }>(sql`
      select
        notification_events.payload->>'contractVersion' as contract_version,
        notification_deliveries.dead_at,
        notification_deliveries.delivered_at
      from notification_deliveries
      inner join notification_events
        on notification_events.organization_id = notification_deliveries.organization_id
       and notification_events.id = notification_deliveries.event_id
      where notification_deliveries.id = ${upgradedNotificationDeliveryId}
    `);
    expect(newV2Delivery.rows).toEqual([
      { contract_version: '2', dead_at: null, delivered_at: null },
    ]);

    const migratedWebhookPolicy = await connection.db.execute<{
      notify_on_incident: boolean;
      notify_on_recovery: boolean;
    }>(sql`
      select notify_on_incident, notify_on_recovery
      from webhook_endpoints
      where id = ${legacyWebhookEndpointId}
    `);
    expect(migratedWebhookPolicy.rows).toEqual([
      { notify_on_incident: false, notify_on_recovery: true },
    ]);

    const repairedIdentity = await connection.db.execute<{
      organization_id: string;
      role: string;
    }>(sql`
      select api_key.organization_id, member.role
      from api_key
      inner join member on member.user_id = api_key.user_id
      where api_key.id = ${legacyAuthApiKeyId}
    `);
    expect(repairedIdentity.rows).toEqual([
      { organization_id: legacyAuthOrganizationId, role: 'viewer' },
    ]);

    const result = await connection.db.execute<{
      table_name: string;
    }>(sql`
      select table_name
      from information_schema.tables
      where table_schema = 'public'
        and table_name in (
          'monitors',
          'monitor_configuration_versions',
          'check_rounds',
          'check_execution_assignments',
          'check_execution_results',
          'check_regional_executions',
          'check_regional_evaluations',
          'check_round_aggregates',
          'check_round_outbox'
          ,'check_round_locations'
          ,'incidents'
          ,'monitor_incident_state'
          ,'notification_deliveries'
          ,'notification_events'
          ,'webhook_endpoint_versions'
          ,'webhook_endpoints'
          ,'probe_locations'
          ,'probe_agents'
          ,'probe_agent_enrollments'
          ,'probe_agent_credentials'
          ,'probe_execution_attempts'
        )
      order by table_name
    `);

    expect(result.rows.map((row) => row.table_name)).toEqual([
      'check_execution_assignments',
      'check_execution_results',
      'check_regional_evaluations',
      'check_regional_executions',
      'check_round_aggregates',
      'check_round_locations',
      'check_round_outbox',
      'check_rounds',
      'incidents',
      'monitor_configuration_versions',
      'monitor_incident_state',
      'monitors',
      'notification_deliveries',
      'notification_events',
      'probe_agent_credentials',
      'probe_agent_enrollments',
      'probe_agents',
      'probe_execution_attempts',
      'probe_locations',
      'webhook_endpoint_versions',
      'webhook_endpoints',
    ]);

    const incidentStates = await connection.db.execute<{
      monitor_id: string;
      consecutive_failures: number;
      tracking_started_at: string;
      last_processed_round_id: string | null;
    }>(sql`
      select
        monitor_id,
        consecutive_failures,
        tracking_started_at,
        last_processed_round_id
      from monitor_incident_state
      order by monitor_id
    `);
    expect(incidentStates.rows).toHaveLength(3);
    expect(incidentStates.rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          monitor_id: existingMonitor.id,
          consecutive_failures: 0,
          last_processed_round_id: null,
        }),
      ]),
    );
    for (const state of incidentStates.rows) {
      expect(Number.isNaN(new Date(state.tracking_started_at).getTime())).toBe(false);
    }
    const migratedIncidents = await connection.db.execute(sql`select id from incidents`);
    expect(migratedIncidents.rows).toEqual([{ id: legacyIncidentId }]);
    const migratedNotificationEvents = await connection.db.execute(
      sql`select id from notification_events order by id`,
    );
    expect(migratedNotificationEvents.rows).toEqual([
      { id: legacyNotificationEventId },
      { id: upgradedNotificationEventId },
    ]);

    const availability = await connection.pool.query<{
      monitor_id: string;
      current_state: string;
      state_since: Date;
      accounted_through: Date;
      tracking_started_at: Date;
      enabled_since: Date | null;
      last_processed_round_id: string | null;
    }>('select * from monitor_availability_state order by monitor_id');
    expect(availability.rows).toHaveLength(3);
    for (const state of availability.rows) {
      expect(state.current_state).toBe(
        state.monitor_id === existingMonitor.id ? 'UNKNOWN' : 'EXCLUDED',
      );
      expect(state.state_since).toEqual(state.tracking_started_at);
      expect(state.accounted_through).toEqual(state.tracking_started_at);
      expect(state.enabled_since).toEqual(
        state.monitor_id === existingMonitor.id ? state.tracking_started_at : null,
      );
      expect(state.last_processed_round_id).toBeNull();
    }
    expect(new Set(availability.rows.map((s) => s.tracking_started_at.getTime())).size).toBe(1);
    expect((await connection.pool.query('select * from monitor_availability_daily')).rows).toEqual(
      [],
    );

    const configurations = await connection.db.execute<{
      organization_id: string;
      monitor_id: string;
      version_number: number;
      url: string;
      method: string;
      timeout_ms: number;
      interval_seconds: number;
      locations: string[];
    }>(sql`
      select
        organization_id,
        monitor_id,
        version_number,
        url,
        method,
        timeout_ms,
        interval_seconds,
        locations
      from monitor_configuration_versions
      where monitor_id = ${existingMonitor.id}
    `);

    expect(configurations.rows).toEqual([
      {
        organization_id: existingMonitor.organizationId,
        monitor_id: existingMonitor.id,
        version_number: 1,
        url: 'https://example.com/health',
        method: 'GET',
        timeout_ms: 10_000,
        interval_seconds: 60,
        locations: [legacyRemoteLocationId],
      },
    ]);

    const migratedAssignment = await connection.pool.query<{
      location: string;
      probe_location_id: string | null;
      execution_policy_version: string;
      required_engine_version: string;
      pending_since: Date;
      created_at: Date;
    }>(
      `select location, probe_location_id, execution_policy_version, required_engine_version,
              pending_since, created_at
         from check_execution_assignments
        where id = $1`,
      [existingRound.assignmentId],
    );
    expect(migratedAssignment.rows).toHaveLength(1);
    expect(migratedAssignment.rows[0]).toMatchObject({
      location: legacyRemoteLocationId,
      probe_location_id: legacyRemoteLocationId,
      execution_policy_version: 'http-v1',
      required_engine_version: 'watchrail-http-v1',
    });
    expect(migratedAssignment.rows[0]!.pending_since).toEqual(
      migratedAssignment.rows[0]!.created_at,
    );

    const migratedRound = await connection.pool.query<{
      contract_version: number;
      aggregation_policy_version: number;
      confirmation_policy_version: number;
      created_at: Date;
      finalization_deadline_at: Date;
    }>(
      `select contract_version, aggregation_policy_version, confirmation_policy_version,
              created_at, finalization_deadline_at
         from check_rounds
        where id = $1`,
      [existingRound.id],
    );
    expect(migratedRound.rows[0]).toMatchObject({
      contract_version: 1,
      aggregation_policy_version: 1,
      confirmation_policy_version: 1,
    });
    expect(
      migratedRound.rows[0]!.finalization_deadline_at.getTime() -
        migratedRound.rows[0]!.created_at.getTime(),
    ).toBe(120_000);
    expect(
      await connection.pool.query(
        `select organization_id, round_id, location, probe_location_id, position
           from check_round_locations
          where round_id = $1`,
        [existingRound.id],
      ),
    ).toMatchObject({
      rows: [
        {
          organization_id: existingMonitor.organizationId,
          round_id: existingRound.id,
          location: legacyRemoteLocationId,
          probe_location_id: legacyRemoteLocationId,
          position: 0,
        },
      ],
    });

    const scheduling = await connection.db.execute<{
      lifecycle_state: string;
      interval_seconds: number;
      next_check_at: string | null;
    }>(sql`
      select lifecycle_state, interval_seconds, next_check_at
      from monitors
      where id in (
        ${existingMonitor.id},
        ${existingPausedMonitorId},
        ${existingArchivedMonitorId}
      )
      order by id
    `);

    expect(scheduling.rows).toHaveLength(3);
    expect(scheduling.rows[0]).toMatchObject({
      lifecycle_state: 'ENABLED',
      interval_seconds: 60,
    });
    expect(Number.isNaN(new Date(scheduling.rows[0]!.next_check_at!).getTime())).toBe(false);
    expect(scheduling.rows.slice(1)).toEqual([
      { lifecycle_state: 'PAUSED', interval_seconds: 60, next_check_at: null },
      { lifecycle_state: 'ARCHIVED', interval_seconds: 60, next_check_at: null },
    ]);

    const outbox = await connection.db.execute<{
      available_at: string;
      claim_token: string | null;
      attempt_count: number;
      last_attempt_at: Date | null;
      last_error_code: string | null;
      blocked_at: Date | null;
      blocked_reason: string | null;
    }>(sql`
      select
        available_at,
        claim_token,
        attempt_count,
        last_attempt_at,
        last_error_code,
        blocked_at,
        blocked_reason
      from check_round_outbox
      where id = ${existingRound.outboxId}
    `);

    expect(outbox.rows).toHaveLength(1);
    expect(Number.isNaN(new Date(outbox.rows[0]!.available_at).getTime())).toBe(false);
    expect(outbox.rows[0]).toMatchObject({
      claim_token: null,
      attempt_count: 0,
      last_attempt_at: null,
      last_error_code: null,
      blocked_at: null,
      blocked_reason: null,
    });

    const indexes = await connection.db.execute<{ indexname: string }>(sql`
      select indexname
      from pg_indexes
      where schemaname = 'public'
        and tablename = 'check_round_outbox'
        and indexname like 'check_round_outbox_%_idx'
      order by indexname
    `);

    expect(indexes.rows).toEqual([{ indexname: 'check_round_outbox_eligible_idx' }]);

    const assignments = await connection.db.execute<{
      status: string;
      claim_token: string | null;
      claim_expires_at: Date | null;
      attempt_count: number;
      completed_at: Date | null;
    }>(sql`
      select
        status,
        claim_token,
        claim_expires_at,
        attempt_count,
        completed_at
      from check_execution_assignments
      where id = ${existingRound.assignmentId}
    `);

    expect(assignments.rows).toEqual([
      {
        status: 'PENDING',
        claim_token: null,
        claim_expires_at: null,
        attempt_count: 0,
        completed_at: null,
      },
    ]);
  });

  async function verifyDeliveryUsageUpgrade(pageId: string, upgrade: () => Promise<void>) {
    const org = existingMonitor.organizationId;
    const { pool } = connection;
    await pool.query(
      `
      insert into notification_deliveries (
        organization_id, event_id, endpoint_id, endpoint_version_id, delivery_sequence,
        created_at, attempt_count, delivered_at
      )
      select organization_id, event_id, endpoint_id, endpoint_version_id, n,
        now() - interval '2 months', n, case n when 1 then now() when 2 then now() - interval '1 month' end
      from notification_deliveries cross join generate_series(1, 3) n where id = $1
    `,
      [legacyNotificationDeliveryId],
    );
    const {
      rows: [subscriber],
    } = await pool.query<{ id: string; generation: string }>(
      `
      insert into status_page_subscribers (organization_id, status_page_id, email_hash, encrypted_details,
        generation, verification_hash, unsubscribe_hash, expires_at)
      values ($1, $2, 'fixture', '{}', gen_random_uuid(), 'verify', 'unsubscribe', now() + interval '1 day')
      returning id, generation
    `,
      [org, pageId],
    );
    const sub = subscriber!;
    const source = [org, pageId, sub.id, sub.generation];
    await pool.query(
      `
      insert into status_page_email_deliveries (organization_id, status_page_id, subscriber_id,
        generation, kind, encrypted_payload, state, completed_at)
      values ($1, $2, $3, $4, 'VERIFY', '{}', 'DELIVERED', now())
    `,
      source,
    );
    await pool.query(
      `
      with e as (
        insert into status_page_email_events (organization_id, status_page_id, source_key, subject, body)
        values ($1,$2,'fixture-1','Incident','Update'), ($1,$2,'fixture-2','Incident','Resolution')
        returning id, source_key
      )
      insert into status_page_email_deliveries (organization_id, status_page_id, subscriber_id,
        generation, event_id, kind, state, attempt_count, completed_at)
      select $1, $2, $3, $4, id, 'EVENT',
        case when source_key='fixture-1' then 'DELIVERED' else 'PENDING' end, 3,
        case when source_key='fixture-1' then now() end
      from e
    `,
      source,
    );
    await upgrade();
    const totals = async () =>
      (
        await pool.query<{ channels: number; status_page_updates: number }>(
          `
      select channels::int, status_page_updates::int from workspace_monthly_notification_usage
      where organization_id = $1 and month_start = date_trunc('month', now() at time zone 'UTC')::date
    `,
          [org],
        )
      ).rows;
    expect(await totals()).toEqual([{ channels: 1, status_page_updates: 1 }]);

    // A rolled-back acknowledgment cannot charge usage. Repeated writes to a completed
    // delivery and multiple transport attempts also count as a single notification.
    const completeChannel = `update notification_deliveries set delivered_at=coalesce(delivered_at, now())
      where organization_id=$1 and event_id=$2 and delivery_sequence=3`;
    const tx = await pool.connect();
    try {
      await tx.query('begin');
      await tx.query(completeChannel, [org, legacyNotificationEventId]);
    } finally {
      await tx.query('rollback');
      tx.release();
    }
    expect(await totals()).toEqual([{ channels: 1, status_page_updates: 1 }]);
    await Promise.all([
      pool.query(completeChannel, [org, legacyNotificationEventId]),
      pool.query(completeChannel, [org, legacyNotificationEventId]),
    ]);
    await pool.query(
      `
      update status_page_email_deliveries set state='DELIVERED', completed_at=coalesce(completed_at,now())
      where subscriber_id=$1 and kind='EVENT'
    `,
      [sub.id],
    );
    await pool.query('delete from status_page_subscribers where id=$1', [sub.id]);
    await pool.query(
      'delete from notification_deliveries where event_id=$1 and delivery_sequence > 0',
      [legacyNotificationEventId],
    );
    expect(await totals()).toEqual([{ channels: 2, status_page_updates: 2 }]);
  }

  async function applyMigration(
    migrations: ReturnType<typeof readMigrationFiles>,
    index: number,
  ): Promise<void> {
    const migration = migrations[index];

    if (!migration) {
      throw new Error(`Migration ${index} was not found.`);
    }

    await connection.db.transaction(async (tx) => {
      for (const statement of migration.sql) {
        if (statement.trim().length > 0) {
          await tx.execute(sql.raw(statement));
        }
      }
    });
  }
});
