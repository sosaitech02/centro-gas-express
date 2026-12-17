import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import { PERMISSIONS } from '../../common/constants/permissions';
import { CurrentEstablishmentId } from '../../common/decorators/current-establishment.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type {
  AuthenticatedRequest,
  AuthenticatedUser,
} from '../../common/types/auth.types';
import { IDEMPOTENCY_REPLAYED_HEADER } from '../../infrastructure/idempotency/idempotency.constants';
import { CommissionsService } from './commissions.service';
import type { DispatchRequestMeta } from './drivers.service';
import {
  CreateCommissionAdjustmentDto,
  ListCommissionAdjustmentsQueryDto,
  ListCommissionEntriesQueryDto,
  ListCommissionSettlementsQueryDto,
  PrepareCommissionSettlementDto,
  SettleCommissionSettlementDto,
  VoidCommissionSettlementDto,
} from './dto/commission.dto';

@Controller('commissions')
export class CommissionsController {
  constructor(private readonly commissionsService: CommissionsService) {}

  @Get('entries')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING, UserRole.DRIVER)
  @RequirePermissions(PERMISSIONS.COMMISSIONS_READ)
  async listEntries(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListCommissionEntriesQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.commissionsService.listEntries(
      actor,
      establishmentId,
      query,
    );
    return { ...result, requestId: req.requestId };
  }

  @Get('settlements')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING, UserRole.DRIVER)
  @RequirePermissions(PERMISSIONS.COMMISSIONS_READ)
  async listSettlements(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListCommissionSettlementsQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.commissionsService.listSettlements(
      actor,
      establishmentId,
      query,
    );
    return { ...result, requestId: req.requestId };
  }

  @Get('adjustments')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING, UserRole.DRIVER)
  @RequirePermissions(PERMISSIONS.COMMISSIONS_READ)
  async listAdjustments(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListCommissionAdjustmentsQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.commissionsService.listAdjustments(
      actor,
      establishmentId,
      query,
    );
    return { ...result, requestId: req.requestId };
  }

  @Post('settlements')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.COMMISSIONS_PREPARE_SETTLEMENT)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  async prepareSettlement(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: PrepareCommissionSettlementDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.commissionsService.prepareSettlement(
      actor,
      establishmentId,
      dto,
      idempotencyKey,
      this.toMeta(req),
    );
    if (result.replayed) {
      res.setHeader(IDEMPOTENCY_REPLAYED_HEADER, 'true');
    }
    res.status(result.replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return { data: result.data, requestId: req.requestId };
  }

  @Post('settlements/:id/settle')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.COMMISSIONS_SETTLE)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  async settleSettlement(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) settlementId: string,
    @Body() dto: SettleCommissionSettlementDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.commissionsService.settleSettlement(
      actor,
      establishmentId,
      settlementId,
      dto,
      idempotencyKey,
      this.toMeta(req),
    );
    if (result.replayed) {
      res.setHeader(IDEMPOTENCY_REPLAYED_HEADER, 'true');
    }
    res.status(HttpStatus.OK);
    return { data: result.data, requestId: req.requestId };
  }

  @Post('settlements/:id/void')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.COMMISSIONS_PREPARE_SETTLEMENT)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  async voidDraftSettlement(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) settlementId: string,
    @Body() dto: VoidCommissionSettlementDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.commissionsService.voidDraftSettlement(
      actor,
      establishmentId,
      settlementId,
      dto,
      idempotencyKey,
      this.toMeta(req),
    );
    if (result.replayed) {
      res.setHeader(IDEMPOTENCY_REPLAYED_HEADER, 'true');
    }
    res.status(HttpStatus.OK);
    return { data: result.data, requestId: req.requestId };
  }

  @Post('adjustments')
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.COMMISSIONS_ADJUST)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  async createAdjustment(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: CreateCommissionAdjustmentDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.commissionsService.createAdjustment(
      actor,
      establishmentId,
      dto,
      idempotencyKey,
      this.toMeta(req),
    );
    if (result.replayed) {
      res.setHeader(IDEMPOTENCY_REPLAYED_HEADER, 'true');
    }
    res.status(result.replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return { data: result.data, requestId: req.requestId };
  }

  private toMeta(req: AuthenticatedRequest): DispatchRequestMeta {
    return {
      requestId: req.requestId,
      ipAddress: req.ip,
      userAgent: req.header('user-agent'),
    };
  }
}
