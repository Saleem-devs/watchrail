import type { PublicStatusState } from '@watchrail/domain';

// Foregrounds stay white on these opaque Watchrail colors, including on external sites.
export const publicStatusAppearance = {
  OPERATIONAL: { label: 'Operational', badgeColor: '#087a45' },
  PARTIAL_OUTAGE: { label: 'Partial outage', badgeColor: '#835800' },
  MAJOR_OUTAGE: { label: 'Major outage', badgeColor: '#b4232c' },
  MAINTENANCE: { label: 'Maintenance', badgeColor: '#176b45' },
  MONITORING_IMPAIRED: { label: 'Status unavailable', badgeColor: '#7656b9' },
} as const satisfies Record<PublicStatusState, { label: string; badgeColor: string }>;
