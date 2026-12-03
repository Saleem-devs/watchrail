import { sql } from 'drizzle-orm';
import type {
  WorkspaceAuditActorType,
  WorkspaceAuditResourceType,
} from './workspace-audit-types.js';
import {
  check,
  bigint,
  boolean,
  date,
  foreignKey,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import type {
  EmailNotificationV1,
  ExecuteCheckRoundJobV1,
  SlackNotificationV1,
} from '@watchrail/contracts';
import type {
  EncryptedSlackWebhookUrlV1,
  EncryptedWebhookSigningSecretV1,
} from '@watchrail/webhook-security';
import type { EncryptedWorkspaceSecretV1 } from '@watchrail/secret-vault-security';
import type { DomainExpiryEvidenceV1, SerializedApiWorkflowResult } from '@watchrail/check-engine';
import {
  CHECK_ROUND_STATUSES,
  AVAILABILITY_WINDOW_STATES,
  CHECK_ROUND_TRIGGERS,
  EXECUTION_ASSIGNMENT_STATUSES,
  HTTP_METHODS,
  MONITOR_LIFECYCLE_STATES,
  MONITOR_TYPES,
  PROBE_AGENT_STATUSES,
  PROBE_ATTEMPT_STATUSES,
  PROBE_CREDENTIAL_STATUSES,
  PROBE_LOCATION_STATUSES,
  LEGACY_HTTP_ENGINE_VERSION,
  HTTP_EXECUTION_POLICY_VERSION,
  type HttpStatusPolicy,
  type HttpRequestBody,
  type AssertionEvaluationV1,
  type HttpRedirectHop,
  type StoredRequestHeader,
  type ResponseAssertionConfigurationV1,
  EMPTY_ASSERTION_CONFIGURATION,
  EMPTY_ASSERTION_EVALUATION,
  type AggregateRoundDecisionV1,
  type ProbeObservationV1,
  type TlsCertificateEvidenceV1,
  type TlsCertificatePolicy,
  type DnsRecordType,
  type StoredApiWorkflowConfigurationV1,
  type HeartbeatMonitorSettings,
  type HeartbeatResultEvidenceV1,
  type MaintenanceWindowEffects,
  type MaintenanceWindowSchedule,
  STATUS_PAGE_INCIDENT_IMPACTS,
  STATUS_PAGE_INCIDENT_STATES,
  STATUS_PAGE_THEMES,
} from '@watchrail/domain';

export const httpMethodEnum = pgEnum('http_method', HTTP_METHODS);

export const monitorLifecycleEnum = pgEnum('monitor_lifecycle_state', MONITOR_LIFECYCLE_STATES);
export const monitorTypeEnum = pgEnum('monitor_type', MONITOR_TYPES);
export const heartbeatSignalTypeEnum = pgEnum('heartbeat_signal_type', [
  'PING',
  'START',
  'COMPLETE',
  'FAIL',
]);

export const checkRoundTriggerEnum = pgEnum('check_round_trigger', CHECK_ROUND_TRIGGERS);

export const checkRoundStatusEnum = pgEnum('check_round_status', CHECK_ROUND_STATUSES);

export const executionAssignmentStatusEnum = pgEnum(
  'execution_assignment_status',
  EXECUTION_ASSIGNMENT_STATUSES,
);

export const checkResultOutcomeEnum = pgEnum('check_result_outcome', ['PASS', 'FAIL', 'UNKNOWN']);

export const checkResultStageEnum = pgEnum('check_result_stage', [
  'DNS',
  'CONNECT',
  'TLS',
  'HTTP',
  'PROBE',
  'WORKFLOW',
  'HEARTBEAT',
  'DOMAIN',
  'ICMP',
]);

export const checkResultReasonEnum = pgEnum('check_result_reason', [
  'COMPLETED',
  'CONNECTED',
  'UNEXPECTED_STATUS',
  'REQUEST_TIMEOUT',
  'NAME_NOT_FOUND',
  'CONNECTION_REFUSED',
  'HOST_UNREACHABLE',
  'CONNECTION_TIMEOUT',
  'RECORDS_MATCHED',
  'NO_RECORDS',
  'RECORD_MISMATCH',
  'DNS_TIMEOUT',
  'CERTIFICATE_EXPIRED',
  'CERTIFICATE_NOT_YET_VALID',
  'CERTIFICATE_HOSTNAME_MISMATCH',
  'CERTIFICATE_UNTRUSTED',
  'CERTIFICATE_EXPIRING',
  'CERTIFICATE_EVIDENCE_UNAVAILABLE',
  'TLS_HANDSHAKE_FAILED',
  'PROHIBITED_DESTINATION',
  'REDIRECT_LOOP',
  'TOO_MANY_REDIRECTS',
  'MISSING_REDIRECT_LOCATION',
  'INVALID_REDIRECT_LOCATION',
  'INSECURE_REDIRECT',
  'INTERNAL_ERROR',
  'WORKFLOW_COMPLETED',
  'STEP_FAILED',
  'EXTRACTION_FAILED',
  'STEP_INDETERMINATE',
  'EXTRACTION_INDETERMINATE',
  'VARIABLE_UNAVAILABLE',
  'SIGNAL_RECEIVED',
  'HEARTBEAT_FAILED',
  'DOMAIN_HEALTHY',
  'DOMAIN_EXPIRING',
  'DOMAIN_EXPIRED',
  'RDAP_UNAVAILABLE',
  'RDAP_UNSUPPORTED_TLD',
  'DOMAIN_EXPIRATION_UNAVAILABLE',
  'MISSED_HEARTBEAT',
  'RUNTIME_EXCEEDED',
  'PING_REPLIED',
  'PING_TIMEOUT',
  'PING_HOST_UNREACHABLE',
  'ICMP_UNAVAILABLE',
]);

export const incidentStatusEnum = pgEnum('incident_status', ['OPEN', 'RESOLVED']);
export const statusPageThemeEnum = pgEnum('status_page_theme', STATUS_PAGE_THEMES);
export const statusPageIncidentStateEnum = pgEnum(
  'status_page_incident_state',
  STATUS_PAGE_INCIDENT_STATES,
);
export const statusPageIncidentImpactEnum = pgEnum(
  'status_page_incident_impact',
  STATUS_PAGE_INCIDENT_IMPACTS,
);
export const incidentActionEnum = pgEnum('incident_action', [
  'ACKNOWLEDGED',
  'SILENCED',
  'UNSILENCED',
  'MANUALLY_RESOLVED',
]);
export const notificationEventTypeEnum = pgEnum('notification_event_type', [
  'INCIDENT_OPENED',
  'INCIDENT_RESOLVED',
  'TEST',
]);
export const notificationChannelTypeEnum = pgEnum('notification_channel_type', [
  'WEBHOOK',
  'EMAIL',
  'SLACK',
]);
export const workspaceSecretAuditActionEnum = pgEnum('workspace_secret_audit_action', [
  'CREATED',
  'DESCRIPTION_UPDATED',
  'ROTATED',
  'ARCHIVED',
]);
export const maintenanceWindowAuditActionEnum = pgEnum('maintenance_window_audit_action', [
  'CREATED',
  'UPDATED',
  'ARCHIVED',
]);
export const availabilityStateEnum = pgEnum(
  'availability_window_state',
  AVAILABILITY_WINDOW_STATES,
);

export const probeLocationStatusEnum = pgEnum('probe_location_status', PROBE_LOCATION_STATUSES);
export const probeAgentStatusEnum = pgEnum('probe_agent_status', PROBE_AGENT_STATUSES);
export const probeCredentialStatusEnum = pgEnum(
  'probe_credential_status',
  PROBE_CREDENTIAL_STATUSES,
);
export const probeAttemptStatusEnum = pgEnum('probe_attempt_status', PROBE_ATTEMPT_STATUSES);

export const probeLocations = pgTable(
  'probe_locations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    slug: varchar('slug', { length: 64 }).notNull(),
    status: probeLocationStatusEnum('status').notNull().default('ACTIVE'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('probe_locations_identity_unique').on(table.organizationId, table.id),
    unique('probe_locations_slug_unique').on(table.organizationId, table.slug),
    check('probe_locations_name_not_blank', sql`length(btrim(${table.name})) > 0`),
    check(
      'probe_locations_slug_format',
      sql`${table.slug} ~ '^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$' and ${table.slug} <> 'local'`,
    ),
    index('probe_locations_organization_idx').on(table.organizationId, table.createdAt, table.id),
  ],
);

export const probeAgents = pgTable(
  'probe_agents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    locationId: uuid('location_id').notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    status: probeAgentStatusEnum('status').notNull().default('PENDING'),
    lastHeartbeatAt: timestamp('last_heartbeat_at', { withTimezone: true }),
    heartbeatIntervalMs: integer('heartbeat_interval_ms').notNull().default(15_000),
    engineVersion: varchar('engine_version', { length: 64 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (table) => [
    unique('probe_agents_identity_unique').on(table.organizationId, table.id),
    unique('probe_agents_location_identity_unique').on(
      table.organizationId,
      table.id,
      table.locationId,
    ),
    foreignKey({
      name: 'probe_agents_location_fk',
      columns: [table.organizationId, table.locationId],
      foreignColumns: [probeLocations.organizationId, probeLocations.id],
    }),
    check('probe_agents_name_not_blank', sql`length(btrim(${table.name})) > 0`),
    check(
      'probe_agents_heartbeat_interval_range',
      sql`${table.heartbeatIntervalMs} between 5000 and 60000`,
    ),
    check(
      'probe_agents_revocation_consistent',
      sql`(${table.status} = 'REVOKED') = (${table.revokedAt} is not null)`,
    ),
    index('probe_agents_location_idx').on(
      table.organizationId,
      table.locationId,
      table.createdAt,
      table.id,
    ),
  ],
);

export const probeAgentEnrollments = pgTable(
  'probe_agent_enrollments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    locationId: uuid('location_id').notNull(),
    agentName: varchar('agent_name', { length: 120 }).notNull(),
    tokenVerifier: varchar('token_verifier', { length: 43 }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    consumedByAgentId: uuid('consumed_by_agent_id'),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('probe_agent_enrollments_identity_unique').on(table.organizationId, table.id),
    unique('probe_agent_enrollments_verifier_unique').on(table.tokenVerifier),
    foreignKey({
      name: 'probe_agent_enrollments_location_fk',
      columns: [table.organizationId, table.locationId],
      foreignColumns: [probeLocations.organizationId, probeLocations.id],
    }),
    foreignKey({
      name: 'probe_agent_enrollments_agent_fk',
      columns: [table.organizationId, table.consumedByAgentId, table.locationId],
      foreignColumns: [probeAgents.organizationId, probeAgents.id, probeAgents.locationId],
    }),
    check('probe_agent_enrollments_name_not_blank', sql`length(btrim(${table.agentName})) > 0`),
    check(
      'probe_agent_enrollments_verifier_format',
      sql`${table.tokenVerifier} ~ '^[A-Za-z0-9_-]{43}$'`,
    ),
    check(
      'probe_agent_enrollments_consumption_consistent',
      sql`(${table.consumedAt} is null) = (${table.consumedByAgentId} is null)`,
    ),
    check(
      'probe_agent_enrollments_terminal_exclusive',
      sql`not (${table.consumedAt} is not null and ${table.revokedAt} is not null)`,
    ),
    check(
      'probe_agent_enrollments_expiry_after_creation',
      sql`${table.expiresAt} > ${table.createdAt}`,
    ),
    index('probe_agent_enrollments_location_idx').on(
      table.organizationId,
      table.locationId,
      table.createdAt,
    ),
  ],
);

export const probeAgentCredentials = pgTable(
  'probe_agent_credentials',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    agentId: uuid('agent_id').notNull(),
    versionNumber: integer('version_number').notNull(),
    verifier: varchar('verifier', { length: 43 }).notNull(),
    status: probeCredentialStatusEnum('status').notNull().default('ACTIVE'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (table) => [
    unique('probe_agent_credentials_identity_unique').on(table.organizationId, table.id),
    unique('probe_agent_credentials_version_unique').on(
      table.organizationId,
      table.agentId,
      table.versionNumber,
    ),
    unique('probe_agent_credentials_verifier_unique').on(table.verifier),
    foreignKey({
      name: 'probe_agent_credentials_agent_fk',
      columns: [table.organizationId, table.agentId],
      foreignColumns: [probeAgents.organizationId, probeAgents.id],
    }).onDelete('cascade'),
    check('probe_agent_credentials_version_positive', sql`${table.versionNumber} > 0`),
    check(
      'probe_agent_credentials_verifier_format',
      sql`${table.verifier} ~ '^[A-Za-z0-9_-]{43}$'`,
    ),
    check(
      'probe_agent_credentials_revocation_consistent',
      sql`(${table.status} = 'REVOKED') = (${table.revokedAt} is not null)`,
    ),
    uniqueIndex('probe_agent_credentials_one_active_unique')
      .on(table.organizationId, table.agentId)
      .where(sql`${table.status} = 'ACTIVE'`),
  ],
);

export const monitorAvailabilityState = pgTable(
  'monitor_availability_state',
  {
    organizationId: uuid('organization_id').notNull(),
    monitorId: uuid('monitor_id').primaryKey(),
    currentState: availabilityStateEnum('current_state').notNull(),
    stateSince: timestamp('state_since', { withTimezone: true }).notNull(),
    accountedThrough: timestamp('accounted_through', { withTimezone: true }).notNull(),
    trackingStartedAt: timestamp('tracking_started_at', { withTimezone: true }).notNull(),
    enabledSince: timestamp('enabled_since', { withTimezone: true }),
    lastProcessedRoundCreatedAt: timestamp('last_processed_round_created_at', {
      withTimezone: true,
    }),
    lastProcessedRoundId: uuid('last_processed_round_id'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    foreignKey({
      name: 'monitor_availability_state_monitor_fk',
      columns: [table.monitorId, table.organizationId],
      foreignColumns: [monitors.id, monitors.organizationId],
    }).onDelete('cascade'),
    check(
      'monitor_availability_state_time_order',
      sql`${table.trackingStartedAt} <= ${table.stateSince} and ${table.stateSince} <= ${table.accountedThrough}`,
    ),
    check(
      'monitor_availability_state_epoch_consistent',
      sql`(${table.currentState} = 'EXCLUDED') = (${table.enabledSince} is null)`,
    ),
    check(
      'monitor_availability_state_watermark_consistent',
      sql`(${table.lastProcessedRoundCreatedAt} is null) = (${table.lastProcessedRoundId} is null)`,
    ),
    index('monitor_availability_state_flush_idx').on(table.accountedThrough, table.monitorId),
  ],
);

export const monitorAvailabilityDaily = pgTable(
  'monitor_availability_daily',
  {
    organizationId: uuid('organization_id').notNull(),
    monitorId: uuid('monitor_id').notNull(),
    dayUtc: date('day_utc').notNull(),
    availableMs: integer('available_ms').notNull().default(0),
    unavailableMs: integer('unavailable_ms').notNull().default(0),
    unknownMs: integer('unknown_ms').notNull().default(0),
    excludedMs: integer('excluded_ms').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.monitorId, table.dayUtc] }),
    foreignKey({
      name: 'monitor_availability_daily_monitor_fk',
      columns: [table.monitorId, table.organizationId],
      foreignColumns: [monitors.id, monitors.organizationId],
    }).onDelete('cascade'),
    check(
      'monitor_availability_daily_duration_bounds',
      sql`${table.availableMs} >= 0 and ${table.unavailableMs} >= 0 and ${table.unknownMs} >= 0 and ${table.excludedMs} >= 0 and ${table.availableMs}::bigint + ${table.unavailableMs} + ${table.unknownMs} + ${table.excludedMs} <= 86400000`,
    ),
  ],
);

export const projects = pgTable(
  'projects',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    slug: varchar('slug', { length: 63 }).notNull(),
    incidentEscalationSteps: jsonb('incident_escalation_steps')
      .$type<Array<{ delayMinutes: number; channelIds: string[] | null }>>()
      .notNull()
      .default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('projects_identity_unique').on(table.id, table.organizationId),
    unique('projects_organization_slug_unique').on(table.organizationId, table.slug),
    index('projects_organization_created_idx').on(table.organizationId, table.createdAt, table.id),
    check('projects_name_not_blank', sql`length(btrim(${table.name})) > 0`),
    check(
      'projects_slug_format',
      sql`${table.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(${table.slug}) between 2 and 63`,
    ),
    check(
      'projects_incident_escalation_steps_valid',
      sql`jsonb_typeof(${table.incidentEscalationSteps}) = 'array'
        and jsonb_array_length(${table.incidentEscalationSteps}) <= 3
        and not jsonb_path_exists(
          ${table.incidentEscalationSteps},
          '$[*] ? (@.type() != "object" || @.delayMinutes.type() != "number" || @.delayMinutes < 5 || @.delayMinutes > 10080 || @.delayMinutes != @.delayMinutes.floor() || (@.channelIds != null && @.channelIds.type() != "array"))'
        )
        and (
          jsonb_array_length(${table.incidentEscalationSteps}) < 2
          or jsonb_path_match(${table.incidentEscalationSteps}, '$[0].delayMinutes < $[1].delayMinutes')
        )
        and (
          jsonb_array_length(${table.incidentEscalationSteps}) < 3
          or jsonb_path_match(${table.incidentEscalationSteps}, '$[1].delayMinutes < $[2].delayMinutes')
        )`,
    ),
  ],
);

export const monitors = pgTable(
  'monitors',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    projectId: uuid('project_id').notNull(),

    name: varchar('name', { length: 120 }).notNull(),
    type: monitorTypeEnum('type').notNull().default('HTTP'),
    tcpHost: text('tcp_host'),
    tcpPort: integer('tcp_port'),
    icmpHost: text('icmp_host'),
    dnsName: text('dns_name'),
    dnsRecordType: varchar('dns_record_type', { length: 8 }).$type<DnsRecordType>(),
    dnsExpectedValues: jsonb('dns_expected_values').$type<string[]>().notNull().default([]),
    domainName: text('domain_name'),
    domainWarningDays: integer('domain_warning_days'),
    apiWorkflow: jsonb('api_workflow').$type<StoredApiWorkflowConfigurationV1>(),
    heartbeat: jsonb('heartbeat').$type<HeartbeatMonitorSettings>(),
    heartbeatTokenHash: varchar('heartbeat_token_hash', { length: 64 }),
    heartbeatLastSignalAt: timestamp('heartbeat_last_signal_at', { withTimezone: true }),
    heartbeatLastSignalType: varchar('heartbeat_last_signal_type', { length: 16 }),
    heartbeatLastStartedAt: timestamp('heartbeat_last_started_at', { withTimezone: true }),
    heartbeatLastCompletedAt: timestamp('heartbeat_last_completed_at', { withTimezone: true }),
    heartbeatActiveRunId: varchar('heartbeat_active_run_id', { length: 128 }),

    // Current projection.
    //
    // Execution never trusts these values directly. A round references an
    // immutable monitor_configuration_versions row.
    url: text('url').notNull(),
    method: httpMethodEnum('method').notNull().default('GET'),
    lifecycleState: monitorLifecycleEnum('lifecycle_state').notNull().default('ENABLED'),
    timeoutMs: integer('timeout_ms').notNull().default(10_000),
    intervalSeconds: integer('interval_seconds').notNull().default(60),
    nextCheckAt: timestamp('next_check_at', { withTimezone: true }),
    followRedirects: boolean('follow_redirects').notNull().default(true),
    statusPolicy: jsonb('status_policy')
      .$type<HttpStatusPolicy>()
      .notNull()
      .default({ type: 'ANY_2XX' }),
    requestHeaders: jsonb('request_headers').$type<StoredRequestHeader[]>().notNull().default([]),
    requestBody: jsonb('request_body').$type<HttpRequestBody>().notNull().default({ type: 'NONE' }),
    assertions: jsonb('assertions')
      .$type<ResponseAssertionConfigurationV1>()
      .notNull()
      .default(EMPTY_ASSERTION_CONFIGURATION),
    tlsPolicy: jsonb('tls_policy')
      .$type<TlsCertificatePolicy>()
      .notNull()
      .default({ type: 'DISABLED' }),
    locations: jsonb('locations').$type<string[]>().notNull().default(['local']),

    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),

    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('monitors_id_organization_unique').on(table.id, table.organizationId),
    unique('monitors_project_identity_unique').on(table.id, table.organizationId, table.projectId),
    unique('monitors_heartbeat_token_hash_unique').on(table.heartbeatTokenHash),

    foreignKey({
      name: 'monitors_project_fk',
      columns: [table.projectId, table.organizationId],
      foreignColumns: [projects.id, projects.organizationId],
    }),

    index('monitors_project_created_idx').on(
      table.organizationId,
      table.projectId,
      table.createdAt,
    ),

    check('monitors_name_not_blank', sql`length(btrim(${table.name})) > 0`),

    check('monitors_url_length', sql`length(${table.url}) <= 2048`),
    check(
      'monitors_protocol_configuration',
      sql`(
        (${table.type}::text = 'HTTP' and ${table.tcpHost} is null and ${table.tcpPort} is null and ${table.icmpHost} is null and ${table.dnsName} is null and ${table.dnsRecordType} is null and ${table.domainName} is null and ${table.domainWarningDays} is null and ${table.apiWorkflow} is null and ${table.heartbeat} is null and ${table.heartbeatTokenHash} is null)
        or
        (${table.type}::text = 'KEYWORD' and length(btrim(${table.url})) > 0 and ${table.method} = 'GET' and ${table.tcpHost} is null and ${table.tcpPort} is null and ${table.icmpHost} is null and ${table.dnsName} is null and ${table.dnsRecordType} is null and ${table.domainName} is null and ${table.domainWarningDays} is null and ${table.apiWorkflow} is null and ${table.heartbeat} is null and ${table.heartbeatTokenHash} is null)
        or
        (${table.type}::text = 'TCP' and length(btrim(${table.tcpHost})) > 0 and ${table.tcpPort} between 1 and 65535 and ${table.icmpHost} is null and ${table.dnsName} is null and ${table.dnsRecordType} is null and ${table.domainName} is null and ${table.domainWarningDays} is null and ${table.apiWorkflow} is null and ${table.heartbeat} is null and ${table.heartbeatTokenHash} is null)
        or
        (${table.type}::text = 'ICMP' and ${table.tcpHost} is null and ${table.tcpPort} is null and ${table.icmpHost} is not null and length(btrim(${table.icmpHost})) > 0 and ${table.dnsName} is null and ${table.dnsRecordType} is null and ${table.domainName} is null and ${table.domainWarningDays} is null and ${table.apiWorkflow} is null and ${table.heartbeat} is null and ${table.heartbeatTokenHash} is null)
        or
        (${table.type}::text = 'DNS' and ${table.tcpHost} is null and ${table.tcpPort} is null and ${table.icmpHost} is null and length(btrim(${table.dnsName})) > 0 and ${table.dnsRecordType} in ('A', 'AAAA', 'CNAME', 'MX', 'TXT', 'NS') and ${table.domainName} is null and ${table.domainWarningDays} is null and ${table.apiWorkflow} is null and ${table.heartbeat} is null and ${table.heartbeatTokenHash} is null)
        or
        (${table.type}::text = 'API_WORKFLOW' and ${table.tcpHost} is null and ${table.tcpPort} is null and ${table.icmpHost} is null and ${table.dnsName} is null and ${table.dnsRecordType} is null and ${table.domainName} is null and ${table.domainWarningDays} is null and jsonb_typeof(${table.apiWorkflow}) = 'object' and ${table.heartbeat} is null and ${table.heartbeatTokenHash} is null)
        or
        (${table.type}::text = 'HEARTBEAT' and ${table.tcpHost} is null and ${table.tcpPort} is null and ${table.icmpHost} is null and ${table.dnsName} is null and ${table.dnsRecordType} is null and ${table.domainName} is null and ${table.domainWarningDays} is null and ${table.apiWorkflow} is null and jsonb_typeof(${table.heartbeat}) = 'object' and length(${table.heartbeatTokenHash}) = 64)
        or
        (${table.type}::text = 'DOMAIN_EXPIRY' and ${table.tcpHost} is null and ${table.tcpPort} is null and ${table.icmpHost} is null and ${table.dnsName} is null and ${table.dnsRecordType} is null and ${table.domainName} is not null and length(btrim(${table.domainName})) > 0 and ${table.domainWarningDays} is not null and ${table.domainWarningDays} between 1 and 365 and ${table.apiWorkflow} is null and ${table.heartbeat} is null and ${table.heartbeatTokenHash} is null)
      )`,
    ),

    check('monitors_timeout_range', sql`${table.timeoutMs} between 1000 and 30000`),
    check('monitors_interval_range', sql`${table.intervalSeconds} between 60 and 86400`),
    check(
      'monitors_lifecycle_schedule_consistent',
      sql`(
        (${table.lifecycleState} = 'ENABLED' and ${table.nextCheckAt} is not null)
        or
        (${table.lifecycleState} in ('PAUSED', 'ARCHIVED') and ${table.nextCheckAt} is null)
      )`,
    ),
    index('monitors_due_enabled_idx')
      .on(table.nextCheckAt, table.id)
      .where(sql`${table.lifecycleState} = 'ENABLED'`),

    check(
      'monitors_status_policy_shape',
      sql`
        jsonb_typeof(${table.statusPolicy}) = 'object'
        and ${table.statusPolicy}->>'type' in ('ANY_2XX', 'EXACT')
        and (
          ${table.statusPolicy}->>'type' = 'ANY_2XX'
          or (
            jsonb_typeof(${table.statusPolicy}->'statusCodes') = 'array'
            and jsonb_array_length(${table.statusPolicy}->'statusCodes') > 0
            and not jsonb_path_exists(
              ${table.statusPolicy},
              '$.statusCodes[*] ? (@.type() != "number" || @ != @.floor() || @ < 100 || @ > 599)'
            )
          )
        )
      `,
    ),

    check(
      'monitors_locations_non_empty',
      sql`watchrail_location_snapshot_is_valid(${table.locations})`,
    ),
    check('monitors_request_headers_array', sql`jsonb_typeof(${table.requestHeaders}) = 'array'`),
    check('monitors_request_body_object', sql`jsonb_typeof(${table.requestBody}) = 'object'`),
    check('monitors_assertions_object', sql`jsonb_typeof(${table.assertions}) = 'object'`),
    check(
      'monitors_dns_expected_values_array',
      sql`jsonb_typeof(${table.dnsExpectedValues}) = 'array' and jsonb_array_length(${table.dnsExpectedValues}) <= 32`,
    ),
  ],
);

