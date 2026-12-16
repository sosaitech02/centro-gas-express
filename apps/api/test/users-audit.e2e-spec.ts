import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { UserRole } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';

describe('Ola 1A.2 — Gestión de Usuarios IAM, RBAC, Aislamiento, Concurrencia y Auditoría (PostgreSQL Real)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const originalThrottleLimit = process.env.AUTH_LOGIN_THROTTLE_LIMIT;

  const createdUserIds: string[] = [];
  const createdEstablishmentIds: string[] = [];
  const generatedSecrets: string[] = [];
  let sutiabaEstId = '';
  let adminToken = '';
  let accountingToken = '';
  let driverToken = '';

  async function loginForToken(username: string, password: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username, password })
      .expect(200);
    return res.body.data.accessToken as string;
  }

  beforeAll(async () => {
    process.env.AUTH_LOGIN_THROTTLE_LIMIT = '200';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);

    const sutiaba = await prisma.establishment.findUniqueOrThrow({
      where: { code: 'CGE-SUTIABA' },
      select: { id: true },
    });
    sutiabaEstId = sutiaba.id;

    adminToken = await loginForToken('admin.sutiaba', 'CgeAdmin2026!');
    accountingToken = await loginForToken('contabilidad.sutiaba', 'CgeContab2026!');
    driverToken = await loginForToken('motorizado.sutiaba', 'CgeMoto2026!');
  });

  afterAll(async () => {
    if (originalThrottleLimit === undefined) {
      delete process.env.AUTH_LOGIN_THROTTLE_LIMIT;
    } else {
      process.env.AUTH_LOGIN_THROTTLE_LIMIT = originalThrottleLimit;
    }

    // Limpieza determinista de datos temporales creados durante la suite (preservando el seed de Sutiaba)
    if (prisma) {
      if (createdUserIds.length > 0) {
        await prisma.idempotencyKey.deleteMany({
          where: {
            OR: [
              { resourceId: { in: createdUserIds } },
              { actorUserId: { in: createdUserIds } },
            ],
          },
        });
      }
      if (createdUserIds.length > 0) {
        await prisma.auditLog.deleteMany({
          where: {
            OR: [
              { actorUserId: { in: createdUserIds } },
              { entityId: { in: createdUserIds } },
            ],
          },
        });
        await prisma.refreshToken.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prisma.driver.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prisma.userEstablishment.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prisma.user.deleteMany({
          where: { id: { in: createdUserIds } },
        });
      }

      if (createdEstablishmentIds.length > 0) {
        await prisma.auditLog.deleteMany({
          where: { establishmentId: { in: createdEstablishmentIds } },
        });
        await prisma.userEstablishment.deleteMany({
          where: { establishmentId: { in: createdEstablishmentIds } },
        });
        await prisma.establishment.deleteMany({
          where: { id: { in: createdEstablishmentIds } },
        });
      }
    }

    await app.close();
  });

  // =========================================================================
  // 1. PRUEBAS FUNCIONALES DE USUARIOS + ATOMICIDAD DRIVER
  // =========================================================================
  describe('1. Funcional — Usuarios, Paginación, Filtros, Atomicidad DRIVER y Reset', () => {
    it('GET /api/v1/users soporta paginación, búsqueda, filtros, orden controlado y omite passwordHash', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/users?page=1&limit=2&sortBy=username&sortOrder=asc')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeLessThanOrEqual(2);
      expect(res.body.meta.page).toBe(1);
      expect(res.body.meta.limit).toBe(2);
      expect(res.body.meta.total).toBeGreaterThanOrEqual(3);
      for (const u of res.body.data as Record<string, unknown>[]) {
        expect(u.passwordHash).toBeUndefined();
      }

      // Filtro por role + search
      const searchRes = await request(app.getHttpServer())
        .get('/api/v1/users?role=DRIVER&search=MOT-001&isActive=true')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(searchRes.body.data.length).toBe(1);
      expect(searchRes.body.data[0].username).toBe('motorizado.sutiaba');

      // Rechaza límites fuera de rango y campos sortBy no autorizados
      await request(app.getHttpServer())
        .get('/api/v1/users?limit=500')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(400);
      await request(app.getHttpServer())
        .get('/api/v1/users?sortBy=passwordHash')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(400);
    });

    it('POST /api/v1/users crea DRIVER de forma atómica y revierte todo si falla el perfil de conductor', async () => {
      const suffix = randomUUID().slice(0, 8);
      const orphanUsername = `rollback.drv.${suffix}`;

      // Intento con driverCode duplicado ('MOT-001' ya existe en Sutiaba) -> 409 y 0 usuario huérfano
      await request(app.getHttpServer())
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          username: orphanUsername,
          fullName: 'Conductor Fallido',
          role: 'DRIVER',
          driverProfile: { driverCode: 'MOT-001', motoCylinderCapacity: 4 },
        })
        .expect(409);

      const orphan = await prisma.user.findUnique({ where: { username: orphanUsername } });
      expect(orphan).toBeNull();

      // Alta exitosa atómica de DRIVER
      const okUsername = `drv.atomic.${suffix}`;
      const okDriverCode = `MOT-${suffix.slice(0, 4).toUpperCase()}`;
      const createRes = await request(app.getHttpServer())
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          username: okUsername,
          fullName: 'Carlos Méndez',
          role: 'DRIVER',
          driverProfile: {
            driverCode: okDriverCode,
            vehiclePlate: 'LE-90812',
            motoCylinderCapacity: 6,
          },
        })
        .expect(201);

      const createdId = createRes.body.data.user.id as string;
      const tempPwd = createRes.body.data.temporaryPassword as string;
      createdUserIds.push(createdId);
      generatedSecrets.push(tempPwd);

      expect(createRes.body.data.mustChangePassword).toBe(true);
      expect(typeof tempPwd).toBe('string');
      expect(tempPwd.length).toBeGreaterThanOrEqual(12);
      expect(createRes.body.data.user.driverProfile.driverCode).toBe(okDriverCode);
      expect(createRes.body.data.user.passwordHash).toBeUndefined();

      // Verificar hash bcrypt costo 12 en PostgreSQL
      const dbUser = await prisma.user.findUniqueOrThrow({
        where: { id: createdId },
        select: { passwordHash: true, mustChangePassword: true },
      });
      expect(dbUser.passwordHash.startsWith('$2b$12$') || dbUser.passwordHash.startsWith('$2a$12$')).toBe(true);
      expect(await bcrypt.compare(tempPwd, dbUser.passwordHash)).toBe(true);
    });

    it('PATCH /users/:id, PATCH /users/:id/deactivate y POST /users/:id/reset-password cumplen ciclo completo sin borrado físico', async () => {
      const suffix = randomUUID().slice(0, 8);
      const username = `acc.lifecycle.${suffix}`;

      const createRes = await request(app.getHttpServer())
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          username,
          fullName: 'Ana Morales',
          email: `${username}@cge.local`,
          role: 'ACCOUNTING',
        })
        .expect(201);

      const userId = createRes.body.data.user.id as string;
      const initialTemp = createRes.body.data.temporaryPassword as string;
      createdUserIds.push(userId);
      generatedSecrets.push(initialTemp);

      // Modificar nombre
      const patchRes = await request(app.getHttpServer())
        .patch(`/api/v1/users/${userId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ fullName: 'Ana Sofía Morales' })
        .expect(200);
      expect(patchRes.body.data.fullName).toBe('Ana Sofía Morales');

      // Iniciar sesión con clave temporal -> mustChangePassword=true bloquea /users con 403 PASSWORD_CHANGE_REQUIRED
      const firstLogin = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ username, password: initialTemp })
        .expect(200);
      expect(firstLogin.body.data.user.mustChangePassword).toBe(true);
      const tempToken = firstLogin.body.data.accessToken as string;

      const blockedOp = await request(app.getHttpServer())
        .get('/api/v1/users')
        .set('Authorization', `Bearer ${tempToken}`)
        .expect(403);
      expect(blockedOp.body.errorCode).toBe('PASSWORD_CHANGE_REQUIRED');

      // Cambiar contraseña propia habilita el acceso normal tras re-login
      const newPersonalPwd = 'PersonalCge2026!';
      generatedSecrets.push(newPersonalPwd);
      await request(app.getHttpServer())
        .post('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${tempToken}`)
        .send({ currentPassword: initialTemp, newPassword: newPersonalPwd })
        .expect(200);

      // El Access Token previo al cambio de contraseña queda revocado en 0s
      await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${tempToken}`)
        .expect(401);

      const activeToken = await loginForToken(username, newPersonalPwd);

      // Reset administrativo de contraseña -> revoca el Access Token vigente en 0s
      const resetRes = await request(app.getHttpServer())
        .post(`/api/v1/users/${userId}/reset-password`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({})
        .expect(200);

      const resetTempPwd = resetRes.body.data.temporaryPassword as string;
      generatedSecrets.push(resetTempPwd);
      expect(resetTempPwd).not.toBe(newPersonalPwd);
      expect(resetRes.body.data.mustChangePassword).toBe(true);

      const postResetCheck = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${activeToken}`)
        .expect(401);
      expect(postResetCheck.body.errorCode).toBe('SESSION_REVOKED');

      // Login con la clave reseteada y luego cambio de rol -> revoca Access Token vigente en 0s
      const postResetToken = await loginForToken(username, resetTempPwd);
      await request(app.getHttpServer())
        .patch(`/api/v1/users/${userId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ role: 'DRIVER', driverProfile: { motoCylinderCapacity: 4 } })
        .expect(200);

      const postRoleChange = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${postResetToken}`)
        .expect(401);
      expect(postRoleChange.body.errorCode).toBe('SESSION_REVOKED');

      // Desactivación lógica (sin borrado físico) y posterior reactivación lógica
      const deactRes = await request(app.getHttpServer())
        .patch(`/api/v1/users/${userId}/deactivate`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Baja temporal de prueba' })
        .expect(200);
      expect(deactRes.body.data.isActive).toBe(false);
      expect(deactRes.body.data.deactivatedAt).not.toBeNull();
      expect(deactRes.body.data.driverProfile.isActive).toBe(false);

      // Registro sigue existiendo en PostgreSQL (cero DELETE)
      const stillInDb = await prisma.user.findUnique({ where: { id: userId } });
      expect(stillInDb).not.toBeNull();
      expect(stillInDb!.isActive).toBe(false);

      // Reactivación lógica vía PATCH /users/:id
      const reactRes = await request(app.getHttpServer())
        .patch(`/api/v1/users/${userId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ isActive: true })
        .expect(200);
      expect(reactRes.body.data.isActive).toBe(true);
    });
  });

  // =========================================================================
  // 2. PRUEBAS RBAC Y ANTI-ESCALAMIENTO (RNF-SEG-03)
  // =========================================================================
  describe('2. RBAC — Anti-escalamiento de ACCOUNTING y bloqueo total de DRIVER', () => {
    it('ACCOUNTING solo lista DRIVER (y su propio perfil), crea DRIVER, pero es bloqueado con 403 PRIVILEGE_ESCALATION_BLOCKED al intentar crear ADMIN o ACCOUNTING', async () => {
      const listRes = await request(app.getHttpServer())
        .get('/api/v1/users?limit=100')
        .set('Authorization', `Bearer ${accountingToken}`)
        .expect(200);

      const roles = (listRes.body.data as Array<{ role: string; username: string }>).map(
        (u) => ({ role: u.role, username: u.username }),
      );
      expect(roles.some((u) => u.role === 'GENERAL_ADMIN')).toBe(false);
      expect(roles.some((u) => u.username === 'motorizado.sutiaba')).toBe(true);

      // ACCOUNTING crea DRIVER -> 201 OK
      const suffix = randomUUID().slice(0, 8);
      const drvRes = await request(app.getHttpServer())
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${accountingToken}`)
        .send({
          username: `acc.drv.${suffix}`,
          fullName: 'Pedro López',
          role: 'DRIVER',
        })
        .expect(201);
      createdUserIds.push(drvRes.body.data.user.id as string);
      generatedSecrets.push(drvRes.body.data.temporaryPassword as string);

      // ACCOUNTING intenta crear GENERAL_ADMIN -> 403 PRIVILEGE_ESCALATION_BLOCKED + audit_logs
      const escAdmin = await request(app.getHttpServer())
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${accountingToken}`)
        .send({
          username: `esc.admin.${suffix}`,
          fullName: 'Intento Escalamiento Admin',
          role: 'GENERAL_ADMIN',
        })
        .expect(403);
      expect(escAdmin.body.errorCode).toBe('PRIVILEGE_ESCALATION_BLOCKED');

      const secAuditAdmin = await prisma.auditLog.findFirst({
        where: {
          module: 'iam',
          action: 'SECURITY_PRIVILEGE_ESCALATION_BLOCKED',
          requestId: escAdmin.body.requestId as string,
        },
      });
      expect(secAuditAdmin).not.toBeNull();
      expect(secAuditAdmin!.establishmentId).toBe(sutiabaEstId);

      // ACCOUNTING intenta crear ACCOUNTING -> 403 PRIVILEGE_ESCALATION_BLOCKED + audit_logs
      const escAcc = await request(app.getHttpServer())
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${accountingToken}`)
        .send({
          username: `esc.acc.${suffix}`,
          fullName: 'Intento Escalamiento Contab',
          role: 'ACCOUNTING',
        })
        .expect(403);
      expect(escAcc.body.errorCode).toBe('PRIVILEGE_ESCALATION_BLOCKED');

      // ACCOUNTING no puede editar, desactivar, resetear ni leer auditoría
      const targetId = drvRes.body.data.user.id as string;
      await request(app.getHttpServer())
        .patch(`/api/v1/users/${targetId}`)
        .set('Authorization', `Bearer ${accountingToken}`)
        .send({ fullName: 'Editado Ilegal' })
        .expect(403);
      await request(app.getHttpServer())
        .patch(`/api/v1/users/${targetId}/deactivate`)
        .set('Authorization', `Bearer ${accountingToken}`)
        .send({})
        .expect(403);
      await request(app.getHttpServer())
        .post(`/api/v1/users/${targetId}/reset-password`)
        .set('Authorization', `Bearer ${accountingToken}`)
        .send({})
        .expect(403);
      await request(app.getHttpServer())
        .get('/api/v1/audit/logs')
        .set('Authorization', `Bearer ${accountingToken}`)
        .expect(403);
    });

    it('DRIVER recibe 403 al intentar consultar/crear usuarios o consultar auditoría', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/users')
        .set('Authorization', `Bearer ${driverToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${driverToken}`)
        .send({ username: 'driver.illegal', fullName: 'No permitido', role: 'DRIVER' })
        .expect(403);
      await request(app.getHttpServer())
        .get('/api/v1/audit/logs')
        .set('Authorization', `Bearer ${driverToken}`)
        .expect(403);
    });
  });

  // =========================================================================
  // 3. AISLAMIENTO REAL ENTRE ESTABLECIMIENTOS Y CONCURRENCIA ÚLTIMO ADMIN
  // =========================================================================
  describe('3. Aislamiento Multi-Establecimiento y Concurrencia Real del Último GENERAL_ADMIN', () => {
    let isoEstId = '';
    let isoAdmin1Id = '';
    let isoAdmin2Id = '';
    let isoAdmin1Token = '';
    let isoAdmin2Token = '';

    beforeAll(async () => {
      const suffix = randomUUID().slice(0, 6);
      const org = await prisma.organization.findFirstOrThrow({ select: { id: true } });

      const isoEst = await prisma.establishment.create({
        data: {
          organizationId: org.id,
          code: `CGE-ISO-${suffix.toUpperCase()}`,
          name: `Centro Gas Express — Sede Aislada ${suffix}`,
          slug: `cge-iso-${suffix}`,
          isActive: true,
        },
      });
      isoEstId = isoEst.id;
      createdEstablishmentIds.push(isoEstId);

      const pwdHash = await bcrypt.hash('IsoAdmin2026!', 12);

      const a1 = await prisma.user.create({
        data: {
          username: `iso.admin1.${suffix}`,
          fullName: 'Admin Sede Aislada 1',
          passwordHash: pwdHash,
          role: UserRole.GENERAL_ADMIN,
          isActive: true,
          mustChangePassword: false,
        },
      });
      const a2 = await prisma.user.create({
        data: {
          username: `iso.admin2.${suffix}`,
          fullName: 'Admin Sede Aislada 2',
          passwordHash: pwdHash,
          role: UserRole.GENERAL_ADMIN,
          isActive: true,
          mustChangePassword: false,
        },
      });
      isoAdmin1Id = a1.id;
      isoAdmin2Id = a2.id;
      createdUserIds.push(isoAdmin1Id, isoAdmin2Id);

      await prisma.userEstablishment.createMany({
        data: [
          { userId: isoAdmin1Id, establishmentId: isoEstId, isDefault: true, isActive: true },
          { userId: isoAdmin2Id, establishmentId: isoEstId, isDefault: true, isActive: true },
        ],
      });

      await prisma.auditLog.create({
        data: {
          establishmentId: isoEstId,
          actorUserId: isoAdmin1Id,
          actorRole: 'GENERAL_ADMIN',
          module: 'iam',
          entityType: 'user',
          entityId: isoAdmin1Id,
          action: 'ISO_SENTINEL_EVENT',
          requestId: `req_iso_${suffix}`,
        },
      });

      isoAdmin1Token = await loginForToken(a1.username, 'IsoAdmin2026!');
      isoAdmin2Token = await loginForToken(a2.username, 'IsoAdmin2026!');
    });

    it('Aislamiento estricto: Sutiaba no ve ni modifica usuarios ni auditoría de otra sede ni puede forjar X-Establishment-Id', async () => {
      // Sutiaba no ve usuarios de isoEst
      const listRes = await request(app.getHttpServer())
        .get('/api/v1/users?limit=100')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      const ids = (listRes.body.data as Array<{ id: string }>).map((u) => u.id);
      expect(ids).not.toContain(isoAdmin1Id);
      expect(ids).not.toContain(isoAdmin2Id);

      // Sutiaba no puede modificar, desactivar ni resetear usuario de otra sede -> 404
      await request(app.getHttpServer())
        .patch(`/api/v1/users/${isoAdmin1Id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ fullName: 'Intento Cruzado' })
        .expect(404);
      await request(app.getHttpServer())
        .patch(`/api/v1/users/${isoAdmin1Id}/deactivate`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({})
        .expect(404);
      await request(app.getHttpServer())
        .post(`/api/v1/users/${isoAdmin1Id}/reset-password`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({})
        .expect(404);

      // Sutiaba no ve auditoría de otra sede
      const auditRes = await request(app.getHttpServer())
        .get('/api/v1/audit/logs?action=ISO_SENTINEL_EVENT')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(auditRes.body.data).toEqual([]);

      // Forjar X-Establishment-Id de una sede sin membresía -> 403
      const forged = await request(app.getHttpServer())
        .get('/api/v1/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Establishment-Id', isoEstId)
        .expect(403);
      expect(forged.body.errorCode).toBe('ESTABLISHMENT_ACCESS_DENIED');

      // Asociar un nuevo usuario a una sede sin membresía -> 403
      await request(app.getHttpServer())
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          username: `cross.est.${randomUUID().slice(0, 6)}`,
          fullName: 'Usuario Cruzado',
          role: 'DRIVER',
          establishmentIds: [isoEstId],
        })
        .expect(403);
    });

    it('Bloquea auto-desactivación y protege el último GENERAL_ADMIN ante dos desactivaciones simultáneas reales', async () => {
      // Auto-desactivación bloqueada
      const selfDeact = await request(app.getHttpServer())
        .patch(`/api/v1/users/${isoAdmin1Id}/deactivate`)
        .set('Authorization', `Bearer ${isoAdmin1Token}`)
        .send({})
        .expect(409);
      expect(selfDeact.body.errorCode).toBe('SELF_DEACTIVATION_FORBIDDEN');

      // Carrera concurrente real contra PostgreSQL:
      // Admin1 intenta desactivar a Admin2 AL MISMO TIEMPO que Admin2 intenta desactivar a Admin1
      const [res1, res2] = await Promise.all([
        request(app.getHttpServer())
          .patch(`/api/v1/users/${isoAdmin2Id}/deactivate`)
          .set('Authorization', `Bearer ${isoAdmin1Token}`)
          .send({ reason: 'Carrera concurrente 1' }),
        request(app.getHttpServer())
          .patch(`/api/v1/users/${isoAdmin1Id}/deactivate`)
          .set('Authorization', `Bearer ${isoAdmin2Token}`)
          .send({ reason: 'Carrera concurrente 2' }),
      ]);

      const statuses = [res1.status, res2.status].sort((a, b) => a - b);
      expect(statuses).toEqual([200, 409]);

      const failed = res1.status === 409 ? res1 : res2;
      expect(failed.body.errorCode).toBe('LAST_GENERAL_ADMIN_PROTECTED');

      // Garantía absoluta en PostgreSQL: exactamente 1 GENERAL_ADMIN sigue activo en la sede aislada
      const remainingActiveAdmins = await prisma.user.count({
        where: {
          role: UserRole.GENERAL_ADMIN,
          isActive: true,
          userEstablishments: { some: { establishmentId: isoEstId, isActive: true } },
        },
      });
      expect(remainingActiveAdmins).toBe(1);

      // El admin que fue desactivado tiene su Access Token revocado en 0s
      const deactivatedToken = res1.status === 200 ? isoAdmin2Token : isoAdmin1Token;
      const survivorToken = res1.status === 200 ? isoAdmin1Token : isoAdmin2Token;
      const deactivatedId = res1.status === 200 ? isoAdmin2Id : isoAdmin1Id;
      const survivorId = res1.status === 200 ? isoAdmin1Id : isoAdmin2Id;

      const revCheck = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${deactivatedToken}`)
        .expect(401);
      expect(revCheck.body.errorCode).toBe('SESSION_REVOKED');

      // Reactivar al admin desactivado y probar también carrera concurrente de degradación de rol (PATCH role=ACCOUNTING)
      await request(app.getHttpServer())
        .patch(`/api/v1/users/${deactivatedId}`)
        .set('Authorization', `Bearer ${survivorToken}`)
        .send({ isActive: true })
        .expect(200);

      const reactivatedUser = await prisma.user.findUniqueOrThrow({
        where: { id: deactivatedId },
        select: { username: true },
      });
      const refreshedOtherToken = await loginForToken(reactivatedUser.username, 'IsoAdmin2026!');

      const [dem1, dem2] = await Promise.all([
        request(app.getHttpServer())
          .patch(`/api/v1/users/${deactivatedId}`)
          .set('Authorization', `Bearer ${survivorToken}`)
          .send({ role: 'ACCOUNTING' }),
        request(app.getHttpServer())
          .patch(`/api/v1/users/${survivorId}`)
          .set('Authorization', `Bearer ${refreshedOtherToken}`)
          .send({ role: 'ACCOUNTING' }),
      ]);

      expect([dem1.status, dem2.status].sort((a, b) => a - b)).toEqual([200, 409]);
      const demFailed = dem1.status === 409 ? dem1 : dem2;
      expect(demFailed.body.errorCode).toBe('LAST_GENERAL_ADMIN_PROTECTED');

      const activeAdminsAfterDemote = await prisma.user.count({
        where: {
          role: UserRole.GENERAL_ADMIN,
          isActive: true,
          userEstablishments: { some: { establishmentId: isoEstId, isActive: true } },
        },
      });
      expect(activeAdminsAfterDemote).toBe(1);
    });
  });

  // =========================================================================
  // 4. IDEMPOTENCIA (SIN RE-EXPONER CONTRASEÑAS) Y AUDITORÍA DE SOLO LECTURA
  // =========================================================================
  describe('4. Idempotencia segura y Auditoría de solo lectura sin fugas de secretos', () => {
    it('Idempotency-Key evita duplicar usuarios, nunca re-revela contraseñas temporales y rechaza payload distinto con 409', async () => {
      const suffix = randomUUID().slice(0, 8);
      const idemKey = `idem-create-${suffix}`;
      const payload = {
        username: `idem.user.${suffix}`,
        fullName: 'Usuario Idempotente',
        role: 'DRIVER',
      };

      // Primera ejecución -> 201 con contraseña temporal entregada una sola vez
      const first = await request(app.getHttpServer())
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', idemKey)
        .send(payload)
        .expect(201);

      const userId = first.body.data.user.id as string;
      const tempPwd = first.body.data.temporaryPassword as string;
      createdUserIds.push(userId);
      generatedSecrets.push(tempPwd);

      expect(typeof tempPwd).toBe('string');
      expect(first.body.data.replayed).toBe(false);

      // Repetición idéntica -> 200, mismo usuario, 0 duplicados y temporaryPassword=null
      const replay = await request(app.getHttpServer())
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', idemKey)
        .send(payload)
        .expect(200);

      expect(replay.body.data.user.id).toBe(userId);
      expect(replay.body.data.replayed).toBe(true);
      expect(replay.body.data.temporaryPassword).toBeNull();
      expect(typeof replay.body.data.temporaryPasswordNote).toBe('string');

      const countInDb = await prisma.user.count({ where: { username: payload.username } });
      expect(countInDb).toBe(1);

      // Reutilización de la misma clave con payload distinto -> 409
      const mismatch = await request(app.getHttpServer())
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', idemKey)
        .send({ ...payload, fullName: 'Nombre Alterado' })
        .expect(409);
      expect(mismatch.body.errorCode).toBe('IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD');

      // Idempotencia en reset-password tampoco re-revela contraseña temporal
      const resetKey = `idem-reset-${suffix}`;
      const r1 = await request(app.getHttpServer())
        .post(`/api/v1/users/${userId}/reset-password`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', resetKey)
        .send({})
        .expect(200);
      expect(typeof r1.body.data.temporaryPassword).toBe('string');
      generatedSecrets.push(r1.body.data.temporaryPassword as string);

      const r2 = await request(app.getHttpServer())
        .post(`/api/v1/users/${userId}/reset-password`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', resetKey)
        .send({})
        .expect(200);
      expect(r2.body.data.replayed).toBe(true);
      expect(r2.body.data.temporaryPassword).toBeNull();

      // Deduplicación concurrente en vuelo (Promise.all con misma Idempotency-Key y mismo payload)
      const concKey = `idem-conc-${suffix}`;
      const concPayload = {
        username: `idem.conc.${suffix}`,
        fullName: 'Usuario Concurrente Idempotente',
        role: 'DRIVER',
      };
      const [c1, c2] = await Promise.all([
        request(app.getHttpServer())
          .post('/api/v1/users')
          .set('Authorization', `Bearer ${adminToken}`)
          .set('Idempotency-Key', concKey)
          .send(concPayload),
        request(app.getHttpServer())
          .post('/api/v1/users')
          .set('Authorization', `Bearer ${adminToken}`)
          .set('Idempotency-Key', concKey)
          .send(concPayload),
      ]);

      // DEC-013: una sola ejecución adquiere la reserva (201). El competidor recibe
      // 409 IDEMPOTENCY_IN_PROGRESS + Retry-After: 1 o replay si ya estaba COMPLETED.
      const createdResp = c1.status === 201 ? c1 : c2.status === 201 ? c2 : null;
      const otherResp = createdResp === c1 ? c2 : c1;
      expect(createdResp).not.toBeNull();
      expect([200, 409]).toContain(otherResp.status);
      if (otherResp.status === 409) {
        expect(otherResp.body.errorCode).toBe('IDEMPOTENCY_IN_PROGRESS');
        expect(otherResp.headers['retry-after']).toBe('1');
      } else {
        expect(otherResp.headers['idempotency-replayed']).toBe('true');
      }
      const concUserId = createdResp!.body.data.user.id as string;
      createdUserIds.push(concUserId);
      generatedSecrets.push(createdResp!.body.data.temporaryPassword as string);
      if (otherResp.status === 200) {
        expect(otherResp.body.data.user.id).toBe(concUserId);
        expect(otherResp.body.data.replayed).toBe(true);
        expect(otherResp.body.data.temporaryPassword).toBeNull();
      }
      expect(await prisma.user.count({ where: { username: concPayload.username } })).toBe(1);
      expect(
        await prisma.auditLog.count({
          where: { action: 'USER_CREATED', entityId: concUserId },
        }),
      ).toBe(1);
    });

    it('GET /api/v1/audit/logs es de solo lectura, filtra por categoría SECURITY/OPERATIONAL y no expone secretos', async () => {
      const secRes = await request(app.getHttpServer())
        .get('/api/v1/audit/logs?category=SECURITY&module=iam&limit=20&sortOrder=desc')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(Array.isArray(secRes.body.data)).toBe(true);
      expect(secRes.body.data.length).toBeGreaterThan(0);
      expect(secRes.body.meta.page).toBe(1);

      for (const row of secRes.body.data as Array<Record<string, unknown>>) {
        expect(row.category).toBe('SECURITY');
        expect(row.establishmentId).toBe(sutiabaEstId);
      }

      // Verificar ausencia total de contraseñas/hashes en todos los registros devueltos
      const allLogs = await request(app.getHttpServer())
        .get('/api/v1/audit/logs?limit=100')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      const serialized = JSON.stringify(allLogs.body.data);
      expect(serialized).not.toContain('passwordHash');
      expect(serialized).not.toContain('temporaryPassword');
      for (const secret of generatedSecrets) {
        expect(serialized).not.toContain(secret);
      }

      // Solo lectura: no existen endpoints mutables sobre /audit/logs
      await request(app.getHttpServer())
        .post('/api/v1/audit/logs')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({})
        .expect(404);
      await request(app.getHttpServer())
        .delete('/api/v1/audit/logs')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(404);
    });
  });
});
