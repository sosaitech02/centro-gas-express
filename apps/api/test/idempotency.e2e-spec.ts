import 'dotenv/config';
import { BadRequestException, ConflictException, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IdempotencyStatus, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { IdempotencyService } from '../src/infrastructure/idempotency/idempotency.service';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';
import { AuditService } from '../src/modules/audit/audit.service';

function isolatedDatabaseName(): string {
  const raw = process.env.DATABASE_URL ?? '';
  try {
    return new URL(raw.replace(/^postgresql:/, 'http:')).pathname.replace(/^\//, '');
  } catch {
    return '';
  }
}

const TEST_DB = isolatedDatabaseName();
if (!/(_test|_e2e)$/.test(TEST_DB)) {
  throw new Error(
    `idempotency.e2e-spec requiere una base aislada (_test|_e2e); DATABASE_URL apunta a '${TEST_DB || 'desconocida'}'.`,
  );
}

const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('DEC-013 — Idempotencia persistente y transaccional en PostgreSQL', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let idempotency: IdempotencyService;
  let audit: AuditService;

  let sutiabaId = '';
  let adminId = '';
  let accountingId = '';
  let adminToken = '';
  let accountingToken = '';

  const originalThrottleLimit = process.env.AUTH_LOGIN_THROTTLE_LIMIT;
  const createdUserIds: string[] = [];
  const createdCategoryIds: string[] = [];
  const usedKeys: string[] = [];
  let tempEstablishmentId = '';
  let counter = 0;

  function uniqueCode(prefix = 'IDEM'): string {
    counter += 1;
    return `${prefix}-${RUN}-${counter}`.slice(0, 40);
  }

  function uniqueKey(prefix = 'idem-e2e'): string {
    const key = `${prefix}-${RUN}-${randomUUID().slice(0, 8)}`;
    usedKeys.push(key);
    return key;
  }

  async function loginForToken(username: string, password: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username, password })
      .expect(200);
    return res.body.data.accessToken as string;
  }

  async function createCategory(tx: Prisma.TransactionClient, code: string) {
    return tx.productCategory.create({
      data: { establishmentId: sutiabaId, name: `Idem Test ${code}`, code },
      select: { id: true, code: true },
    });
  }

  function baseExecuteParams(overrides: {
    operationKey: string;
    idempotencyKey: string;
    requestPayload: unknown;
    code: string;
    actorUserId?: string;
    establishmentId?: string;
    routeParams?: unknown;
    queryParams?: unknown;
    auditAction?: string;
    onCallback?: (cat: { id: string; code: string }) => Promise<void> | void;
  }) {
    let callbackCount = 0;
    const execute = idempotency.execute<{ categoryId: string; code: string }>({
      establishmentId: overrides.establishmentId ?? sutiabaId,
      actorUserId: overrides.actorUserId ?? adminId,
      operationKey: overrides.operationKey,
      idempotencyKey: overrides.idempotencyKey,
      requestPayload: overrides.requestPayload,
      routeParams: overrides.routeParams,
      queryParams: overrides.queryParams,
      responseStatus: 201,
      execute: async (tx) => {
        callbackCount += 1;
        const cat = await createCategory(tx, overrides.code);
        createdCategoryIds.push(cat.id);
        await audit.record(
          {
            establishmentId: overrides.establishmentId ?? sutiabaId,
            actorUserId: overrides.actorUserId ?? adminId,
            actorRole: 'GENERAL_ADMIN',
            module: 'idempotency-test',
            entityType: 'test',
            entityId: cat.id,
            action: overrides.auditAction ?? 'TEST_IDEM_OK',
            metadata: { result: 'SUCCESS' },
            requestId: `test-${RUN}`,
          },
          tx,
        );
        await overrides.onCallback?.(cat);
        return { categoryId: cat.id, code: cat.code };
      },
      sanitizeForReplay: (result) => ({
        categoryId: result.categoryId,
        code: result.code,
      }),
    });
    return { execute, getCallbackCount: () => callbackCount };
  }

  beforeAll(async () => {
    process.env.AUTH_LOGIN_THROTTLE_LIMIT = '500';

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    idempotency = app.get(IdempotencyService);
    audit = app.get(AuditService);

    const sutiaba = await prisma.establishment.findUniqueOrThrow({
      where: { code: 'CGE-SUTIABA' },
      select: { id: true, organizationId: true },
    });
    sutiabaId = sutiaba.id;
    const admin = await prisma.user.findUniqueOrThrow({
      where: { username: 'admin.sutiaba' },
      select: { id: true },
    });
    adminId = admin.id;
    const accounting = await prisma.user.findUniqueOrThrow({
      where: { username: 'contabilidad.sutiaba' },
      select: { id: true },
    });
    accountingId = accounting.id;

    adminToken = await loginForToken('admin.sutiaba', 'CgeAdmin2026!');
    accountingToken = await loginForToken('contabilidad.sutiaba', 'CgeContab2026!');

    const tempEst = await prisma.establishment.create({
      data: {
        organizationId: sutiaba.organizationId,
        code: `IDEM${RUN}`.slice(0, 40),
        name: `Sede temporal idempotencia ${RUN}`,
        slug: `idem-${RUN.toLowerCase()}`,
      },
      select: { id: true },
    });
    tempEstablishmentId = tempEst.id;
    await prisma.userEstablishment.create({
      data: { userId: adminId, establishmentId: tempEstablishmentId, isDefault: false, isActive: true },
    });
  });

  afterAll(async () => {
    if (originalThrottleLimit === undefined) delete process.env.AUTH_LOGIN_THROTTLE_LIMIT;
    else process.env.AUTH_LOGIN_THROTTLE_LIMIT = originalThrottleLimit;
    delete process.env.IDEMPOTENCY_LOCK_TTL_MS;

    if (prisma) {
      const scopeOr: Prisma.IdempotencyKeyWhereInput[] = [
        { operationKey: { startsWith: 'TEST:' } },
      ];
      if (usedKeys.length > 0) scopeOr.push({ idempotencyKey: { in: usedKeys } });
      await prisma.idempotencyKey.deleteMany({ where: { OR: scopeOr } });

      if (createdCategoryIds.length > 0) {
        await prisma.auditLog.deleteMany({
          where: { OR: [{ entityId: { in: createdCategoryIds } }, { action: { startsWith: 'TEST_IDEM' } }] },
        });
        await prisma.productCategory.deleteMany({ where: { id: { in: createdCategoryIds } } });
      } else {
        await prisma.auditLog.deleteMany({ where: { action: { startsWith: 'TEST_IDEM' } } });
      }

      if (createdUserIds.length > 0) {
        await prisma.auditLog.deleteMany({ where: { entityId: { in: createdUserIds } } });
        await prisma.refreshToken.deleteMany({ where: { userId: { in: createdUserIds } } });
        await prisma.driver.deleteMany({ where: { userId: { in: createdUserIds } } });
        await prisma.userEstablishment.deleteMany({ where: { userId: { in: createdUserIds } } });
        await prisma.idempotencyKey.deleteMany({ where: { actorUserId: { in: createdUserIds } } });
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
      if (tempEstablishmentId) {
        await prisma.idempotencyKey.deleteMany({ where: { establishmentId: tempEstablishmentId } });
        await prisma.auditLog.deleteMany({ where: { establishmentId: tempEstablishmentId } });
        await prisma.userEstablishment.deleteMany({ where: { establishmentId: tempEstablishmentId } });
        await prisma.establishment.deleteMany({ where: { id: tempEstablishmentId } });
      }
    }
    await app.close();
  });

  it('1. Replay exacto: segunda ejecución devuelve resultado persistido sin duplicar negocio ni auditoría', async () => {
    const key = uniqueKey();
    const operationKey = 'TEST:REPLAY';
    const code = uniqueCode();
    const params = {
      operationKey,
      idempotencyKey: key,
      requestPayload: { name: 'Replay', amount: '100.00' },
      code,
    };

    const first = baseExecuteParams(params);
    const r1 = await first.execute;
    expect(r1.replayed).toBe(false);
    expect(r1.responseStatus).toBe(201);
    expect(r1.data.code).toBe(code);

    const second = baseExecuteParams(params);
    const r2 = await second.execute;
    expect(r2.replayed).toBe(true);
    expect(r2.responseStatus).toBe(201);
    expect(r2.data).toEqual(r1.data);
    expect(second.getCallbackCount()).toBe(0);
    expect(await prisma.productCategory.count({ where: { code } })).toBe(1);
    expect(
      await prisma.auditLog.count({ where: { action: 'TEST_IDEM_OK', entityId: r1.data.categoryId } }),
    ).toBe(1);

    const row = await prisma.idempotencyKey.findUniqueOrThrow({
      where: {
        establishmentId_actorUserId_operationKey_idempotencyKey: {
          establishmentId: sutiabaId,
          actorUserId: adminId,
          operationKey,
          idempotencyKey: key,
        },
      },
    });
    expect(row.status).toBe(IdempotencyStatus.COMPLETED);
    expect(row.responseStatus).toBe(201);
  });

  it('2. Conflicto de payload: misma clave y ámbito con payload distinto devuelve 409 sin ejecutar negocio', async () => {
    const key = uniqueKey();
    const operationKey = 'TEST:CONFLICT';
    const code1 = uniqueCode();
    const code2 = uniqueCode();

    const first = baseExecuteParams({
      operationKey,
      idempotencyKey: key,
      requestPayload: { value: 'A' },
      code: code1,
    });
    const r1 = await first.execute;

    const conflict = baseExecuteParams({
      operationKey,
      idempotencyKey: key,
      requestPayload: { value: 'B' },
      code: code2,
    });
    await expect(conflict.execute).rejects.toMatchObject({
      status: 409,
      response: expect.objectContaining({
        errorCode: 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD',
      }),
    });
    expect(conflict.getCallbackCount()).toBe(0);
    expect(await prisma.productCategory.count({ where: { code: code2 } })).toBe(0);

    const row = await prisma.idempotencyKey.findUniqueOrThrow({
      where: {
        establishmentId_actorUserId_operationKey_idempotencyKey: {
          establishmentId: sutiabaId,
          actorUserId: adminId,
          operationKey,
          idempotencyKey: key,
        },
      },
    });
    expect(row.responseStatus).toBe(201);
    expect((row.responseBody as { code?: string }).code).toBe(code1);
    expect((r1.data as { code: string }).code).toBe(code1);
  });

  it('3. Concurrencia real: 4 solicitudes simultáneas -> 1 ejecución (201), resto 409+Retry-After, cero 500', async () => {
    const key = uniqueKey('idem-conc-http');
    const username = `idem.http.${RUN.toLowerCase()}.${randomUUID().slice(0, 6)}`;
    const payload = {
      username,
      fullName: 'Usuario Concurrencia HTTP',
      role: 'DRIVER',
      driverProfile: { motoCylinderCapacity: 4 },
    };

    const responses = await Promise.all(
      Array.from({ length: 4 }, () =>
        request(app.getHttpServer())
          .post('/api/v1/users')
          .set('Authorization', `Bearer ${adminToken}`)
          .set('Idempotency-Key', key)
          .send(payload),
      ),
    );

    const statuses = responses.map((r) => r.status);
    expect(statuses.filter((s) => s === 500)).toHaveLength(0);
    const created = responses.filter((r) => r.status === 201);
    expect(created).toHaveLength(1);
    const createdUser = created[0].body.data.user as { id: string };
    createdUserIds.push(createdUser.id);

    for (const res of responses) {
      if (res.status === 201) continue;
      if (res.status === 409) {
        expect(res.body.errorCode).toBe('IDEMPOTENCY_IN_PROGRESS');
        expect(res.headers['retry-after']).toBe('1');
      } else {
        expect(res.status).toBe(200);
        expect(res.headers['idempotency-replayed']).toBe('true');
        expect(res.body.data.user.id).toBe(createdUser.id);
        expect(res.body.data.temporaryPassword).toBeNull();
      }
    }

    expect(await prisma.user.count({ where: { username } })).toBe(1);
    expect(
      await prisma.auditLog.count({ where: { action: 'USER_CREATED', entityId: createdUser.id } }),
    ).toBe(1);
  });

  it('4. Error de dominio: rollback, liberación de reserva y reintento posterior permitido', async () => {
    const key = uniqueKey();
    const operationKey = 'TEST:DOMAIN-FAIL';
    const code = uniqueCode();
    const payload = { retry: true };

    const failing = idempotency.execute<{ ok: boolean }>({
      establishmentId: sutiabaId,
      actorUserId: adminId,
      operationKey,
      idempotencyKey: key,
      requestPayload: payload,
      execute: async (tx) => {
        await createCategory(tx, code);
        await audit.record(
          {
            establishmentId: sutiabaId,
            actorUserId: adminId,
            actorRole: 'GENERAL_ADMIN',
            module: 'idempotency-test',
            entityType: 'test',
            action: 'TEST_IDEM_OK',
            requestId: `test-${RUN}`,
          },
          tx,
        );
        throw new BadRequestException({
          errorCode: 'DOMAIN_RULE_FAILED',
          message: 'Fallo de dominio controlado',
        });
      },
      sanitizeForReplay: (r) => r,
    });

    await expect(failing).rejects.toMatchObject({ status: 400 });
    expect(await prisma.productCategory.count({ where: { code } })).toBe(0);
    expect(
      await prisma.idempotencyKey.count({
        where: { actorUserId: adminId, operationKey, idempotencyKey: key },
      }),
    ).toBe(0);

    const retry = baseExecuteParams({
      operationKey,
      idempotencyKey: key,
      requestPayload: payload,
      code,
    });
    const ok = await retry.execute;
    expect(ok.replayed).toBe(false);
    expect(await prisma.productCategory.count({ where: { code } })).toBe(1);
  });

  it('5. Recuperación de stale lock: dos competidores simultáneos, solo uno adquiere nuevo lockToken', async () => {
    const key = uniqueKey();
    const operationKey = 'TEST:STALE';
    const payload = { stale: true };
    const requestHash = idempotency.computeRequestHash({ operationKey, payload });
    const code = uniqueCode();

    const inserted = await prisma.idempotencyKey.create({
      data: {
        establishmentId: sutiabaId,
        actorUserId: adminId,
        operationKey,
        idempotencyKey: key,
        requestHash,
        status: IdempotencyStatus.IN_PROGRESS,
        lockToken: randomUUID(),
        lockedUntil: new Date(Date.now() - 60_000),
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });

    const competitorA = baseExecuteParams({
      operationKey,
      idempotencyKey: key,
      requestPayload: payload,
      code,
    });
    const competitorB = baseExecuteParams({
      operationKey,
      idempotencyKey: key,
      requestPayload: payload,
      code,
    });

    const settled = await Promise.allSettled([competitorA.execute, competitorB.execute]);
    const executedCount = competitorA.getCallbackCount() + competitorB.getCallbackCount();
    expect(executedCount).toBe(1);
    expect(await prisma.productCategory.count({ where: { code } })).toBe(1);

    const fulfilled = settled.filter((s) => s.status === 'fulfilled');
    const rejected = settled.filter((s) => s.status === 'rejected') as PromiseRejectedResult[];
    expect(fulfilled.length).toBeGreaterThanOrEqual(1);
    for (const rej of rejected) {
      expect(rej.reason).toBeInstanceOf(ConflictException);
      expect([409]).toContain(rej.reason.getStatus());
    }

    const finalRow = await prisma.idempotencyKey.findUniqueOrThrow({ where: { id: inserted.id } });
    expect(finalRow.status).toBe(IdempotencyStatus.COMPLETED);
    expect(finalRow.lockToken).not.toBe(inserted.lockToken);
  });

  it('6A. Propietario antiguo rechazado tras recuperación por otro competidor (lockToken obsoleto)', async () => {
    const key = uniqueKey();
    const operationKey = 'TEST:OLD-OWNER';
    const payload = { owner: 'A' };
    const codeA = uniqueCode();
    const codeB = uniqueCode();
    const previousTtl = process.env.IDEMPOTENCY_LOCK_TTL_MS;
    process.env.IDEMPOTENCY_LOCK_TTL_MS = '1000';

    const originalTransaction = prisma.$transaction.bind(prisma);
    const gateA = deferred<void>();
    let pausedFirst = true;
    let aCallbackRan = false;

    // Intercepta la primera transacción de negocio (dueño A) ANTES de abrirla,
    // simulando que A queda suspendido tras reservar y sin bloqueo de fila activo.
    (prisma as unknown as { $transaction: unknown }).$transaction = async (
      arg: unknown,
      opts?: unknown,
    ) => {
      if (pausedFirst) {
        pausedFirst = false;
        await gateA.promise;
      }
      return (originalTransaction as (...args: unknown[]) => Promise<unknown>)(arg, opts);
    };

    try {
      const ownerA = idempotency.execute<{ code: string }>({
        establishmentId: sutiabaId,
        actorUserId: adminId,
        operationKey,
        idempotencyKey: key,
        requestPayload: payload,
        execute: async (tx) => {
          aCallbackRan = true;
          const cat = await createCategory(tx, codeA);
          createdCategoryIds.push(cat.id);
          return { code: cat.code };
        },
        sanitizeForReplay: (r) => r,
      });

      // Espera a que A haya reservado (fila IN_PROGRESS con lock_token A)
      let reserved = false;
      for (let i = 0; i < 40 && !reserved; i += 1) {
        const row = await prisma.idempotencyKey.findUnique({
          where: {
            establishmentId_actorUserId_operationKey_idempotencyKey: {
              establishmentId: sutiabaId,
              actorUserId: adminId,
              operationKey,
              idempotencyKey: key,
            },
          },
        });
        if (row) reserved = true;
        else await sleep(25);
      }
      expect(reserved).toBe(true);

      // Espera vencimiento del bloqueo y recupera con B
      await sleep(1150);
      const ownerB = baseExecuteParams({
        operationKey,
        idempotencyKey: key,
        requestPayload: payload,
        code: codeB,
      });
      const resultB = await ownerB.execute;
      expect(resultB.replayed).toBe(false);
      expect(resultB.data.code).toBe(codeB);

      // Ahora A intenta continuar con su lockToken obsoleto: debe ser rechazado
      gateA.resolve();
      await expect(ownerA).rejects.toMatchObject({
        status: 409,
        response: expect.objectContaining({ errorCode: 'IDEMPOTENCY_LOCK_LOST' }),
      });
      expect(aCallbackRan).toBe(false);
      expect(await prisma.productCategory.count({ where: { code: codeA } })).toBe(0);
      expect(await prisma.productCategory.count({ where: { code: codeB } })).toBe(1);
    } finally {
      (prisma as unknown as { $transaction: unknown }).$transaction = originalTransaction;
      if (previousTtl === undefined) delete process.env.IDEMPOTENCY_LOCK_TTL_MS;
      else process.env.IDEMPOTENCY_LOCK_TTL_MS = previousTtl;
    }
  });

  it('6B. Transacción activa del propietario conserva el bloqueo: el competidor no le roba la reserva', async () => {
    const key = uniqueKey();
    const operationKey = 'TEST:ACTIVE-TX';
    const payload = { active: true };
    const codeA = uniqueCode();
    const codeB = uniqueCode();
    const previousTtl = process.env.IDEMPOTENCY_LOCK_TTL_MS;
    process.env.IDEMPOTENCY_LOCK_TTL_MS = '1000';

    const gateA = deferred<void>();
    let bCallbackRan = false;

    try {
      const ownerA = baseExecuteParams({
        operationKey,
        idempotencyKey: key,
        requestPayload: payload,
        code: codeA,
        onCallback: async () => {
          await gateA.promise;
        },
      });
      const promiseA = ownerA.execute;

      await sleep(1150); // lock vencido en reloj, pero A sigue dentro de tx con FOR UPDATE

      let bSettled = false;
      const competitorB = idempotency.execute<{ categoryId: string; code: string }>({
        establishmentId: sutiabaId,
        actorUserId: adminId,
        operationKey,
        idempotencyKey: key,
        requestPayload: payload,
        execute: async (tx) => {
          bCallbackRan = true;
          const cat = await createCategory(tx, codeB);
          createdCategoryIds.push(cat.id);
          return { categoryId: cat.id, code: cat.code };
        },
        sanitizeForReplay: (r) => r,
      });
      const promiseB = competitorB.then((r) => {
        bSettled = true;
        return r;
      });

      await sleep(250);
      expect(bSettled).toBe(false); // bloqueado por FOR UPDATE de la transacción activa de A

      gateA.resolve();
      const resultA = await promiseA;
      expect(resultA.replayed).toBe(false);
      expect(resultA.data.code).toBe(codeA);

      const resultB = await promiseB;
      expect(resultB.replayed).toBe(true);
      expect(resultB.data.code).toBe(codeA);
      expect(bCallbackRan).toBe(false);
      expect(await prisma.productCategory.count({ where: { code: codeB } })).toBe(0);
      expect(await prisma.productCategory.count({ where: { code: codeA } })).toBe(1);
    } finally {
      if (previousTtl === undefined) delete process.env.IDEMPOTENCY_LOCK_TTL_MS;
      else process.env.IDEMPOTENCY_LOCK_TTL_MS = previousTtl;
    }
  });

  it('7. Caída después de reservar: recuperación tras vencimiento sin recursos ni auditoría parcial', async () => {
    const key = uniqueKey();
    const operationKey = 'TEST:CRASH';
    const payload = { crash: true };
    const code = uniqueCode();
    const requestHash = idempotency.computeRequestHash({ operationKey, payload });
    const deadToken = randomUUID();

    await prisma.idempotencyKey.create({
      data: {
        establishmentId: sutiabaId,
        actorUserId: adminId,
        operationKey,
        idempotencyKey: key,
        requestHash,
        status: IdempotencyStatus.IN_PROGRESS,
        lockToken: deadToken,
        lockedUntil: new Date(Date.now() - 1_000),
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });

    expect(await prisma.productCategory.count({ where: { code } })).toBe(0);

    const recovered = baseExecuteParams({
      operationKey,
      idempotencyKey: key,
      requestPayload: payload,
      code,
    });
    const res = await recovered.execute;
    expect(res.replayed).toBe(false);
    expect(res.data.code).toBe(code);
    expect(await prisma.productCategory.count({ where: { code } })).toBe(1);
    expect(
      await prisma.auditLog.count({ where: { action: 'TEST_IDEM_OK', entityId: res.data.categoryId } }),
    ).toBe(1);
  });

  it('8. Fallo de auditoría: rollback completo del negocio y liberación de reserva', async () => {
    const key = uniqueKey();
    const operationKey = 'TEST:AUDIT-FAIL';
    const code = uniqueCode();
    const payload = { auditFail: true };
    const triggerName = `trg_idem_audit_fail_${RUN.toLowerCase()}`;
    const fnName = `fn_idem_audit_fail_${RUN.toLowerCase()}`;

    await prisma.$executeRawUnsafe(`
      CREATE OR REPLACE FUNCTION ${fnName}() RETURNS trigger AS $$
      BEGIN
        IF NEW.action = 'TEST_IDEM_AUDIT_FAIL' THEN
          RAISE EXCEPTION 'forced audit failure';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);
    await prisma.$executeRawUnsafe(`
      CREATE TRIGGER ${triggerName} BEFORE INSERT ON audit_logs
      FOR EACH ROW EXECUTE FUNCTION ${fnName}();
    `);

    try {
      await expect(
        idempotency.execute<{ ok: boolean }>({
          establishmentId: sutiabaId,
          actorUserId: adminId,
          operationKey,
          idempotencyKey: key,
          requestPayload: payload,
          execute: async (tx) => {
            await createCategory(tx, code);
            await audit.record(
              {
                establishmentId: sutiabaId,
                actorUserId: adminId,
                actorRole: 'GENERAL_ADMIN',
                module: 'idempotency-test',
                entityType: 'test',
                action: 'TEST_IDEM_AUDIT_FAIL',
                requestId: `test-${RUN}`,
              },
              tx,
            );
            return { ok: true };
          },
          sanitizeForReplay: (r) => r,
        }),
      ).rejects.toThrow();
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${triggerName} ON audit_logs;`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${fnName}();`);
    }

    expect(await prisma.productCategory.count({ where: { code } })).toBe(0);
    expect(
      await prisma.auditLog.count({ where: { action: 'TEST_IDEM_AUDIT_FAIL' } }),
    ).toBe(0);
    expect(
      await prisma.idempotencyKey.count({
        where: { actorUserId: adminId, operationKey, idempotencyKey: key },
      }),
    ).toBe(0);

    // Reintento posterior permitido
    const retry = baseExecuteParams({
      operationKey,
      idempotencyKey: key,
      requestPayload: payload,
      code,
    });
    expect((await retry.execute).replayed).toBe(false);
    expect(await prisma.productCategory.count({ where: { code } })).toBe(1);
  });

  it('9. Fallo al guardar COMPLETED: rollback de negocio y auditoría, sin operación huérfana', async () => {
    const key = uniqueKey();
    const operationKey = 'TEST:COMPLETE-FAIL';
    const payload = { completeFail: true };
    const code = uniqueCode();
    const triggerName = `trg_idem_complete_fail_${RUN.toLowerCase()}`;
    const fnName = `fn_idem_complete_fail_${RUN.toLowerCase()}`;

    await prisma.$executeRawUnsafe(`
      CREATE OR REPLACE FUNCTION ${fnName}() RETURNS trigger AS $$
      BEGIN
        IF NEW.status = 'COMPLETED' THEN
          RAISE EXCEPTION 'forced completed update failure';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);
    await prisma.$executeRawUnsafe(`
      CREATE TRIGGER ${triggerName} BEFORE UPDATE ON idempotency_keys
      FOR EACH ROW EXECUTE FUNCTION ${fnName}();
    `);

    const auditAction = `IDEM_CF_${RUN}`.slice(0, 60);
    try {
      const failing = baseExecuteParams({
        operationKey,
        idempotencyKey: key,
        requestPayload: payload,
        code,
        auditAction,
      });
      await expect(failing.execute).rejects.toThrow();
      expect(failing.getCallbackCount()).toBe(1);
      expect(await prisma.productCategory.count({ where: { code } })).toBe(0);
      expect(
        await prisma.auditLog.count({ where: { action: auditAction } }),
      ).toBe(0);
      expect(
        await prisma.idempotencyKey.count({
          where: { actorUserId: adminId, operationKey, idempotencyKey: key },
        }),
      ).toBe(0);
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${triggerName} ON idempotency_keys;`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${fnName}();`);
    }

    const retry = baseExecuteParams({
      operationKey,
      idempotencyKey: key,
      requestPayload: payload,
      code,
    });
    const ok = await retry.execute;
    expect(ok.replayed).toBe(false);
    expect(await prisma.productCategory.count({ where: { code } })).toBe(1);
  });

  it('10. Aislamiento por operación, establecimiento y actor; membresía y FK compuesta física', async () => {
    const key = uniqueKey();
    const code1 = uniqueCode();
    const code2 = uniqueCode();
    const code3 = uniqueCode();

    // Misma clave en operaciones diferentes -> filas independientes
    const opA = baseExecuteParams({
      operationKey: 'TEST:ISO-OP-A',
      idempotencyKey: key,
      requestPayload: { same: true },
      code: code1,
    });
    const opB = baseExecuteParams({
      operationKey: 'TEST:ISO-OP-B',
      idempotencyKey: key,
      requestPayload: { same: true },
      code: code2,
    });
    expect((await opA.execute).replayed).toBe(false);
    expect((await opB.execute).replayed).toBe(false);

    // Misma clave, misma operación, actor diferente -> fila independiente
    const otherActor = baseExecuteParams({
      operationKey: 'TEST:ISO-OP-A',
      idempotencyKey: key,
      requestPayload: { same: true },
      code: code3,
      actorUserId: accountingId,
    });
    expect((await otherActor.execute).replayed).toBe(false);

    // Misma clave, mismo actor, establecimiento diferente (con membresía) -> fila independiente
    const code4 = uniqueCode();
    const otherEst = baseExecuteParams({
      operationKey: 'TEST:ISO-OP-A',
      idempotencyKey: key,
      requestPayload: { same: true },
      code: code4,
      establishmentId: tempEstablishmentId,
    });
    expect((await otherEst.execute).replayed).toBe(false);

    expect(
      await prisma.idempotencyKey.count({
        where: { idempotencyKey: key, operationKey: { startsWith: 'TEST:ISO-' } },
      }),
    ).toBe(4);

    // Usuario sin membresía en un establecimiento no autorizado -> 403
    const foreignEst = await prisma.establishment.create({
      data: {
        organizationId: (await prisma.establishment.findUniqueOrThrow({
          where: { id: sutiabaId },
          select: { organizationId: true },
        })).organizationId,
        code: `FRN${RUN}`.slice(0, 40),
        name: `Sede ajena ${RUN}`,
        slug: `foreign-${RUN.toLowerCase()}`,
      },
      select: { id: true },
    });
    try {
      const unauthorized = baseExecuteParams({
        operationKey: 'TEST:ISO-UNAUTH',
        idempotencyKey: uniqueKey(),
        requestPayload: { same: true },
        code: uniqueCode(),
        establishmentId: foreignEst.id,
      });
      await expect(unauthorized.execute).rejects.toMatchObject({
        status: 403,
        response: expect.objectContaining({ errorCode: 'ESTABLISHMENT_ACCESS_DENIED' }),
      });
      expect(unauthorized.getCallbackCount()).toBe(0);

      // La FK compuesta física (actor_user_id, establishment_id) → user_establishments
      // impide persistir una clave de un actor que no pertenece a la sede indicada.
      const fkKey = uniqueKey('idem-fk');
      await expect(
        prisma.idempotencyKey.create({
          data: {
            establishmentId: foreignEst.id,
            actorUserId: adminId,
            operationKey: 'TEST:ISO-FK',
            idempotencyKey: fkKey,
            requestHash: 'b'.repeat(64),
            status: IdempotencyStatus.IN_PROGRESS,
            lockToken: randomUUID(),
            lockedUntil: new Date(Date.now() + 60_000),
            expiresAt: new Date(Date.now() + 3_600_000),
          },
        }),
      ).rejects.toMatchObject({ code: 'P2003' });
      expect(
        await prisma.idempotencyKey.count({
          where: { establishmentId: foreignEst.id, idempotencyKey: fkKey },
        }),
      ).toBe(0);
    } finally {
      await prisma.idempotencyKey.deleteMany({ where: { establishmentId: foreignEst.id } });
      await prisma.establishment.deleteMany({ where: { id: foreignEst.id } });
    }
  });

  it('11. Purga por lotes: solo registros técnicos elegibles; respeta batchLimit y SKIP LOCKED', async () => {
    await prisma.idempotencyKey.deleteMany({});

    const hash = 'a'.repeat(64);
    const now = Date.now();
    const mk = (
      suffix: string,
      status: IdempotencyStatus,
      lockedUntil: Date,
      expiresAt: Date,
      completedAt: Date | null,
    ) =>
      prisma.idempotencyKey.create({
        data: {
          establishmentId: sutiabaId,
          actorUserId: adminId,
          operationKey: `TEST:PURGE-${suffix}-${RUN}`.slice(0, 120),
          idempotencyKey: `idem-purge-${suffix}-${RUN}`,
          requestHash: hash,
          status,
          responseStatus: status === IdempotencyStatus.COMPLETED ? 200 : null,
          responseBody: status === IdempotencyStatus.COMPLETED ? { ok: true } : undefined,
          lockToken: randomUUID(),
          lockedUntil,
          completedAt,
          expiresAt,
        },
        select: { id: true },
      });

    try {
      const expired1 = await mk('exp1', IdempotencyStatus.COMPLETED, new Date(now - 7200_000), new Date(now - 3600_000), new Date(now - 3600_000));
      await mk('exp2', IdempotencyStatus.COMPLETED, new Date(now - 7200_000), new Date(now - 1800_000), new Date(now - 1800_000));
      const expired3 = await mk('exp3', IdempotencyStatus.COMPLETED, new Date(now - 7200_000), new Date(now - 600_000), new Date(now - 600_000));
      const staleLock = await mk('stale', IdempotencyStatus.IN_PROGRESS, new Date(now - 60_000), new Date(now + 3600_000), null);
      const activeLock = await mk('active', IdempotencyStatus.IN_PROGRESS, new Date(now + 60_000), new Date(now + 3600_000), null);
      const validCompleted = await mk('valid', IdempotencyStatus.COMPLETED, new Date(now - 1000), new Date(now + 3600_000), new Date(now - 1000));
      const lockedActive = await mk('locked', IdempotencyStatus.IN_PROGRESS, new Date(now - 60_000), new Date(now + 3600_000), null);

      // Bloqueo activo sobre fila elegible: la purga debe omitirla por SKIP LOCKED
      const gate = deferred<void>();
      const holding = prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM idempotency_keys WHERE id = CAST(${lockedActive.id} AS uuid) FOR UPDATE`;
        await gate.promise;
      });
      await sleep(150);

      const firstBatch = await idempotency.purgeExpired(2);
      expect(firstBatch).toBe(2);

      // lockedActive sigue existiendo (protegida por lock activo)
      expect(await prisma.idempotencyKey.count({ where: { id: lockedActive.id } })).toBe(1);

      const secondBatch = await idempotency.purgeExpired(10);
      expect(secondBatch).toBeGreaterThanOrEqual(1);

      // Tras liberar el lock, la fila elegible restante puede purgarse
      gate.resolve();
      await holding;
      await idempotency.purgeExpired(10);

      // Filtros por prefijo de prueba: solo quedan activas/vigentes
      const remaining = await prisma.idempotencyKey.findMany({
        where: { operationKey: { contains: `-${RUN}` } },
        select: { id: true },
      });
      const remainingIds = remaining.map((r) => r.id);
      expect(remainingIds).toContain(activeLock.id);
      expect(remainingIds).toContain(validCompleted.id);
      expect(remainingIds).not.toContain(expired1.id);
      expect(remainingIds).not.toContain(expired3.id);
      expect(remainingIds).not.toContain(staleLock.id);
      expect(remainingIds).not.toContain(lockedActive.id);
    } finally {
      await prisma.idempotencyKey.deleteMany({});
    }
  });

  it('12. Idempotency-Key obligatoria y formato: guard reusable + comportamiento IAM preservado', async () => {
    // IAM sin cabecera mantiene su contrato actual (no requiere clave obligatoria)
    const username = `idem.nokey.${RUN}.${randomUUID().slice(0, 6)}`;
    const noKeyRes = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ username, fullName: 'Usuario Sin Clave', role: 'DRIVER' })
      .expect(201);
    createdUserIds.push(noKeyRes.body.data.user.id as string);

    // Clave malformada -> 400 y no ejecuta negocio
    const badKeyUsername = `idem.badkey.${RUN}.${randomUUID().slice(0, 6)}`;
    const badKeyRes = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', 'short')
      .send({ username: badKeyUsername, fullName: 'Usuario Clave Mala', role: 'DRIVER' })
      .expect(400);
    expect(badKeyRes.body.errorCode).toBe('INVALID_IDEMPOTENCY_KEY');
    expect(await prisma.user.count({ where: { username: badKeyUsername } })).toBe(0);

    // Guard reutilizable con metadata requerida: ausente -> 400 IDEMPOTENCY_KEY_REQUIRED
    // (probado vía instancia del guard para no crear endpoints de Ola 2)
    const { IdempotencyKeyGuard } = await import(
      '../src/infrastructure/idempotency/idempotency.guard'
    );
    const guard = new IdempotencyKeyGuard({
      getAllAndOverride: () => true,
    } as never);
    const makeCtx = (header?: string) =>
      ({
        getHandler: () => ({}),
        getClass: () => ({}),
        switchToHttp: () => ({
          getRequest: () => ({
            header: () => header,
          }),
        }),
      }) as never;
    expect(() => guard.canActivate(makeCtx(undefined))).toThrow(BadRequestException);
    expect(() => guard.canActivate(makeCtx('bad key'))).toThrow(BadRequestException);
    expect(guard.canActivate(makeCtx('valid-key-12345'))).toBe(true);

    // Endpoint sin metadata: guard no interfiere
    const noopGuard = new IdempotencyKeyGuard({
      getAllAndOverride: () => undefined,
    } as never);
    expect(noopGuard.canActivate(makeCtx(undefined))).toBe(true);
  });

  it('13. Canonización y hash en servicio: payload equivalente replay; distinto orden de array conflicto', async () => {
    const key = uniqueKey();
    const operationKey = 'TEST:CANON';
    const code = uniqueCode();

    const first = baseExecuteParams({
      operationKey,
      idempotencyKey: key,
      requestPayload: { b: 2, a: 1, nested: { y: true, x: null } },
      code,
    });
    const r1 = await first.execute;
    expect(r1.replayed).toBe(false);

    const replay = baseExecuteParams({
      operationKey,
      idempotencyKey: key,
      requestPayload: { nested: { x: null, y: true }, a: 1, b: 2 },
      code,
    });
    const r2 = await replay.execute;
    expect(r2.replayed).toBe(true);
    expect(r2.data.categoryId).toBe(r1.data.categoryId);

    const arrayDifferent = baseExecuteParams({
      operationKey,
      idempotencyKey: key,
      requestPayload: [1, 2],
      code: uniqueCode(),
    });
    // payload original era objeto -> distinto => 409
    await expect(arrayDifferent.execute).rejects.toMatchObject({
      status: 409,
      response: expect.objectContaining({
        errorCode: 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD',
      }),
    });
  });

  it('14. Persistencia entre contextos de aplicación independientes (replay tras reinicio, sin memoria compartida)', async () => {
    const key = uniqueKey('idem-restart');
    const username = `idem.restart.${RUN.toLowerCase()}.${randomUUID().slice(0, 6)}`;
    const payload = { username, fullName: 'Usuario Reinicio Persistente', role: 'ACCOUNTING' };

    const createRes = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', key)
      .send(payload)
      .expect(201);
    const userId = createRes.body.data.user.id as string;
    createdUserIds.push(userId);
    expect(createRes.headers['idempotency-replayed']).toBeUndefined();
    expect(typeof createRes.body.data.temporaryPassword).toBe('string');

    // Segundo contexto NestJS independiente: nuevo contenedor DI, nuevo PrismaService/IdempotencyService
    const moduleRef2 = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app2 = moduleRef2.createNestApplication();
    configureApp(app2);
    await app2.init();
    try {
      const login2 = await request(app2.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ username: 'admin.sutiaba', password: 'CgeAdmin2026!' })
        .expect(200);
      const token2 = login2.body.data.accessToken as string;

      const replay = await request(app2.getHttpServer())
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${token2}`)
        .set('Idempotency-Key', key)
        .send(payload)
        .expect(200);
      expect(replay.headers['idempotency-replayed']).toBe('true');
      expect(replay.body.data.user.id).toBe(userId);
      expect(replay.body.data.replayed).toBe(true);
      expect(replay.body.data.temporaryPassword).toBeNull();
    } finally {
      await app2.close();
    }
    expect(await prisma.user.count({ where: { username } })).toBe(1);
    expect(
      await prisma.auditLog.count({ where: { action: 'USER_CREATED', entityId: userId } }),
    ).toBe(1);
  });

  it('15. Seguridad IAM: response_body persistido no contiene contraseñas temporales, hashes ni JWT', async () => {
    const createKey = uniqueKey('idem-secret-create');
    const username = `idem.secret.${RUN}.${randomUUID().slice(0, 6)}`;
    const payload = { username, fullName: 'Usuario Secreto Persistente', role: 'ACCOUNTING' };

    const created = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', createKey)
      .send(payload)
      .expect(201);
    const userId = created.body.data.user.id as string;
    const createdTempPwd = created.body.data.temporaryPassword as string;
    createdUserIds.push(userId);
    expect(typeof createdTempPwd).toBe('string');

    const createRow = await prisma.idempotencyKey.findUniqueOrThrow({
      where: {
        establishmentId_actorUserId_operationKey_idempotencyKey: {
          establishmentId: sutiabaId,
          actorUserId: adminId,
          operationKey: 'POST:/users',
          idempotencyKey: createKey,
        },
      },
    });
    const createBody = createRow.responseBody as Record<string, unknown>;
    const serializedCreate = JSON.stringify(createRow.responseBody);
    expect(createBody.temporaryPassword).toBeNull();
    expect(serializedCreate).not.toContain(createdTempPwd);
    expect(serializedCreate).not.toMatch(/passwordHash|\$2[aby]\$|eyJ[A-Za-z0-9_-]+\./);
    expect(createRow.status).toBe(IdempotencyStatus.COMPLETED);
    expect(createRow.responseStatus).toBe(201);

    const createReplay = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', createKey)
      .send(payload)
      .expect(200);
    expect(createReplay.headers['idempotency-replayed']).toBe('true');
    expect(createReplay.body.data.temporaryPassword).toBeNull();
    expect(JSON.stringify(createReplay.body)).not.toContain(createdTempPwd);

    // Reset de contraseña con idempotencia
    const resetKey = uniqueKey('idem-secret-reset');
    const reset1 = await request(app.getHttpServer())
      .post(`/api/v1/users/${userId}/reset-password`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', resetKey)
      .send({})
      .expect(200);
    const resetTempPwd = reset1.body.data.temporaryPassword as string;
    expect(typeof resetTempPwd).toBe('string');
    expect(reset1.headers['idempotency-replayed']).toBeUndefined();

    const resetRow = await prisma.idempotencyKey.findUniqueOrThrow({
      where: {
        establishmentId_actorUserId_operationKey_idempotencyKey: {
          establishmentId: sutiabaId,
          actorUserId: adminId,
          operationKey: 'POST:/users/reset-password',
          idempotencyKey: resetKey,
        },
      },
    });
    const resetBody = resetRow.responseBody as Record<string, unknown>;
    const serializedReset = JSON.stringify(resetRow.responseBody);
    expect(resetBody.temporaryPassword).toBeNull();
    expect(resetBody.userId).toBe(userId);
    expect(serializedReset).not.toContain(resetTempPwd);
    expect(serializedReset).not.toMatch(/passwordHash|\$2[aby]\$|eyJ[A-Za-z0-9_-]+\./);

    const reset2 = await request(app.getHttpServer())
      .post(`/api/v1/users/${userId}/reset-password`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', resetKey)
      .send({})
      .expect(200);
    expect(reset2.headers['idempotency-replayed']).toBe('true');
    expect(reset2.body.data.replayed).toBe(true);
    expect(reset2.body.data.temporaryPassword).toBeNull();
    expect(JSON.stringify(reset2.body)).not.toContain(resetTempPwd);

    // Auditoría única por operación
    expect(await prisma.auditLog.count({ where: { action: 'USER_PASSWORD_RESET', entityId: userId } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: 'USER_CREATED', entityId: userId } })).toBe(1);
  });

  it('16. IAM HTTP: clave en progreso devuelve 409 + Retry-After: 1 y no ejecuta negocio', async () => {
    const key = uniqueKey('idem-http-progress');
    const username = `idem.progress.${RUN.toLowerCase()}.${randomUUID().slice(0, 6)}`;
    const payload = { username, fullName: 'Usuario En Progreso', role: 'DRIVER' };
    const requestHash = idempotency.computeRequestHash({
      operationKey: 'POST:/users',
      payload: {
        username,
        email: null,
        fullName: payload.fullName,
        role: payload.role,
        driverProfile: null,
        establishmentIds: [sutiabaId],
      },
    });

    await prisma.idempotencyKey.create({
      data: {
        establishmentId: sutiabaId,
        actorUserId: adminId,
        operationKey: 'POST:/users',
        idempotencyKey: key,
        requestHash,
        status: IdempotencyStatus.IN_PROGRESS,
        lockToken: randomUUID(),
        lockedUntil: new Date(Date.now() + 60_000),
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });

    try {
      const res = await request(app.getHttpServer())
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', key)
        .send(payload)
        .expect(409);
      expect(res.body.errorCode).toBe('IDEMPOTENCY_IN_PROGRESS');
      expect(res.headers['retry-after']).toBe('1');
      expect(await prisma.user.count({ where: { username } })).toBe(0);
    } finally {
      await prisma.idempotencyKey.deleteMany({
        where: { actorUserId: adminId, operationKey: 'POST:/users', idempotencyKey: key },
      });
    }
  });

  it('18. Concurrencia con claves distintas: ambas solicitudes se ejecutan sin interferencia', async () => {
    const key1 = uniqueKey('idem-distinct-1');
    const key2 = uniqueKey('idem-distinct-2');
    const username1 = `idem.dist1.${RUN.toLowerCase()}.${randomUUID().slice(0, 6)}`;
    const username2 = `idem.dist2.${RUN.toLowerCase()}.${randomUUID().slice(0, 6)}`;
    const payload1 = { username: username1, fullName: 'Usuario Distinto 1', role: 'ACCOUNTING' };
    const payload2 = { username: username2, fullName: 'Usuario Distinto 2', role: 'ACCOUNTING' };

    const [r1, r2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', key1)
        .send(payload1),
      request(app.getHttpServer())
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', key2)
        .send(payload2),
    ]);

    expect([r1.status, r2.status]).toEqual([201, 201]);
    const id1 = r1.body.data.user.id as string;
    const id2 = r2.body.data.user.id as string;
    expect(id1).not.toBe(id2);
    createdUserIds.push(id1, id2);
    expect(typeof r1.body.data.temporaryPassword).toBe('string');
    expect(typeof r2.body.data.temporaryPassword).toBe('string');
    expect(r1.headers['idempotency-replayed']).toBeUndefined();
    expect(r2.headers['idempotency-replayed']).toBeUndefined();
    expect(await prisma.user.count({ where: { id: { in: [id1, id2] } } })).toBe(2);
    expect(
      await prisma.auditLog.count({
        where: { action: 'USER_CREATED', entityId: { in: [id1, id2] } },
      }),
    ).toBe(2);
    expect(
      await prisma.idempotencyKey.count({
        where: {
          operationKey: 'POST:/users',
          idempotencyKey: { in: [key1, key2] },
          status: IdempotencyStatus.COMPLETED,
        },
      }),
    ).toBe(2);
  });

  it('19. COMMIT completado con respuesta HTTP perdida: el reintento recupera replay sin duplicar', async () => {
    const key = uniqueKey('idem-lost-response');
    const username = `idem.lost.${RUN.toLowerCase()}.${randomUUID().slice(0, 6)}`;
    const payload = { username, fullName: 'Usuario Respuesta Perdida', role: 'DRIVER' };

    const moduleRefLost = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const appLost = moduleRefLost.createNestApplication();
    configureApp(appLost);
    appLost.use((req: Request, res: Response, next: NextFunction) => {
      if (
        req.method === 'POST' &&
        (req.path === '/api/v1/users' || req.originalUrl === '/api/v1/users') &&
        req.headers['idempotency-key'] === key
      ) {
        res.json = (() => {
          // El handler ya confirmó negocio+auditoría+COMPLETED; se pierde la respuesta.
          req.socket.destroy();
          return res;
        }) as Response['json'];
      }
      next();
    });
    await appLost.init();

    try {
      await expect(
        request(appLost.getHttpServer())
          .post('/api/v1/users')
          .set('Authorization', `Bearer ${adminToken}`)
          .set('Idempotency-Key', key)
          .send(payload),
      ).rejects.toThrow();

      const lostUser = await prisma.user.findUnique({
        where: { username },
        select: { id: true },
      });
      expect(lostUser).not.toBeNull();
      const lostUserId = lostUser!.id;
      createdUserIds.push(lostUserId);

      const row = await prisma.idempotencyKey.findUniqueOrThrow({
        where: {
          establishmentId_actorUserId_operationKey_idempotencyKey: {
            establishmentId: sutiabaId,
            actorUserId: adminId,
            operationKey: 'POST:/users',
            idempotencyKey: key,
          },
        },
      });
      expect(row.status).toBe(IdempotencyStatus.COMPLETED);
      expect(row.resourceType).toBe('user');
      expect(row.responseStatus).toBe(201);
      expect((row.responseBody as { temporaryPassword?: unknown }).temporaryPassword).toBeNull();

      const retry = await request(app.getHttpServer())
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', key)
        .send(payload)
        .expect(200);
      expect(retry.headers['idempotency-replayed']).toBe('true');
      expect(retry.body.data.user.id).toBe(lostUserId);
      expect(retry.body.data.replayed).toBe(true);
      expect(retry.body.data.temporaryPassword).toBeNull();
      expect(await prisma.user.count({ where: { username } })).toBe(1);
      expect(
        await prisma.auditLog.count({
          where: { action: 'USER_CREATED', entityId: lostUserId },
        }),
      ).toBe(1);
    } finally {
      await appLost.close();
    }
  });

  it('20. Expiración y reutilización: clave vencida se reutiliza; dentro de retención payload distinto sigue en 409', async () => {
    const key = uniqueKey('idem-expired');
    const operationKey = 'TEST:EXPIRED';
    const oldPayload = { version: 'old' };
    const newPayload = { version: 'new' };
    const oldHash = idempotency.computeRequestHash({ operationKey, payload: oldPayload });
    const newHash = idempotency.computeRequestHash({ operationKey, payload: newPayload });
    const oldToken = randomUUID();
    const now = Date.now();
    const code = uniqueCode();

    const inserted = await prisma.idempotencyKey.create({
      data: {
        establishmentId: sutiabaId,
        actorUserId: adminId,
        operationKey,
        idempotencyKey: key,
        requestHash: oldHash,
        status: IdempotencyStatus.COMPLETED,
        responseStatus: 200,
        responseBody: { categoryId: 'old', code: 'OLD' },
        lockToken: oldToken,
        lockedUntil: new Date(now - 120_000),
        completedAt: new Date(now - 120_000),
        expiresAt: new Date(now - 60_000),
      },
    });

    const reuse = baseExecuteParams({
      operationKey,
      idempotencyKey: key,
      requestPayload: newPayload,
      code,
    });
    const result = await reuse.execute;
    expect(result.replayed).toBe(false);
    expect(result.data.code).toBe(code);

    const row = await prisma.idempotencyKey.findUniqueOrThrow({ where: { id: inserted.id } });
    expect(row.status).toBe(IdempotencyStatus.COMPLETED);
    expect(row.requestHash).toBe(newHash);
    expect(row.requestHash).not.toBe(oldHash);
    expect(row.lockToken).not.toBe(oldToken);
    expect(row.responseStatus).toBe(201);
    expect((row.responseBody as { code?: string }).code).toBe(code);
    expect(row.expiresAt.getTime()).toBeGreaterThan(Date.now());

    // Bloqueo vencido pero retención vigente: la clave sigue ligada al payload original.
    const key2 = uniqueKey('idem-not-expired');
    const operationKey2 = 'TEST:NOT-EXPIRED';
    const oldHash2 = idempotency.computeRequestHash({
      operationKey: operationKey2,
      payload: oldPayload,
    });
    await prisma.idempotencyKey.create({
      data: {
        establishmentId: sutiabaId,
        actorUserId: adminId,
        operationKey: operationKey2,
        idempotencyKey: key2,
        requestHash: oldHash2,
        status: IdempotencyStatus.IN_PROGRESS,
        lockToken: randomUUID(),
        lockedUntil: new Date(Date.now() - 60_000),
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });
    const conflict = baseExecuteParams({
      operationKey: operationKey2,
      idempotencyKey: key2,
      requestPayload: newPayload,
      code: uniqueCode(),
    });
    await expect(conflict.execute).rejects.toMatchObject({
      status: 409,
      response: expect.objectContaining({
        errorCode: 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD',
      }),
    });
    expect(conflict.getCallbackCount()).toBe(0);
  });

  it('21. Conflicto transaccional P2034: respuesta controlada 409, rollback y reserva liberada para reintento', async () => {
    const key = uniqueKey('idem-p2034');
    const operationKey = 'TEST:SERIALIZATION';
    const payload = { serialization: true };
    const code = uniqueCode();
    const triggerName = `trg_idem_serial_${RUN.toLowerCase()}`;
    const fnName = `fn_idem_serial_${RUN.toLowerCase()}`;

    await prisma.$executeRawUnsafe(`
      CREATE OR REPLACE FUNCTION ${fnName}() RETURNS trigger AS $$
      BEGIN
        IF NEW.code = '${code}' THEN
          RAISE EXCEPTION 'simulated serialization failure' USING ERRCODE = '40001';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);
    await prisma.$executeRawUnsafe(`
      CREATE TRIGGER ${triggerName} BEFORE INSERT ON product_categories
      FOR EACH ROW EXECUTE FUNCTION ${fnName}();
    `);

    try {
      const attempt = baseExecuteParams({
        operationKey,
        idempotencyKey: key,
        requestPayload: payload,
        code,
      });
      await expect(attempt.execute).rejects.toMatchObject({
        status: 409,
        response: expect.objectContaining({
          errorCode: 'IDEMPOTENCY_CONCURRENCY_CONFLICT',
        }),
      });
      expect(attempt.getCallbackCount()).toBe(1);
      expect(await prisma.productCategory.count({ where: { code } })).toBe(0);
      expect(
        await prisma.idempotencyKey.count({
          where: { actorUserId: adminId, operationKey, idempotencyKey: key },
        }),
      ).toBe(0);
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${triggerName} ON product_categories;`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${fnName}();`);
    }

    const retry = baseExecuteParams({
      operationKey,
      idempotencyKey: key,
      requestPayload: payload,
      code,
    });
    const ok = await retry.execute;
    expect(ok.replayed).toBe(false);
    expect(await prisma.productCategory.count({ where: { code } })).toBe(1);
  });

  it('17. La base de prueba sigue siendo aislada (guard _test|_e2e)', () => {
    expect(TEST_DB).toMatch(/(_test|_e2e)$/);
    expect(accountingToken.length).toBeGreaterThan(0);
  });
});