import { and, asc, desc, eq, gte, inArray, ne, or, sql } from 'drizzle-orm';
import {
  STATUS_PAGE_RESOLVED_INCIDENT_RETENTION_DAYS,
  derivePublicComponentStatus,
  derivePublicPageStatus,
  resolvedIncidentIsPublic,
  type AggregateHealthState,
  type PublicStatusPageIncidentV1,
  type PublicStatusPageProjectionV1,
} from '@watchrail/domain';
import type { WatchrailDatabase } from './client.js';
import { MaintenancePolicyRepository } from './maintenance-policy.js';
import {
  incidents,
  monitorAvailabilityState,
  monitors,
  statusPageComponents,
  statusPageIncidentComponents,
  statusPageIncidents,
  statusPageIncidentUpdates,
  statusPages,
} from './schema.js';

export class PublicStatusPageStateInvariantError extends Error {
  constructor() {
    super('Public status page state is incomplete.');
    this.name = 'PublicStatusPageStateInvariantError';
  }
}

export class PublicStatusPageRepository {
  constructor(private readonly db: WatchrailDatabase) {}

  async findPublishedBySlug(slug: string): Promise<PublicStatusPageProjectionV1 | null> {
    return (await this.findPublishedSnapshot(slug))?.data ?? null;
  }

