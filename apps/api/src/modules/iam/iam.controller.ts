import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { resolveRefreshCookieOptions } from '../../common/config/env.validation';
import { PERMISSIONS } from '../../common/constants/permissions';
import { AllowPasswordChangePending } from '../../common/decorators/allow-password-change-pending.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Public } from '../../common/decorators/public.decorator';
import type { AuthenticatedRequest, AuthenticatedUser } from '../../common/types/auth.types';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh.dto';
import { IamService } from './iam.service';

export const REFRESH_COOKIE_NAME = 'cge_refresh_token';

function parsePositiveIntEnv(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

@Controller('auth')
export class IamController {
  constructor(
    private readonly iamService: IamService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Throttle({
    default: {
      ttl: () => parsePositiveIntEnv(process.env.AUTH_LOGIN_THROTTLE_TTL_MS, 60_000),
      limit: () => parsePositiveIntEnv(process.env.AUTH_LOGIN_THROTTLE_LIMIT, 10),
    },
  })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.iamService.login(dto, {
      requestId: req.requestId,
      ipAddress: req.ip,
      userAgent: req.header('user-agent'),
    });

    this.setRefreshCookie(res, result.refreshToken, result.refreshMaxAgeMs);

    return {
      data: {
        accessToken: result.accessToken,
        user: result.user,
        establishments: result.establishments,
        permissions: result.permissions,
        driverProfile: result.driverProfile,
      },
      requestId: req.requestId,
    };
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Body() dto: RefreshTokenDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookies = (req.cookies ?? {}) as Record<string, string | undefined>;
    const rawToken = cookies[REFRESH_COOKIE_NAME] ?? dto.refreshToken;

    try {
      const result = await this.iamService.refresh(rawToken, {
        requestId: req.requestId,
        ipAddress: req.ip,
        userAgent: req.header('user-agent'),
      });

      this.setRefreshCookie(res, result.refreshToken, result.refreshMaxAgeMs);

      return {
        data: {
          accessToken: result.accessToken,
        },
        requestId: req.requestId,
      };
    } catch (error) {
      this.clearRefreshCookie(res);
      throw error;
    }
  }

  @AllowPasswordChangePending()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RefreshTokenDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookies = (req.cookies ?? {}) as Record<string, string | undefined>;
    const rawToken = cookies[REFRESH_COOKIE_NAME] ?? dto.refreshToken;

    const result = await this.iamService.logout(user, rawToken, {
      requestId: req.requestId,
      ipAddress: req.ip,
      userAgent: req.header('user-agent'),
    });

    this.clearRefreshCookie(res);

    return {
      data: result,
      requestId: req.requestId,
    };
  }

  @AllowPasswordChangePending()
  @Get('me')
  async me(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    const data = await this.iamService.getMe(user);
    return {
      data,
      requestId: req.requestId,
    };
  }

  @AllowPasswordChangePending()
  @RequirePermissions(PERMISSIONS.IAM_AUTH_CHANGE_OWN_PASSWORD)
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  async changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.iamService.changePassword(user, dto, {
      requestId: req.requestId,
      ipAddress: req.ip,
      userAgent: req.header('user-agent'),
    });

    this.clearRefreshCookie(res);

    return {
      data: result,
      requestId: req.requestId,
    };
  }

  private setRefreshCookie(res: Response, token: string, maxAgeMs: number): void {
    res.cookie(
      REFRESH_COOKIE_NAME,
      token,
      resolveRefreshCookieOptions({
        sameSiteEnv: this.config.get<string>('COOKIE_SAME_SITE'),
        secureEnv: this.config.get<string>('COOKIE_SECURE'),
        nodeEnv: this.config.get<string>('NODE_ENV'),
        maxAgeMs,
      }),
    );
  }

  private clearRefreshCookie(res: Response): void {
    res.clearCookie(
      REFRESH_COOKIE_NAME,
      resolveRefreshCookieOptions({
        sameSiteEnv: this.config.get<string>('COOKIE_SAME_SITE'),
        secureEnv: this.config.get<string>('COOKIE_SECURE'),
        nodeEnv: this.config.get<string>('NODE_ENV'),
      }),
    );
  }
}
