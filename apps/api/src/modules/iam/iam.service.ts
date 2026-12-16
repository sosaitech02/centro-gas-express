import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Prisma } from '@prisma/client';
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

export interface RequestMeta {
  requestId: string;
  ipAddress?: string;
  userAgent?: string;
}

interface LockedRefreshRow {
  id: string;
  user_id: string;
  revoked_at: Date | null;
  revocation_reason: string | null;
  expires_at: Date;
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
          select: {
            id: true,
            driverCode: true,
            vehiclePlate: true,
            motoCylinderCapacity: true,
          },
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
          result: 'FAILED',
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

    if (!user.isActive) {
      await this.audit.record({
        establishmentId: defaultEstablishmentId,
        actorUserId: user.id,
        actorRole: user.role,
        module: 'iam',
        entityType: 'user',
        entityId: user.id,
        action: 'LOGIN_FAILED',
        metadata: {
          reason: 'ACCOUNT_INACTIVE',
          result: 'FAILED',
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
        establishmentId: defaultEstablishmentId,
        actorUserId: user.id,
        actorRole: user.role,
        module: 'iam',
        entityType: 'user',
        entityId: user.id,
        action: 'LOGIN_FAILED',
        metadata: {
          reason: 'WRONG_PASSWORD',
          result: 'FAILED',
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
      metadata: { result: 'SUCCESS', ip: meta.ipAddress, userAgent: meta.userAgent },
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

    // Transacción con bloqueo de fila FOR UPDATE para serializar refresh simultáneos
    // y garantizar rotación de un solo uso + detección determinista de reutilización.
    const outcome = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<LockedRefreshRow[]>`
        SELECT id, user_id, revoked_at, revocation_reason, expires_at
        FROM refresh_tokens
        WHERE token_hash = ${tokenHash}
        FOR UPDATE
      `;

      const locked = rows[0] ?? null;
      if (!locked) {
        return { kind: 'REVOKED' as const };
      }

      const user = await tx.user.findUnique({
        where: { id: locked.user_id },
        select: {
          id: true,
          username: true,
          role: true,
          isActive: true,
          userEstablishments: {
            where: { isActive: true, establishment: { isActive: true } },
            select: { establishmentId: true, isDefault: true },
          },
        },
      });

      if (!user) {
        return { kind: 'REVOKED' as const };
      }

      const defaultEstId =
        user.userEstablishments.find((ue) => ue.isDefault)?.establishmentId ??
        user.userEstablishments[0]?.establishmentId ??
        null;

      // Detección de reutilización de Refresh Token (incluyendo refresh concurrente duplicado)
      if (locked.revoked_at !== null) {
        const revokedSessions = await tx.refreshToken.updateMany({
          where: { userId: locked.user_id, revokedAt: null },
          data: {
            revokedAt: new Date(),
            revocationReason: 'TOKEN_REUSE_DETECTED',
          },
        });

        await this.audit.record(
          {
            establishmentId: defaultEstId,
            actorUserId: locked.user_id,
            actorRole: user.role,
            module: 'iam',
            entityType: 'refresh_token',
            entityId: locked.id,
            action: 'REFRESH_TOKEN_REUSE_DETECTED',
            metadata: {
              previousRevocationReason: locked.revocation_reason,
              revokedActiveSessionsCount: revokedSessions.count,
              result: 'BLOCKED',
              ip: meta.ipAddress,
              userAgent: meta.userAgent,
            },
            requestId: meta.requestId,
          },
          tx,
        );

        return { kind: 'REUSE_DETECTED' as const };
      }

      if (locked.expires_at.getTime() <= Date.now() || !user.isActive) {
        return { kind: 'REVOKED' as const };
      }

      await tx.refreshToken.update({
        where: { id: locked.id },
        data: {
          revokedAt: new Date(),
          revocationReason: 'ROTATED',
        },
      });

      const establishmentIds = user.userEstablishments.map((ue) => ue.establishmentId);
      const issued = await this.issueTokenPair(
        {
          id: user.id,
          username: user.username,
          role: user.role,
          establishmentIds,
        },
        meta,
        tx,
      );

      return { kind: 'OK' as const, issued };
    });

    if (outcome.kind === 'REUSE_DETECTED') {
      throw new UnauthorizedException({
        errorCode: 'REFRESH_TOKEN_REVOKED',
        message:
          'Se detectó reutilización de un token revocado. Todas las sesiones activas fueron cerradas por seguridad.',
      });
    }

    if (outcome.kind !== 'OK') {
      throw new UnauthorizedException({
        errorCode: 'REFRESH_TOKEN_REVOKED',
        message: 'La sesión fue revocada o expiró. Inicia sesión nuevamente.',
      });
    }

    return outcome.issued;
  }

  async logout(user: AuthenticatedUser, rawRefreshToken: string | undefined, meta: RequestMeta) {
    const now = new Date();
    if (rawRefreshToken) {
      const tokenHash = this.hashToken(rawRefreshToken);
      await this.prisma.refreshToken.updateMany({
        where: {
          userId: user.id,
          revokedAt: null,
          OR: user.sessionId
            ? [{ tokenHash }, { id: user.sessionId }]
            : [{ tokenHash }],
        },
        data: {
          revokedAt: now,
          revocationReason: 'LOGOUT',
        },
      });
    } else if (user.sessionId) {
      await this.prisma.refreshToken.updateMany({
        where: {
          userId: user.id,
          id: user.sessionId,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
          revocationReason: 'LOGOUT',
        },
      });
    } else {
      await this.prisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now, revocationReason: 'LOGOUT_ALL' },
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
      metadata: { result: 'SUCCESS', ip: meta.ipAddress, userAgent: meta.userAgent },
      requestId: meta.requestId,
    });

    return { loggedOut: true };
  }

