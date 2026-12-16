import { Controller, Get, Query, Req } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PERMISSIONS } from '../../common/constants/permissions';
import { CurrentEstablishmentId } from '../../common/decorators/current-establishment.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { AuthenticatedRequest } from '../../common/types/auth.types';
import { AuditService } from './audit.service';
import { ListAuditLogsQueryDto } from './dto/list-audit-logs-query.dto';

/**
 * Controlador estrictamente de solo lectura sobre audit_logs (API-CONTRACTS.md §2.10).
 * Exclusivo para GENERAL_ADMIN; cero endpoints de edición o eliminación.
 */
@Controller('audit')
@Roles(UserRole.GENERAL_ADMIN)
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get('logs')
  @RequirePermissions(PERMISSIONS.AUDIT_LOGS_READ)
  async listLogs(
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListAuditLogsQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.auditService.listLogs(establishmentId, query);
    return {
      data: result.data,
      meta: result.meta,
      requestId: req.requestId,
    };
  }
}
