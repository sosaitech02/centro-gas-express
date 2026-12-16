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
import type { AuthenticatedRequest, AuthenticatedUser } from '../../common/types/auth.types';
import { CreateUserDto } from './dto/create-user.dto';
import { DeactivateUserDto } from './dto/deactivate-user.dto';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UsersService } from './users.service';

@Controller('users')
@Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.IAM_USERS_READ)
  async listUsers(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListUsersQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.usersService.listUsers(actor, establishmentId, query);
    return {
      data: result.data,
      meta: result.meta,
      requestId: req.requestId,
    };
  }

  @Post()
  @RequirePermissions(PERMISSIONS.IAM_USERS_CREATE)
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  async createUser(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: CreateUserDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.usersService.createUser(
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
      res.setHeader('Idempotency-Replayed', 'true');
    }
    res.status(result.replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return {
      data: result.data,
      requestId: req.requestId,
    };
  }

  @Patch(':id')
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.IAM_USERS_UPDATE)
  async updateUser(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) targetUserId: string,
    @Body() dto: UpdateUserDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const updated = await this.usersService.updateUser(
      actor,
      establishmentId,
      targetUserId,
      dto,
      {
        requestId: req.requestId,
        ipAddress: req.ip,
        userAgent: req.header('user-agent'),
      },
    );

    return {
      data: updated,
      requestId: req.requestId,
    };
  }

  @Patch(':id/deactivate')
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.IAM_USERS_DEACTIVATE)
  @HttpCode(HttpStatus.OK)
  async deactivateUser(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) targetUserId: string,
    @Body() dto: DeactivateUserDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const deactivated = await this.usersService.deactivateUser(
      actor,
      establishmentId,
      targetUserId,
      dto,
      {
        requestId: req.requestId,
        ipAddress: req.ip,
        userAgent: req.header('user-agent'),
      },
    );

    return {
      data: deactivated,
      requestId: req.requestId,
    };
  }

  @Post(':id/reset-password')
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.IAM_USERS_RESET_PASSWORD)
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  @HttpCode(HttpStatus.OK)
  async resetPassword(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) targetUserId: string,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.usersService.resetPassword(
      actor,
      establishmentId,
      targetUserId,
      idempotencyKey,
      {
        requestId: req.requestId,
        ipAddress: req.ip,
        userAgent: req.header('user-agent'),
      },
    );

    if (result.replayed) {
      res.setHeader('Idempotency-Replayed', 'true');
    }
    return {
      data: result.data,
      requestId: req.requestId,
    };
  }
}