  async findPublishedSnapshot(
    slug: string,
    expectedPageId?: string,
  ): Promise<{ pageId: string; data: PublicStatusPageProjectionV1 } | null> {
    return this.db.transaction(
      async (tx) => {
        const clock = await tx.execute<{ cutoff: string }>(
          sql`select date_trunc('milliseconds', clock_timestamp()) as cutoff`,
        );
        const cutoff = new Date(clock.rows[0]!.cutoff);
        const [page] = await tx
          .select({
            id: statusPages.id,
            organizationId: statusPages.organizationId,
            projectId: statusPages.projectId,
            name: statusPages.name,
            slug: statusPages.slug,
            logoUrl: statusPages.logoUrl,
            faviconUrl: statusPages.faviconUrl,
            theme: statusPages.theme,
          })
          .from(statusPages)
          .where(
            and(
              eq(statusPages.slug, slug),
              eq(statusPages.published, true),
              expectedPageId === undefined ? undefined : eq(statusPages.id, expectedPageId),
            ),
          )
          .limit(1);
        if (!page) return null;

        const rows = await tx
          .select({
            componentId: statusPageComponents.id,
            displayName: statusPageComponents.displayName,
            groupName: statusPageComponents.groupName,
            monitorId: statusPageComponents.monitorId,
            position: statusPageComponents.position,
            monitoringStartedAt: monitors.createdAt,
            lifecycleState: monitors.lifecycleState,
            availabilityState: monitorAvailabilityState.currentState,
            activeIncidentId: incidents.id,
            activeIncidentSeverity: incidents.severity,
          })
          .from(statusPageComponents)
          .innerJoin(
            monitors,
            and(
              eq(monitors.id, statusPageComponents.monitorId),
              eq(monitors.organizationId, statusPageComponents.organizationId),
            ),
          )
          .leftJoin(
            monitorAvailabilityState,
            and(
              eq(monitorAvailabilityState.monitorId, statusPageComponents.monitorId),
              eq(monitorAvailabilityState.organizationId, statusPageComponents.organizationId),
            ),
          )
          .leftJoin(
            incidents,
            and(
              eq(incidents.monitorId, statusPageComponents.monitorId),
              eq(incidents.organizationId, statusPageComponents.organizationId),
              eq(incidents.status, 'OPEN'),
            ),
          )
          .where(eq(statusPageComponents.statusPageId, page.id))
          .orderBy(asc(statusPageComponents.position), asc(statusPageComponents.id));

        const maintenance = await new MaintenancePolicyRepository(tx).activeForProject(
          page.organizationId,
          page.projectId,
          cutoff,
        );
        const projectMaintenance = maintenance.get('*')?.windows ?? [];
        const componentByMonitor = new Map(rows.map((row) => [row.monitorId, row.componentId]));
        const manualIncidentRows = await tx
          .select()
          .from(statusPageIncidents)
          .where(
            and(
              eq(statusPageIncidents.organizationId, page.organizationId),
              eq(statusPageIncidents.statusPageId, page.id),
              or(
                ne(statusPageIncidents.state, 'RESOLVED'),
                and(
                  eq(statusPageIncidents.state, 'RESOLVED'),
                  gte(
                    statusPageIncidents.resolvedAt,
                    new Date(
                      cutoff.getTime() -
                        STATUS_PAGE_RESOLVED_INCIDENT_RETENTION_DAYS * 24 * 60 * 60 * 1_000,
                    ),
                  ),
                ),
              ),
            ),
          )
          .orderBy(desc(statusPageIncidents.startedAt), desc(statusPageIncidents.id));
        const manualIncidentIds = manualIncidentRows.map(({ id }) => id);
        const manualComponentRows =
          manualIncidentIds.length === 0
            ? []
            : await tx
                .select()
                .from(statusPageIncidentComponents)
                .where(
                  and(
                    eq(statusPageIncidentComponents.organizationId, page.organizationId),
                    inArray(statusPageIncidentComponents.incidentId, manualIncidentIds),
                  ),
                )
                .orderBy(asc(statusPageIncidentComponents.position));
        const manualUpdateRows =
          manualIncidentIds.length === 0
            ? []
            : await tx
                .select()
                .from(statusPageIncidentUpdates)
                .where(
                  and(
                    eq(statusPageIncidentUpdates.organizationId, page.organizationId),
                    inArray(statusPageIncidentUpdates.incidentId, manualIncidentIds),
                  ),
                )
                .orderBy(asc(statusPageIncidentUpdates.sequence));
        const activeManualImpact = new Map<string, 'DEGRADED' | 'DOWN'>();
        for (const incident of manualIncidentRows) {
          if (incident.state === 'RESOLVED') continue;
          for (const component of manualComponentRows.filter(
            ({ incidentId }) => incidentId === incident.id,
          )) {
            const existing = activeManualImpact.get(component.componentId);
            if (existing !== 'DOWN') activeManualImpact.set(component.componentId, incident.impact);
          }
        }
        const components = rows.map((row) => {
          if (!row.availabilityState) throw new PublicStatusPageStateInvariantError();
          const aggregateState: AggregateHealthState = row.activeIncidentId
            ? row.activeIncidentSeverity === 'DEGRADED'
              ? 'DEGRADED'
              : 'DOWN'
            : row.availabilityState === 'AVAILABLE'
              ? 'UP'
              : 'UNKNOWN';
          const publishedMaintenance = [
            ...projectMaintenance,
            ...(maintenance.get(row.monitorId)?.windows ?? []),
          ].filter(({ effects }) => effects.publishToStatusPage);
          let status = derivePublicComponentStatus({
            lifecycleState: row.lifecycleState,
            aggregateState,
          });
          const manualImpact = activeManualImpact.get(row.componentId);
          if (manualImpact === 'DOWN') status = 'MAJOR_OUTAGE';
          else if (manualImpact === 'DEGRADED' && status !== 'MAJOR_OUTAGE') {
            status = 'PARTIAL_OUTAGE';
          }
          return {
            id: row.componentId,
            displayName: row.displayName,
            groupName: row.groupName,
            position: row.position,
            monitoringStartedAt: row.monitoringStartedAt.toISOString(),
            status:
              row.activeIncidentId === null && publishedMaintenance.length > 0
                ? ('MAINTENANCE' as const)
                : status,
            ...(publishedMaintenance.length > 0
              ? {
                  maintenance: publishedMaintenance.map(({ name, occurrence }) => ({
                    name,
                    startsAt: occurrence.startsAt.toISOString(),
                    endsAt: occurrence.endsAt.toISOString(),
                  })),
                }
              : {}),
          };
        });

        const incidentRows =
          rows.length === 0
            ? []
            : await tx
                .select({
                  id: incidents.id,
                  monitorId: incidents.monitorId,
                  status: incidents.status,
                  severity: incidents.severity,
                  startedAt: incidents.startedAt,
                  openedAt: incidents.openedAt,
                  resolvedAt: incidents.resolvedAt,
                })
                .from(incidents)
                .where(
                  and(
                    inArray(
                      incidents.monitorId,
                      rows.map(({ monitorId }) => monitorId),
                    ),
                    or(
                      eq(incidents.status, 'OPEN'),
                      and(
                        eq(incidents.status, 'RESOLVED'),
                        gte(
                          incidents.resolvedAt,
                          new Date(
                            cutoff.getTime() -
                              STATUS_PAGE_RESOLVED_INCIDENT_RETENTION_DAYS * 24 * 60 * 60 * 1_000,
                          ),
                        ),
                      ),
                    ),
                  ),
                )
                .orderBy(desc(incidents.openedAt), desc(incidents.id));

        const activeIncidents: PublicStatusPageIncidentV1[] = [];
        const resolvedIncidents: PublicStatusPageIncidentV1[] = [];
        for (const incident of incidentRows) {
          const componentId = componentByMonitor.get(incident.monitorId);
          if (!componentId) throw new PublicStatusPageStateInvariantError();
          if (
            incident.status === 'RESOLVED' &&
            (!incident.resolvedAt || !resolvedIncidentIsPublic(incident.resolvedAt, cutoff))
          ) {
            continue;
          }
          const projection: PublicStatusPageIncidentV1 = {
            id: incident.id,
            source: 'MONITOR',
            componentId,
            status: incident.status,
            severity: incident.severity === 'DEGRADED' ? 'DEGRADED' : 'DOWN',
            startedAt: incident.startedAt.toISOString(),
            openedAt: incident.openedAt.toISOString(),
            resolvedAt: incident.resolvedAt?.toISOString() ?? null,
          };
          if (incident.status === 'OPEN') activeIncidents.push(projection);
          else resolvedIncidents.push(projection);
        }
        for (const incident of manualIncidentRows) {
          const componentsForIncident = manualComponentRows.filter(
            ({ incidentId }) => incidentId === incident.id,
          );
          const projection: PublicStatusPageIncidentV1 = {
            id: incident.id,
            source: 'MANUAL',
            componentIds: componentsForIncident.map(({ componentId }) => componentId),
            affectedComponents: componentsForIncident.map(({ componentId, displayName }) => ({
              id: componentId,
              displayName,
            })),
            title: incident.title,
            lifecycleState: incident.state,
            updates: manualUpdateRows
              .filter(({ incidentId }) => incidentId === incident.id)
              .map((update) => ({
                id: update.id,
                sequence: update.sequence,
                state: update.state,
                message: update.message,
                createdAt: update.createdAt.toISOString(),
              })),
            status: incident.state === 'RESOLVED' ? 'RESOLVED' : 'OPEN',
            severity: incident.impact,
            startedAt: incident.startedAt.toISOString(),
            openedAt: incident.startedAt.toISOString(),
            resolvedAt: incident.resolvedAt?.toISOString() ?? null,
          };
          if (projection.status === 'OPEN') activeIncidents.push(projection);
          else resolvedIncidents.push(projection);
        }

        activeIncidents.sort(
          (left, right) => Date.parse(right.startedAt) - Date.parse(left.startedAt),
        );
        resolvedIncidents.sort(
          (left, right) => Date.parse(right.startedAt) - Date.parse(left.startedAt),
        );

        const data: PublicStatusPageProjectionV1 = {
          contractVersion: 1,
          name: page.name,
          ...(page.logoUrl ? { logoUrl: page.logoUrl } : {}),
          ...(page.faviconUrl ? { faviconUrl: page.faviconUrl } : {}),
          theme: page.theme,
          slug: page.slug,
          status: derivePublicPageStatus(components.map(({ status }) => status)),
          components,
          activeIncidents,
          resolvedIncidents,
          generatedAt: cutoff.toISOString(),
        };
        return { pageId: page.id, data };
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
  }
}
