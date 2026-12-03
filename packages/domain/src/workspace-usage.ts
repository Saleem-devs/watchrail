import type { MonitorType } from './monitor.js';

export interface WorkspaceUsage {
  asOf: string;
  period: { startsAt: string; endsAt: string };
  monitors: { total: number; byType: Record<MonitorType, number>; limit: number | null };
  probeLocations: number;
  teamSeats: { used: number; limit: number };
  subscribers: number;
  deliveries: { total: number; channels: number; statusPageUpdates: number };
  history: { resolvedIncidentDays: number; dnsChangesPerMonitor: number };
}
