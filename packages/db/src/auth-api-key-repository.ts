import { and, desc, eq, gt, isNull, or } from 'drizzle-orm';
import type { WatchrailDatabase } from './client.js';
import {
  appendWorkspaceAuditEvent,
  type WorkspaceAuditActor,
} from './workspace-audit-repository.js';
import { authApiKey, authMember } from './schema.js';

export interface AuthApiKeyIdentity {
  id: string;
  userId: string;
  organizationId: string;
  role: string;
  permissions: string | null;
}

export class AuthApiKeyRepository {
  constructor(private readonly db: WatchrailDatabase) {}

  async create(
    input: {
      name: string;
      keyHash: string;
      start: string;
      prefix: string;
      userId: string;
      organizationId: string;
      permissions: string;
      expiresAt: Date | null;
    },
    actor: WorkspaceAuditActor,
  ) {
    return this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(authApiKey)
        .values({
          ...input,
          key: input.keyHash,
          enabled: true,
        })
        .returning();
      if (!created) throw new Error('PostgreSQL did not return the created API credential.');
      await appendWorkspaceAuditEvent(tx, {
        ...actor,
        organizationId: input.organizationId,
        action: 'created',
        resourceType: 'api_credential',
        resourceId: created.id,
        resourceName: created.name,
      });
      return created;
    });
  }

  list(organizationId: string) {
    return this.db
      .select()
      .from(authApiKey)
      .where(eq(authApiKey.organizationId, organizationId))
      .orderBy(desc(authApiKey.createdAt));
  }

  async revoke(organizationId: string, id: string, actor: WorkspaceAuditActor): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const scoped = and(eq(authApiKey.organizationId, organizationId), eq(authApiKey.id, id));
      const [record] = await tx
        .select({ enabled: authApiKey.enabled, name: authApiKey.name })
        .from(authApiKey)
        .where(scoped)
        .for('update');
      if (!record) return false;
      if (record.enabled === false) return true;

      await tx.update(authApiKey).set({ enabled: false, updatedAt: new Date() }).where(scoped);
      await appendWorkspaceAuditEvent(tx, {
        ...actor,
        organizationId,
        resourceType: 'api_credential',
        resourceId: id,
        resourceName: record.name,
        action: 'revoked',
      });
      return true;
    });
  }

  async authenticate(keyHash: string, now = new Date()): Promise<AuthApiKeyIdentity | null> {
    const [identity] = await this.db
      .select({
        id: authApiKey.id,
        userId: authApiKey.userId,
        organizationId: authApiKey.organizationId,
        role: authMember.role,
        permissions: authApiKey.permissions,
      })
      .from(authApiKey)
      .innerJoin(
        authMember,
        and(
          eq(authMember.userId, authApiKey.userId),
          eq(authMember.organizationId, authApiKey.organizationId),
        ),
      )
      .where(
        and(
          eq(authApiKey.key, keyHash),
          eq(authApiKey.enabled, true),
          or(isNull(authApiKey.expiresAt), gt(authApiKey.expiresAt, now)),
        ),
      )
      .limit(1);
    return identity ?? null;
  }
}
