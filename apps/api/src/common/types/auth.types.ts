import type { Request } from 'express';
import type { UserRole } from '@prisma/client';
import type { Permission } from '../constants/permissions';

export interface JwtPayload {
  sub: string;
  username: string;
  role: UserRole;
  establishmentIds: string[];
  type: 'access' | 'refresh';
  /** ID de la fila activa en refresh_tokens vinculada a esta sesión (revocación instantánea) */
  sid?: string;
  jti?: string;
}

export interface UserEstablishmentSummary {
  id: string;
  code: string;
  name: string;
  slug: string;
  isDefault: boolean;
}

export interface AuthenticatedUser {
  id: string;
  username: string;
  email: string | null;
  fullName: string;
  role: UserRole;
  mustChangePassword: boolean;
  establishmentIds: string[];
  defaultEstablishmentId: string | null;
  driverId: string | null;
  sessionId: string | null;
  permissions: Permission[];
}

export interface AuthenticatedRequest extends Request {
  requestId: string;
  user?: AuthenticatedUser;
  establishmentId?: string;
}