export const statusPages = pgTable(
  'status_pages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    projectId: uuid('project_id').notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    logoUrl: text('logo_url'),
    faviconUrl: text('favicon_url'),
    theme: statusPageThemeEnum('theme').notNull().default('system'),
    slug: varchar('slug', { length: 63 }).notNull(),
    published: boolean('published').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('status_pages_identity_unique').on(table.id, table.organizationId),
    foreignKey({
      name: 'status_pages_project_fk',
      columns: [table.projectId, table.organizationId],
      foreignColumns: [projects.id, projects.organizationId],
    }),
    unique('status_pages_slug_unique').on(table.slug),
    index('status_pages_project_created_idx').on(
      table.organizationId,
      table.projectId,
      table.createdAt,
      table.id,
    ),
    check('status_pages_name_not_blank', sql`length(btrim(${table.name})) > 0`),
    check(
      'status_pages_slug_format',
      sql`${table.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(${table.slug}) between 3 and 63`,
    ),
  ],
);

export const statusPageSubscribers = pgTable(
  'status_page_subscribers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    statusPageId: uuid('status_page_id').notNull(),
    emailHash: text('email_hash').notNull(),
    encryptedDetails: jsonb('encrypted_details').notNull(),
    generation: uuid('generation').notNull(),
    state: text('state').notNull().default('PENDING'),
    verificationHash: text('verification_hash').notNull(),
    unsubscribeHash: text('unsubscribe_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('status_subscriber_page_email').on(t.statusPageId, t.emailHash),
    unique('status_subscriber_identity').on(t.id, t.statusPageId, t.organizationId),
    unique('status_subscriber_verify_token').on(t.verificationHash),
    unique('status_subscriber_unsubscribe_token').on(t.unsubscribeHash),
    foreignKey({
      columns: [t.statusPageId, t.organizationId],
      foreignColumns: [statusPages.id, statusPages.organizationId],
    }).onDelete('cascade'),
    check('status_subscriber_state', sql`${t.state} in ('PENDING', 'ACTIVE', 'UNSUBSCRIBED')`),
  ],
);

