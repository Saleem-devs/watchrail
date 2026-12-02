import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseConnection, type DatabaseConnection } from './client.js';
import { migrateDatabase } from './migration.js';
import {
  authUser,
  workspaceAuditEvents,
  workspaceSecrets,
  workspaceSecretAuditEvents,
} from './schema.js';
import {
  appendWorkspaceAuditEvent,
  WorkspaceAuditCursorError,
  WorkspaceAuditRepository,
} from './workspace-audit-repository.js';

describe('workspace audit log', () => {
  let container: StartedPostgreSqlContainer;
  let connection: DatabaseConnection;
  let repo: WorkspaceAuditRepository;
  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:18.0-alpine').start();
    connection = createDatabaseConnection(container.getConnectionUri());
    await migrateDatabase(connection, resolve(process.cwd(), 'drizzle'));
    repo = new WorkspaceAuditRepository(connection.db);
  }, 60_000);
  afterAll(async () => {
    await connection?.pool.end();
    await container?.stop();
  });

  it('paginates timestamp ties and enforces the workspace and resource filter on every page', async () => {
    const organizationId = randomUUID();
    const foreignId = randomUUID();
    const row = {
      organizationId,
      actorId: randomUUID(),
      actorType: 'user' as const,
      resourceType: 'monitor' as const,
      resourceId: randomUUID(),
      action: 'created',
      occurredAt: new Date('2026-11-01T00:00:00.001Z'),
    };
    const ids = Array.from({ length: 4 }, () => randomUUID())
      .sort()
      .reverse();
    await connection.db
      .insert(workspaceAuditEvents)
      .values([
        ...ids.map((id) => ({ ...row, id })),
        { ...row, resourceType: 'api_credential', action: 'revoked' },
        { ...row, organizationId: foreignId },
      ]);
    const options = { limit: 2, resourceType: 'monitor' as const };
    const first = await repo.list(organizationId, options);
    expect(first.items.map((e) => e.id)).toEqual(ids.slice(0, 2));
    const cursor = first.nextCursor!;
    await connection.db
      .insert(workspaceAuditEvents)
      .values({ ...row, occurredAt: new Date('2026-11-01T00:01:00Z') });
    const next = await repo.list(organizationId, { ...options, cursor });
    expect(next.items.map((e) => e.id)).toEqual(ids.slice(2));
    expect(next.nextCursor).toBeNull();
    await expect(repo.list(foreignId, { ...options, cursor })).rejects.toBeInstanceOf(
      WorkspaceAuditCursorError,
    );
    await expect(repo.list(organizationId, { limit: 2, cursor })).rejects.toBeInstanceOf(
      WorkspaceAuditCursorError,
    );
    await expect(
      repo.list(organizationId, { ...options, cursor: 'not-a-cursor' }),
    ).rejects.toBeInstanceOf(WorkspaceAuditCursorError);
    expect((await repo.list(foreignId, options)).items).toHaveLength(1);
  });

  it('commits whitelisted history atomically and preserves identity after deletion', async () => {
    const organizationId = randomUUID();
    const actorId = randomUUID();
    await connection.db
      .insert(authUser)
      .values({ id: actorId, name: 'On-call engineer', email: actorId + '@example.test' });
    const secret = {
      id: randomUUID(),
      organizationId,
      key: 'PAYMENTS',
      description: 'private description',
    };
    await connection.db.insert(workspaceSecrets).values(secret);
    const event = {
      id: randomUUID(),
      organizationId,
      actorId,
      secretId: secret.id,
      action: 'CREATED' as const,
      versionNumber: 1,
    };
    await expect(
      connection.db.transaction(async (tx) => {
        await tx.insert(workspaceSecretAuditEvents).values(event);
        throw new Error('Abort operation');
      }),
    ).rejects.toThrow('Abort operation');
    expect((await repo.list(organizationId, { limit: 10 })).items).toEqual([]);
    await connection.db.insert(workspaceSecretAuditEvents).values(event);
    await connection.db
      .delete(workspaceSecretAuditEvents)
      .where(eq(workspaceSecretAuditEvents.id, event.id));
    await connection.db.delete(workspaceSecrets).where(eq(workspaceSecrets.id, secret.id));
    await connection.db.delete(authUser).where(eq(authUser.id, actorId));
    const { items } = await repo.list(organizationId, { limit: 10 });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      actorId,
      actorName: 'On-call engineer',
      actorType: 'principal',
      actorCredentialId: null,
      resourceId: secret.id,
      resourceName: 'PAYMENTS',
      resourceType: 'secret',
      action: 'created',
    });
    expect(JSON.stringify(items)).not.toContain(secret.description);
    await expect(
      connection.db
        .update(workspaceAuditEvents)
        .set({ resourceName: 'replacement' })
        .where(eq(workspaceAuditEvents.id, items[0]!.id)),
    ).rejects.toMatchObject({ cause: { code: '55000' } });
    await expect(
      connection.db.delete(workspaceAuditEvents).where(eq(workspaceAuditEvents.id, items[0]!.id)),
    ).rejects.toMatchObject({ cause: { code: '55000' } });
  });

  it('retains the acting API key identity and rolls back directly recorded events with the mutation', async () => {
    const organizationId = randomUUID();
    const event = {
      organizationId,
      actorId: randomUUID(),
      actorType: 'api_key' as const,
      actorCredentialId: randomUUID(),
      resourceId: randomUUID(),
      resourceType: 'api_credential' as const,
      action: 'revoked' as const,
    };
    await expect(
      connection.db.transaction(async (tx) => {
        await appendWorkspaceAuditEvent(tx, event);
        throw new Error('Abort operation');
      }),
    ).rejects.toThrow('Abort operation');
    expect((await repo.list(organizationId, { limit: 10 })).items).toHaveLength(0);
    await connection.db.transaction((tx) => appendWorkspaceAuditEvent(tx, event));
    const { items } = await repo.list(organizationId, { limit: 10 });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      actorId: event.actorId,
      actorType: 'api_key',
      actorCredentialId: event.actorCredentialId,
      resourceId: event.resourceId,
      action: 'revoked',
    });
  });
});
