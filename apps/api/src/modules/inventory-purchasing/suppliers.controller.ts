import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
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
  CreateSupplierDto,
  ListSuppliersQueryDto,
  UpdateSupplierDto,
} from './dto/purchasing.dto';
import { SuppliersService } from './suppliers.service';

@Controller('purchasing/suppliers')
export class SuppliersController {
  constructor(private readonly suppliersService: SuppliersService) {}

  @Get()
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.PURCHASING_ORDERS_READ)
  async list(
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListSuppliersQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.suppliersService.list(establishmentId, query);
    return { ...result, requestId: req.requestId };
  }

  @Post()
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.PURCHASING_SUPPLIERS_MANAGE)
  @Throttle({ default: { ttl: 60_000, limit: 40 } })
  async create(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: CreateSupplierDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.suppliersService.create(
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

  @Patch(':id')
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.PURCHASING_SUPPLIERS_MANAGE)
  @HttpCode(HttpStatus.OK)
  async update(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) supplierId: string,
    @Body() dto: UpdateSupplierDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.suppliersService.update(
      actor,
      establishmentId,
      supplierId,
      dto,
      {
        requestId: req.requestId,
        ipAddress: req.ip,
        userAgent: req.header('user-agent'),
      },
    );
    return { ...result, requestId: req.requestId };
  }

  @Patch(':id/deactivate')
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.PURCHASING_SUPPLIERS_MANAGE)
  @HttpCode(HttpStatus.OK)
  async deactivate(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) supplierId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.suppliersService.deactivate(
      actor,
      establishmentId,
      supplierId,
      {
        requestId: req.requestId,
        ipAddress: req.ip,
        userAgent: req.header('user-agent'),
      },
    );
    return { ...result, requestId: req.requestId };
  }
}
