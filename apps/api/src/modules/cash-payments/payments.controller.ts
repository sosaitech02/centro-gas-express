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
  ListPaymentsQueryDto,
  RecordPaymentDto,
  VoidPaymentDto,
} from './dto/cash-payments.dto';

@Controller('payments')
export class PaymentsController {
  constructor(private readonly cashPaymentsService: CashPaymentsService) {}

  @Get()
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.PAYMENTS_RECORD)
  async listPayments(
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListPaymentsQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.cashPaymentsService.listPayments(
      establishmentId,
      query,
    );
    return { ...result, requestId: req.requestId };
  }

  @Post()
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.PAYMENTS_RECORD)
  @Throttle({ default: { ttl: 60_000, limit: 90 } })
  async recordPayment(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: RecordPaymentDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.cashPaymentsService.recordPayment(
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

  @Post(':id/void')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.PAYMENTS_VOID)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  async voidPayment(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) paymentId: string,
    @Body() dto: VoidPaymentDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.cashPaymentsService.voidPayment(
      actor,
      establishmentId,
      paymentId,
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

  private toMeta(req: AuthenticatedRequest): CashRequestMeta {
    return {
      requestId: req.requestId,
      ipAddress: req.ip,
      userAgent: req.header('user-agent'),
    };
  }
}