export const statusPageEmailEvents = pgTable(
  'status_page_email_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    statusPageId: uuid('status_page_id').notNull(),
    sourceKey: text('source_key').notNull(),
    subject: text('subject').notNull(),
    body: text('body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
    expandedAt: timestamp('expanded_at', { withTimezone: true }),
  },
  (t) => [
    unique('status_email_event_source').on(t.statusPageId, t.sourceKey),
    unique('status_email_event_identity').on(t.id, t.statusPageId, t.organizationId),
    foreignKey({
      columns: [t.statusPageId, t.organizationId],
      foreignColumns: [statusPages.id, statusPages.organizationId],
    }).onDelete('cascade'),
    index('status_email_event_pending').on(t.expandedAt, t.createdAt),
  ],
);

export const statusPageEmailDeliveries = pgTable(
  'status_page_email_deliveries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    statusPageId: uuid('status_page_id').notNull(),
    subscriberId: uuid('subscriber_id').notNull(),
    generation: uuid('generation').notNull(),
    eventId: uuid('event_id'),
    kind: text('kind').notNull(),
    encryptedPayload: jsonb('encrypted_payload'),
    state: text('state').notNull().default('PENDING'),
    availableAt: timestamp('available_at', { withTimezone: true }).notNull().defaultNow(),
    leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
    claimToken: uuid('claim_token'),
    attemptCount: integer('attempt_count').notNull().default(0),
    lastErrorCode: text('last_error_code'),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.subscriberId, t.statusPageId, t.organizationId],
      foreignColumns: [
        statusPageSubscribers.id,
        statusPageSubscribers.statusPageId,
        statusPageSubscribers.organizationId,
      ],
    }).onDelete('cascade'),
    foreignKey({
      columns: [t.eventId, t.statusPageId, t.organizationId],
      foreignColumns: [
        statusPageEmailEvents.id,
        statusPageEmailEvents.statusPageId,
        statusPageEmailEvents.organizationId,
      ],
    }).onDelete('cascade'),
    unique('status_email_delivery_event').on(t.subscriberId, t.generation, t.eventId),
    index('status_email_delivery_due').on(t.state, t.availableAt),
    check(
      'status_email_delivery_kind',
      sql`(${t.kind} = 'VERIFY' and ${t.eventId} is null and ${t.encryptedPayload} is not null) or (${t.kind} = 'EVENT' and ${t.eventId} is not null)`,
    ),
    check(
      'status_email_delivery_state',
      sql`${t.state} in ('PENDING', 'SENDING', 'DELIVERED', 'SUPPRESSED', 'DEAD')`,
    ),
  ],
);

export const statusPageSubscriptionLimits = pgTable('status_page_subscription_limits', {
  key: text('key').primaryKey(),
  count: integer('count').notNull(),
  resetsAt: timestamp('resets_at', { withTimezone: true }).notNull(),
});

export const statusPageComponents = pgTable(
  'status_page_components',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    statusPageId: uuid('status_page_id').notNull(),
    monitorId: uuid('monitor_id').notNull(),
    displayName: varchar('display_name', { length: 100 }).notNull(),
    groupName: varchar('group_name', { length: 100 }),
    position: integer('position').notNull(),
  },
  (table) => [
    foreignKey({
      name: 'status_page_components_page_fk',
      columns: [table.statusPageId, table.organizationId],
      foreignColumns: [statusPages.id, statusPages.organizationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'status_page_components_monitor_fk',
      columns: [table.monitorId, table.organizationId],
      foreignColumns: [monitors.id, monitors.organizationId],
    }),
    unique('status_page_components_page_monitor_unique').on(table.statusPageId, table.monitorId),
    unique('status_page_components_page_position_unique').on(table.statusPageId, table.position),
    index('status_page_components_page_order_idx').on(table.statusPageId, table.position),
    check(
      'status_page_components_display_name_not_blank',
      sql`length(btrim(${table.displayName})) > 0`,
    ),
    check(
      'status_page_components_group_name_not_blank',
      sql`${table.groupName} is null or length(btrim(${table.groupName})) > 0`,
    ),
    check('status_page_components_position_non_negative', sql`${table.position} >= 0`),
  ],
);

export const statusPageIncidents = pgTable(
  'status_page_incidents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    statusPageId: uuid('status_page_id').notNull(),
    title: varchar('title', { length: 160 }).notNull(),
    impact: statusPageIncidentImpactEnum('impact').notNull(),
    state: statusPageIncidentStateEnum('state').notNull().default('INVESTIGATING'),
    createdByActorId: uuid('created_by_actor_id').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('status_page_incidents_identity_unique').on(table.organizationId, table.id),
    foreignKey({
      name: 'status_page_incidents_page_fk',
      columns: [table.statusPageId, table.organizationId],
      foreignColumns: [statusPages.id, statusPages.organizationId],
    }).onDelete('cascade'),
    index('status_page_incidents_page_started_idx').on(
      table.organizationId,
      table.statusPageId,
      table.startedAt,
      table.id,
    ),
    check('status_page_incidents_title_not_blank', sql`length(btrim(${table.title})) > 0`),
    check(
      'status_page_incidents_resolution_consistent',
      sql`(${table.state} = 'RESOLVED') = (${table.resolvedAt} is not null)`,
    ),
  ],
);

export const statusPageIncidentComponents = pgTable(
  'status_page_incident_components',
  {
    organizationId: uuid('organization_id').notNull(),
    incidentId: uuid('incident_id').notNull(),
    componentId: uuid('component_id').notNull(),
    displayName: varchar('display_name', { length: 100 }).notNull(),
    position: integer('position').notNull(),
  },
  (table) => [
    primaryKey({
      name: 'status_page_incident_components_pk',
      columns: [table.organizationId, table.incidentId, table.componentId],
    }),
    foreignKey({
      name: 'status_page_incident_components_incident_fk',
      columns: [table.organizationId, table.incidentId],
      foreignColumns: [statusPageIncidents.organizationId, statusPageIncidents.id],
    }).onDelete('cascade'),
    unique('status_page_incident_components_position_unique').on(
      table.organizationId,
      table.incidentId,
      table.position,
    ),
    check(
      'status_page_incident_components_name_not_blank',
      sql`length(btrim(${table.displayName})) > 0`,
    ),
    check('status_page_incident_components_position_non_negative', sql`${table.position} >= 0`),
  ],
);

export const statusPageIncidentUpdates = pgTable(
  'status_page_incident_updates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    incidentId: uuid('incident_id').notNull(),
    sequence: integer('sequence').notNull(),
    state: statusPageIncidentStateEnum('state').notNull(),
    message: varchar('message', { length: 2000 }).notNull(),
    createdByActorId: uuid('created_by_actor_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('status_page_incident_updates_identity_unique').on(table.organizationId, table.id),
    foreignKey({
      name: 'status_page_incident_updates_incident_fk',
      columns: [table.organizationId, table.incidentId],
      foreignColumns: [statusPageIncidents.organizationId, statusPageIncidents.id],
    }).onDelete('cascade'),
    unique('status_page_incident_updates_sequence_unique').on(
      table.organizationId,
      table.incidentId,
      table.sequence,
    ),
    index('status_page_incident_updates_timeline_idx').on(
      table.organizationId,
      table.incidentId,
      table.sequence,
    ),
    check('status_page_incident_updates_sequence_positive', sql`${table.sequence} > 0`),
    check(
      'status_page_incident_updates_message_not_blank',
      sql`length(btrim(${table.message})) > 0`,
    ),
  ],
);

export const maintenanceWindows = pgTable(
  'maintenance_windows',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    projectId: uuid('project_id').notNull(),
    currentVersionNumber: integer('current_version_number').notNull().default(1),
    createdByActorId: uuid('created_by_actor_id').notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    archivedByActorId: uuid('archived_by_actor_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('maintenance_windows_identity_unique').on(table.organizationId, table.id),
    unique('maintenance_windows_project_identity_unique').on(
      table.organizationId,
      table.projectId,
      table.id,
    ),
    foreignKey({
      name: 'maintenance_windows_project_fk',
      columns: [table.projectId, table.organizationId],
      foreignColumns: [projects.id, projects.organizationId],
    }).onDelete('cascade'),
    index('maintenance_windows_project_created_idx').on(
      table.organizationId,
      table.projectId,
      table.createdAt,
      table.id,
    ),
    check('maintenance_windows_current_version_positive', sql`${table.currentVersionNumber} > 0`),
    check(
      'maintenance_windows_archive_consistent',
      sql`(${table.archivedAt} is null) = (${table.archivedByActorId} is null)`,
    ),
  ],
);

export const maintenanceWindowVersions = pgTable(
  'maintenance_window_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    projectId: uuid('project_id').notNull(),
    maintenanceWindowId: uuid('maintenance_window_id').notNull(),
    versionNumber: integer('version_number').notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    schedule: jsonb('schedule').$type<MaintenanceWindowSchedule>().notNull(),
    targetType: varchar('target_type', { length: 16 }).notNull(),
    effects: jsonb('effects').$type<MaintenanceWindowEffects>().notNull(),
    effectiveAt: timestamp('effective_at', { withTimezone: true }).notNull().defaultNow(),
    createdByActorId: uuid('created_by_actor_id').notNull(),
  },
  (table) => [
    unique('maintenance_window_versions_identity_unique').on(table.organizationId, table.id),
    unique('maintenance_window_versions_project_identity_unique').on(
      table.organizationId,
      table.projectId,
      table.id,
    ),
    unique('maintenance_window_versions_number_unique').on(
      table.organizationId,
      table.maintenanceWindowId,
      table.versionNumber,
    ),
    foreignKey({
      name: 'maintenance_window_versions_window_fk',
      columns: [table.organizationId, table.projectId, table.maintenanceWindowId],
      foreignColumns: [
        maintenanceWindows.organizationId,
        maintenanceWindows.projectId,
        maintenanceWindows.id,
      ],
    }).onDelete('cascade'),
    index('maintenance_window_versions_effective_idx').on(
      table.organizationId,
      table.projectId,
      table.effectiveAt,
      table.id,
    ),
    check('maintenance_window_versions_number_positive', sql`${table.versionNumber} > 0`),
    check('maintenance_window_versions_name_not_blank', sql`length(btrim(${table.name})) > 0`),
    check(
      'maintenance_window_versions_schedule_object',
      sql`jsonb_typeof(${table.schedule}) = 'object'`,
    ),
    check(
      'maintenance_window_versions_target_valid',
      sql`${table.targetType} in ('PROJECT', 'MONITORS')`,
    ),
    check(
      'maintenance_window_versions_effects_object',
      sql`jsonb_typeof(${table.effects}) = 'object'`,
    ),
  ],
);

export const maintenanceWindowVersionMonitors = pgTable(
  'maintenance_window_version_monitors',
  {
    organizationId: uuid('organization_id').notNull(),
    projectId: uuid('project_id').notNull(),
    maintenanceWindowVersionId: uuid('maintenance_window_version_id').notNull(),
    monitorId: uuid('monitor_id').notNull(),
  },
  (table) => [
    primaryKey({
      name: 'maintenance_window_version_monitors_pk',
      columns: [table.organizationId, table.maintenanceWindowVersionId, table.monitorId],
    }),
    foreignKey({
      name: 'maintenance_window_version_monitors_version_fk',
      columns: [table.organizationId, table.projectId, table.maintenanceWindowVersionId],
      foreignColumns: [
        maintenanceWindowVersions.organizationId,
        maintenanceWindowVersions.projectId,
        maintenanceWindowVersions.id,
      ],
    }).onDelete('cascade'),
    foreignKey({
      name: 'maintenance_window_version_monitors_monitor_fk',
      columns: [table.monitorId, table.organizationId, table.projectId],
      foreignColumns: [monitors.id, monitors.organizationId, monitors.projectId],
    }).onDelete('cascade'),
    index('maintenance_window_version_monitors_monitor_idx').on(
      table.organizationId,
      table.projectId,
      table.monitorId,
      table.maintenanceWindowVersionId,
    ),
  ],
);

export const maintenanceWindowAuditEvents = pgTable(
  'maintenance_window_audit_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    projectId: uuid('project_id').notNull(),
    maintenanceWindowId: uuid('maintenance_window_id').notNull(),
    action: maintenanceWindowAuditActionEnum('action').notNull(),
    versionNumber: integer('version_number').notNull(),
    actorId: uuid('actor_id').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'maintenance_window_audit_events_window_fk',
      columns: [table.organizationId, table.projectId, table.maintenanceWindowId],
      foreignColumns: [
        maintenanceWindows.organizationId,
        maintenanceWindows.projectId,
        maintenanceWindows.id,
      ],
    }).onDelete('cascade'),
    index('maintenance_window_audit_events_history_idx').on(
      table.organizationId,
      table.projectId,
      table.maintenanceWindowId,
      table.occurredAt,
      table.id,
    ),
    check('maintenance_window_audit_events_version_positive', sql`${table.versionNumber} > 0`),
  ],
);

