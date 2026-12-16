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
import { CustomersService } from './customers.service';
import {
  CreateCustomerDto,
  ListCustomersQueryDto,
  UpdateCustomerDto,
} from './dto/customer.dto';
import type { CustomersLocationsRequestMeta } from './neighborhoods.service';

@Controller('customers')
@Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.CUSTOMERS_READ)
  async list(
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListCustomersQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.customersService.list(establishmentId, query);
    return { ...result, requestId: req.requestId };
  }

  @Post()
  @RequirePermissions(PERMISSIONS.CUSTOMERS_CREATE)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  async create(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: CreateCustomerDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.customersService.create(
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

  @Get(':id')
  @RequirePermissions(PERMISSIONS.CUSTOMERS_READ)
  async getById(
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) customerId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.customersService.getById(establishmentId, customerId);
    return { ...result, requestId: req.requestId };
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.CUSTOMERS_UPDATE)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  async update(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) customerId: string,
    @Body() dto: UpdateCustomerDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.customersService.update(
      actor,
      establishmentId,
      customerId,
      dto,
      this.toMeta(req),
    );
    return { ...result, requestId: req.requestId };
  }

  @Patch(':id/deactivate')
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.CUSTOMERS_DEACTIVATE)
  @HttpCode(HttpStatus.OK)
  async deactivate(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) customerId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.customersService.deactivate(
      actor,
      establishmentId,
      customerId,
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
