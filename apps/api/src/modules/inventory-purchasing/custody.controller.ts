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
import { CustodyService } from './custody.service';
import {
  ListDriverCustodyQueryDto,
  LoadDriverCustodyDto,
  ReturnDriverCustodyDto,
} from './dto/custody.dto';

@Controller('inventory/driver-custody')
export class CustodyController {
  constructor(private readonly custodyService: CustodyService) {}

  @Get()
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING, UserRole.DRIVER)
  @RequirePermissions(PERMISSIONS.INVENTORY_READ)
  async list(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListDriverCustodyQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.custodyService.listDriverCustody(
      actor,
      establishmentId,
      query,
    );
    return { ...result, requestId: req.requestId };
  }

  @Post('load')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.INVENTORY_DISPATCH_LOAD)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  async loadToDriver(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: LoadDriverCustodyDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.custodyService.loadToDriver(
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

  @Post('return')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.INVENTORY_DISPATCH_RETURN)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  async returnFromDriver(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: ReturnDriverCustodyDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.custodyService.returnFromDriver(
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