export const monitorConfigurationVersions = pgTable(
  'monitor_configuration_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),

    organizationId: uuid('organization_id').notNull(),
    monitorId: uuid('monitor_id').notNull(),

    versionNumber: integer('version_number').notNull(),
    type: monitorTypeEnum('type').notNull().default('HTTP'),
    tcpHost: text('tcp_host'),
    tcpPort: integer('tcp_port'),
    icmpHost: text('icmp_host'),
    dnsName: text('dns_name'),
    dnsRecordType: varchar('dns_record_type', { length: 8 }).$type<DnsRecordType>(),
    dnsExpectedValues: jsonb('dns_expected_values').$type<string[]>().notNull().default([]),
    domainName: text('domain_name'),
    domainWarningDays: integer('domain_warning_days'),
    apiWorkflow: jsonb('api_workflow').$type<StoredApiWorkflowConfigurationV1>(),
    heartbeat: jsonb('heartbeat').$type<HeartbeatMonitorSettings>(),

    url: text('url').notNull(),
    method: httpMethodEnum('method').notNull(),
    timeoutMs: integer('timeout_ms').notNull(),
    intervalSeconds: integer('interval_seconds').notNull().default(60),
    followRedirects: boolean('follow_redirects').notNull().default(true),
    statusPolicy: jsonb('status_policy')
      .$type<HttpStatusPolicy>()
      .notNull()
      .default({ type: 'ANY_2XX' }),
    requestHeaders: jsonb('request_headers').$type<StoredRequestHeader[]>().notNull().default([]),
    requestBody: jsonb('request_body').$type<HttpRequestBody>().notNull().default({ type: 'NONE' }),
    assertions: jsonb('assertions')
      .$type<ResponseAssertionConfigurationV1>()
      .notNull()
      .default(EMPTY_ASSERTION_CONFIGURATION),
    tlsPolicy: jsonb('tls_policy')
      .$type<TlsCertificatePolicy>()
      .notNull()
      .default({ type: 'DISABLED' }),

    locations: jsonb('locations').$type<string[]>().notNull(),

    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'monitor_configuration_versions_monitor_fk',
      columns: [table.monitorId, table.organizationId],
      foreignColumns: [monitors.id, monitors.organizationId],
    }).onDelete('cascade'),

    unique('monitor_configuration_versions_monitor_version_unique').on(
      table.monitorId,
      table.versionNumber,
    ),

    // Allows a round to reference a version while also proving that
    // organization + monitor + version all belong together.
    unique('monitor_configuration_versions_identity_unique').on(
      table.id,
      table.organizationId,
      table.monitorId,
    ),

    index('monitor_configuration_versions_latest_idx').on(
      table.organizationId,
      table.monitorId,
      table.versionNumber,
    ),

    check('monitor_configuration_versions_version_positive', sql`${table.versionNumber} > 0`),

    check('monitor_configuration_versions_url_length', sql`length(${table.url}) <= 2048`),
    check(
      'monitor_configuration_versions_protocol_configuration',
      sql`(
        (${table.type}::text = 'HTTP' and ${table.tcpHost} is null and ${table.tcpPort} is null and ${table.icmpHost} is null and ${table.dnsName} is null and ${table.dnsRecordType} is null and ${table.domainName} is null and ${table.domainWarningDays} is null and ${table.apiWorkflow} is null and ${table.heartbeat} is null)
        or
        (${table.type}::text = 'KEYWORD' and length(btrim(${table.url})) > 0 and ${table.method} = 'GET' and ${table.tcpHost} is null and ${table.tcpPort} is null and ${table.icmpHost} is null and ${table.dnsName} is null and ${table.dnsRecordType} is null and ${table.domainName} is null and ${table.domainWarningDays} is null and ${table.apiWorkflow} is null and ${table.heartbeat} is null)
        or
        (${table.type}::text = 'TCP' and length(btrim(${table.tcpHost})) > 0 and ${table.tcpPort} between 1 and 65535 and ${table.icmpHost} is null and ${table.dnsName} is null and ${table.dnsRecordType} is null and ${table.domainName} is null and ${table.domainWarningDays} is null and ${table.apiWorkflow} is null and ${table.heartbeat} is null)
        or
        (${table.type}::text = 'ICMP' and ${table.tcpHost} is null and ${table.tcpPort} is null and ${table.icmpHost} is not null and length(btrim(${table.icmpHost})) > 0 and ${table.dnsName} is null and ${table.dnsRecordType} is null and ${table.domainName} is null and ${table.domainWarningDays} is null and ${table.apiWorkflow} is null and ${table.heartbeat} is null)
        or
        (${table.type}::text = 'DNS' and ${table.tcpHost} is null and ${table.tcpPort} is null and ${table.icmpHost} is null and length(btrim(${table.dnsName})) > 0 and ${table.dnsRecordType} in ('A', 'AAAA', 'CNAME', 'MX', 'TXT', 'NS') and ${table.domainName} is null and ${table.domainWarningDays} is null and ${table.apiWorkflow} is null and ${table.heartbeat} is null)
        or
        (${table.type}::text = 'API_WORKFLOW' and ${table.tcpHost} is null and ${table.tcpPort} is null and ${table.icmpHost} is null and ${table.dnsName} is null and ${table.dnsRecordType} is null and ${table.domainName} is null and ${table.domainWarningDays} is null and jsonb_typeof(${table.apiWorkflow}) = 'object' and ${table.heartbeat} is null)
        or
        (${table.type}::text = 'HEARTBEAT' and ${table.tcpHost} is null and ${table.tcpPort} is null and ${table.icmpHost} is null and ${table.dnsName} is null and ${table.dnsRecordType} is null and ${table.domainName} is null and ${table.domainWarningDays} is null and ${table.apiWorkflow} is null and jsonb_typeof(${table.heartbeat}) = 'object')
        or
        (${table.type}::text = 'DOMAIN_EXPIRY' and ${table.tcpHost} is null and ${table.tcpPort} is null and ${table.icmpHost} is null and ${table.dnsName} is null and ${table.dnsRecordType} is null and ${table.domainName} is not null and length(btrim(${table.domainName})) > 0 and ${table.domainWarningDays} is not null and ${table.domainWarningDays} between 1 and 365 and ${table.apiWorkflow} is null and ${table.heartbeat} is null)
      )`,
    ),

    check(
      'monitor_configuration_versions_timeout_range',
      sql`${table.timeoutMs} between 1000 and 30000`,
    ),

    check(
      'monitor_configuration_versions_status_policy_shape',
      sql`
        jsonb_typeof(${table.statusPolicy}) = 'object'
        and ${table.statusPolicy}->>'type' in ('ANY_2XX', 'EXACT')
        and (
          ${table.statusPolicy}->>'type' = 'ANY_2XX'
          or (
            jsonb_typeof(${table.statusPolicy}->'statusCodes') = 'array'
            and jsonb_array_length(${table.statusPolicy}->'statusCodes') > 0
            and not jsonb_path_exists(
              ${table.statusPolicy},
              '$.statusCodes[*] ? (@.type() != "number" || @ != @.floor() || @ < 100 || @ > 599)'
            )
          )
        )
      `,
    ),
    check(
      'monitor_configuration_versions_interval_range',
      sql`${table.intervalSeconds} between 60 and 86400`,
    ),

    check(
      'monitor_configuration_versions_locations_non_empty',
      sql`watchrail_location_snapshot_is_valid(${table.locations})`,
    ),
    check(
      'monitor_configuration_versions_request_headers_array',
      sql`jsonb_typeof(${table.requestHeaders}) = 'array'`,
    ),
    check(
      'monitor_configuration_versions_request_body_object',
      sql`jsonb_typeof(${table.requestBody}) = 'object'`,
    ),
    check(
      'monitor_configuration_versions_assertions_object',
      sql`jsonb_typeof(${table.assertions}) = 'object'`,
    ),
    check(
      'monitor_configuration_versions_dns_expected_values_array',
      sql`jsonb_typeof(${table.dnsExpectedValues}) = 'array' and jsonb_array_length(${table.dnsExpectedValues}) <= 32`,
    ),
  ],
);

export const heartbeatSignals = pgTable(
  'heartbeat_signals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    monitorId: uuid('monitor_id').notNull(),
    signalType: heartbeatSignalTypeEnum('signal_type').notNull(),
    runId: varchar('run_id', { length: 128 }),
    message: varchar('message', { length: 500 }),
    metadata: jsonb('metadata')
      .$type<Record<string, string | number | boolean | null>>()
      .notNull()
      .default({}),
    runtimeMs: doublePrecision('runtime_ms'),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'heartbeat_signals_monitor_fk',
      columns: [table.monitorId, table.organizationId],
      foreignColumns: [monitors.id, monitors.organizationId],
    }).onDelete('cascade'),
    index('heartbeat_signals_monitor_received_idx').on(
      table.organizationId,
      table.monitorId,
      table.receivedAt,
    ),
    check('heartbeat_signals_metadata_object', sql`jsonb_typeof(${table.metadata}) = 'object'`),
    check(
      'heartbeat_signals_runtime_non_negative',
      sql`${table.runtimeMs} is null or ${table.runtimeMs} >= 0`,
    ),
  ],
);

