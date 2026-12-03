import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkspaceUsage } from '@watchrail/domain';
import { WorkspaceUsagePage } from './workspace-usage-page';

const auth = vi.hoisted(() => ({ useSession: vi.fn(), useActiveMember: vi.fn() }));
vi.mock('../../lib/auth-client', () => ({ authClient: auth }));
vi.mock('../../components/app-shell', () => ({
  AppShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

const usage: WorkspaceUsage = {
  asOf: '2026-12-03T00:45:00.000Z',
  period: { startsAt: '2026-12-01T00:00:00.000Z', endsAt: '2027-01-01T00:00:00.000Z' },
  monitors: {
    total: 1234,
    limit: null,
    byType: {
      HTTP: 1233,
      TCP: 0,
      DNS: 0,
      ICMP: 0,
      KEYWORD: 0,
      API_WORKFLOW: 0,
      HEARTBEAT: 1,
      DOMAIN_EXPIRY: 0,
    },
  },
  probeLocations: 2,
  teamSeats: { used: 3, limit: 10 },
  subscribers: 0,
  deliveries: { channels: 123, statusPageUpdates: 1, total: 124 },
  history: { resolvedIncidentDays: 90, dnsChangesPerMonitor: 50 },
};
function useWorkspace(workspaceId: string, role = 'admin') {
  auth.useSession.mockReturnValue({
    data: { user: { id: 'user-1' }, session: { activeOrganizationId: workspaceId } },
  });
  auth.useActiveMember.mockReturnValue({
    data: { userId: 'user-1', organizationId: workspaceId, role },
  });
}
describe('workspace usage', () => {
  const request = vi.fn<typeof fetch>();
  beforeEach(() => {
    useWorkspace('workspace-a');
    vi.stubGlobal('fetch', request);
  });
  afterEach(() => {
    vi.resetAllMocks();
    vi.unstubAllGlobals();
  });

  it('shows current capacity, actual seat usage, the UTC delivery period, and scoped history limits', async () => {
    const user = userEvent.setup();
    request.mockResolvedValueOnce(Response.json({ data: usage }));
    render(<WorkspaceUsagePage workspaceId="workspace-a" />);
    const monitors = within(await screen.findByRole('region', { name: 'Monitors' }));
    expect(monitors.getByText('1,234')).toBeVisible();
    expect(monitors.getByText(/No workspace limit is configured/)).toBeVisible();
    const types = monitors.getByText('Monitor types');
    await user.click(types);
    expect(monitors.getByText('1,233')).toBeVisible();
    expect(monitors.getByText('Heartbeats')).toBeVisible();
    const deliveries = within(screen.getByRole('region', { name: 'Notifications delivered' }));
    expect(deliveries.getByText('124')).toBeVisible();
    expect(deliveries.getByText(/Month to date/).textContent).toMatch(/Dec 1.*3, 2026 UTC/);
    expect(deliveries.getByText('123')).toBeVisible();
    expect(deliveries.getByText('1')).toBeVisible();
    const resources = within(screen.getByRole('region', { name: 'Workspace resources' }));
    expect(resources.getByText('3 of 10')).toBeVisible();
    expect(resources.getByText('0')).toBeVisible();
    const history = within(screen.getByRole('region', { name: 'History limits' }));
    expect(history.getByText('90 days')).toBeVisible();
    expect(request).toHaveBeenCalledWith(
      '/api/usage?workspaceId=workspace-a',
      expect.objectContaining({ cache: 'no-store' }),
    );
  });

  it('shows a configured monitor cap and zero after retrying a failed request', async () => {
    request
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(
        Response.json({ data: { ...usage, monitors: { ...usage.monitors, total: 0, limit: 10 } } }),
      );
    render(<WorkspaceUsagePage workspaceId="workspace-a" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load workspace usage');
    expect(screen.queryByRole('region', { name: 'Monitors' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('0 of 10')).toBeVisible();
    expect(screen.queryByText(/No workspace limit/)).toBeNull();
  });

  it.each(['viewer', 'editor'])('withholds usage from %s on direct navigation', (role) => {
    useWorkspace('workspace-a', role);
    render(<WorkspaceUsagePage workspaceId="workspace-a" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Only workspace owners and admins');
    expect(request).not.toHaveBeenCalled();
  });

  it('discards a late response after a workspace switch and honors a server-side denial', async () => {
    let finish!: (response: Response) => void;
    request
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 403 }));
    const view = render(<WorkspaceUsagePage workspaceId="workspace-a" />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading usage');
    useWorkspace('workspace-b', 'owner');
    view.rerender(<WorkspaceUsagePage workspaceId="workspace-b" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Only workspace owners and admins');
    await act(async () => {
      finish(Response.json({ data: usage }));
      await Promise.resolve();
    });
    expect(screen.queryByText('1,234')).toBeNull();
    expect(request.mock.lastCall?.[0]).toBe('/api/usage?workspaceId=workspace-b');
  });
});
