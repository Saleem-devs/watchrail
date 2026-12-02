import { WorkspaceAuditLogPage } from '../../../../features/audit-log/workspace-audit-log-page';

export default async function WorkspaceAuditLogRoute({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  return <WorkspaceAuditLogPage key={workspaceId} workspaceId={workspaceId} />;
}
