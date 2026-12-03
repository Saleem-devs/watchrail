import { Controller, Get, Header, Inject, NotFoundException, Query, Req } from '@nestjs/common';
import { DNS_RECORD_CHANGES_RETAINED_PER_MONITOR, WorkspaceUsageRepository } from '@watchrail/db';
import {
  STATUS_PAGE_RESOLVED_INCIDENT_RETENTION_DAYS,
  type WorkspaceUsage,
} from '@watchrail/domain';
import { z } from 'zod';
import { WORKSPACE_MEMBER_LIMIT } from '../../auth/auth.js';
import { RequirePermission } from '../../auth/auth.guard.js';
import { PERMISSIONS } from '../../auth/permissions.js';
import type { RequestWithContext } from '../../auth/request-context.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';

const usageQuery = z.object({ workspaceId: z.uuid().optional() }).strict();

@Controller('usage')
export class WorkspaceUsageController {
  constructor(@Inject(WorkspaceUsageRepository) private readonly usage: WorkspaceUsageRepository) {}

  @Get()
  @RequirePermission(PERMISSIONS.USAGE_READ)
  @Header('Cache-Control', 'private, no-store')
  async get(
    @Req() request: RequestWithContext,
    @Query(new ZodValidationPipe(usageQuery, 'query')) query: z.output<typeof usageQuery>,
  ): Promise<{ data: WorkspaceUsage }> {
    const { organizationId } = request.watchrailContext;
    if (query.workspaceId && query.workspaceId.toLowerCase() !== organizationId.toLowerCase()) {
      throw new NotFoundException('Workspace not found.');
    }

    const snapshot = await this.usage.get(organizationId);
    return {
      data: {
        ...snapshot,
        monitors: { ...snapshot.monitors, limit: null },
        teamSeats: { used: snapshot.teamSeats, limit: WORKSPACE_MEMBER_LIMIT },
        history: {
          resolvedIncidentDays: STATUS_PAGE_RESOLVED_INCIDENT_RETENTION_DAYS,
          dnsChangesPerMonitor: DNS_RECORD_CHANGES_RETAINED_PER_MONITOR,
        },
      },
    };
  }
}
