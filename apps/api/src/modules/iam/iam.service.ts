import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { createHash, randomUUID } from 'node:crypto';
import { getPermissionsForRole } from '../../common/constants/permissions';
import type {
  AuthenticatedUser,
  JwtPayload,
  UserEstablishmentSummary,
} from '../../common/types/auth.types';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { ChangePasswordDto } from './dto/change-password.dto';
import type { LoginDto } from './dto/login.dto';

interface RequestMeta {
  requestId: string;
  ipAddress?: string;
  userAgent?: string;
}

@Injectable()
export class IamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  async login(dto: LoginDto, meta: RequestMeta) {
    const identifier = dto.username.trim().toLowerCase();

    const user = await this.prisma.user.findFirst({
      where: {
        OR: [
          { username: { equals: identifier, mode: 'insensitive' } },
          { email: { equals: identifier, mode: 'insensitive' } },
        ],
      },
      include: {
        userEstablishments: {
          where: { isActive: true, establishment: { isActive: true } },
          include: {
            establishment: {
              select: { id: true, code: true, name: true, slug: true },
            },
          },
        },
        driverProfile: {
          select: { id: true, driverCode: true, vehiclePlate: true, motoCylinderCapacity: true },
        },
      },
    });

    if (!user) {
      await this.audit.record({
        actorRole: 'ANONYMOUS',
        module: 'iam',
        entityType: 'user',
        action: 'LOGIN_FAILED',
        metadata: {
          identifier,
          reason: 'USER_NOT_FOUND',
          ip: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        requestId: meta.requestId,
      });
      throw new UnauthorizedException({
        errorCode: 'INVALID_CREDENTIALS',
        message: 'Credenciales inválidas. Verifica tu usuario y contraseña.',
      });
    }

    if (!user.isActive) {
      await this.audit.record({
        actorUserId: user.id,
        actorRole: user.role,
        module: 'iam',
        entityType: 'user',
        entityId: user.id,
        action: 'LOGIN_FAILED',
        metadata: {
          reason: 'ACCOUNT_INACTIVE',
          ip: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        requestId: meta.requestId,
      });
      throw new ForbiddenException({
        errorCode: 'ACCOUNT_INACTIVE',
        message: 'Tu cuenta se encuentra desactivada. Contacta al Administrador General.',
      });
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordValid) {
      await this.audit.record({
        actorUserId: user.id,
        actorRole: user.role,
        module: 'iam',
        entityType: 'user',
        entityId: user.id,
        action: 'LOGIN_FAILED',
        metadata: {
          reason: 'WRONG_PASSWORD',
          ip: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        requestId: meta.requestId,
      });
      throw new UnauthorizedException({
        errorCode: 'INVALID_CREDENTIALS',
        message: 'Credenciales inválidas. Verifica tu usuario y contraseña.',
      });
    }

    const establishments: UserEstablishmentSummary[] = user.userEstablishments.map((ue) => ({
      id: ue.establishment.id,
      code: ue.establishment.code,
      name: ue.establishment.name,
      slug: ue.establishment.slug,
      isDefault: ue.isDefault,
    }));

    const establishmentIds = establishments.map((e) => e.id);
    const defaultEstablishmentId =
      establishments.find((e) => e.isDefault)?.id ?? establishmentIds[0] ?? null;

    const { accessToken, refreshToken, refreshMaxAgeMs } = await this.issueTokenPair(
      {
        id: user.id,
        username: user.username,
        role: user.role,
        establishmentIds,
      },
      meta,
    );

    await this.audit.record({
      establishmentId: defaultEstablishmentId,
      actorUserId: user.id,
      actorRole: user.role,
      module: 'iam',
      entityType: 'user',
      entityId: user.id,
      action: 'LOGIN_SUCCESS',
      metadata: { ip: meta.ipAddress, userAgent: meta.userAgent },
      requestId: meta.requestId,
    });

    return {
      accessToken,
      refreshToken,
      refreshMaxAgeMs,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
      },
      establishments,
      permissions: getPermissionsForRole(user.role),
      driverProfile: user.driverProfile,
    };
  }

  async refresh(rawRefreshToken: string | undefined, meta: RequestMeta) {
    if (!rawRefreshToken) {
      throw new UnauthorizedException({
        errorCode: 'REFRESH_TOKEN_MISSING',
        message: 'No se proporcionó un token de renovación.',
      });
    }

    const refreshSecret = this.config.getOrThrow<string>('JWT_REFRESH_SECRET');
    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(rawRefreshToken, {
        secret: refreshSecret,
      });
    } catch {
      throw new UnauthorizedException({
        errorCode: 'INVALID_REFRESH_TOKEN',
        message: 'El token de renovación es inválido o expiró.',
      });
    }

    if (payload.type !== 'refresh') {
      throw new UnauthorizedException({
        errorCode: 'INVALID_REFRESH_TOKEN',
        message: 'El token proporcionado no es de tipo refresh.',
      });
    }

    const tokenHash = this.hashToken(rawRefreshToken);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            userEstablishments: {
              where: { isActive: true, establishment: { isActive: true } },
              select: { establishmentId: true, isDefault: true },
            },
          },
        },
      },
    });

    if (!stored) {
      throw new UnauthorizedException({
        errorCode: 'REFRESH_TOKEN_REVOKED',
        message: 'La sesión fue revocada o expiró. Inicia sesión nuevamente.',
      });
    }

    // Detección de reutilización de Refresh Token (Reuse Detection):
    // Si un token ya rotado/revocado vuelve a presentarse, revocamos todas las
    // sesiones activas del usuario y registramos un evento de alerta en audit_logs.
    if (stored.revokedAt !== null) {
      const revokedSessions = await this.prisma.refreshToken.updateMany({
        where: {
          userId: stored.userId,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
          revocationReason: 'TOKEN_REUSE_DETECTED',
        },
      });

      const defaultEstId =
        stored.user.userEstablishments.find((ue) => ue.isDefault)?.establishmentId ??
        stored.user.userEstablishments[0]?.establishmentId ??
        null;

      await this.audit.record({
        establishmentId: defaultEstId,
        actorUserId: stored.userId,
        actorRole: stored.user.role,
        module: 'iam',
        entityType: 'refresh_token',
        entityId: stored.id,
        action: 'REFRESH_TOKEN_REUSE_DETECTED',
        metadata: {
          previousRevocationReason: stored.revocationReason,
          revokedActiveSessionsCount: revokedSessions.count,
          ip: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        requestId: meta.requestId,
      });

      throw new UnauthorizedException({
        errorCode: 'REFRESH_TOKEN_REVOKED',
        message:
          'Se detectó reutilización de un token revocado. Todas las sesiones activas fueron cerradas por seguridad.',
      });
    }

    if (stored.expiresAt.getTime() <= Date.now() || !stored.user.isActive) {
      throw new UnauthorizedException({
        errorCode: 'REFRESH_TOKEN_REVOKED',
        message: 'La sesión fue revocada o expiró. Inicia sesión nuevamente.',
      });
    }

    await this.prisma.refreshToken.update({
      where: { id: stored.id },
      data: {
        revokedAt: new Date(),
        revocationReason: 'ROTATED',
      },
    });

    const establishmentIds = stored.user.userEstablishments.map((ue) => ue.establishmentId);
    const { accessToken, refreshToken, refreshMaxAgeMs } = await this.issueTokenPair(
      {
        id: stored.user.id,
        username: stored.user.username,
        role: stored.user.role,
        establishmentIds,
      },
      meta,
    );

    return { accessToken, refreshToken, refreshMaxAgeMs };
  }

  async logout(user: AuthenticatedUser, rawRefreshToken: string | undefined, meta: RequestMeta) {
    if (rawRefreshToken) {
      const tokenHash = this.hashToken(rawRefreshToken);
      await this.prisma.refreshToken.updateMany({
        where: {
          userId: user.id,
          tokenHash,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
          revocationReason: 'LOGOUT',
        },
      });
    } else {
      await this.prisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date(), revocationReason: 'LOGOUT_ALL' },
      });
    }

    await this.audit.record({
      establishmentId: user.defaultEstablishmentId,
      actorUserId: user.id,
      actorRole: user.role,
      module: 'iam',
      entityType: 'user',
      entityId: user.id,
      action: 'LOGOUT',
      requestId: meta.requestId,
    });

    return { loggedOut: true };
  }

  async getMe(user: AuthenticatedUser) {
    const dbUser = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      include: {
        userEstablishments: {
          where: { isActive: true, establishment: { isActive: true } },
          include: {
            establishment: {
              select: { id: true, code: true, name: true, slug: true },
            },
          },
        },
        driverProfile: {
          select: { id: true, driverCode: true, vehiclePlate: true, motoCylinderCapacity: true },
        },
      },
    });

    return {
      user: {
        id: dbUser.id,
        username: dbUser.username,
        email: dbUser.email,
        fullName: dbUser.fullName,
        role: dbUser.role,
        mustChangePassword: dbUser.mustChangePassword,
      },
      establishments: dbUser.userEstablishments.map((ue) => ({
        id: ue.establishment.id,
        code: ue.establishment.code,
        name: ue.establishment.name,
        slug: ue.establishment.slug,
        isDefault: ue.isDefault,
      })),
      permissions: getPermissionsForRole(dbUser.role),
      driverProfile: dbUser.driverProfile,
    };
  }

  async changePassword(user: AuthenticatedUser, dto: ChangePasswordDto, meta: RequestMeta) {
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException({
        errorCode: 'SAME_PASSWORD',
        message: 'La nueva contraseña debe ser diferente a la contraseña actual.',
      });
    }

    const dbUser = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    const matches = await bcrypt.compare(dto.currentPassword, dbUser.passwordHash);
    if (!matches) {
      throw new UnauthorizedException({
        errorCode: 'INVALID_CURRENT_PASSWORD',
        message: 'La contraseña actual es incorrecta.',
      });
    }

    const newHash = await bcrypt.hash(dto.newPassword, 12);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash: newHash,
          mustChangePassword: false,
        },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: {
          revokedAt: new Date(),
          revocationReason: 'PASSWORD_CHANGED',
        },
      }),
    ]);

    await this.audit.record({
      establishmentId: user.defaultEstablishmentId,
      actorUserId: user.id,
      actorRole: user.role,
      module: 'iam',
      entityType: 'user',
      entityId: user.id,
      action: 'PASSWORD_CHANGED',
      requestId: meta.requestId,
    });

    return { passwordChanged: true };
  }

  private async issueTokenPair(
    subject: {
      id: string;
      username: string;
      role: AuthenticatedUser['role'];
      establishmentIds: string[];
    },
    meta: RequestMeta,
  ): Promise<{ accessToken: string; refreshToken: string; refreshMaxAgeMs: number }> {
    const accessSecret = this.config.getOrThrow<string>('JWT_ACCESS_SECRET');
    const refreshSecret = this.config.getOrThrow<string>('JWT_REFRESH_SECRET');
    const accessExpires = this.config.get<string>('JWT_ACCESS_EXPIRES_IN') ?? '15m';
    const refreshExpires = this.config.get<string>('JWT_REFRESH_EXPIRES_IN') ?? '7d';

    const accessPayload: JwtPayload = {
      sub: subject.id,
      username: subject.username,
      role: subject.role,
      establishmentIds: subject.establishmentIds,
      type: 'access',
    };

    const refreshPayload: JwtPayload = {
      sub: subject.id,
      username: subject.username,
      role: subject.role,
      establishmentIds: subject.establishmentIds,
      type: 'refresh',
      jti: randomUUID(),
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(accessPayload, {
        secret: accessSecret,
        expiresIn: accessExpires as never,
      }),
      this.jwtService.signAsync(refreshPayload, {
        secret: refreshSecret,
        expiresIn: refreshExpires as never,
      }),
    ]);

    const refreshMaxAgeMs = this.parseDurationMs(refreshExpires);
    const expiresAt = new Date(Date.now() + refreshMaxAgeMs);
    await this.prisma.refreshToken.create({
      data: {
        userId: subject.id,
        tokenHash: this.hashToken(refreshToken),
        expiresAt,
        ipAddress: meta.ipAddress?.slice(0, 64) ?? null,
        userAgent: meta.userAgent?.slice(0, 255) ?? null,
      },
    });

    return { accessToken, refreshToken, refreshMaxAgeMs };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private parseDurationMs(expr: string): number {
    const match = /^(\d+)([smhd])$/.exec(expr.trim());
    if (!match) return 7 * 24 * 60 * 60 * 1000;
    const value = Number(match[1]);
    const unit = match[2];
    switch (unit) {
      case 's':
        return value * 1000;
      case 'm':
        return value * 60 * 1000;
      case 'h':
        return value * 60 * 60 * 1000;
      case 'd':
      default:
        return value * 24 * 60 * 60 * 1000;
    }
  }
}