export const checkRounds = pgTable(
  'check_rounds',
  {
    id: uuid('id').primaryKey().defaultRandom(),

    organizationId: uuid('organization_id').notNull(),
    monitorId: uuid('monitor_id').notNull(),

    monitorConfigurationVersionId: uuid('monitor_configuration_version_id').notNull(),

    trigger: checkRoundTriggerEnum('trigger').notNull().default('MANUAL'),

    status: checkRoundStatusEnum('status').notNull().default('PENDING'),

    contractVersion: integer('contract_version').notNull().default(1),
    aggregationPolicyVersion: integer('aggregation_policy_version').notNull().default(1),
    confirmationPolicyVersion: integer('confirmation_policy_version').notNull().default(1),
    finalizationDeadlineAt: timestamp('finalization_deadline_at', { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp() + interval '120 seconds'`),

    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'check_rounds_monitor_fk',
      columns: [table.monitorId, table.organizationId],
      foreignColumns: [monitors.id, monitors.organizationId],
    }),

    foreignKey({
      name: 'check_rounds_configuration_version_fk',
      columns: [table.monitorConfigurationVersionId, table.organizationId, table.monitorId],
      foreignColumns: [
        monitorConfigurationVersions.id,
        monitorConfigurationVersions.organizationId,
        monitorConfigurationVersions.monitorId,
      ],
    }),

    unique('check_rounds_organization_id_unique').on(table.organizationId, table.id),

    check('check_rounds_contract_version_supported', sql`${table.contractVersion} = 1`),
    check(
      'check_rounds_aggregation_policy_version_supported',
      sql`${table.aggregationPolicyVersion} = 1`,
    ),
    check(
      'check_rounds_confirmation_policy_version_supported',
      sql`${table.confirmationPolicyVersion} = 1`,
    ),
    check(
      'check_rounds_finalization_deadline_after_creation',
      sql`${table.finalizationDeadlineAt} > ${table.createdAt}`,
    ),

    index('check_rounds_monitor_created_idx').on(
      table.organizationId,
      table.monitorId,
      table.createdAt,
      table.id,
    ),
  ],
);

export const checkRoundLocations = pgTable(
  'check_round_locations',
  {
    organizationId: uuid('organization_id').notNull(),
    roundId: uuid('round_id').notNull(),
    location: varchar('location', { length: 64 }).notNull(),
    probeLocationId: uuid('probe_location_id'),
    position: integer('position').notNull(),
  },
  (table) => [
    primaryKey({
      name: 'check_round_locations_pk',
      columns: [table.organizationId, table.roundId, table.location],
    }),
    unique('check_round_locations_round_position_unique').on(
      table.organizationId,
      table.roundId,
      table.position,
    ),
    foreignKey({
      name: 'check_round_locations_round_fk',
      columns: [table.organizationId, table.roundId],
      foreignColumns: [checkRounds.organizationId, checkRounds.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'check_round_locations_probe_location_fk',
      columns: [table.organizationId, table.probeLocationId],
      foreignColumns: [probeLocations.organizationId, probeLocations.id],
    }),
    check('check_round_locations_position_non_negative', sql`${table.position} >= 0`),
    check(
      'check_round_locations_identity_consistent',
      sql`(
        (${table.location} = 'local' and ${table.probeLocationId} is null)
        or
        (${table.probeLocationId} is not null and ${table.location} = ${table.probeLocationId}::text)
      )`,
    ),
  ],
);

export const checkExecutionAssignments = pgTable(
  'check_execution_assignments',
  {
    id: uuid('id').primaryKey().defaultRandom(),

    organizationId: uuid('organization_id').notNull(),
    roundId: uuid('round_id').notNull(),

    location: varchar('location', { length: 64 }).notNull().default('local'),
    probeLocationId: uuid('probe_location_id'),
    executionPolicyVersion: varchar('execution_policy_version', { length: 64 })
      .notNull()
      .default(HTTP_EXECUTION_POLICY_VERSION),
    requiredEngineVersion: varchar('required_engine_version', { length: 64 })
      .notNull()
      .default(LEGACY_HTTP_ENGINE_VERSION),

    status: executionAssignmentStatusEnum('status').notNull().default('PENDING'),

    claimToken: uuid('claim_token'),
    claimExpiresAt: timestamp('claim_expires_at', { withTimezone: true }),
    pendingSince: timestamp('pending_since', { withTimezone: true }).notNull().defaultNow(),
    attemptCount: integer('attempt_count').notNull().default(0),
    lastStartedAt: timestamp('last_started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),

    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'check_execution_assignments_round_fk',
      columns: [table.organizationId, table.roundId],
      foreignColumns: [checkRounds.organizationId, checkRounds.id],
    }).onDelete('cascade'),

    foreignKey({
      name: 'check_execution_assignments_round_location_fk',
      columns: [table.organizationId, table.roundId, table.location],
      foreignColumns: [
        checkRoundLocations.organizationId,
        checkRoundLocations.roundId,
        checkRoundLocations.location,
      ],
    }).onDelete('cascade'),

    foreignKey({
      name: 'check_execution_assignments_probe_location_fk',
      columns: [table.organizationId, table.probeLocationId],
      foreignColumns: [probeLocations.organizationId, probeLocations.id],
    }),

    unique('check_execution_assignments_round_location_unique').on(table.roundId, table.location),

    unique('check_execution_assignments_identity_unique').on(
      table.organizationId,
      table.roundId,
      table.id,
    ),
    unique('check_execution_assignments_regional_identity_unique').on(
      table.organizationId,
      table.roundId,
      table.id,
      table.location,
    ),
    unique('check_execution_assignments_organization_id_unique').on(table.organizationId, table.id),
    unique('check_execution_assignments_location_identity_unique').on(
      table.organizationId,
      table.id,
      table.probeLocationId,
    ),

    check(
      'check_execution_assignments_location_consistent',
      sql`(
        (${table.location} = 'local' and ${table.probeLocationId} is null)
        or
        (${table.probeLocationId} is not null and ${table.location} = ${table.probeLocationId}::text)
      )`,
    ),
    check(
      'check_execution_assignments_policy_version_format',
      sql`${table.executionPolicyVersion} ~ '^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$'`,
    ),
    check(
      'check_execution_assignments_engine_version_format',
      sql`${table.requiredEngineVersion} ~ '^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$'`,
    ),

    check(
      'check_execution_assignments_attempt_count_non_negative',
      sql`${table.attemptCount} >= 0`,
    ),

    check(
      'check_execution_assignments_claim_consistent',
      sql`
        (${table.status} = 'RUNNING') =
        (${table.claimToken} is not null and ${table.claimExpiresAt} is not null)
      `,
    ),

    check(
      'check_execution_assignments_completion_consistent',
      sql`(${table.status} = 'COMPLETED') = (${table.completedAt} is not null)`,
    ),
  ],
);

export const probeExecutionAttempts = pgTable(
  'probe_execution_attempts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    assignmentId: uuid('assignment_id').notNull(),
    locationId: uuid('location_id').notNull(),
    agentId: uuid('agent_id').notNull(),
    attemptNumber: integer('attempt_number').notNull(),
    claimTokenVerifier: varchar('claim_token_verifier', { length: 43 }).notNull(),
    status: probeAttemptStatusEnum('status').notNull().default('LEASED'),
    leasedAt: timestamp('leased_at', { withTimezone: true }).notNull().defaultNow(),
    leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }).notNull(),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    terminalReason: varchar('terminal_reason', { length: 64 }),
    submittedEngineVersion: varchar('submitted_engine_version', { length: 64 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('probe_execution_attempts_identity_unique').on(table.organizationId, table.id),
    unique('probe_execution_attempts_number_unique').on(
      table.organizationId,
      table.assignmentId,
      table.attemptNumber,
    ),
    unique('probe_execution_attempts_claim_verifier_unique').on(table.claimTokenVerifier),
    foreignKey({
      name: 'probe_execution_attempts_assignment_fk',
      columns: [table.organizationId, table.assignmentId, table.locationId],
      foreignColumns: [
        checkExecutionAssignments.organizationId,
        checkExecutionAssignments.id,
        checkExecutionAssignments.probeLocationId,
      ],
    }).onDelete('cascade'),
    foreignKey({
      name: 'probe_execution_attempts_agent_fk',
      columns: [table.organizationId, table.agentId, table.locationId],
      foreignColumns: [probeAgents.organizationId, probeAgents.id, probeAgents.locationId],
    }),
    check('probe_execution_attempts_number_positive', sql`${table.attemptNumber} > 0`),
    check(
      'probe_execution_attempts_claim_verifier_format',
      sql`${table.claimTokenVerifier} ~ '^[A-Za-z0-9_-]{43}$'`,
    ),
    check('probe_execution_attempts_lease_order', sql`${table.leaseExpiresAt} > ${table.leasedAt}`),
    check(
      'probe_execution_attempts_submission_consistent',
      sql`(${table.status} = 'SUBMITTED') = (${table.submittedAt} is not null and ${table.submittedEngineVersion} is not null)`,
    ),
    check(
      'probe_execution_attempts_terminal_reason_consistent',
      sql`(${table.status} in ('EXPIRED', 'REJECTED')) = (${table.terminalReason} is not null)`,
    ),
    index('probe_execution_attempts_assignment_idx').on(
      table.organizationId,
      table.assignmentId,
      table.attemptNumber,
    ),
    index('probe_execution_attempts_lease_idx').on(table.status, table.leaseExpiresAt, table.id),
    uniqueIndex('probe_execution_attempts_one_leased_unique')
      .on(table.organizationId, table.assignmentId)
      .where(sql`${table.status} = 'LEASED'`),
  ],
);

export const checkExecutionResults = pgTable(
  'check_execution_results',
  {
    id: uuid('id').primaryKey().defaultRandom(),

    organizationId: uuid('organization_id').notNull(),
    roundId: uuid('round_id').notNull(),
    assignmentId: uuid('assignment_id').notNull(),

    outcome: checkResultOutcomeEnum('outcome').notNull(),
    stage: checkResultStageEnum('stage').notNull(),
    reason: checkResultReasonEnum('reason').notNull(),

    statusCode: integer('status_code'),
    responseTimeMs: doublePrecision('response_time_ms'),
    attemptDurationMs: doublePrecision('attempt_duration_ms').notNull(),
    redirects: jsonb('redirects').$type<HttpRedirectHop[]>().notNull().default([]),
    assertionEvaluation: jsonb('assertion_evaluation')
      .$type<AssertionEvaluationV1>()
      .notNull()
      .default(EMPTY_ASSERTION_EVALUATION),
    tlsCertificates: jsonb('tls_certificates')
      .$type<TlsCertificateEvidenceV1[]>()
      .notNull()
      .default([]),
    dnsAnswers: jsonb('dns_answers').$type<string[]>().notNull().default([]),
    workflowResult: jsonb('workflow_result').$type<SerializedApiWorkflowResult>(),
    heartbeatResult: jsonb('heartbeat_result').$type<HeartbeatResultEvidenceV1>(),
    domainExpiryResult: jsonb('domain_expiry_result').$type<DomainExpiryEvidenceV1>(),
    checkedAt: timestamp('checked_at', { withTimezone: true }).notNull(),

    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'check_execution_results_assignment_fk',
      columns: [table.organizationId, table.roundId, table.assignmentId],
      foreignColumns: [
        checkExecutionAssignments.organizationId,
        checkExecutionAssignments.roundId,
        checkExecutionAssignments.id,
      ],
    }).onDelete('cascade'),

    unique('check_execution_results_assignment_unique').on(table.assignmentId),

    index('check_execution_results_round_idx').on(
      table.organizationId,
      table.roundId,
      table.checkedAt,
    ),

    check(
      'check_execution_results_status_code_range',
      sql`${table.statusCode} is null or ${table.statusCode} between 100 and 599`,
    ),

    check(
      'check_execution_results_response_evidence_consistent',
      sql`(
        ((${table.statusCode} is null) = (${table.responseTimeMs} is null))
        or
        (${table.statusCode} is null and ${table.responseTimeMs} is not null and (
          (${table.stage} = 'CONNECT' and ${table.reason} = 'CONNECTED')
          or
          (${table.stage}::text = 'ICMP' and ${table.reason}::text = 'PING_REPLIED')
          or
          (${table.stage} = 'DNS' and ${table.reason}::text in ('RECORDS_MATCHED', 'NO_RECORDS', 'RECORD_MISMATCH'))
          or
          (${table.stage}::text = 'DOMAIN' and ${table.reason}::text in ('DOMAIN_HEALTHY', 'DOMAIN_EXPIRING', 'DOMAIN_EXPIRED', 'DOMAIN_EXPIRATION_UNAVAILABLE'))
        ))
      )`,
    ),

    check(
      'check_execution_results_response_time_non_negative',
      sql`${table.responseTimeMs} is null or ${table.responseTimeMs} >= 0`,
    ),

    check(
      'check_execution_results_attempt_duration_non_negative',
      sql`${table.attemptDurationMs} >= 0`,
    ),
    check(
      'check_execution_results_redirects_array',
      sql`jsonb_typeof(${table.redirects}) = 'array'`,
    ),
    check(
      'check_execution_results_assertion_evaluation_object',
      sql`jsonb_typeof(${table.assertionEvaluation}) = 'object'`,
    ),
    check(
      'check_execution_results_tls_certificates_array',
      sql`jsonb_typeof(${table.tlsCertificates}) = 'array'`,
    ),
    check(
      'check_execution_results_dns_answers_array',
      sql`jsonb_typeof(${table.dnsAnswers}) = 'array' and jsonb_array_length(${table.dnsAnswers}) <= 32`,
    ),
    check(
      'check_execution_results_workflow_result_object',
      sql`${table.workflowResult} is null or jsonb_typeof(${table.workflowResult}) = 'object'`,
    ),
    check(
      'check_execution_results_workflow_result_consistent',
      sql`(${table.stage}::text = 'WORKFLOW') = (${table.workflowResult} is not null)`,
    ),
    check(
      'check_execution_results_heartbeat_result_object',
      sql`${table.heartbeatResult} is null or jsonb_typeof(${table.heartbeatResult}) = 'object'`,
    ),
    check(
      'check_execution_results_heartbeat_result_consistent',
      sql`(${table.stage}::text = 'HEARTBEAT') = (${table.heartbeatResult} is not null)`,
    ),
    check(
      'check_execution_results_domain_expiry_result_consistent',
      sql`(${table.stage}::text = 'DOMAIN') = (${table.domainExpiryResult} is not null)`,
    ),
  ],
);

export interface DnsRecordLocationEvidence {
  location: string;
  answers: string[];
}

export const dnsRecordHistoryState = pgTable(
  'dns_record_history_state',
  {
    organizationId: uuid('organization_id').notNull(),
    monitorId: uuid('monitor_id').primaryKey(),
    configurationVersionId: uuid('configuration_version_id').notNull(),
    dnsName: varchar('dns_name', { length: 253 }).notNull(),
    recordType: varchar('record_type', { length: 8 }).$type<DnsRecordType>().notNull(),
    baselineAnswers: jsonb('baseline_answers').$type<string[]>().notNull(),
    baselineLocationEvidence: jsonb('baseline_location_evidence')
      .$type<DnsRecordLocationEvidence[]>()
      .notNull(),
    baselineObservedAt: timestamp('baseline_observed_at', { withTimezone: true }).notNull(),
    baselineRoundId: uuid('baseline_round_id').notNull(),
    candidateAnswers: jsonb('candidate_answers').$type<string[]>(),
    candidateLocationEvidence: jsonb('candidate_location_evidence').$type<
      DnsRecordLocationEvidence[]
    >(),
    candidateFirstObservedAt: timestamp('candidate_first_observed_at', { withTimezone: true }),
    candidateRoundId: uuid('candidate_round_id'),
    lastProcessedRoundCreatedAt: timestamp('last_processed_round_created_at', {
      withTimezone: true,
    }).notNull(),
    lastProcessedRoundId: uuid('last_processed_round_id').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'dns_record_history_state_monitor_fk',
      columns: [table.monitorId, table.organizationId],
      foreignColumns: [monitors.id, monitors.organizationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'dns_record_history_state_configuration_fk',
      columns: [table.configurationVersionId, table.organizationId, table.monitorId],
      foreignColumns: [
        monitorConfigurationVersions.id,
        monitorConfigurationVersions.organizationId,
        monitorConfigurationVersions.monitorId,
      ],
    }),
    check(
      'dns_record_history_state_baseline_answers_array',
      sql`jsonb_typeof(${table.baselineAnswers}) = 'array'`,
    ),
    check(
      'dns_record_history_state_baseline_evidence_array',
      sql`jsonb_typeof(${table.baselineLocationEvidence}) = 'array'`,
    ),
    check(
      'dns_record_history_state_candidate_consistent',
      sql`(${table.candidateAnswers} is null) = (${table.candidateLocationEvidence} is null)
        and (${table.candidateAnswers} is null) = (${table.candidateFirstObservedAt} is null)
        and (${table.candidateAnswers} is null) = (${table.candidateRoundId} is null)`,
    ),
    check(
      'dns_record_history_state_candidate_answers_array',
      sql`${table.candidateAnswers} is null or jsonb_typeof(${table.candidateAnswers}) = 'array'`,
    ),
    check(
      'dns_record_history_state_candidate_evidence_array',
      sql`${table.candidateLocationEvidence} is null or jsonb_typeof(${table.candidateLocationEvidence}) = 'array'`,
    ),
  ],
);

export const dnsRecordChanges = pgTable(
  'dns_record_changes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    monitorId: uuid('monitor_id').notNull(),
    configurationVersionId: uuid('configuration_version_id').notNull(),
    dnsName: varchar('dns_name', { length: 253 }).notNull(),
    recordType: varchar('record_type', { length: 8 }).$type<DnsRecordType>().notNull(),
    beforeAnswers: jsonb('before_answers').$type<string[]>().notNull(),
    afterAnswers: jsonb('after_answers').$type<string[]>().notNull(),
    beforeLocationEvidence: jsonb('before_location_evidence')
      .$type<DnsRecordLocationEvidence[]>()
      .notNull(),
    afterLocationEvidence: jsonb('after_location_evidence')
      .$type<DnsRecordLocationEvidence[]>()
      .notNull(),
    detectedAt: timestamp('detected_at', { withTimezone: true }).notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }).notNull(),
    firstObservedRoundId: uuid('first_observed_round_id').notNull(),
    confirmedRoundId: uuid('confirmed_round_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'dns_record_changes_monitor_fk',
      columns: [table.monitorId, table.organizationId],
      foreignColumns: [monitors.id, monitors.organizationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'dns_record_changes_configuration_fk',
      columns: [table.configurationVersionId, table.organizationId, table.monitorId],
      foreignColumns: [
        monitorConfigurationVersions.id,
        monitorConfigurationVersions.organizationId,
        monitorConfigurationVersions.monitorId,
      ],
    }),
    foreignKey({
      name: 'dns_record_changes_first_round_fk',
      columns: [table.organizationId, table.firstObservedRoundId],
      foreignColumns: [checkRounds.organizationId, checkRounds.id],
    }),
    foreignKey({
      name: 'dns_record_changes_confirmed_round_fk',
      columns: [table.organizationId, table.confirmedRoundId],
      foreignColumns: [checkRounds.organizationId, checkRounds.id],
    }),
    unique('dns_record_changes_confirmed_round_unique').on(
      table.organizationId,
      table.monitorId,
      table.confirmedRoundId,
    ),
    index('dns_record_changes_monitor_confirmed_idx').on(
      table.organizationId,
      table.monitorId,
      table.confirmedAt,
      table.id,
    ),
    check(
      'dns_record_changes_answers_arrays',
      sql`jsonb_typeof(${table.beforeAnswers}) = 'array'
        and jsonb_typeof(${table.afterAnswers}) = 'array'`,
    ),
    check(
      'dns_record_changes_evidence_arrays',
      sql`jsonb_typeof(${table.beforeLocationEvidence}) = 'array'
        and jsonb_typeof(${table.afterLocationEvidence}) = 'array'`,
    ),
    check('dns_record_changes_time_order', sql`${table.detectedAt} <= ${table.confirmedAt}`),
  ],
);

export const checkRegionalExecutions = pgTable(
  'check_regional_executions',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    roundId: uuid('round_id').notNull(),
    assignmentId: uuid('assignment_id').notNull(),
    location: varchar('location', { length: 64 }).notNull(),
    agentId: varchar('agent_id', { length: 128 }).notNull(),
    role: varchar('role', { length: 16 }).notNull(),
    observation: jsonb('observation').$type<ProbeObservationV1>().notNull(),
    diagnosticSummary: jsonb('diagnostic_summary').$type<RegionalDiagnosticSummary>(),
    resultDigest: varchar('result_digest', { length: 64 }),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'check_regional_executions_assignment_fk',
      columns: [table.organizationId, table.roundId, table.assignmentId, table.location],
      foreignColumns: [
        checkExecutionAssignments.organizationId,
        checkExecutionAssignments.roundId,
        checkExecutionAssignments.id,
        checkExecutionAssignments.location,
      ],
    }).onDelete('cascade'),
    foreignKey({
      name: 'check_regional_executions_round_location_fk',
      columns: [table.organizationId, table.roundId, table.location],
      foreignColumns: [
        checkRoundLocations.organizationId,
        checkRoundLocations.roundId,
        checkRoundLocations.location,
      ],
    }).onDelete('cascade'),
    unique('check_regional_executions_identity_unique').on(
      table.organizationId,
      table.roundId,
      table.location,
      table.id,
    ),
    unique('check_regional_executions_role_unique').on(
      table.organizationId,
      table.roundId,
      table.location,
      table.role,
    ),
    check(
      'check_regional_executions_role_valid',
      sql`${table.role} in ('PRIMARY', 'CONFIRMATION')`,
    ),
    check(
      'check_regional_executions_observation_object',
      sql`jsonb_typeof(${table.observation}) = 'object'`,
    ),
    check(
      'check_regional_executions_diagnostic_summary_object',
      sql`${table.diagnosticSummary} is null or jsonb_typeof(${table.diagnosticSummary}) = 'object'`,
    ),
    check(
      'check_regional_executions_result_digest_format',
      sql`${table.resultDigest} is null or ${table.resultDigest} ~ '^[0-9a-f]{64}$'`,
    ),
  ],
);

export interface RegionalDiagnosticSummary {
  stage: 'DNS' | 'CONNECT' | 'TLS' | 'HTTP' | 'ICMP' | 'PROBE' | 'WORKFLOW' | 'DOMAIN';
  reason: string;
  statusCode: number | null;
  responseTimeMs: number | null;
  attemptDurationMs: number;
  checkedAt: string;
  assertionEvaluation?: AssertionEvaluationV1;
  tlsCertificates?: TlsCertificateEvidenceV1[];
  dnsAnswers?: string[];
  workflowResult?: SerializedApiWorkflowResult;
}

export const checkRegionalEvaluations = pgTable(
  'check_regional_evaluations',
  {
    organizationId: uuid('organization_id').notNull(),
    roundId: uuid('round_id').notNull(),
    location: varchar('location', { length: 64 }).notNull(),
    phase: varchar('phase', { length: 32 }).notNull().default('AWAITING_PRIMARY'),
    outcome: varchar('outcome', { length: 32 }),
    terminalReason: varchar('terminal_reason', { length: 32 }),
    primaryExecutionId: uuid('primary_execution_id'),
    confirmationExecutionId: uuid('confirmation_execution_id'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({
      name: 'check_regional_evaluations_pk',
      columns: [table.organizationId, table.roundId, table.location],
    }),
    foreignKey({
      name: 'check_regional_evaluations_round_location_fk',
      columns: [table.organizationId, table.roundId, table.location],
      foreignColumns: [
        checkRoundLocations.organizationId,
        checkRoundLocations.roundId,
        checkRoundLocations.location,
      ],
    }).onDelete('cascade'),
    foreignKey({
      name: 'check_regional_evaluations_primary_execution_fk',
      columns: [table.organizationId, table.roundId, table.location, table.primaryExecutionId],
      foreignColumns: [
        checkRegionalExecutions.organizationId,
        checkRegionalExecutions.roundId,
        checkRegionalExecutions.location,
        checkRegionalExecutions.id,
      ],
    }),
    foreignKey({
      name: 'check_regional_evaluations_confirmation_execution_fk',
      columns: [table.organizationId, table.roundId, table.location, table.confirmationExecutionId],
      foreignColumns: [
        checkRegionalExecutions.organizationId,
        checkRegionalExecutions.roundId,
        checkRegionalExecutions.location,
        checkRegionalExecutions.id,
      ],
    }),
    check(
      'check_regional_evaluations_phase_valid',
      sql`${table.phase} in ('AWAITING_PRIMARY', 'AWAITING_CONFIRMATION', 'TERMINAL')`,
    ),
    check(
      'check_regional_evaluations_outcome_valid',
      sql`${table.outcome} is null or ${table.outcome} in ('PASS', 'CONFIRMED_FAIL', 'UNKNOWN')`,
    ),
    check(
      'check_regional_evaluations_terminal_consistent',
      sql`(${table.phase} = 'TERMINAL') = (${table.outcome} is not null and ${table.terminalReason} is not null)`,
    ),
  ],
);

export const checkRoundAggregates = pgTable(
  'check_round_aggregates',
  {
    organizationId: uuid('organization_id').notNull(),
    roundId: uuid('round_id').notNull(),
    outcome: varchar('outcome', { length: 16 }).notNull(),
    aggregate: jsonb('aggregate').$type<AggregateRoundDecisionV1>().notNull(),
    finalizedAt: timestamp('finalized_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({
      name: 'check_round_aggregates_pk',
      columns: [table.organizationId, table.roundId],
    }),
    foreignKey({
      name: 'check_round_aggregates_round_fk',
      columns: [table.organizationId, table.roundId],
      foreignColumns: [checkRounds.organizationId, checkRounds.id],
    }).onDelete('cascade'),
    check(
      'check_round_aggregates_outcome_valid',
      sql`${table.outcome} in ('UP', 'DEGRADED', 'DOWN', 'UNKNOWN')`,
    ),
    check(
      'check_round_aggregates_payload_object',
      sql`jsonb_typeof(${table.aggregate}) = 'object'`,
    ),
  ],
);

export const monitorIncidentState = pgTable(
  'monitor_incident_state',
  {
    organizationId: uuid('organization_id').notNull(),
    monitorId: uuid('monitor_id').primaryKey(),
    consecutiveFailures: integer('consecutive_failures').notNull().default(0),
    failureStreakStartedAt: timestamp('failure_streak_started_at', { withTimezone: true }),
    failureStreakStartedRoundId: uuid('failure_streak_started_round_id'),
    multiLocationSeverity: varchar('multi_location_severity', { length: 16 }),
    multiLocationHealthyRecoveryStreak: integer('multi_location_healthy_recovery_streak')
      .notNull()
      .default(0),
    lastProcessedRoundCreatedAt: timestamp('last_processed_round_created_at', {
      withTimezone: true,
    }),
    lastProcessedRoundId: uuid('last_processed_round_id'),
    trackingStartedAt: timestamp('tracking_started_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'monitor_incident_state_monitor_fk',
      columns: [table.monitorId, table.organizationId],
      foreignColumns: [monitors.id, monitors.organizationId],
    }).onDelete('cascade'),
    unique('monitor_incident_state_identity_unique').on(table.organizationId, table.monitorId),
    check('monitor_incident_state_failures_non_negative', sql`${table.consecutiveFailures} >= 0`),
    check(
      'monitor_incident_state_streak_consistent',
      sql`(${table.consecutiveFailures} = 0) = (${table.failureStreakStartedAt} is null and ${table.failureStreakStartedRoundId} is null)`,
    ),
    check(
      'monitor_incident_state_last_processed_consistent',
      sql`(${table.lastProcessedRoundCreatedAt} is null) = (${table.lastProcessedRoundId} is null)`,
    ),
    check(
      'monitor_incident_state_multi_location_severity_valid',
      sql`${table.multiLocationSeverity} is null or ${table.multiLocationSeverity} in ('DEGRADED', 'DOWN')`,
    ),
    check(
      'monitor_incident_state_multi_location_recovery_valid',
      sql`${table.multiLocationHealthyRecoveryStreak} between 0 and 1 and (${table.multiLocationSeverity} is not null or ${table.multiLocationHealthyRecoveryStreak} = 0)`,
    ),
  ],
);

export const incidents = pgTable(
  'incidents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    monitorId: uuid('monitor_id').notNull(),
    status: incidentStatusEnum('status').notNull().default('OPEN'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    startedByRoundId: uuid('started_by_round_id').notNull(),
    openedByRoundId: uuid('opened_by_round_id').notNull(),
    resolvedByRoundId: uuid('resolved_by_round_id'),
    resolvedByActorId: uuid('resolved_by_actor_id'),
    resolutionNote: varchar('resolution_note', { length: 500 }),
    acknowledgedAt: timestamp('acknowledged_at', { withTimezone: true }),
    acknowledgedByActorId: uuid('acknowledged_by_actor_id'),
    silencedAt: timestamp('silenced_at', { withTimezone: true }),
    silencedUntil: timestamp('silenced_until', { withTimezone: true }),
    silencedByActorId: uuid('silenced_by_actor_id'),
    groupKey: varchar('group_key', { length: 64 }).notNull(),
    severity: varchar('severity', { length: 16 }).$type<'DEGRADED' | 'DOWN'>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'incidents_monitor_fk',
      columns: [table.monitorId, table.organizationId],
      foreignColumns: [monitors.id, monitors.organizationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'incidents_started_round_fk',
      columns: [table.organizationId, table.startedByRoundId],
      foreignColumns: [checkRounds.organizationId, checkRounds.id],
    }),
    foreignKey({
      name: 'incidents_opened_round_fk',
      columns: [table.organizationId, table.openedByRoundId],
      foreignColumns: [checkRounds.organizationId, checkRounds.id],
    }),
    foreignKey({
      name: 'incidents_resolved_round_fk',
      columns: [table.organizationId, table.resolvedByRoundId],
      foreignColumns: [checkRounds.organizationId, checkRounds.id],
    }),
    unique('incidents_identity_unique').on(table.organizationId, table.id),
    uniqueIndex('incidents_monitor_open_unique')
      .on(table.organizationId, table.monitorId)
      .where(sql`${table.status} = 'OPEN'`),
    index('incidents_monitor_opened_idx').on(
      table.organizationId,
      table.monitorId,
      table.openedAt,
      table.id,
    ),
    index('incidents_group_opened_idx').on(
      table.organizationId,
      table.groupKey,
      table.openedAt,
      table.id,
    ),
    check(
      'incidents_resolution_consistent',
      sql`(${table.status} = 'RESOLVED') = (${table.resolvedAt} is not null and num_nonnulls(${table.resolvedByRoundId}, ${table.resolvedByActorId}) = 1)`,
    ),
    check(
      'incidents_acknowledgement_consistent',
      sql`(${table.acknowledgedAt} is null) = (${table.acknowledgedByActorId} is null)`,
    ),
    check(
      'incidents_silence_consistent',
      sql`num_nonnulls(${table.silencedAt}, ${table.silencedUntil}, ${table.silencedByActorId}) in (0, 3) and (${table.silencedAt} is null or ${table.silencedUntil} > ${table.silencedAt})`,
    ),
    check('incidents_severity_valid', sql`${table.severity} in ('DEGRADED', 'DOWN')`),
  ],
);

export const incidentActionEvents = pgTable(
  'incident_action_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    incidentId: uuid('incident_id').notNull(),
    actorId: uuid('actor_id').notNull(),
    action: incidentActionEnum('action').notNull(),
    silenceUntil: timestamp('silence_until', { withTimezone: true }),
    note: varchar('note', { length: 500 }),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'incident_action_events_incident_fk',
      columns: [table.organizationId, table.incidentId],
      foreignColumns: [incidents.organizationId, incidents.id],
    }).onDelete('restrict'),
    index('incident_action_events_history_idx').on(
      table.organizationId,
      table.incidentId,
      table.occurredAt,
      table.id,
    ),
    check(
      'incident_action_events_payload_consistent',
      sql`(
        (${table.action} = 'SILENCED' and ${table.silenceUntil} is not null and ${table.note} is null)
        or (${table.action} = 'MANUALLY_RESOLVED' and ${table.silenceUntil} is null)
        or (${table.action} in ('ACKNOWLEDGED', 'UNSILENCED') and ${table.silenceUntil} is null and ${table.note} is null)
      )`,
    ),
  ],
);

export const workspaceSecrets = pgTable(
  'workspace_secrets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    key: varchar('key', { length: 64 }).notNull(),
    description: varchar('description', { length: 240 }),
    currentVersionNumber: integer('current_version_number').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    archivedByActorId: uuid('archived_by_actor_id'),
  },
  (table) => [
    unique('workspace_secrets_identity_unique').on(table.organizationId, table.id),
    unique('workspace_secrets_key_unique').on(table.organizationId, table.key),
    check('workspace_secrets_key_format', sql`${table.key} ~ '^[A-Z][A-Z0-9_]{0,63}$'`),
    check('workspace_secrets_version_positive', sql`${table.currentVersionNumber} > 0`),
    check(
      'workspace_secrets_archive_consistent',
      sql`(${table.archivedAt} is null) = (${table.archivedByActorId} is null)`,
    ),
    index('workspace_secrets_organization_idx').on(
      table.organizationId,
      table.archivedAt,
      table.createdAt,
      table.id,
    ),
  ],
);

export const workspaceSecretVersions = pgTable(
  'workspace_secret_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    secretId: uuid('secret_id').notNull(),
    versionNumber: integer('version_number').notNull(),
    encryptedValue: jsonb('encrypted_value').$type<EncryptedWorkspaceSecretV1>().notNull(),
    createdByActorId: uuid('created_by_actor_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'workspace_secret_versions_secret_fk',
      columns: [table.organizationId, table.secretId],
      foreignColumns: [workspaceSecrets.organizationId, workspaceSecrets.id],
    }).onDelete('restrict'),
    unique('workspace_secret_versions_identity_unique').on(
      table.organizationId,
      table.secretId,
      table.id,
    ),
    unique('workspace_secret_versions_number_unique').on(
      table.organizationId,
      table.secretId,
      table.versionNumber,
    ),
    check('workspace_secret_versions_version_positive', sql`${table.versionNumber} > 0`),
    check(
      'workspace_secret_versions_encrypted_value_object',
      sql`jsonb_typeof(${table.encryptedValue}) = 'object'`,
    ),
  ],
);

export const workspaceSecretBindings = pgTable(
  'workspace_secret_bindings',
  {
    organizationId: uuid('organization_id').notNull(),
    secretId: uuid('secret_id').notNull(),
    resourceType: varchar('resource_type', { length: 32 }).notNull(),
    resourceId: uuid('resource_id').notNull(),
    resourcePath: varchar('resource_path', { length: 240 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'workspace_secret_bindings_secret_fk',
      columns: [table.organizationId, table.secretId],
      foreignColumns: [workspaceSecrets.organizationId, workspaceSecrets.id],
    }).onDelete('restrict'),
    primaryKey({
      name: 'workspace_secret_bindings_pk',
      columns: [
        table.organizationId,
        table.secretId,
        table.resourceType,
        table.resourceId,
        table.resourcePath,
      ],
    }),
    check(
      'workspace_secret_bindings_resource_type_not_blank',
      sql`length(btrim(${table.resourceType})) > 0`,
    ),
    check(
      'workspace_secret_bindings_resource_path_not_blank',
      sql`length(btrim(${table.resourcePath})) > 0`,
    ),
    index('workspace_secret_bindings_resource_idx').on(
      table.organizationId,
      table.resourceType,
      table.resourceId,
    ),
  ],
);

export const workspaceSecretAuditEvents = pgTable(
  'workspace_secret_audit_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    secretId: uuid('secret_id').notNull(),
    actorId: uuid('actor_id').notNull(),
    action: workspaceSecretAuditActionEnum('action').notNull(),
    versionNumber: integer('version_number'),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'workspace_secret_audit_events_secret_fk',
      columns: [table.organizationId, table.secretId],
      foreignColumns: [workspaceSecrets.organizationId, workspaceSecrets.id],
    }).onDelete('restrict'),
    index('workspace_secret_audit_events_history_idx').on(
      table.organizationId,
      table.secretId,
      table.occurredAt.desc(),
      table.id.desc(),
    ),
    check(
      'workspace_secret_audit_events_version_positive',
      sql`${table.versionNumber} is null or ${table.versionNumber} > 0`,
    ),
  ],
);

export const webhookEndpoints = pgTable(
  'webhook_endpoints',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    projectId: uuid('project_id'),
    channelType: notificationChannelTypeEnum('channel_type').notNull().default('WEBHOOK'),
    name: varchar('name', { length: 120 }).notNull(),
    enabled: boolean('enabled').notNull().default(true),
    routeAllMonitors: boolean('route_all_monitors').notNull().default(false),
    notifyOnIncident: boolean('notify_on_incident').notNull().default(true),
    notifyOnRecovery: boolean('notify_on_recovery').notNull().default(true),
    currentVersionNumber: integer('current_version_number').notNull().default(1),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('webhook_endpoints_identity_unique').on(table.organizationId, table.id),
    unique('webhook_endpoints_typed_identity_unique').on(
      table.organizationId,
      table.id,
      table.channelType,
    ),
    foreignKey({
      name: 'webhook_endpoints_project_fk',
      columns: [table.projectId, table.organizationId],
      foreignColumns: [projects.id, projects.organizationId],
    }).onDelete('cascade'),
    index('webhook_endpoints_project_idx').on(
      table.organizationId,
      table.projectId,
      table.createdAt,
      table.id,
    ),
    check('webhook_endpoints_name_not_blank', sql`length(btrim(${table.name})) > 0`),
    check('webhook_endpoints_version_positive', sql`${table.currentVersionNumber} > 0`),
  ],
);

export const webhookEndpointVersions = pgTable(
  'webhook_endpoint_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    endpointId: uuid('endpoint_id').notNull(),
    channelType: notificationChannelTypeEnum('channel_type').notNull().default('WEBHOOK'),
    versionNumber: integer('version_number').notNull(),
    url: text('url'),
    signingSecretEnvelope:
      jsonb('signing_secret_envelope').$type<EncryptedWebhookSigningSecretV1>(),
    recipientEmails: jsonb('recipient_emails').$type<string[]>(),
    slackWebhookUrlEnvelope: jsonb(
      'slack_webhook_url_envelope',
    ).$type<EncryptedSlackWebhookUrlV1>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'webhook_endpoint_versions_endpoint_fk',
      columns: [table.organizationId, table.endpointId, table.channelType],
      foreignColumns: [
        webhookEndpoints.organizationId,
        webhookEndpoints.id,
        webhookEndpoints.channelType,
      ],
    }).onDelete('cascade'),
    unique('webhook_endpoint_versions_identity_unique').on(
      table.organizationId,
      table.endpointId,
      table.id,
    ),
    unique('webhook_endpoint_versions_number_unique').on(
      table.organizationId,
      table.endpointId,
      table.versionNumber,
    ),
    check('webhook_endpoint_versions_version_positive', sql`${table.versionNumber} > 0`),
    check(
      'webhook_endpoint_versions_configuration',
      sql`(
        ${table.channelType}::text = 'WEBHOOK'
        and length(${table.url}) between 1 and 2048
        and jsonb_typeof(${table.signingSecretEnvelope}) = 'object'
        and ${table.recipientEmails} is null
        and ${table.slackWebhookUrlEnvelope} is null
      ) or (
        ${table.channelType}::text = 'EMAIL'
        and ${table.url} is null
        and ${table.signingSecretEnvelope} is null
        and jsonb_typeof(${table.recipientEmails}) = 'array'
        and jsonb_array_length(${table.recipientEmails}) between 1 and 20
        and ${table.slackWebhookUrlEnvelope} is null
      ) or (
        ${table.channelType}::text = 'SLACK'
        and ${table.url} is null
        and ${table.signingSecretEnvelope} is null
        and ${table.recipientEmails} is null
        and jsonb_typeof(${table.slackWebhookUrlEnvelope}) = 'object'
      )`,
    ),
  ],
);

export const webhookEndpointMonitorRoutes = pgTable(
  'webhook_endpoint_monitor_routes',
  {
    organizationId: uuid('organization_id').notNull(),
    endpointId: uuid('endpoint_id').notNull(),
    monitorId: uuid('monitor_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({
      name: 'webhook_endpoint_monitor_routes_pk',
      columns: [table.organizationId, table.endpointId, table.monitorId],
    }),
    foreignKey({
      name: 'webhook_endpoint_monitor_routes_endpoint_fk',
      columns: [table.organizationId, table.endpointId],
      foreignColumns: [webhookEndpoints.organizationId, webhookEndpoints.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'webhook_endpoint_monitor_routes_monitor_fk',
      columns: [table.monitorId, table.organizationId],
      foreignColumns: [monitors.id, monitors.organizationId],
    }).onDelete('cascade'),
    index('webhook_endpoint_monitor_routes_monitor_idx').on(
      table.organizationId,
      table.monitorId,
      table.endpointId,
    ),
  ],
);

export const notificationEvents = pgTable(
  'notification_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    monitorId: uuid('monitor_id'),
    incidentId: uuid('incident_id'),
    eventType: notificationEventTypeEnum('event_type').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    triggeringRoundId: uuid('triggering_round_id'),
    payload: jsonb('payload').$type<EmailNotificationV1 | SlackNotificationV1>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('notification_events_identity_unique').on(table.organizationId, table.id),
    unique('notification_events_incident_type_unique').on(
      table.organizationId,
      table.incidentId,
      table.eventType,
    ),
    foreignKey({
      name: 'notification_events_monitor_fk',
      columns: [table.monitorId, table.organizationId],
      foreignColumns: [monitors.id, monitors.organizationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'notification_events_incident_fk',
      columns: [table.organizationId, table.incidentId],
      foreignColumns: [incidents.organizationId, incidents.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'notification_events_round_fk',
      columns: [table.organizationId, table.triggeringRoundId],
      foreignColumns: [checkRounds.organizationId, checkRounds.id],
    }),
    check(
      'notification_events_payload_contract',
      sql`jsonb_typeof(${table.payload}) = 'object'
        and ${table.payload}->>'contractVersion' in ('1', '2')
        and ${table.payload}->>'eventId' = ${table.id}::text
        and ${table.payload}->>'organizationId' = ${table.organizationId}::text
        and ${table.payload}->>'eventType' = ${table.eventType}::text
        and (
          (${table.eventType}::text = 'TEST' and ${table.payload}->>'contractVersion' = '1'
            and ${table.monitorId} is null and ${table.incidentId} is null
            and ${table.triggeringRoundId} is null and ${table.payload}->'channel' is not null)
          or
          (${table.eventType}::text <> 'TEST' and ${table.monitorId} is not null and ${table.incidentId} is not null
            and ${table.triggeringRoundId} is not null
            and ${table.payload}->>'triggeringRoundId' = ${table.triggeringRoundId}::text
            and (
              ${table.payload}->>'contractVersion' = '1'
              or (
                ${table.payload}->>'contractVersion' = '2'
                and ${table.payload}->'incident'->>'groupKey' is not null
                and ${table.payload}->'incident'->>'severity' in ('DEGRADED', 'DOWN')
              )
            ))
        )`,
    ),
  ],
);

export const notificationDeliveries = pgTable(
  'notification_deliveries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    eventId: uuid('event_id').notNull(),
    endpointId: uuid('endpoint_id').notNull(),
    endpointVersionId: uuid('endpoint_version_id').notNull(),
    deliverySequence: integer('delivery_sequence').notNull().default(0),
    availableAt: timestamp('available_at', { withTimezone: true }).notNull().defaultNow(),
    claimToken: uuid('claim_token'),
    attemptCount: integer('attempt_count').notNull().default(0),
    lastAttemptAt: timestamp('last_attempt_at', { withTimezone: true }),
    lastErrorCode: varchar('last_error_code', { length: 64 }),
    lastHttpStatus: integer('last_http_status'),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    deadAt: timestamp('dead_at', { withTimezone: true }),
    deadReason: varchar('dead_reason', { length: 64 }),
    suppressedAt: timestamp('suppressed_at', { withTimezone: true }),
    suppressionReason: varchar('suppression_reason', { length: 64 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('notification_deliveries_event_endpoint_sequence_unique').on(
      table.organizationId,
      table.eventId,
      table.endpointId,
      table.deliverySequence,
    ),
    foreignKey({
      name: 'notification_deliveries_event_fk',
      columns: [table.organizationId, table.eventId],
      foreignColumns: [notificationEvents.organizationId, notificationEvents.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'notification_deliveries_endpoint_fk',
      columns: [table.organizationId, table.endpointId],
      foreignColumns: [webhookEndpoints.organizationId, webhookEndpoints.id],
    }),
    foreignKey({
      name: 'notification_deliveries_endpoint_version_fk',
      columns: [table.organizationId, table.endpointId, table.endpointVersionId],
      foreignColumns: [
        webhookEndpointVersions.organizationId,
        webhookEndpointVersions.endpointId,
        webhookEndpointVersions.id,
      ],
    }),
    index('notification_deliveries_eligible_idx')
      .on(table.availableAt, table.createdAt, table.id)
      .where(
        sql`${table.deliveredAt} is null and ${table.deadAt} is null and ${table.suppressedAt} is null`,
      ),
    index('notification_deliveries_endpoint_history_idx').on(
      table.organizationId,
      table.endpointId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    check('notification_deliveries_attempt_count_non_negative', sql`${table.attemptCount} >= 0`),
    check(
      'notification_deliveries_sequence_non_negative',
      sql`${table.deliverySequence} between 0 and 3`,
    ),
    check(
      'notification_deliveries_http_status_range',
      sql`${table.lastHttpStatus} is null or ${table.lastHttpStatus} between 100 and 599`,
    ),
    check(
      'notification_deliveries_one_terminal_state',
      sql`num_nonnulls(${table.deliveredAt}, ${table.deadAt}, ${table.suppressedAt}) <= 1`,
    ),
    check(
      'notification_deliveries_dead_fields_consistent',
      sql`(${table.deadAt} is null) = (${table.deadReason} is null)`,
    ),
    check(
      'notification_deliveries_suppression_fields_consistent',
      sql`(${table.suppressedAt} is null) = (${table.suppressionReason} is null)`,
    ),
    check(
      'notification_deliveries_terminal_claim_cleared',
      sql`(${table.deliveredAt} is null and ${table.deadAt} is null and ${table.suppressedAt} is null) or ${table.claimToken} is null`,
    ),
  ],
);

export const workspaceMonthlyNotificationUsage = pgTable(
  'workspace_monthly_notification_usage',
  {
    organizationId: uuid('organization_id').notNull(),
    monthStart: date('month_start').notNull(),
    channels: bigint('channels', { mode: 'number' }).notNull().default(0),
    statusPageUpdates: bigint('status_page_updates', { mode: 'number' }).notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.monthStart] }),
    check('usage_month_first_day', sql`extract(day from ${t.monthStart}) = 1`),
    check('usage_deliveries_nonnegative', sql`${t.channels} >= 0 and ${t.statusPageUpdates} >= 0`),
  ],
);

export const checkRoundOutbox = pgTable(
  'check_round_outbox',
  {
    id: uuid('id').primaryKey().defaultRandom(),

    // Metadata used for DB integrity and relay bookkeeping.
    roundId: uuid('round_id').notNull(),

    // The actual dispatched contract contains exactly these two fields.
    payload: jsonb('payload').$type<ExecuteCheckRoundJobV1>().notNull(),

    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),

    // The next database-clock instant at which a relay may claim this event.
    // While claimed, this is the lease expiry. After transient failure, it is
    // the retry time.
    availableAt: timestamp('available_at', { withTimezone: true }).notNull().defaultNow(),

    claimToken: uuid('claim_token'),

    // Counts successful relay claims, not queue publication failures.
    attemptCount: integer('attempt_count').notNull().default(0),

    lastAttemptAt: timestamp('last_attempt_at', { withTimezone: true }),

    lastErrorCode: varchar('last_error_code', { length: 64 }),

    blockedAt: timestamp('blocked_at', { withTimezone: true }),

    blockedReason: varchar('blocked_reason', { length: 64 }),

    publishedAt: timestamp('published_at', {
      withTimezone: true,
    }),
  },
  (table) => [
    foreignKey({
      name: 'check_round_outbox_round_fk',
      columns: [table.roundId],
      foreignColumns: [checkRounds.id],
    }).onDelete('cascade'),

    // At most one queue request per round.
    unique('check_round_outbox_round_unique').on(table.roundId),

    index('check_round_outbox_eligible_idx')
      .on(table.availableAt, table.createdAt, table.id)
      .where(sql`${table.publishedAt} is null and ${table.blockedAt} is null`),

    check('check_round_outbox_attempt_count_non_negative', sql`${table.attemptCount} >= 0`),

    check(
      'check_round_outbox_block_fields_consistent',
      sql`(${table.blockedAt} is null) = (${table.blockedReason} is null)`,
    ),

    check(
      'check_round_outbox_not_published_and_blocked',
      sql`not (${table.publishedAt} is not null and ${table.blockedAt} is not null)`,
    ),

    check(
      'check_round_outbox_terminal_claim_cleared',
      sql`(${table.publishedAt} is null and ${table.blockedAt} is null) or ${table.claimToken} is null`,
    ),

    check(
      'check_round_outbox_published_error_cleared',
      sql`${table.publishedAt} is null or ${table.lastErrorCode} is null`,
    ),

    check(
      'check_round_outbox_payload_contract',
      sql`
        jsonb_typeof(${table.payload}) = 'object'
        and ${table.payload}->>'contractVersion' = '1'
        and ${table.payload}->>'roundId' = ${table.roundId}::text
        and (${table.payload} - 'contractVersion' - 'roundId') = '{}'::jsonb
      `,
    ),
  ],
);

export type MonitorRecord = typeof monitors.$inferSelect;
export type NewMonitorRecord = typeof monitors.$inferInsert;
export type ProjectRecord = typeof projects.$inferSelect;
export type NewProjectRecord = typeof projects.$inferInsert;

export type MonitorConfigurationVersionRecord = typeof monitorConfigurationVersions.$inferSelect;
export type HeartbeatSignalRecord = typeof heartbeatSignals.$inferSelect;

export type NewMonitorConfigurationVersionRecord = typeof monitorConfigurationVersions.$inferInsert;

export type CheckRoundRecord = typeof checkRounds.$inferSelect;
export type CheckRoundLocationRecord = typeof checkRoundLocations.$inferSelect;

export type CheckExecutionAssignmentRecord = typeof checkExecutionAssignments.$inferSelect;

export type CheckExecutionResultRecord = typeof checkExecutionResults.$inferSelect;

export type CheckRoundOutboxRecord = typeof checkRoundOutbox.$inferSelect;

export type ProbeLocationRecord = typeof probeLocations.$inferSelect;
export type ProbeAgentRecord = typeof probeAgents.$inferSelect;
export type ProbeAgentEnrollmentRecord = typeof probeAgentEnrollments.$inferSelect;
export type ProbeAgentCredentialRecord = typeof probeAgentCredentials.$inferSelect;
export type ProbeExecutionAttemptRecord = typeof probeExecutionAttempts.$inferSelect;

// ─── Better Auth tables ───────────────────────────────────────────────────────
// These tables are managed by Better Auth. Do not hand-edit their structure
// without updating the Drizzle migration accordingly.

export const authUser = pgTable('user', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const authSession = pgTable('session', {
  id: uuid('id').defaultRandom().primaryKey(),
  expiresAt: timestamp('expires_at').notNull(),
  token: text('token').notNull().unique(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: uuid('user_id')
    .notNull()
    .references(() => authUser.id, { onDelete: 'cascade' }),
  activeOrganizationId: uuid('active_organization_id').references(() => authOrganization.id, {
    onDelete: 'set null',
  }),
});

export const authAccount = pgTable(
  'account',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => authUser.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at'),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at'),
    scope: text('scope'),
    password: text('password'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    unique('account_provider_account_unique').on(table.providerId, table.accountId),
    index('account_user_id_idx').on(table.userId),
  ],
);

export const authVerification = pgTable('verification', {
  id: uuid('id').defaultRandom().primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const authOrganization = pgTable('organization', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').unique(),
  logo: text('logo'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  metadata: text('metadata'),
});

export const authMember = pgTable(
  'member',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => authOrganization.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => authUser.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('viewer'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    unique('member_organization_user_unique').on(table.organizationId, table.userId),
    check('member_role_valid', sql`${table.role} IN ('owner', 'admin', 'editor', 'viewer')`),
  ],
);

export const authInvitation = pgTable('invitation', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => authOrganization.id, { onDelete: 'cascade' }),
  email: text('email').notNull(),
  role: text('role'),
  status: text('status').notNull().default('pending'),
  expiresAt: timestamp('expires_at').notNull(),
  inviterId: uuid('inviter_id')
    .notNull()
    .references(() => authUser.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const authApiKey = pgTable(
  'api_key',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name'),
    start: text('start'),
    prefix: text('prefix'),
    key: text('key').notNull().unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => authUser.id, { onDelete: 'cascade' }),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => authOrganization.id, { onDelete: 'cascade' }),
    refillInterval: integer('refill_interval'),
    refillAmount: integer('refill_amount'),
    lastRefillAt: timestamp('last_refill_at'),
    enabled: boolean('enabled').default(true),
    rateLimitEnabled: boolean('rate_limit_enabled').default(false),
    rateLimitTimeWindow: integer('rate_limit_time_window'),
    rateLimitMax: integer('rate_limit_max'),
    requestCount: integer('request_count').default(0),
    remaining: integer('remaining'),
    lastRequest: timestamp('last_request'),
    expiresAt: timestamp('expires_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
    permissions: text('permissions'),
    metadata: text('metadata'),
  },
  (table) => [
    index('api_key_user_idx').on(table.userId),
    index('api_key_organization_idx').on(table.organizationId),
  ],
);

export const authEmailOutbox = pgTable(
  'auth_email_outbox',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    kind: text('kind').notNull(),
    recipientHash: text('recipient_hash').notNull(),
    supersessionKey: text('supersession_key').notNull(),
    encryptedPayload: jsonb('encrypted_payload').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    availableAt: timestamp('available_at').notNull().defaultNow(),
    claimToken: uuid('claim_token'),
    leaseExpiresAt: timestamp('lease_expires_at'),
    attemptCount: integer('attempt_count').notNull().default(0),
    publishedAt: timestamp('published_at'),
    deliveredAt: timestamp('delivered_at'),
    supersededAt: timestamp('superseded_at'),
    failedAt: timestamp('failed_at'),
    lastErrorCode: text('last_error_code'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('auth_email_outbox_eligible_idx')
      .on(table.availableAt, table.id)
      .where(
        sql`${table.publishedAt} IS NULL AND ${table.supersededAt} IS NULL AND ${table.failedAt} IS NULL`,
      ),
    index('auth_email_outbox_supersession_idx').on(table.supersessionKey, table.createdAt),
    check('auth_email_outbox_kind_valid', sql`${table.kind} IN ('OTP', 'INVITATION')`),
    check('auth_email_outbox_attempt_non_negative', sql`${table.attemptCount} >= 0`),
  ],
);

export type AuthUserRecord = typeof authUser.$inferSelect;
export type AuthSessionRecord = typeof authSession.$inferSelect;
export type AuthOrganizationRecord = typeof authOrganization.$inferSelect;
export type AuthMemberRecord = typeof authMember.$inferSelect;
export type AuthInvitationRecord = typeof authInvitation.$inferSelect;
export type AuthApiKeyRecord = typeof authApiKey.$inferSelect;
export type AuthEmailOutboxRecord = typeof authEmailOutbox.$inferSelect;

export const statusPageDomains = pgTable(
  'status_page_domains',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    statusPageId: uuid('status_page_id').notNull(),
    hostname: varchar('hostname', { length: 253 }).notNull(),
    verificationToken: text('verification_token').notNull(),
    httpsVerifiedAt: timestamp('https_verified_at', { withTimezone: true }),
    httpsError: text('https_error'),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    routingVerifiedAt: timestamp('routing_verified_at', { withTimezone: true }),
    checkToken: uuid('check_token'),
    lastCheckedAt: timestamp('last_checked_at', { withTimezone: true }),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('status_page_domain_page_unique').on(table.statusPageId),
    uniqueIndex('status_page_domains_verified_hostname_unique')
      .on(table.hostname)
      .where(sql`${table.verifiedAt} is not null`),
    foreignKey({
      columns: [table.statusPageId, table.organizationId],
      foreignColumns: [statusPages.id, statusPages.organizationId],
    }).onDelete('cascade'),
  ],
);

/** Historical snapshots outlive resource removal, credential revocation, and actor deletion. */
export const workspaceAuditEvents = pgTable(
  'workspace_audit_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull(),
    projectId: uuid('project_id'),
    actorId: uuid('actor_id').notNull(),
    actorName: text('actor_name'),
    actorType: varchar('actor_type', { length: 16 }).$type<WorkspaceAuditActorType>().notNull(),
    actorCredentialId: uuid('actor_credential_id'),
    resourceType: varchar('resource_type', { length: 24 })
      .$type<WorkspaceAuditResourceType>()
      .notNull(),
    resourceId: uuid('resource_id').notNull(),
    resourceName: text('resource_name'),
    action: varchar('action', { length: 32 }).notNull(),
    // A JS Date carries milliseconds; use the same precision in the composite seek cursor.
    occurredAt: timestamp('occurred_at', { withTimezone: true, precision: 3 })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (t) => [
    index('workspace_audit_time_idx').on(t.organizationId, t.occurredAt.desc(), t.id.desc()),
    index('workspace_audit_resource_time_idx').on(
      t.organizationId,
      t.resourceType,
      t.occurredAt.desc(),
      t.id.desc(),
    ),
    check(
      'workspace_audit_actor_kind',
      sql`${t.actorType} in ('user','api_key','principal','development') and (${t.actorType}='api_key') = (${t.actorCredentialId} is not null)`,
    ),
    check(
      'workspace_audit_resource_action',
      sql`
      (${t.resourceType}='monitor' and ${t.action} in ('created','renamed','updated','paused','resumed','archived')) or
      (${t.resourceType}='api_credential' and ${t.action} in ('created','revoked')) or
      (${t.resourceType}='secret' and ${t.action} in ('created','description_updated','rotated','archived')) or
      (${t.resourceType}='maintenance_window' and ${t.action} in ('created','updated','archived')) or
      (${t.resourceType}='incident' and ${t.action} in ('acknowledged','silenced','unsilenced','manually_resolved')) or
      (${t.resourceType}='status_page_incident' and ${t.action} in ('published','updated','resolved'))`,
    ),
  ],
);
