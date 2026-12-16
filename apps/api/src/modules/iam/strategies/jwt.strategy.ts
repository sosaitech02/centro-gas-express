import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { getPermissionsForRole } from '../../../common/constants/permissions';
import type { AuthenticatedUser, JwtPayload } from '../../../common/types/auth.types';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const secret = config.get<string>('JWT_ACCESS_SECRET');
    if (!secret) {
      throw new Error('JWT_ACCESS_SECRET no está configurado.');
    }
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    if (payload.type !== 'access' || !payload.sid) {
      throw new UnauthorizedException({
        errorCode: 'INVALID_TOKEN_TYPE',
        message: 'El token proporcionado no es un token de acceso válido.',
      });
    }

    // Lectura única por PK de usuario + sesión vinculada (refresh_tokens.id = payload.sid)
    // Garantiza revocación inmediata (0s) ante logout, rotación, reuse detection,
    // desactivación de cuenta, cambio de rol y restablecimiento/cambio de contraseña.
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        username: true,
        email: true,
        fullName: true,
        role: true,
        isActive: true,
        mustChangePassword: true,
        userEstablishments: {
          where: { isActive: true, establishment: { isActive: true } },
          select: { establishmentId: true, isDefault: true },
        },
        driverProfile: {
          select: { id: true },
        },
        refreshTokens: {
          where: { id: payload.sid },
          select: { id: true, revokedAt: true, expiresAt: true },
          take: 1,
        },
      },
    });

    const activeSession = user?.refreshTokens[0] ?? null;
    if (
      !user ||
      !user.isActive ||
      user.role !== payload.role ||
      !activeSession ||
      activeSession.revokedAt !== null ||
      activeSession.expiresAt.getTime() <= Date.now()
    ) {
      throw new UnauthorizedException({
        errorCode: 'SESSION_REVOKED',
        message: 'Tu sesión no es válida, fue cerrada o tu cuenta fue modificada.',
      });
    }

    const establishmentIds = user.userEstablishments.map((ue) => ue.establishmentId);
    const defaultEst =
      user.userEstablishments.find((ue) => ue.isDefault)?.establishmentId ??
      establishmentIds[0] ??
      null;

    return {
      id: user.id,
      username: user.username,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
      establishmentIds,
      defaultEstablishmentId: defaultEst,
      driverId: user.driverProfile?.id ?? null,
      sessionId: activeSession.id,
      permissions: getPermissionsForRole(user.role),
    };
  }
}
