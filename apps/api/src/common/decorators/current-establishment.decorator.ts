import {
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../types/auth.types';

/**
 * Extrae el establishmentId ya validado por EstablishmentContextGuard.
 * Nunca confía en cabeceras sin membresía verificada en user_establishments.
 */
export const CurrentEstablishmentId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!req.establishmentId) {
      throw new ForbiddenException({
        errorCode: 'ESTABLISHMENT_CONTEXT_REQUIRED',
        message: 'No existe un establecimiento activo autorizado para tu cuenta.',
      });
    }
    return req.establishmentId;
  },
);
