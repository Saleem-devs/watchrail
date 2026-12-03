import { MONITOR_TYPES, type MonitorType } from '@watchrail/domain';
import { sql } from 'drizzle-orm';
import type { WatchrailDatabase } from './client.js';

type UsageRow = {
  asOf: Date | string;
  startsAt: Date | string;
  endsAt: Date | string;
  monitorCounts: Partial<Record<MonitorType, number>> | null;
  probeLocations: string;
  teamSeats: string;
  subscribers: string;
  channels: string;
  statusPageUpdates: string;
};

export class WorkspaceUsageRepository {
  constructor(private readonly db: WatchrailDatabase) {}

  async get(organizationId: string) {
    // One statement gives all metrics the same snapshot, including the reporting month at rollover.
    const result = await this.db.execute<UsageRow>(sql`
      with period as (
        select statement_timestamp() as as_of,
               date_trunc('month', statement_timestamp() at time zone 'UTC') as utc_month
      ), monitor_counts as (
        select type, count(*) as used from monitors
        where organization_id = ${organizationId} and lifecycle_state <> 'ARCHIVED'
        group by type
      )
      select p.as_of as "asOf",
             p.utc_month at time zone 'UTC' as "startsAt",
             (p.utc_month + interval '1 month') at time zone 'UTC' as "endsAt",
             (select jsonb_object_agg(type, used) from monitor_counts) as "monitorCounts",
             (select count(*) from probe_locations
              where organization_id = ${organizationId} and status = 'ACTIVE') as "probeLocations",
             (select count(*) from member where organization_id = ${organizationId}) as "teamSeats",
             (select count(*) from status_pages page
              join status_page_subscribers s on (s.status_page_id, s.organization_id) = (page.id, page.organization_id)
              where page.organization_id = ${organizationId} and s.state = 'ACTIVE') as subscribers,
             coalesce(u.channels, 0) as channels,
             coalesce(u.status_page_updates, 0) as "statusPageUpdates"
      from period p
      left join workspace_monthly_notification_usage u
        on u.organization_id = ${organizationId} and u.month_start = p.utc_month::date
    `);
    const row = result.rows[0];
    if (!row) throw new Error('Missing workspace usage snapshot.');

    const byType = Object.fromEntries(
      MONITOR_TYPES.map((type) => [type, row.monitorCounts?.[type] ?? 0]),
    ) as Record<MonitorType, number>;
    const channels = Number(row.channels);
    const statusPageUpdates = Number(row.statusPageUpdates);
    return {
      asOf: new Date(row.asOf).toISOString(),
      period: {
        startsAt: new Date(row.startsAt).toISOString(),
        endsAt: new Date(row.endsAt).toISOString(),
      },
      monitors: { total: Object.values(byType).reduce((total, count) => total + count, 0), byType },
      probeLocations: Number(row.probeLocations),
      teamSeats: Number(row.teamSeats),
      subscribers: Number(row.subscribers),
      deliveries: { channels, statusPageUpdates, total: channels + statusPageUpdates },
    };
  }
}
