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
import {
  CashPaymentsService,
  type CashRequestMeta,
} from './cash-payments.service';
import {
  CloseCashSessionDto,
  CreateCashMovementDto,
  CreateDriverCashSettlementDto,
  CurrentCashSessionQueryDto,
  ListCashMovementsQueryDto,
  ListCashSessionsQueryDto,
  ListDriverCashSettlementsQueryDto,
  OpenCashSessionDto,
} from './dto/cash-payments.dto';

@Controller('cash')
export class CashController {
  constructor(private readonly cashPaymentsService: CashPaymentsService) {}

  @Get('registers')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.CASH_SESSIONS_OPEN)
  async listRegisters(
    @CurrentEstablishmentId() establishmentId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const result =
      await this.cashPaymentsService.listRegisters(establishmentId);
    return { ...result, requestId: req.requestId };
  }

  @Post('sessions/open')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.CASH_SESSIONS_OPEN)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  async openSession(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: OpenCashSessionDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.cashPaymentsService.openSession(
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

  @Get('sessions/current')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.CASH_SESSIONS_OPEN)
  async getCurrentSession(
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: CurrentCashSessionQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.cashPaymentsService.getCurrentSession(
      establishmentId,
      query,
    );
    return { ...result, requestId: req.requestId };
  }

  @Get('sessions')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.CASH_SESSIONS_OPEN)
  async listSessions(
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListCashSessionsQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.cashPaymentsService.listSessions(
      establishmentId,
      query,
    );
    return { ...result, requestId: req.requestId };
  }

  @Post('sessions/:id/close')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.CASH_SESSIONS_CLOSE)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  async closeSession(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) sessionId: string,
    @Body() dto: CloseCashSessionDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.cashPaymentsService.closeSession(
      actor,
      establishmentId,
      sessionId,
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

  @Get('movements')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.CASH_SESSIONS_OPEN)
  async listMovements(
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListCashMovementsQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.cashPaymentsService.listMovements(
      establishmentId,
      query,
    );
    return { ...result, requestId: req.requestId };
  }

  @Post('movements')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.CASH_SESSIONS_OPEN)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  async createMovement(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: CreateCashMovementDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.cashPaymentsService.createMovement(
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

  @Get('driver-settlements')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.CASH_DRIVER_SETTLEMENT_RECORD)
  async listDriverSettlements(
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListDriverCashSettlementsQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.cashPaymentsService.listDriverSettlements(
      establishmentId,
      query,
    );
    return { ...result, requestId: req.requestId };
  }

  @Post('driver-settlements')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.CASH_DRIVER_SETTLEMENT_RECORD)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  async createDriverSettlement(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: CreateDriverCashSettlementDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.cashPaymentsService.createDriverSettlement(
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

  private toMeta(req: AuthenticatedRequest): CashRequestMeta {
    return {
      requestId: req.requestId,
      ipAddress: req.ip,
      userAgent: req.header('user-agent'),
    };
  }
}
