'use client';

import { useEffect, useState } from 'react';
import type { WorkspaceUsage } from '@watchrail/domain';
import { ChevronDown } from 'lucide-react';
import { AppShell } from '../../components/app-shell';
import { Button } from '../../components/ui/button';
import { PageHeader } from '../../components/ui/page-header';
import { useWorkspaceAdminAccess } from '../../lib/use-workspace-admin-access';
import { MONITOR_TYPES } from '../monitors/monitor-types';

const number = new Intl.NumberFormat('en');
const date = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });
const clock = new Intl.DateTimeFormat('en-GB', { timeStyle: 'short', timeZone: 'UTC' });
const denied = 'Only workspace owners and admins can view usage.';

function usedCount(used: number, limit: number | null) {
  return limit === null ? number.format(used) : `${number.format(used)} of ${number.format(limit)}`;
}

function UsageRow({ label, detail, value }: { label: string; detail: string; value: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4 px-4 py-3 sm:px-5">
      <dt className="text-sm font-medium text-rail-text">
        {label}
        <span className="mt-1 block text-xs leading-relaxed font-normal text-rail-subtle">
          {detail}
        </span>
      </dt>
      <dd className="m-0 text-right text-sm font-medium tabular-nums text-rail-text">{value}</dd>
    </div>
  );
}

