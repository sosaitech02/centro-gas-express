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
  CreateLocationDto,
  ListLocationsQueryDto,
  MatchSearchLocationsDto,
  MergeLocationsDto,
  UpdateLocationDto,
} from './dto/location.dto';
import { LocationsService } from './locations.service';
import type { CustomersLocationsRequestMeta } from './neighborhoods.service';

@Controller('locations')
@Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
export class LocationsController {
  constructor(private readonly locationsService: LocationsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.LOCATIONS_READ)
  async list(
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListLocationsQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.locationsService.list(establishmentId, query);
    return { ...result, requestId: req.requestId };
  }

  @Post('match-search')
  @RequirePermissions(PERMISSIONS.LOCATIONS_SEARCH_MATCH)
  @HttpCode(HttpStatus.OK)
  async matchSearch(
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: MatchSearchLocationsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.locationsService.matchSearch(establishmentId, dto);
    return { ...result, requestId: req.requestId };
  }

  @Post('merge')
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.LOCATIONS_MERGE)
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  @HttpCode(HttpStatus.OK)
  async merge(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: MergeLocationsDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.locationsService.merge(
      actor,
      establishmentId,
      dto,
      idempotencyKey,
      this.toMeta(req),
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

  @Get(':id')
  @RequirePermissions(PERMISSIONS.LOCATIONS_READ)
  async getById(
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) locationId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.locationsService.getById(establishmentId, locationId);
    return { ...result, requestId: req.requestId };
  }

  @Post()
  @RequirePermissions(PERMISSIONS.LOCATIONS_CREATE)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  async create(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: CreateLocationDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.locationsService.create(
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
  @RequirePermissions(PERMISSIONS.LOCATIONS_UPDATE)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  async update(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) locationId: string,
    @Body() dto: UpdateLocationDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.locationsService.update(
      actor,
      establishmentId,
      locationId,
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
