import { StatusPageManagement } from '../../../../../features/status-pages/status-page-management';

export default async function ProjectStatusPageRoute({
  params,
}: {
  params: Promise<{ projectId: string; statusPageId: string }>;
}) {
  const { projectId, statusPageId } = await params;
  const primary = process.env.FRONTEND_URL?.split(',')[0]?.trim() || 'http://localhost:3010';
  return (
    <StatusPageManagement
      projectId={projectId}
      statusPageId={statusPageId}
      publicOrigin={new URL(primary).origin}
    />
  );
}