  async getMe(user: AuthenticatedUser) {
    const dbUser = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: {
        id: true,
        username: true,
        email: true,
        fullName: true,
        role: true,
        mustChangePassword: true,
        userEstablishments: {
          where: { isActive: true, establishment: { isActive: true } },
          select: {
            isDefault: true,
            establishment: {
              select: { id: true, code: true, name: true, slug: true },
            },
          },
        },
        driverProfile: {
          select: {
            id: true,
            driverCode: true,
            vehiclePlate: true,
            motoCylinderCapacity: true,
          },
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

    const dbUser = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { id: true, passwordHash: true },
    });
    const matches = await bcrypt.compare(dto.currentPassword, dbUser.passwordHash);
    if (!matches) {
      throw new UnauthorizedException({
        errorCode: 'INVALID_CURRENT_PASSWORD',
        message: 'La contraseña actual es incorrecta.',
      });
    }

    const newHash = await bcrypt.hash(dto.newPassword, 12);

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash: newHash,
          mustChangePassword: false,
        },
      });
      await tx.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: {
          revokedAt: new Date(),
          revocationReason: 'PASSWORD_CHANGED',
        },
      });
      await this.audit.record(
        {
          establishmentId: user.defaultEstablishmentId,
          actorUserId: user.id,
          actorRole: user.role,
          module: 'iam',
          entityType: 'user',
          entityId: user.id,
          action: 'PASSWORD_CHANGED',
          metadata: { result: 'SUCCESS', ip: meta.ipAddress, userAgent: meta.userAgent },
          requestId: meta.requestId,
        },
        tx,
      );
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
    tx?: Prisma.TransactionClient,
  ): Promise<{ accessToken: string; refreshToken: string; refreshMaxAgeMs: number }> {
    const accessSecret = this.config.getOrThrow<string>('JWT_ACCESS_SECRET');
    const refreshSecret = this.config.getOrThrow<string>('JWT_REFRESH_SECRET');
    const accessExpires = this.config.get<string>('JWT_ACCESS_EXPIRES_IN') ?? '15m';
    const refreshExpires = this.config.get<string>('JWT_REFRESH_EXPIRES_IN') ?? '7d';

    const sessionId = randomUUID();

    const accessPayload: JwtPayload = {
      sub: subject.id,
      username: subject.username,
      role: subject.role,
      establishmentIds: subject.establishmentIds,
      type: 'access',
      sid: sessionId,
    };

    const refreshPayload: JwtPayload = {
      sub: subject.id,
      username: subject.username,
      role: subject.role,
      establishmentIds: subject.establishmentIds,
      type: 'refresh',
      sid: sessionId,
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
    const db = tx ?? this.prisma;
    await db.refreshToken.create({
      data: {
        id: sessionId,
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
