import { WorkspaceUsagePage } from '../../../../features/workspace-usage/workspace-usage-page';

export default async function WorkspaceUsageRoute({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  return <WorkspaceUsagePage key={workspaceId} workspaceId={workspaceId} />;
}
