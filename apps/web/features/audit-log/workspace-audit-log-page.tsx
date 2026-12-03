'use client';

import { useEffect, useState } from 'react';
import { AppShell } from '../../components/app-shell';
import { Button } from '../../components/ui/button';
import { Select } from '../../components/ui/form-control';
import { PageHeader } from '../../components/ui/page-header';
import { useWorkspaceAdminAccess } from '../../lib/use-workspace-admin-access';

const resources = {
  monitor: 'Monitor',
  api_credential: 'API credential',
  secret: 'Secret',
  maintenance_window: 'Maintenance window',
  incident: 'Incident',
  status_page_incident: 'Status page incident',
} as const;

type ResourceType = keyof typeof resources;
type AuditEvent = {
  id: string;
  occurredAt: string;
  action: string;
  resourceType: ResourceType;
  resourceId: string;
  resourceLabel: string | null;
  actorType: 'user' | 'api_key' | 'principal' | 'development';
  actorId: string;
  actorLabel: string | null;
  actorCredentialId: string | null;
};
type AuditPage = { data: AuditEvent[]; nextCursor: string | null };

const date = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });
const clock = new Intl.DateTimeFormat('en-GB', { timeStyle: 'medium', timeZone: 'UTC' });

function actionLabel(event: AuditEvent) {
  const action = event.action.replaceAll('_', ' ');
  return `${resources[event.resourceType]} ${action}`;
}

function AuditIdentity({ label, id }: { label: string | null; id: string }) {
  const name = label?.trim();
  return (
    <>
      {name && <span>{name}</span>}
      <span className={name ? 'block font-mono text-xs text-rail-subtle' : 'font-mono text-xs'}>
        {id}
      </span>
    </>
  );
}

