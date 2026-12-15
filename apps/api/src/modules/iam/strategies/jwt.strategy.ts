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
    if (payload.type !== 'access') {
      throw new UnauthorizedException({
        errorCode: 'INVALID_TOKEN_TYPE',
        message: 'El token proporcionado no es un token de acceso válido.',
      });
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        userEstablishments: {
          where: { isActive: true, establishment: { isActive: true } },
          select: { establishmentId: true, isDefault: true },
        },
        driverProfile: {
          select: { id: true },
        },
      },
    });

    if (!user || !user.isActive || user.role !== payload.role) {
      throw new UnauthorizedException({
        errorCode: 'SESSION_REVOKED',
        message: 'Tu sesión no es válida o tu cuenta fue desactivada o modificada.',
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
      permissions: getPermissionsForRole(user.role),
    };
  }
}
