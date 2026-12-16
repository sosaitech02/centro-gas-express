import {
  Body,
  Controller,
  Get,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import { PERMISSIONS } from '../../common/constants/permissions';
import { CurrentEstablishmentId } from '../../common/decorators/current-establishment.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type {
  AuthenticatedRequest,
  AuthenticatedUser,
} from '../../common/types/auth.types';
import { ListVersionsQueryDto } from './dto/list-versions-query.dto';
import { UpdateEstablishmentLogoDto } from './dto/update-establishment-logo.dto';
import { UpdateGeneralSettingsDto } from './dto/update-general-settings.dto';
import { VersionCommissionRuleDto } from './dto/version-commission-rule.dto';
import { VersionExchangeRateDto } from './dto/version-exchange-rate.dto';
import {
  OrganizationSettingsService,
  type SettingsRequestMeta,
} from './organization-settings.service';

@Controller()
export class OrganizationSettingsController {
  constructor(private readonly settingsService: OrganizationSettingsService) {}

  @Get('establishments')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING, UserRole.DRIVER)
  @RequirePermissions(PERMISSIONS.ORG_ESTABLISHMENTS_READ)
  async listEstablishments(
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.settingsService.listEstablishments(actor);
    return { ...result, requestId: req.requestId };
  }

  @Get('settings')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.SETTINGS_GENERAL_READ)
  async getSettings(
    @CurrentEstablishmentId() establishmentId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.settingsService.getSettings(establishmentId);
    return { ...result, requestId: req.requestId };
  }

  @Get('settings/commission-rules')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.SETTINGS_GENERAL_READ)
  async listCommissionRules(
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListVersionsQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.settingsService.listCommissionRules(
      establishmentId,
      query,
    );
    return { ...result, requestId: req.requestId };
  }

  @Post('settings/commission-rules')
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.SETTINGS_COMMISSIONS_MANAGE)
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  async versionCommissionRule(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: VersionCommissionRuleDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.settingsService.versionCommissionRule(
      actor,
      establishmentId,
      dto,
      this.toMeta(req),
    );
    return { ...result, requestId: req.requestId };
  }

  @Get('settings/exchange-rates')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.SETTINGS_GENERAL_READ)
  async listExchangeRates(
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListVersionsQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.settingsService.listExchangeRates(
      establishmentId,
      query,
    );
    return { ...result, requestId: req.requestId };
  }

  @Post('settings/exchange-rates')
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.SETTINGS_EXCHANGE_RATE_MANAGE)
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  async versionExchangeRate(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: VersionExchangeRateDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.settingsService.versionExchangeRate(
      actor,
      establishmentId,
      dto,
      this.toMeta(req),
    );
    return { ...result, requestId: req.requestId };
  }

  @Patch('settings/general')
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.SETTINGS_GENERAL_MANAGE)
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  async updateGeneralSettings(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: UpdateGeneralSettingsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.settingsService.updateGeneralSettings(
      actor,
      establishmentId,
      dto,
      this.toMeta(req),
    );
    return { ...result, requestId: req.requestId };
  }

  @Patch('settings/establishment-logo')
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.SETTINGS_GENERAL_MANAGE)
  async updateEstablishmentLogo(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: UpdateEstablishmentLogoDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.settingsService.updateEstablishmentLogo(
      actor,
      establishmentId,
      dto,
      this.toMeta(req),
    );
    return { ...result, requestId: req.requestId };
  }

  private toMeta(req: AuthenticatedRequest): SettingsRequestMeta {
    return {
      requestId: req.requestId,
      ipAddress: req.ip,
      userAgent: req.header('user-agent'),
    };
  }
}