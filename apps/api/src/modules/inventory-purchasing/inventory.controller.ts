import {
  Body,
  Controller,
  Get,
  HttpStatus,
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
  CreateInventoryAdjustmentDto,
  ListInventoryBalancesQueryDto,
  ListInventoryKardexQueryDto,
} from './dto/inventory.dto';
import { InventoryKardexService } from './inventory-kardex.service';

@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryKardexService) {}

  @Get('balances')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.INVENTORY_READ)
  async listBalances(
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListInventoryBalancesQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.inventoryService.listBalances(
      establishmentId,
      query,
    );
    return { ...result, requestId: req.requestId };
  }

  @Get('kardex')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.INVENTORY_READ)
  async listKardex(
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListInventoryKardexQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.inventoryService.listKardex(
      establishmentId,
      query,
    );
    return { ...result, requestId: req.requestId };
  }

  @Post('adjustments')
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.INVENTORY_ADJUST)
  @Throttle({ default: { ttl: 60_000, limit: 40 } })
  async recordAdjustment(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: CreateInventoryAdjustmentDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.inventoryService.recordAdjustment(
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
}