function UsageSummary({ usage }: { usage: WorkspaceUsage }) {
  const { monitors, teamSeats, deliveries, history } = usage;
  const asOf = new Date(usage.asOf);
  const start = new Date(usage.period.startsAt);
  const through = new Date(Math.min(asOf.getTime(), Date.parse(usage.period.endsAt) - 1));
  return (
    <>
      <div className="mt-6 mb-3 text-xs text-rail-subtle">
        As of{' '}
        <time dateTime={usage.asOf}>
          {date.format(asOf)}, {clock.format(asOf)} UTC
        </time>
      </div>
      <div className="grid min-w-0 divide-y divide-rail-border rounded-rail-panel border border-rail-border bg-rail-surface lg:grid-cols-2 lg:divide-x lg:divide-y-0">
        <section aria-labelledby="usage-monitors" className="min-w-0 p-4 sm:p-5">
          <h2 id="usage-monitors" className="m-0 text-base font-medium text-rail-text">
            Monitors
          </h2>
          <p className="mt-2 mb-1 text-2xl font-medium tracking-tight tabular-nums text-rail-text">
            {usedCount(monitors.total, monitors.limit)}
          </p>
          <p className="m-0 text-xs leading-relaxed text-rail-subtle">
            Enabled and paused monitors across all projects.
            {monitors.limit === null && ' No workspace limit is configured.'}
          </p>
          <details className="group mt-4 border-t border-rail-border">
            <summary className="flex min-h-10 w-fit cursor-pointer list-none items-center gap-2 rounded-rail-control text-sm font-medium text-rail-subtle hover:text-rail-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rail-accent [&::-webkit-details-marker]:hidden">
              Monitor types
              <ChevronDown className="size-4 group-open:rotate-180" aria-hidden="true" />
            </summary>
            <dl className="m-0 grid gap-2 pt-2 sm:grid-cols-2 sm:gap-x-8">
              {MONITOR_TYPES.map(({ type, label }) => (
                <div key={type} className="flex justify-between gap-3 text-sm">
                  <dt className="text-rail-subtle">{label}</dt>
                  <dd className="m-0 tabular-nums text-rail-text">
                    {number.format(monitors.byType[type])}
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        </section>
        <section aria-labelledby="usage-deliveries" className="min-w-0 p-4 sm:p-5">
          <h2 id="usage-deliveries" className="m-0 text-base font-medium text-rail-text">
            Notifications delivered
          </h2>
          <p className="mt-2 mb-1 text-2xl font-medium tracking-tight tabular-nums text-rail-text">
            {number.format(deliveries.total)}
          </p>
          <p className="m-0 text-xs leading-relaxed text-rail-subtle">
            Month to date · {date.formatRange(start, through)} UTC
          </p>
          <dl className="mt-4 mb-0 grid gap-2 border-t border-rail-border pt-3 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-rail-subtle">Notification channels</dt>
              <dd className="m-0 tabular-nums text-rail-text">
                {number.format(deliveries.channels)}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-rail-subtle">Status-page updates</dt>
              <dd className="m-0 tabular-nums text-rail-text">
                {number.format(deliveries.statusPageUpdates)}
              </dd>
            </div>
          </dl>
          <p className="mt-3 mb-0 text-xs leading-relaxed text-rail-subtle">
            Each successful delivery counts once, including after a retry.
          </p>
        </section>
      </div>
      <div className="mt-7 grid items-start gap-7 lg:grid-cols-2 lg:gap-4">
        <section aria-labelledby="usage-resources">
          <h2 id="usage-resources" className="mt-0 mb-3 text-base font-medium text-rail-text">
            Workspace resources
          </h2>
          <dl className="m-0 divide-y divide-rail-border rounded-rail-panel border border-rail-border bg-rail-surface">
            <UsageRow
              label="Team seats"
              detail="Current workspace members."
              value={usedCount(teamSeats.used, teamSeats.limit)}
            />
            <UsageRow
              label="Probe locations"
              detail="Active custom locations in this workspace."
              value={number.format(usage.probeLocations)}
            />
            <UsageRow
              label="Status-page subscribers"
              detail="Confirmed email subscriptions, counted per page."
              value={number.format(usage.subscribers)}
            />
          </dl>
        </section>
        <section aria-labelledby="usage-history">
          <h2 id="usage-history" className="mt-0 mb-3 text-base font-medium text-rail-text">
            History limits
          </h2>
          <dl className="m-0 divide-y divide-rail-border rounded-rail-panel border border-rail-border bg-rail-surface">
            <UsageRow
              label="Resolved incidents"
              detail="How long resolved incidents appear on a public status page."
              value={`${number.format(history.resolvedIncidentDays)} days`}
            />
            <UsageRow
              label="DNS record changes"
              detail="Confirmed changes kept per DNS monitor."
              value={number.format(history.dnsChangesPerMonitor)}
            />
          </dl>
        </section>
      </div>
    </>
  );
}

type UsageResult =
  { status: 'loading' | 'denied' | 'error' } | { status: 'ready'; data: WorkspaceUsage };

function UsageData({ workspaceId }: { workspaceId: string }) {
  const [result, setResult] = useState<UsageResult>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const response = await fetch(`/api/usage?${new URLSearchParams({ workspaceId })}`, {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if ([401, 403, 404].includes(response.status)) {
        setResult({ status: 'denied' });
        return;
      }
      if (!response.ok) throw new Error('Usage unavailable');
      const { data } = (await response.json()) as { data: WorkspaceUsage };
      if (!controller.signal.aborted) setResult({ status: 'ready', data });
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setResult({ status: 'error' });
    });
    return () => controller.abort();
  }, [workspaceId, attempt]);

  if (result.status === 'ready') return <UsageSummary usage={result.data} />;
  return (
    <div className="mt-6 flex flex-wrap items-center gap-3 text-sm text-rail-subtle">
      <p className="m-0" role={result.status === 'loading' ? 'status' : 'alert'}>
        {result.status === 'loading'
          ? 'Loading usage…'
          : result.status === 'denied'
            ? denied
            : 'Could not load workspace usage.'}
      </p>
      {result.status === 'error' && (
        <Button
          size="compact"
          onClick={() => {
            setResult({ status: 'loading' });
            setAttempt((previous) => previous + 1);
          }}
        >
          Try again
        </Button>
      )}
    </div>
  );
}

export function WorkspaceUsagePage({ workspaceId }: { workspaceId: string }) {
  const access = useWorkspaceAdminAccess(workspaceId);
  return (
    <AppShell page="usage" workspaceId={workspaceId}>
      <main id="main-content" data-watchrail-workspace className="w-full min-w-0 pb-12">
        <PageHeader
          title="Usage"
          description="Resource counts, limits, and notification deliveries for this workspace."
        />
        {access.status === 'allowed' ? (
          <UsageData key={workspaceId} workspaceId={workspaceId} />
        ) : (
          <div className="mt-6 flex flex-wrap items-center gap-3 text-sm text-rail-subtle">
            <p className="m-0" role={access.status === 'loading' ? 'status' : 'alert'}>
              {access.status === 'loading'
                ? 'Checking workspace access…'
                : access.status === 'error'
                  ? 'Could not check workspace access.'
                  : denied}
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
