import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import type { AuthenticatedRequest } from '../types/auth.types';

/**
 * Garantiza aislamiento estricto por establecimiento (DEC-006 / RNF-SEG-02).
 * Si el cliente envía X-Establishment-Id, valida que pertenezca a las sedes autorizadas
 * del usuario; si se omite, asigna su establecimiento por defecto.
 */
@Injectable()
export class EstablishmentContextGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = req.user;
    if (!user) {
      return true;
    }

    const headerValue = req.header('x-establishment-id')?.trim();
    if (headerValue) {
      if (!user.establishmentIds.includes(headerValue)) {
        throw new ForbiddenException({
          errorCode: 'ESTABLISHMENT_ACCESS_DENIED',
          message: 'No tienes acceso autorizado al establecimiento especificado.',
        });
      }
      req.establishmentId = headerValue;
      return true;
    }

    if (user.defaultEstablishmentId) {
      req.establishmentId = user.defaultEstablishmentId;
    } else if (user.establishmentIds.length > 0) {
      req.establishmentId = user.establishmentIds[0];
    }

    return true;
  }
}
