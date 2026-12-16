import {
  Body,
  Controller,
  Get,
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
  CreateNeighborhoodDto,
  ListNeighborhoodsQueryDto,
  UpdateNeighborhoodDto,
} from './dto/neighborhood.dto';
import {
  NeighborhoodsService,
  type CustomersLocationsRequestMeta,
} from './neighborhoods.service';

@Controller('neighborhoods')
@Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
export class NeighborhoodsController {
  constructor(private readonly neighborhoodsService: NeighborhoodsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.LOCATIONS_READ)
  async list(
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListNeighborhoodsQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.neighborhoodsService.list(establishmentId, query);
    return { ...result, requestId: req.requestId };
  }

  @Post()
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.LOCATIONS_NEIGHBORHOODS_MANAGE)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  async create(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: CreateNeighborhoodDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.neighborhoodsService.create(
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
    return {
      data: result.data,
      requestId: req.requestId,
    };
  }

  @Patch(':id')
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.LOCATIONS_NEIGHBORHOODS_MANAGE)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  async update(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) neighborhoodId: string,
    @Body() dto: UpdateNeighborhoodDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.neighborhoodsService.update(
      actor,
      establishmentId,
      neighborhoodId,
      dto,
      this.toMeta(req),
    );
    return { ...result, requestId: req.requestId };
  }

  private toMeta(req: AuthenticatedRequest): CustomersLocationsRequestMeta {
    return {
      requestId: req.requestId,
      ipAddress: req.ip,
      userAgent: req.header('user-agent'),
    };
  }
}
