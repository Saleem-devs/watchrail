import { and, desc, eq, sql } from 'drizzle-orm';
import type { WatchrailDatabase } from './client.js';
import { authUser, workspaceAuditEvents } from './schema.js';
import type { WorkspaceAuditResourceType } from './workspace-audit-types.js';
export * from './workspace-audit-types.js';

type Transaction = Parameters<Parameters<WatchrailDatabase['transaction']>[0]>[0];

export type WorkspaceAuditActor =
  | { actorType: 'user' | 'principal' | 'development'; actorId: string; actorCredentialId?: never }
  | { actorType: 'api_key'; actorId: string; actorCredentialId: string };

type DirectAuditAction =
  | {
      resourceType: 'monitor';
      action: 'created' | 'renamed' | 'updated' | 'paused' | 'resumed' | 'archived';
    }
  | { resourceType: 'api_credential'; action: 'created' | 'revoked' };

export async function appendWorkspaceAuditEvent(
  tx: Transaction,
  event: WorkspaceAuditActor &
    DirectAuditAction & {
      organizationId: string;
      resourceId: string;
      resourceName?: string | null;
      projectId?: string | null;
    },
): Promise<void> {
  // Copy only display fields. A credential or monitor record must never become the audit payload.
  await tx.insert(workspaceAuditEvents).values({
    organizationId: event.organizationId,
    actorId: event.actorId,
    actorType: event.actorType,
    actorCredentialId: event.actorCredentialId ?? null,
    actorName: sql`(select ${authUser.name} from ${authUser} where ${authUser.id} = ${event.actorId})`,
    action: event.action,
    resourceType: event.resourceType,
    resourceId: event.resourceId,
    resourceName: event.resourceName ?? null,
    projectId: event.projectId ?? null,
  });
}

export class WorkspaceAuditCursorError extends Error {
  constructor() {
    super('Invalid workspace audit cursor.');
  }
}

interface Cursor {
  organizationId: string;
  resourceType: WorkspaceAuditResourceType | null;
  occurredAt: string;
  id: string;
}

function decodeCursor(
  value: string,
  organizationId: string,
  resourceType: WorkspaceAuditResourceType | null,
) {
  try {
    if (value.length > 512 || !/^[A-Za-z0-9_-]+$/.test(value))
      throw new WorkspaceAuditCursorError();
    const cursor = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as Partial<Cursor>;
    if (
      cursor.organizationId !== organizationId ||
      cursor.resourceType !== resourceType ||
      typeof cursor.occurredAt !== 'string' ||
      !/^(?!0000)[0-9]{4}-/.test(cursor.occurredAt) ||
      new Date(cursor.occurredAt).toISOString() !== cursor.occurredAt ||
      typeof cursor.id !== 'string' ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(cursor.id)
    )
      throw new WorkspaceAuditCursorError();
    return { occurredAt: cursor.occurredAt, id: cursor.id };
  } catch {
    throw new WorkspaceAuditCursorError();
  }
}

export class WorkspaceAuditRepository {
  constructor(private readonly db: WatchrailDatabase) {}

  async list(
    organizationId: string,
    query: { limit: number; cursor?: string; resourceType?: WorkspaceAuditResourceType },
  ) {
    const { limit, resourceType } = query;
    if (!Number.isInteger(limit) || limit < 1 || limit > 100)
      throw new RangeError('Audit page size must be between 1 and 100.');
    const cursor =
      query.cursor === undefined
        ? null
        : decodeCursor(query.cursor, organizationId, resourceType ?? null);
    const t = workspaceAuditEvents;
    const rows = await this.db
      .select({
        id: t.id,
        occurredAt: t.occurredAt,
        actorId: t.actorId,
        actorName: t.actorName,
        actorType: t.actorType,
        actorCredentialId: t.actorCredentialId,
        action: t.action,
        resourceType: t.resourceType,
        resourceId: t.resourceId,
        resourceName: t.resourceName,
        projectId: t.projectId,
      })
      .from(t)
      .where(
        and(
          eq(t.organizationId, organizationId),
          resourceType === undefined ? undefined : eq(t.resourceType, resourceType),
          cursor
            ? sql`(${t.occurredAt}, ${t.id}) < (${cursor.occurredAt}::timestamptz, ${cursor.id}::uuid)`
            : undefined,
        ),
      )
      .orderBy(desc(t.occurredAt), desc(t.id))
      .limit(limit + 1);
    const items = rows.slice(0, limit);
    const last = items.at(-1);
    const nextCursor =
      last && rows.length > limit
        ? Buffer.from(
            JSON.stringify({
              organizationId,
              resourceType: resourceType ?? null,
              occurredAt: last.occurredAt.toISOString(),
              id: last.id,
            } satisfies Cursor),
          ).toString('base64url')
        : null;
    return { items, nextCursor };
  }
}
