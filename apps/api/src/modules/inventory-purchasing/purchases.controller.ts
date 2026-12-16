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
  CancelPurchaseDto,
  CreatePurchaseDto,
  ListPurchasesQueryDto,
} from './dto/purchasing.dto';
import { PurchasesService } from './purchases.service';

@Controller('purchasing/orders')
export class PurchasesController {
  constructor(private readonly purchasesService: PurchasesService) {}

  @Get()
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.PURCHASING_ORDERS_READ)
  async list(
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListPurchasesQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.purchasesService.list(establishmentId, query);
    return { ...result, requestId: req.requestId };
  }

  @Get(':id')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.PURCHASING_ORDERS_READ)
  async getById(
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) purchaseId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.purchasesService.getById(
      establishmentId,
      purchaseId,
    );
    return { ...result, requestId: req.requestId };
  }

  @Post()
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.PURCHASING_ORDERS_CREATE)
  @Throttle({ default: { ttl: 60_000, limit: 40 } })
  async create(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: CreatePurchaseDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.purchasesService.create(
      actor,
      establishmentId,
      dto,
      idempotencyKey,
      {
        requestId: req.requestId,
        ipAddress: req.ip,
        userAgent: req.header('user-agent'),
      },
    );

    if (result.replayed) {
      res.setHeader(IDEMPOTENCY_REPLAYED_HEADER, 'true');
    }
    res.status(result.replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return {
      data: result.data,
      requestId: req.requestId,
    };
  }

  @Post(':id/confirm')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.PURCHASING_ORDERS_CONFIRM)
  @Throttle({ default: { ttl: 60_000, limit: 40 } })
  @HttpCode(HttpStatus.OK)
  async confirm(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) purchaseId: string,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.purchasesService.confirm(
      actor,
      establishmentId,
      purchaseId,
      idempotencyKey,
      {
        requestId: req.requestId,
        ipAddress: req.ip,
        userAgent: req.header('user-agent'),
      },
    );

    if (result.replayed) {
      res.setHeader(IDEMPOTENCY_REPLAYED_HEADER, 'true');
    }
    res.status(HttpStatus.OK);
    return {
      data: result.data,
      requestId: req.requestId,
    };
  }

  @Post(':id/cancel')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.PURCHASING_ORDERS_CREATE)
  @Throttle({ default: { ttl: 60_000, limit: 40 } })
  @HttpCode(HttpStatus.OK)
  async cancel(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) purchaseId: string,
    @Body() dto: CancelPurchaseDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.purchasesService.cancel(
      actor,
      establishmentId,
      purchaseId,
      dto,
      idempotencyKey,
      {
        requestId: req.requestId,
        ipAddress: req.ip,
        userAgent: req.header('user-agent'),
      },
    );

    if (result.replayed) {
      res.setHeader(IDEMPOTENCY_REPLAYED_HEADER, 'true');
    }
    res.status(HttpStatus.OK);
    return {
      data: result.data,
      requestId: req.requestId,
    };
  }
}
