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
import { DeliveriesService } from './deliveries.service';
import type { DispatchRequestMeta } from './drivers.service';
import {
  AssignDeliveryDto,
  ListMyDeliveriesQueryDto,
  ReassignDeliveryDto,
  TransitionDeliveryDto,
} from './dto/delivery.dto';

@Controller('deliveries')
export class DeliveriesController {
  constructor(private readonly deliveriesService: DeliveriesService) {}

  @Get('my')
  @Roles(UserRole.DRIVER)
  @RequirePermissions(PERMISSIONS.ORDERS_READ)
  async listMy(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListMyDeliveriesQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.deliveriesService.listMyDeliveries(
      actor,
      establishmentId,
      query,
    );
    return { ...result, requestId: req.requestId };
  }

  @Get(':id')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING, UserRole.DRIVER)
  @RequirePermissions(PERMISSIONS.ORDERS_READ)
  async getById(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) deliveryId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.deliveriesService.getById(
      actor,
      establishmentId,
      deliveryId,
    );
    return { ...result, requestId: req.requestId };
  }

  @Post()
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.DELIVERIES_ASSIGN)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  async assign(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: AssignDeliveryDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.deliveriesService.assign(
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

  @Patch(':id/reassign')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.DELIVERIES_REASSIGN)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  @HttpCode(HttpStatus.OK)
  async reassign(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) deliveryId: string,
    @Body() dto: ReassignDeliveryDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.deliveriesService.reassign(
      actor,
      establishmentId,
      deliveryId,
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

  @Post(':id/transition')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING, UserRole.DRIVER)
  @RequirePermissions(PERMISSIONS.DELIVERIES_TRANSITION)
  @Throttle({ default: { ttl: 60_000, limit: 90 } })
  @HttpCode(HttpStatus.OK)
  async transition(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) deliveryId: string,
    @Body() dto: TransitionDeliveryDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.deliveriesService.transition(
      actor,
      establishmentId,
      deliveryId,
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

  private toMeta(req: AuthenticatedRequest): DispatchRequestMeta {
    return {
      requestId: req.requestId,
      ipAddress: req.ip,
      userAgent: req.header('user-agent'),
    };
  }
}
