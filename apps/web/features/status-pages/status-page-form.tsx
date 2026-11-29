'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  STATUS_PAGE_THEMES,
  isStatusPageFaviconUrl,
  type StatusPageTheme,
} from '@watchrail/domain';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { AppShell } from '../../components/app-shell';
import { actionClassName, Button } from '../../components/ui/button';
import { Checkbox, Input } from '../../components/ui/form-control';
import { Form } from '../../components/ui/form';
import { PageHeader } from '../../components/ui/page-header';
import { apiErrorMessage, loadStatusPage, loadStatusPageMonitors } from './status-page-api';
import { publicMonitorState } from './status-page-status';
import type {
  StatusPageApiError,
  StatusPageComponentDraft,
  StatusPageMonitor,
  WorkspaceStatusPage,
} from './types';

function monitorTarget(monitor: StatusPageMonitor): string {
  if (monitor.configuration.type === 'TCP') {
    return `${monitor.configuration.host}:${monitor.configuration.port}`;
  }
  if (monitor.configuration.type === 'DNS') {
    return `${monitor.configuration.recordType} ${monitor.configuration.name}`;
  }
  if (monitor.configuration.type === 'ICMP') {
    return monitor.configuration.host;
  }
  if (monitor.configuration.type === 'API_WORKFLOW') {
    return `${monitor.configuration.workflow.steps.length} ordered HTTP steps`;
  }
  return monitor.url;
}

const themeLabels: Record<StatusPageTheme, string> = {
  system: 'System',
  light: 'Light',
  dark: 'Dark',
};
const formId = 'status-page-form';

