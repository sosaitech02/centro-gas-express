import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { getPermissionsForRole, PERMISSIONS } from '../src/common/constants/permissions';
import { EstablishmentContextGuard } from '../src/common/guards/establishment-context.guard';
import { MustChangePasswordGuard } from '../src/common/guards/must-change-password.guard';
import { PermissionsGuard } from '../src/common/guards/permissions.guard';
import type { AuthenticatedRequest, AuthenticatedUser } from '../src/common/types/auth.types';

function createMockContext(req: Partial<AuthenticatedRequest>): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => req,
    }),
  } as unknown as ExecutionContext;
}

function buildUser(role: UserRole, overrides?: Partial<AuthenticatedUser>): AuthenticatedUser {
  return {
    id: 'user-1',
    username: 'test.user',
    email: 'test@centrogasexpress.local',
    fullName: 'Usuario Prueba',
    role,
    mustChangePassword: false,
    establishmentIds: ['est-sutiaba-uuid'],
    defaultEstablishmentId: 'est-sutiaba-uuid',
    driverId: role === UserRole.DRIVER ? 'driver-1' : null,
    sessionId: 'session-1',
    permissions: getPermissionsForRole(role),
    ...overrides,
  };
}

describe('RBAC, Anti-Escalamiento y Aislamiento Guards', () => {
  describe('PermissionsGuard (RBAC-MATRIX + DEC-012)', () => {
    it('permite a GENERAL_ADMIN exportar Clientes y aprobar liquidaciones', () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue([
          PERMISSIONS.REPORTS_CUSTOMERS_EXPORT,
          PERMISSIONS.COMMISSIONS_SETTLE,
        ]),
      } as unknown as Reflector;
      const guard = new PermissionsGuard(reflector);
      const ctx = createMockContext({ user: buildUser(UserRole.GENERAL_ADMIN) });
      expect(guard.canActivate(ctx)).toBe(true);
    });

    it('bloquea con 403 a ACCOUNTING al intentar exportar Clientes o Ubicaciones (DEC-012)', () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue([PERMISSIONS.REPORTS_CUSTOMERS_EXPORT]),
      } as unknown as Reflector;
      const guard = new PermissionsGuard(reflector);
      const ctx = createMockContext({ user: buildUser(UserRole.ACCOUNTING) });
      expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
    });

    it('bloquea con 403 a ACCOUNTING al intentar liquidar comisiones o editar catálogo/usuarios', () => {
      const restrictedForAccounting = [
        PERMISSIONS.COMMISSIONS_SETTLE,
        PERMISSIONS.COMMISSIONS_ADJUST,
        PERMISSIONS.CATALOG_MANAGE,
        PERMISSIONS.SETTINGS_GENERAL_MANAGE,
        PERMISSIONS.IAM_USERS_UPDATE,
        PERMISSIONS.IAM_USERS_DEACTIVATE,
        PERMISSIONS.LOCATIONS_MERGE,
      ];

      for (const perm of restrictedForAccounting) {
        const reflector = {
          getAllAndOverride: jest.fn().mockReturnValue([perm]),
        } as unknown as Reflector;
        const guard = new PermissionsGuard(reflector);
        const ctx = createMockContext({ user: buildUser(UserRole.ACCOUNTING) });
        expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
      }
    });

    it('permite a ACCOUNTING confirmar compras y preparar pre-liquidación DRAFT (DEC-012)', () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue([
          PERMISSIONS.PURCHASING_ORDERS_CONFIRM,
          PERMISSIONS.COMMISSIONS_PREPARE_SETTLEMENT,
          PERMISSIONS.REPORTS_PURCHASES_EXPORT,
        ]),
      } as unknown as Reflector;
      const guard = new PermissionsGuard(reflector);
      const ctx = createMockContext({ user: buildUser(UserRole.ACCOUNTING) });
      expect(guard.canActivate(ctx)).toBe(true);
    });

    it('bloquea con 403 a DRIVER en rutas administrativas o de caja', () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue([PERMISSIONS.CASH_SESSIONS_OPEN]),
      } as unknown as Reflector;
      const guard = new PermissionsGuard(reflector);
      const ctx = createMockContext({ user: buildUser(UserRole.DRIVER) });
      expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
    });
  });

  describe('EstablishmentContextGuard (DEC-006)', () => {
    it('asigna establecimiento autorizado y rechaza con 403 acceso a otro establishment_id', () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue(false),
      } as unknown as Reflector;
      const guard = new EstablishmentContextGuard(reflector);

      const allowedReq: Partial<AuthenticatedRequest> = {
        user: buildUser(UserRole.ACCOUNTING),
        header: jest.fn().mockReturnValue('est-sutiaba-uuid') as never,
      };
      expect(guard.canActivate(createMockContext(allowedReq))).toBe(true);
      expect(allowedReq.establishmentId).toBe('est-sutiaba-uuid');

      const forgedReq: Partial<AuthenticatedRequest> = {
        user: buildUser(UserRole.ACCOUNTING),
        header: jest.fn().mockReturnValue('est-otra-sede-no-autorizada') as never,
      };
      expect(() => guard.canActivate(createMockContext(forgedReq))).toThrow(ForbiddenException);
    });
  });

  describe('MustChangePasswordGuard', () => {
    it('bloquea rutas operativas con 403 PASSWORD_CHANGE_REQUIRED cuando mustChangePassword=true', () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue(false),
      } as unknown as Reflector;
      const guard = new MustChangePasswordGuard(reflector);
      const ctx = createMockContext({
        user: buildUser(UserRole.DRIVER, { mustChangePassword: true }),
      });
      expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
    });
  });
});
