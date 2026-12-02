import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceAuditLogPage } from './workspace-audit-log-page';

const auth = vi.hoisted(() => ({ useSession: vi.fn(), useActiveMember: vi.fn() }));
vi.mock('../../lib/auth-client', () => ({ authClient: auth }));
vi.mock('../../components/app-shell', () => ({
  AppShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

function useWorkspace(workspaceId: string, role = 'admin') {
  auth.useSession.mockReturnValue({
    data: { user: { id: 'user-1' }, session: { activeOrganizationId: workspaceId } },
  });
  auth.useActiveMember.mockReturnValue({
    data: { userId: 'user-1', organizationId: workspaceId, role },
  });
}
function event(id: string, resourceLabel: string | null = 'Payments API') {
  return {
    id,
    actorId: 'user-1',
    actorLabel: 'Avery',
    actorType: 'user',
    actorCredentialId: null,
    occurredAt: '2026-12-01T07:21:30.125Z',
    action: 'paused',
    resourceType: 'monitor',
    resourceId: 'resource-' + id,
    resourceLabel,
  };
}
const page = (data: unknown[], nextCursor: string | null = null) =>
  Response.json({ data, nextCursor });

describe('workspace audit log', () => {
  const fetcher = vi.fn<typeof fetch>();
  beforeEach(() => {
    useWorkspace('workspace-a');
    vi.stubGlobal('fetch', fetcher);
  });
  afterEach(() => {
    vi.resetAllMocks();
    vi.unstubAllGlobals();
  });

  it('uses a workspace-scoped cursor and retries a failed next page without duplicating prior events', async () => {
    const user = userEvent.setup();
    const first = { ...event('1'), actorType: 'api_key', actorCredentialId: 'credential-1' };
    fetcher
      .mockResolvedValueOnce(page([first], 'older'))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(page([{ ...event('2', null), actorLabel: null, actorId: 'user-2' }]));
    render(<WorkspaceAuditLogPage workspaceId="workspace-a" />);
    expect(await screen.findByText('Payments API')).toBeInTheDocument();
    expect(screen.getByText('Avery')).toBeVisible();
    expect(screen.getByText('credential-1')).toBeVisible();
    expect(screen.getByText('07:21:30 UTC')).toBeVisible();
    const older = screen.getByRole('button', { name: 'Load older events' });
    older.focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load older events');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('resource-2')).toBeVisible();
    expect(screen.getByText('user-2')).toBeVisible();
    expect(screen.getAllByText('Payments API')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Load older events' })).toBeNull();
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      '/api/audit-log?workspaceId=workspace-a&limit=25',
      '/api/audit-log?workspaceId=workspace-a&limit=25&cursor=older',
      '/api/audit-log?workspaceId=workspace-a&limit=25&cursor=older',
    ]);
  });

  it('keeps identifiers visible for missing labels and distinguishes actors with the same name', async () => {
    const labels = [null, '', '   ', 'Robin', ' Robin '];
    fetcher.mockResolvedValueOnce(
      page(
        labels.map((label, index) => ({
          ...event(String(index), label),
          actorLabel: label,
          actorId: 'person-' + index,
        })),
      ),
    );
    render(<WorkspaceAuditLogPage workspaceId="workspace-a" />);

    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(labels.length);
    rows.forEach((row, index) => {
      const [, resource, actor] = within(row).getAllByRole('cell');
      expect(within(actor!).getByText('person-' + index)).toBeVisible();
      expect(within(resource!).getByText('resource-' + index)).toBeVisible();
      if (labels[index]?.trim()) {
        expect(within(actor!).getByText('Robin')).toBeVisible();
        expect(within(resource!).getByText('Robin')).toBeVisible();
      }
    });
  });

  it('starts a fresh cursor when filtering and distinguishes an empty filtered result', async () => {
    fetcher.mockResolvedValueOnce(page([event('1')], 'older')).mockResolvedValueOnce(page([]));
    const user = userEvent.setup();
    render(<WorkspaceAuditLogPage workspaceId="workspace-a" />);
    await screen.findByText('Payments API');
    screen.getByRole('combobox', { name: 'Filter by resource type' }).focus();
    await user.keyboard('{Enter}');
    await user.click(screen.getByRole('option', { name: 'Secret' }));
    expect(await screen.findByText('No events for this resource type.')).toBeVisible();
    expect(screen.queryByText('Payments API')).toBeNull();
    expect(fetcher.mock.lastCall?.[0]).toEqual(
      '/api/audit-log?workspaceId=workspace-a&limit=25&resourceType=secret',
    );
  });

  it.each(['viewer', 'editor'])('withholds data from %s even on direct navigation', (role) => {
    useWorkspace('workspace-a', role);
    render(<WorkspaceAuditLogPage workspaceId="workspace-a" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Only workspace owners and admins');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('withdraws earlier rows and pagination on a server-side denial', async () => {
    fetcher
      .mockResolvedValueOnce(page([event('1')], 'older'))
      .mockResolvedValueOnce(new Response(null, { status: 403 }));
    const user = userEvent.setup();
    render(<WorkspaceAuditLogPage workspaceId="workspace-a" />);
    await user.click(await screen.findByRole('button', { name: 'Load older events' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Only workspace owners and admins');
    expect(screen.queryByText('Payments API')).toBeNull();
  });

  it('discards an in-flight response when the active workspace changes', async () => {
    let finishOld!: (response: Response) => void;
    fetcher
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finishOld = resolve;
        }),
      )
      .mockResolvedValueOnce(page([]));
    const view = render(<WorkspaceAuditLogPage workspaceId="workspace-a" />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
    useWorkspace('workspace-b');
    view.rerender(<WorkspaceAuditLogPage workspaceId="workspace-a" />);
    expect(screen.getByRole('alert')).toBeVisible();
    view.rerender(<WorkspaceAuditLogPage workspaceId="workspace-b" />);
    expect(await screen.findByText('No audit events yet.')).toBeVisible();
    await act(async () => {
      finishOld(page([event('elsewhere')]));
      await Promise.resolve();
    });
    expect(screen.queryByText('Payments API')).toBeNull();
    expect(fetcher.mock.lastCall?.[0]).toBe('/api/audit-log?workspaceId=workspace-b&limit=25');
  });
});