export function StatusPageForm({
  mode,
  statusPageId,
  projectId,
}: {
  mode: 'create' | 'edit';
  statusPageId?: string;
  projectId?: string | undefined;
}) {
  const router = useRouter();
  const [page, setPage] = useState<WorkspaceStatusPage>();
  const [monitors, setMonitors] = useState<StatusPageMonitor[]>([]);
  const [name, setName] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [faviconUrl, setFaviconUrl] = useState('');
  const [theme, setTheme] = useState<StatusPageTheme>('system');
  const [faviconInvalid, setFaviconInvalid] = useState(false);
  const faviconInput = useRef<HTMLInputElement>(null);
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [components, setComponents] = useState<StatusPageComponentDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string>();
  const [error, setError] = useState<string>();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(undefined);
    try {
      const [loadedMonitors, loadedPage] = await Promise.all([
        loadStatusPageMonitors(projectId),
        mode === 'edit' && statusPageId ? loadStatusPage(statusPageId) : Promise.resolve(undefined),
      ]);
      setMonitors(loadedMonitors);
      if (loadedPage) {
        setPage(loadedPage);
        setName(loadedPage.name);
        setLogoUrl(loadedPage.logoUrl ?? '');
        setFaviconUrl(loadedPage.faviconUrl ?? '');
        setTheme(loadedPage.theme ?? 'system');
        setSlug(loadedPage.slug);
        setSlugEdited(true);
        setComponents(
          [...loadedPage.components]
            .sort((left, right) => left.position - right.position)
            .map(({ monitorId, displayName, groupName }) => ({
              monitorId,
              displayName,
              groupName: groupName ?? '',
            })),
        );
      }
    } catch (loadError) {
      setLoadError(
        loadError instanceof Error ? loadError.message : 'Could not load status-page setup.',
      );
    } finally {
      setLoading(false);
    }
  }, [mode, projectId, statusPageId]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const selectedIds = useMemo(
    () => new Set(components.map((component) => component.monitorId)),
    [components],
  );

  function updateName(value: string): void {
    setName(value);
    if (!slugEdited) setSlug(slugFromName(value));
  }

  function toggleMonitor(monitor: StatusPageMonitor): void {
    setComponents((current) =>
      current.some((component) => component.monitorId === monitor.id)
        ? current.filter((component) => component.monitorId !== monitor.id)
        : [...current, { monitorId: monitor.id, displayName: monitor.name, groupName: '' }],
    );
  }

  function updateDisplayName(monitorId: string, displayName: string): void {
    setComponents((current) =>
      current.map((component) =>
        component.monitorId === monitorId ? { ...component, displayName } : component,
      ),
    );
  }

  function updateGroupName(monitorId: string, groupName: string): void {
    setComponents((current) =>
      current.map((component) =>
        component.monitorId === monitorId ? { ...component, groupName } : component,
      ),
    );
  }

  function moveComponent(index: number, direction: -1 | 1): void {
    setComponents((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      const item = next[index];
      const replacement = next[target];
      if (!item || !replacement) return current;
      next[index] = replacement;
      next[target] = item;
      return next;
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(undefined);
    // Omit unchanged icons from PATCH, including legacy paths that now use the fallback.
    const favicon =
      mode === 'edit' && faviconUrl === (page?.faviconUrl ?? '')
        ? undefined
        : faviconUrl.trim() || null;
    if (favicon && !isStatusPageFaviconUrl(favicon)) {
      setFaviconInvalid(true);
      faviconInput.current?.focus();
      return;
    }
    setSubmitting(true);
    const settings = { name, slug, logoUrl: logoUrl.trim() || null, faviconUrl: favicon, theme };
    const payloadComponents = components.map((component, position) => ({
      ...component,
      groupName: component.groupName.trim() || null,
      position,
    }));
    try {
      let savedPage: WorkspaceStatusPage;
      if (mode === 'create') {
        const response = await fetch(
          `/api/status-pages${projectId ? `?projectId=${encodeURIComponent(projectId)}` : ''}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({
              ...settings,
              published: false,
              components: payloadComponents,
            }),
          },
        );
        const body = (await response.json()) as { data?: WorkspaceStatusPage } & StatusPageApiError;
        if (!response.ok || !body.data) {
          throw new Error(apiErrorMessage(body, 'Could not create status page.'));
        }
        savedPage = body.data;
      } else {
        if (!statusPageId) throw new Error('Status page identifier is missing.');
        const settingsResponse = await fetch(`/api/status-pages/${statusPageId}/settings`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(settings),
        });
        const settingsBody = (await settingsResponse.json()) as {
          data?: WorkspaceStatusPage;
        } & StatusPageApiError;
        if (!settingsResponse.ok || !settingsBody.data) {
          throw new Error(apiErrorMessage(settingsBody, 'Could not update status-page settings.'));
        }
        const componentsResponse = await fetch(`/api/status-pages/${statusPageId}/components`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ components: payloadComponents }),
        });
        const componentsBody = (await componentsResponse.json()) as {
          data?: WorkspaceStatusPage;
        } & StatusPageApiError;
        if (!componentsResponse.ok || !componentsBody.data) {
          throw new Error(apiErrorMessage(componentsBody, 'Could not update public components.'));
        }
        savedPage = componentsBody.data;
      }
      router.push(`${projectId ? `/projects/${projectId}` : ''}/status-pages/${savedPage.id}`);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Could not save status page.');
    } finally {
      setSubmitting(false);
    }
  }

  const projectBase = projectId ? `/projects/${projectId}` : '';
  const cancelHref = page
    ? `${projectBase}/status-pages/${page.id}`
    : `${projectBase}/status-pages`;

  return (
    <AppShell page="status-pages" projectId={projectId}>
      <main id="main-content" data-watchrail-workspace className="w-full min-w-0 pb-16">
        <PageHeader
          title={mode === 'create' ? 'Create status page' : 'Edit status page'}
          description="Choose what customers can see. Private diagnostics and monitor configuration remain inside Watchrail."
          backLink={{
            href: cancelHref,
            label: page ? 'Back to status page' : 'Back to status pages',
          }}
          actions={
            <>
              <Link href={cancelHref} className={actionClassName({ variant: 'quiet' })}>
                Cancel
              </Link>
              <Button
                type="submit"
                form={formId}
                variant="primary"
                disabled={loading || Boolean(loadError) || submitting}
              >
                {submitting ? 'Saving…' : mode === 'create' ? 'Save draft' : 'Save changes'}
              </Button>
            </>
          }
        />

        {loading ? (
          <div className="grid min-h-64 place-items-center text-sm text-rail-muted" role="status">
            Loading status-page setup…
          </div>
        ) : loadError ? (
          <section
            className="mt-6 rounded-rail-panel border border-rail-border bg-rail-surface px-5 py-12 text-center"
            role="alert"
          >
            <h2 className="m-0 text-base font-medium text-rail-text">
              Status-page setup is unavailable
            </h2>
            <p className="mx-auto mt-2 mb-4 max-w-md text-sm leading-6 text-rail-subtle">
              {loadError}
            </p>
            <Button onClick={() => void load()}>Try again</Button>
          </section>
        ) : (
          <Form
            id={formId}
            className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]"
            onSubmit={submit}
          >
            <div className="min-w-0 overflow-hidden rounded-rail-panel border border-rail-border bg-rail-surface">
              <section className="p-5 sm:p-6" aria-labelledby="status-page-details">
                <h2 id="status-page-details" className="m-0 text-base font-medium text-rail-text">
                  Page details
                </h2>
                <p className="mt-1 mb-5 text-sm text-rail-subtle">
                  Name the page and reserve a stable public URL.
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="grid gap-2 text-sm font-medium text-rail-text">
                    Name
                    <Input
                      name="name"
                      required
                      maxLength={100}
                      value={name}
                      onChange={(event) => updateName(event.target.value)}
                      placeholder="Customer-facing service status"
                    />
                  </label>
                  <label className="grid gap-2 text-sm font-medium text-rail-text">
                    Public slug
                    <Input
                      name="slug"
                      required
                      minLength={3}
                      maxLength={63}
                      pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                      value={slug}
                      onChange={(event) => {
                        setSlugEdited(true);
                        setSlug(event.target.value.toLowerCase());
                      }}
                      placeholder="service-status"
                      aria-describedby="status-page-url-preview"
                    />
                  </label>
                </div>
                <p id="status-page-url-preview" className="mt-3 mb-0 text-xs text-rail-muted">
                  Public URL: /status/{slug || 'service-status'}
                </p>
              </section>

              <section
                className="border-t border-rail-border p-5 sm:p-6"
                aria-labelledby="page-appearance"
              >
                <h2 id="page-appearance" className="m-0 text-base font-medium text-rail-text">
                  Appearance
                </h2>
                <div className="mt-5 grid items-start gap-4 sm:grid-cols-2">
                  <div className="grid gap-2">
                    <label
                      htmlFor="status-page-logo"
                      className="text-sm font-medium text-rail-text"
                    >
                      Brand logo URL
                    </label>
                    <Input
                      id="status-page-logo"
                      name="logoUrl"
                      type={logoUrl.startsWith('/') ? 'text' : 'url'}
                      inputMode="url"
                      autoCapitalize="none"
                      spellCheck={false}
                      maxLength={2048}
                      value={logoUrl}
                      onChange={(event) => setLogoUrl(event.target.value)}
                      aria-describedby="status-page-logo-help"
                    />
                    <p id="status-page-logo-help" className="m-0 text-xs text-rail-muted">
                      Optional. Appears next to the page name.
                    </p>
                  </div>
                  <div className="grid gap-2">
                    <label
                      htmlFor="status-page-favicon"
                      className="text-sm font-medium text-rail-text"
                    >
                      Favicon URL
                    </label>
                    <Input
                      id="status-page-favicon"
                      name="faviconUrl"
                      ref={faviconInput}
                      inputMode="url"
                      autoCapitalize="none"
                      spellCheck={false}
                      maxLength={2048}
                      value={faviconUrl}
                      onChange={(event) => {
                        setFaviconUrl(event.target.value);
                        setFaviconInvalid(false);
                      }}
                      aria-invalid={faviconInvalid || undefined}
                      aria-describedby={
                        faviconInvalid ? 'status-page-favicon-error' : 'status-page-favicon-help'
                      }
                    />
                    {faviconInvalid ? (
                      <p
                        id="status-page-favicon-error"
                        role="alert"
                        className="m-0 text-xs text-rail-danger"
                      >
                        Enter an HTTPS URL without credentials or a path such as
                        /status-favicons/icon.png.
                      </p>
                    ) : (
                      <p id="status-page-favicon-help" className="m-0 text-xs text-rail-muted">
                        Use a public HTTPS image or a file such as /status-favicons/icon.png.
                      </p>
                    )}
                  </div>
                </div>
                <fieldset
                  className="m-0 mt-5 min-w-0 border-0 p-0"
                  aria-describedby="status-page-theme-help"
                >
                  <legend className="p-0 text-sm font-medium text-rail-text">Theme</legend>
                  <p id="status-page-theme-help" className="mt-1 mb-3 text-xs text-rail-muted">
                    System follows each visitor’s device preference.
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {STATUS_PAGE_THEMES.map((value) => (
                      <label
                        key={value}
                        className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-rail-control border border-rail-border bg-rail-input px-3 py-2 text-sm text-rail-text has-[:checked]:border-rail-selected-border has-[:checked]:bg-rail-selected"
                      >
                        <Input
                          type="radio"
                          name="theme"
                          value={value}
                          checked={theme === value}
                          onChange={() => setTheme(value)}
                          className="m-0 size-4 accent-rail-accent"
                        />
                        {themeLabels[value]}
                      </label>
                    ))}
                  </div>
                </fieldset>
              </section>

              <section
                className="border-t border-rail-border p-5 sm:p-6"
                aria-labelledby="public-components"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 id="public-components" className="m-0 text-base font-medium text-rail-text">
                      Public components
                    </h2>
                    <p className="mt-1 mb-0 text-sm text-rail-subtle">
                      Select monitors, rename them for customers, and set their display order.
                    </p>
                  </div>
                  <span className="text-xs tabular-nums text-rail-muted">
                    {components.length} selected
                  </span>
                </div>

                {monitors.length === 0 ? (
                  <p className="mt-5 rounded-rail-control border border-dashed border-rail-border-strong px-4 py-3 text-sm text-rail-subtle">
                    Create a monitor before adding public components.
                  </p>
                ) : (
                  <div className="mt-5 divide-y divide-rail-border border-y border-rail-border">
                    {monitors.map((monitor) => {
                      const checked = selectedIds.has(monitor.id);
                      const componentIndex = components.findIndex(
                        (component) => component.monitorId === monitor.id,
                      );
                      const component = components[componentIndex];
                      return (
                        <div key={monitor.id} className="py-4 first:pt-3 last:pb-3">
                          <label className="flex min-h-11 cursor-pointer items-start gap-3">
                            <Checkbox
                              checked={checked}
                              onChange={() => toggleMonitor(monitor)}
                              className="mt-0.5"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium text-rail-text">
                                {monitor.name}
                              </span>
                              <span className="mt-0.5 block truncate text-xs text-rail-muted">
                                {monitorTarget(monitor)}
                              </span>
                            </span>
                            <span
                              className={`shrink-0 text-xs ${publicMonitorState(monitor).className}`}
                            >
                              {publicMonitorState(monitor).label}
                            </span>
                          </label>
                          {checked && component ? (
                            <div className="mt-3 grid gap-3 pl-7 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
                              <label className="grid gap-1.5 text-xs font-medium text-rail-subtle">
                                Public display name
                                <Input
                                  required
                                  maxLength={100}
                                  value={component.displayName}
                                  onChange={(event) =>
                                    updateDisplayName(monitor.id, event.target.value)
                                  }
                                  controlSize="compact"
                                />
                              </label>
                              <label className="grid gap-1.5 text-xs font-medium text-rail-subtle">
                                Group
                                <Input
                                  maxLength={100}
                                  value={component.groupName}
                                  onChange={(event) =>
                                    updateGroupName(monitor.id, event.target.value)
                                  }
                                  controlSize="compact"
                                  placeholder="Services"
                                />
                              </label>
                              <div
                                className="flex items-center gap-1"
                                aria-label={`Order ${component.displayName}`}
                              >
                                <Button
                                  size="compact"
                                  aria-label={`Move ${component.displayName} up`}
                                  disabled={componentIndex === 0}
                                  onClick={() => moveComponent(componentIndex, -1)}
                                >
                                  <ArrowIcon direction="up" />
                                </Button>
                                <Button
                                  size="compact"
                                  aria-label={`Move ${component.displayName} down`}
                                  disabled={componentIndex === components.length - 1}
                                  onClick={() => moveComponent(componentIndex, 1)}
                                >
                                  <ArrowIcon direction="down" />
                                </Button>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            <aside
              className="self-start rounded-rail-panel border border-rail-border bg-rail-surface xl:sticky xl:top-20"
              aria-labelledby="composition-preview"
            >
              <div className="border-b border-rail-border p-5">
                <h2 id="composition-preview" className="m-0 text-base font-medium text-rail-text">
                  Public composition
                </h2>
                <p className="mt-1 mb-0 text-sm text-rail-subtle">
                  A draft summary of the services customers will see.
                </p>
              </div>
              <div data-status-theme={theme} className="rounded-b-rail-panel bg-rail-surface p-5">
                <p className="m-0 text-sm font-medium text-rail-text">
                  {name || 'Untitled status page'}
                </p>
                <p className="mt-1 mb-5 text-xs text-rail-muted">
                  /status/{slug || 'service-status'}
                </p>
                {components.length === 0 ? (
                  <p className="m-0 rounded-rail-control bg-rail-sidebar px-3 py-3 text-sm text-rail-subtle">
                    Select at least one monitor to make this page useful.
                  </p>
                ) : (
                  <div className="grid gap-5">
                    {groupDraftComponents(components).map((group) => (
                      <section key={group.name}>
                        <h3 className="m-0 text-xs font-medium text-rail-muted">{group.name}</h3>
                        <ol className="m-0 mt-2 list-none divide-y divide-rail-border p-0">
                          {group.components.map((component) => {
                            const monitor = monitors.find(
                              (item) => item.id === component.monitorId,
                            );
                            const state = publicMonitorState(monitor);
                            return (
                              <li
                                key={component.monitorId}
                                className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
                              >
                                <span className="min-w-0 truncate text-sm text-rail-text">
                                  {component.displayName || monitor?.name || 'Unnamed component'}
                                </span>
                                <span className={`shrink-0 text-xs font-medium ${state.className}`}>
                                  {state.label}
                                </span>
                              </li>
                            );
                          })}
                        </ol>
                      </section>
                    ))}
                  </div>
                )}
              </div>
            </aside>

            {error ? (
              <div
                className="xl:col-span-2 rounded-rail-control border border-rail-danger/30 bg-rail-danger/8 px-4 py-3 text-sm text-rail-danger"
                role="alert"
              >
                {error} Review the page details and try again.
              </div>
            ) : null}
          </Form>
        )}
      </main>
    </AppShell>
  );
}

function groupDraftComponents(components: StatusPageComponentDraft[]) {
  const groups = new Map<string, StatusPageComponentDraft[]>();
  for (const component of components) {
    const name = component.groupName.trim() || 'Services';
    const collection = groups.get(name) ?? [];
    collection.push(component);
    groups.set(name, collection);
  }
  return [...groups].map(([name, groupedComponents]) => ({ name, components: groupedComponents }));
}

function slugFromName(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63);
}

function ArrowIcon({ direction }: { direction: 'up' | 'down' }) {
  const Icon = direction === 'up' ? ChevronUp : ChevronDown;
  return <Icon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />;
}
