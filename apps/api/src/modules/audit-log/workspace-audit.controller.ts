import {
  BadRequestException,
  Controller,
  Get,
  Header,
  Inject,
  NotFoundException,
  Query,
  Req,
} from '@nestjs/common';
import {
  WORKSPACE_AUDIT_RESOURCE_TYPES,
  WorkspaceAuditCursorError,
  WorkspaceAuditRepository,
} from '@watchrail/db';
import { z } from 'zod';
import { RequirePermission } from '../../auth/auth.guard.js';
import { PERMISSIONS } from '../../auth/permissions.js';
import type { RequestWithContext } from '../../auth/request-context.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';

const auditQuery = z
  .object({
    workspaceId: z.uuid().optional(),
    cursor: z.string().min(1).max(512).optional(),
    limit: z
      .string()
      .regex(/^[1-9][0-9]{0,2}$/u)
      .transform(Number)
      .pipe(z.number().max(100))
      .default(25),
    resourceType: z.enum(WORKSPACE_AUDIT_RESOURCE_TYPES).optional(),
  })
  .strict();

@Controller('audit-log')
export class WorkspaceAuditController {
  constructor(@Inject(WorkspaceAuditRepository) private readonly audit: WorkspaceAuditRepository) {}

  @Get()
  @RequirePermission(PERMISSIONS.AUDIT_READ)
  @Header('Cache-Control', 'private, no-store')
  async list(
    @Req() request: RequestWithContext,
    @Query(new ZodValidationPipe(auditQuery, 'query')) query: z.output<typeof auditQuery>,
  ) {
    const { organizationId } = request.watchrailContext;
    if (query.workspaceId && query.workspaceId.toLowerCase() !== organizationId.toLowerCase()) {
      throw new NotFoundException('Workspace not found.');
    }

    try {
      const { items, nextCursor } = await this.audit.list(organizationId, {
        limit: query.limit,
        ...(query.cursor && { cursor: query.cursor }),
        ...(query.resourceType && { resourceType: query.resourceType }),
      });
      return {
        data: items.map((event) => ({
          id: event.id,
          occurredAt: event.occurredAt.toISOString(),
          action: event.action,
          actorType: event.actorType,
          actorId: event.actorId,
          actorLabel: event.actorName?.trim() || null,
          actorCredentialId: event.actorCredentialId,
          resourceType: event.resourceType,
          resourceId: event.resourceId,
          resourceLabel: event.resourceName?.trim() || null,
        })),
        nextCursor,
      };
    } catch (error) {
      if (error instanceof WorkspaceAuditCursorError) {
        throw new BadRequestException({
          code: 'INVALID_AUDIT_CURSOR',
          message: 'Invalid audit log cursor.',
        });
      }
      throw error;
    }
  }
}