function EventTable({ events }: { events: AuditEvent[] }) {
  return (
    <table
      aria-label="Workspace audit events"
      className="block w-full border-collapse text-left text-sm md:table md:table-fixed"
    >
      <thead className="sr-only bg-rail-sidebar/45 text-xs text-rail-muted md:not-sr-only md:table-header-group">
        <tr>
          {['Action', 'Resource', 'Actor', 'Time (UTC)'].map((label) => (
            <th scope="col" key={label} className="px-4 py-2.5 font-medium">
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="block divide-y divide-rail-border md:table-row-group">
        {events.map((event) => {
          const time = new Date(event.occurredAt);
          return (
            <tr key={event.id} className="grid min-w-0 gap-1.5 px-4 py-4 md:table-row">
              <td className="min-w-0 align-top font-medium break-words text-rail-text md:px-4 md:py-3">
                {actionLabel(event)}
              </td>
              <td className="min-w-0 align-top wrap-anywhere text-rail-text md:px-4 md:py-3">
                <span className="text-rail-subtle md:hidden">Resource · </span>
                <AuditIdentity label={event.resourceLabel} id={event.resourceId} />
              </td>
              <td className="min-w-0 align-top wrap-anywhere text-rail-text md:px-4 md:py-3">
                <span className="text-rail-subtle md:hidden">Actor · </span>
                <AuditIdentity label={event.actorLabel} id={event.actorId} />
                {event.actorType === 'api_key' && (
                  <span className="block text-xs text-rail-subtle">
                    API credential
                    {event.actorCredentialId && (
                      <>
                        {' '}
                        · <span className="font-mono">{event.actorCredentialId}</span>
                      </>
                    )}
                  </span>
                )}
                {event.actorType === 'development' && (
                  <span className="block text-xs text-rail-subtle">Development access</span>
                )}
              </td>
              <td className="align-top tabular-nums text-rail-subtle md:px-4 md:py-3">
                <time dateTime={event.occurredAt}>
                  {date.format(time)} <span className="md:block">{clock.format(time)} UTC</span>
                </time>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const deniedMessage = 'Only workspace owners and admins can view the audit log.';

function AuditEvents({ workspaceId, resourceType }: { workspaceId: string; resourceType: string }) {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [request, setRequest] = useState({ cursor: '' });
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'denied'>('loading');

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const query = new URLSearchParams({ workspaceId, limit: '25' });
      if (resourceType) query.set('resourceType', resourceType);
      if (request.cursor) query.set('cursor', request.cursor);
      const response = await fetch(`/api/audit-log?${query}`, {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if ([401, 403, 404].includes(response.status)) {
        setEvents([]);
        setNextCursor(null);
        setStatus('denied');
        return;
      }
      if (!response.ok) throw new Error('Audit log unavailable');
      const page = (await response.json()) as AuditPage;
      if (controller.signal.aborted) return;
      setEvents((previous) => (request.cursor ? [...previous, ...page.data] : page.data));
      setNextCursor(page.nextCursor);
      setStatus('ready');
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setStatus('error');
    });
    return () => controller.abort();
  }, [request, workspaceId, resourceType]);

  function loadPage(cursor: string) {
    setStatus('loading');
    setRequest({ cursor });
  }

  if (status === 'denied')
    return (
      <p className="text-sm text-rail-subtle" role="alert">
        {deniedMessage}
      </p>
    );
  return (
    <div className="min-w-0 overflow-hidden rounded-rail-panel border border-rail-border bg-rail-surface">
      {events.length > 0 && <EventTable events={events} />}
      {status === 'error' ? (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
          <p role="alert" className="m-0 text-sm text-rail-text">
            Could not load {events.length ? 'older events' : 'the audit log'}.
          </p>
          <Button size="compact" onClick={() => loadPage(request.cursor)}>
            Try again
          </Button>
        </div>
      ) : events.length === 0 ? (
        <p role="status" className="m-0 p-5 text-sm text-rail-subtle">
          {status === 'loading'
            ? 'Loading events…'
            : resourceType
              ? 'No events for this resource type.'
              : 'No audit events yet.'}
        </p>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rail-border px-4 py-3">
          <p role="status" className="m-0 text-xs tabular-nums text-rail-subtle">
            {status === 'loading'
              ? 'Loading older events…'
              : `${events.length} ${events.length === 1 ? 'event' : 'events'} shown`}
          </p>
          {nextCursor && (
            <Button
              size="compact"
              disabled={status === 'loading'}
              onClick={() => loadPage(nextCursor)}
            >
              Load older events
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export function WorkspaceAuditLogPage({ workspaceId }: { workspaceId: string }) {
  const access = useWorkspaceAdminAccess(workspaceId);
  const [resourceType, setResourceType] = useState('');
  return (
    <AppShell page="audit-log" workspaceId={workspaceId}>
      <main id="main-content" data-watchrail-workspace className="w-full min-w-0 pb-12">
        <PageHeader title="Audit log" description="See who changed workspace resources and when." />
        {access.status === 'allowed' ? (
          <section className="mt-6" aria-label="Audit history">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="m-0 text-base font-medium text-rail-text">Recent activity</h2>
              <Select
                aria-label="Filter by resource type"
                controlSize="compact"
                className="sm:max-w-52"
                value={resourceType}
                onChange={(event) => setResourceType(event.target.value)}
              >
                <option value="">All resources</option>
                {Object.entries(resources).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
            <AuditEvents
              key={workspaceId + '/' + resourceType}
              workspaceId={workspaceId}
              resourceType={resourceType}
            />
          </section>
        ) : (
          <div className="mt-6 flex flex-wrap items-center gap-3 text-sm text-rail-subtle">
            <p className="m-0" role={access.status === 'loading' ? 'status' : 'alert'}>
              {access.status === 'loading'
                ? 'Checking workspace access…'
                : access.status === 'error'
                  ? 'Could not check workspace access.'
                  : deniedMessage}
            </p>
            {access.status === 'error' && (
              <Button size="compact" onClick={() => window.location.reload()}>
                Try again
              </Button>
            )}
          </div>
        )}
      </main>
    </AppShell>
  );
}
