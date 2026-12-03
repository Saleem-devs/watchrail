import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AppShell } from './app-shell';

vi.mock('./org-switcher', () => ({
  OrgSwitcher: () => <button type="button">Acme workspace</button>,
}));

const adminAccess = vi.hoisted(() =>
  vi.fn((): { status: string; workspaceId?: string } => ({ status: 'denied' })),
);
vi.mock('../lib/use-workspace-admin-access', () => ({ useWorkspaceAdminAccess: adminAccess }));

describe('AppShell', () => {
  it('links the workspace and project menus to the authorized workspace’s admin pages', async () => {
    const user = userEvent.setup();
    const view = render(
      <AppShell page="projects" workspaceId="org-1">
        Projects
      </AppShell>,
    );
    expect(screen.queryByRole('link', { name: 'Audit log' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Usage' })).toBeNull();
    try {
      adminAccess.mockReturnValue({ status: 'allowed', workspaceId: 'org-1' });
      view.rerender(
        <AppShell page="audit-log" workspaceId="org-1">
          Audit history
        </AppShell>,
      );
      expect(screen.getByRole('link', { name: 'Audit log' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      view.rerender(
        <AppShell page="usage" workspaceId="org-1">
          Workspace usage
        </AppShell>,
      );
      expect(screen.getByRole('link', { name: 'Usage' })).toHaveAttribute('aria-current', 'page');
      expect(screen.getByRole('link', { name: 'Audit log' })).not.toHaveAttribute('aria-current');
      view.rerender(
        <AppShell page="overview" projectId="project-1">
          Project overview
        </AppShell>,
      );
      await user.click(screen.getByRole('button', { name: 'Open workspace navigation' }));
      for (const nav of screen.getAllByRole('navigation', { name: 'Workspace navigation' })) {
        expect(within(nav).getByRole('link', { name: 'Usage' })).toHaveAttribute(
          'href',
          '/workspaces/org-1/usage',
        );
        expect(within(nav).getByRole('link', { name: 'Audit log' })).toHaveAttribute(
          'href',
          '/workspaces/org-1/audit-log',
        );
      }
    } finally {
      adminAccess.mockReturnValue({ status: 'denied' });
    }
  });

  it('marks the current workspace page and keeps creation separate from navigation', () => {
    render(
      <AppShell page="overview" projectId="project-1">
        <main id="main-content">
          <h1>Dashboard</h1>
        </main>
      </AppShell>,
    );

    expect(screen.getByRole('navigation', { name: 'Workspace navigation' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Overview' })[0]).toHaveAttribute(
      'aria-current',
      'page',
    );
    const monitorDisclosure = screen.getAllByRole('button', { name: 'Monitors' })[0]!;
    expect(monitorDisclosure).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('main')).toContainElement(
      screen.getByRole('heading', { name: 'Dashboard' }),
    );
    expect(screen.getAllByRole('main')).toHaveLength(1);
  });

  it('collapses the sidebar directly without removing accessible link names', async () => {
    const user = userEvent.setup();
    render(
      <AppShell page="overview" projectId="project-1">
        <main id="main-content">Overview</main>
      </AppShell>,
    );

    await user.click(screen.getByRole('button', { name: 'Collapse sidebar' }));

    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.getAllByRole('button', { name: 'Monitors' })[0]).toBeInTheDocument();
    expect(window.localStorage.getItem('watchrail.sidebar-collapsed')).toBe('true');
  });

  it('provides a compact mobile navigation disclosure that closes after navigation', async () => {
    const user = userEvent.setup();
    render(
      <AppShell page="organization" projectId="project-1">
        <main id="main-content">
          <p>Settings</p>
        </main>
      </AppShell>,
    );

    const trigger = screen.getByRole('button', { name: 'Open workspace navigation' });
    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('link', { name: 'Organization' })[0]).toHaveAttribute(
      'aria-current',
      'page',
    );
    const mobileNavigation = document
      .getElementById('mobile-workspace-navigation')!
      .querySelector('nav')!;
    await user.click(within(mobileNavigation).getByRole('button', { name: 'Monitors' }));
    await user.click(within(mobileNavigation).getByRole('link', { name: 'All monitors' }));
    expect(screen.getByRole('button', { name: 'Open workspace navigation' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('opens the UI-only workspace search without presenting invented results', async () => {
    const user = userEvent.setup();
    render(
      <AppShell page="overview" projectId="project-1">
        <main id="main-content">Overview</main>
      </AppShell>,
    );

    await user.click(screen.getByRole('button', { name: 'Search Watchrail' }));
    expect(screen.getByRole('dialog', { name: 'Search Watchrail' })).toBeInTheDocument();
    expect(screen.getByText('Workspace-wide search is coming soon.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Close search' }));
    expect(screen.queryByRole('dialog', { name: 'Search Watchrail' })).not.toBeInTheDocument();
  });
});
