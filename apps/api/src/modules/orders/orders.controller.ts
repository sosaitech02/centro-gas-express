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
  ApproveOrderDto,
  CancelOrderDto,
  CreateOrderDto,
  ListOrdersQueryDto,
  UpdateDraftOrderDto,
} from './dto/order.dto';
import { OrdersService, type OrdersRequestMeta } from './orders.service';

@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get()
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING, UserRole.DRIVER)
  @RequirePermissions(PERMISSIONS.ORDERS_READ)
  async list(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListOrdersQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.ordersService.list(actor, establishmentId, query);
    return { ...result, requestId: req.requestId };
  }

  @Post()
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.ORDERS_CREATE)
  @Throttle({ default: { ttl: 60_000, limit: 90 } })
  async create(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: CreateOrderDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.ordersService.create(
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
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING, UserRole.DRIVER)
  @RequirePermissions(PERMISSIONS.ORDERS_READ)
  async getById(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) orderId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.ordersService.getById(actor, establishmentId, orderId);
    return { ...result, requestId: req.requestId };
  }

  @Get(':id/history')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING, UserRole.DRIVER)
  @RequirePermissions(PERMISSIONS.ORDERS_READ)
  async getHistory(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) orderId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.ordersService.getHistory(
      actor,
      establishmentId,
      orderId,
    );
    return { ...result, requestId: req.requestId };
  }

  @Patch(':id')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.ORDERS_UPDATE_DRAFT)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  async updateDraft(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) orderId: string,
    @Body() dto: UpdateDraftOrderDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.ordersService.updateDraft(
      actor,
      establishmentId,
      orderId,
      dto,
      this.toMeta(req),
    );
    return { ...result, requestId: req.requestId };
  }

  @Post(':id/approve')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.ORDERS_APPROVE)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  @HttpCode(HttpStatus.OK)
  async approve(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) orderId: string,
    @Body() dto: ApproveOrderDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.ordersService.approve(
      actor,
      establishmentId,
      orderId,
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

  @Post(':id/cancel')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.ORDERS_CANCEL)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  @HttpCode(HttpStatus.OK)
  async cancel(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) orderId: string,
    @Body() dto: CancelOrderDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.ordersService.cancel(
      actor,
      establishmentId,
      orderId,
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

  private toMeta(req: AuthenticatedRequest): OrdersRequestMeta {
    return {
      requestId: req.requestId,
      ipAddress: req.ip,
      userAgent: req.header('user-agent'),
    };
  }
}
