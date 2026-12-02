'use client';

import { authClient } from '../../lib/auth-client';

export function useAuditLogAccess(expectedWorkspaceId?: string) {
  const session = authClient.useSession();
  const member = authClient.useActiveMember();
  const workspaceId = session.data?.session.activeOrganizationId;
  const matches =
    workspaceId &&
    (!expectedWorkspaceId || workspaceId === expectedWorkspaceId) &&
    member.data?.organizationId === workspaceId &&
    member.data.userId === session.data?.user.id;

  if (session.isPending || member.isPending) return { status: 'loading' } as const;
  if (session.error || member.error) return { status: 'error' } as const;
  if (matches && (member.data?.role === 'owner' || member.data?.role === 'admin')) {
    return { status: 'allowed', workspaceId } as const;
  }
  return { status: 'denied' } as const;
}
