import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';

/**
 * AISLAMIENTO OBLIGATORIO: esta suite NUNCA debe ejecutarse contra la base de desarrollo.
 * Solo acepta un nombre de base terminado en `_test` o `_e2e`.
 */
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
    `organization-settings.e2e-spec requiere una base aislada (_test|_e2e); DATABASE_URL apunta a '${TEST_DB || 'desconocida'}'.`,
  );
}

describe('Ola 1B.1 — Organization Settings (PostgreSQL real aislado)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sutiabaId = '';
  let organizationId = '';
  let adminToken = '';
  let accountingToken = '';
  let driverToken = '';
  const originalThrottleLimit = process.env.AUTH_LOGIN_THROTTLE_LIMIT;
  const createdCommissionRuleIds: string[] = [];
  const createdExchangeRateIds: string[] = [];
  let originalLogoAssetPath: string | null = null;
  let originalCommissionRuleId = '';
  let originalExchangeRateId = '';

  async function loginForToken(username: string, password: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username, password })
      .expect(200);
    return res.body.data.accessToken as string;
  }

  function asAdmin(method: 'get' | 'post' | 'patch', url: string) {
    return request(app.getHttpServer())[method](url).set('Authorization', `Bearer ${adminToken}`);
  }

  beforeAll(async () => {
    process.env.AUTH_LOGIN_THROTTLE_LIMIT = '300';

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    const sutiaba = await prisma.establishment.findUniqueOrThrow({
      where: { code: 'CGE-SUTIABA' },
      select: { id: true, organizationId: true, logoAssetPath: true },
    });
    sutiabaId = sutiaba.id;
    organizationId = sutiaba.organizationId;
    originalLogoAssetPath = sutiaba.logoAssetPath;

    originalCommissionRuleId = (
      await prisma.commissionRule.findFirstOrThrow({
        where: { establishmentId: sutiabaId, effectiveTo: null },
        select: { id: true },
      })
    ).id;
    originalExchangeRateId = (
      await prisma.exchangeRate.findFirstOrThrow({
        where: {
          establishmentId: sutiabaId,
          fromCurrency: 'USD',
          toCurrency: 'NIO',
          effectiveTo: null,
        },
        select: { id: true },
      })
    ).id;

    adminToken = await loginForToken('admin.sutiaba', 'CgeAdmin2026!');
    accountingToken = await loginForToken('contabilidad.sutiaba', 'CgeContab2026!');
    driverToken = await loginForToken('motorizado.sutiaba', 'CgeMoto2026!');
  });

  afterAll(async () => {
    if (originalThrottleLimit === undefined) delete process.env.AUTH_LOGIN_THROTTLE_LIMIT;
    else process.env.AUTH_LOGIN_THROTTLE_LIMIT = originalThrottleLimit;

    if (prisma) {
      // Restaura el logo exactamente a su valor previo (incluido null).
      await prisma.establishment.update({
        where: { id: sutiabaId },
        data: { logoAssetPath: originalLogoAssetPath },
      });

      // Limpieza de vigencias creadas por la suite y restauración de las vigencias
      // originales del seed, de modo que la suite sea re-ejecutable.
      if (createdCommissionRuleIds.length > 0) {
        await prisma.commissionRule.deleteMany({ where: { id: { in: createdCommissionRuleIds } } });
      }
      if (createdExchangeRateIds.length > 0) {
        await prisma.exchangeRate.deleteMany({ where: { id: { in: createdExchangeRateIds } } });
      }
      if (originalCommissionRuleId) {
        await prisma.commissionRule.update({
          where: { id: originalCommissionRuleId },
          data: { effectiveTo: null },
        });
      }
      if (originalExchangeRateId) {
        await prisma.exchangeRate.update({
          where: { id: originalExchangeRateId },
          data: { effectiveTo: null },
        });
      }
    }
    await app.close();
  });

  it('1. GET /establishments respeta sedes autorizadas para los 3 roles', async () => {
    for (const token of [adminToken, accountingToken, driverToken]) {
      const res = await request(app.getHttpServer())
        .get('/api/v1/establishments')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      const codes = (res.body.data as Array<{ code: string }>).map((e) => e.code);
      expect(codes).toContain('CGE-SUTIABA');
    }
  });

  it('2. GET /settings expone valores reales y NO expone umbrales ni reparto', async () => {
    const res = await asAdmin('get', '/api/v1/settings').expect(200);
    const body = res.body.data;

    const activeRule = await prisma.commissionRule.findFirstOrThrow({
      where: { establishmentId: sutiabaId, effectiveTo: null },
      select: { rate: true },
    });
    const activeRate = await prisma.exchangeRate.findFirstOrThrow({
      where: {
        establishmentId: sutiabaId,
        fromCurrency: 'USD',
        toCurrency: 'NIO',
        effectiveTo: null,
      },
      select: { rate: true },
    });

    expect(body.establishment.code).toBe('CGE-SUTIABA');
    expect(body.general.defaultCurrency).toBe('NIO');
    expect(new Prisma.Decimal(body.commissionRule.rate).equals(activeRule.rate)).toBe(true);
    expect(new Prisma.Decimal(body.exchangeRate.rate).equals(activeRate.rate)).toBe(true);

    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain('threshold');
    expect(serialized).not.toContain('splitPolicy');
    expect(serialized).not.toContain('defaultTwoDriverWeights');
  });

  it('3. ACCOUNTING puede leer /settings, /commission-rules y /exchange-rates', async () => {
    for (const url of [
      '/api/v1/settings',
      '/api/v1/settings/commission-rules',
      '/api/v1/settings/exchange-rates',
    ]) {
      await request(app.getHttpServer())
        .get(url)
        .set('Authorization', `Bearer ${accountingToken}`)
        .expect(200);
    }
  });

  it('4. DRIVER recibe 403 en /settings y no obtiene datos', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/settings')
      .set('Authorization', `Bearer ${driverToken}`)
      .expect(403);
    expect(res.body.data).toBeUndefined();
  });

  it('5. PATCH /settings/general permanece BLOQUEADO (umbrales OQ-006 sin decisión)', async () => {
    await asAdmin('patch', '/api/v1/settings/general')
      .send({ locationProbableThreshold: '0.9000' })
      .expect(404);
  });

  it('6. Rechaza tasas de comisión inválidas y protege escritura para ACCOUNTING', async () => {
    for (const invalid of ['1.5', '-0.1', '0.12345', 'abc', 0.1]) {
      await asAdmin('post', '/api/v1/settings/commission-rules')
        .send({ rate: invalid })
        .expect(400);
    }

    await request(app.getHttpServer())
      .post('/api/v1/settings/commission-rules')
      .set('Authorization', `Bearer ${accountingToken}`)
      .send({ rate: '0.1200' })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/settings/commission-rules')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ rate: '0.1200' })
      .expect(403);
  });

  it('7. Versiona la tasa de comisión sin alterar reparto ni histórico', async () => {
    const before = await prisma.commissionRule.findFirstOrThrow({
      where: { establishmentId: sutiabaId, effectiveTo: null },
      select: {
        id: true,
        rate: true,
        splitPolicy: true,
        defaultTwoDriverWeights: true,
      },
    });
    const splitBefore = before.splitPolicy;
    const weightsBefore = JSON.stringify(before.defaultTwoDriverWeights);

    const res = await asAdmin('post', '/api/v1/settings/commission-rules')
      .send({ rate: '0.1200' })
      .expect(201);

    const created = res.body.data;
    createdCommissionRuleIds.push(created.id);
    expect(new Prisma.Decimal(created.rate).equals(new Prisma.Decimal('0.12'))).toBe(true);

    const previous = await prisma.commissionRule.findUniqueOrThrow({
      where: { id: before.id },
      select: { effectiveTo: true },
    });
    expect(previous.effectiveTo).not.toBeNull();

    const active = await prisma.commissionRule.findMany({
      where: { establishmentId: sutiabaId, effectiveTo: null },
      select: { id: true, rate: true, splitPolicy: true, defaultTwoDriverWeights: true },
    });
    expect(active).toHaveLength(1);
    expect(active[0].id).toBe(created.id);
    expect(new Prisma.Decimal(active[0].rate).equals(new Prisma.Decimal('0.12'))).toBe(true);
    // Reparto pendiente de decisión: se conserva el vigente, no se redefine.
    expect(active[0].splitPolicy).toBe(splitBefore);
    expect(JSON.stringify(active[0].defaultTwoDriverWeights)).toBe(weightsBefore);

    const history = await asAdmin('get', '/api/v1/settings/commission-rules?limit=50').expect(200);
    expect(history.body.meta.total).toBeGreaterThanOrEqual(2);
    expect(
      (history.body.data as Array<{ effectiveTo: string | null }>).filter(
        (r) => r.effectiveTo === null,
      ),
    ).toHaveLength(1);

    const audit = await prisma.auditLog.findFirst({
      where: {
        module: 'organization-settings',
        action: 'COMMISSION_RULE_VERSIONED',
        entityId: created.id,
      },
    });
    expect(audit).not.toBeNull();
    expect(audit?.afterData).toEqual(
      expect.objectContaining({ rate: expect.any(String), effectiveTo: null }),
    );
    expect(JSON.stringify(audit?.afterData)).not.toContain('splitPolicy');
  });

  it('8. Rechaza tipos de cambio inválidos y protege escritura para ACCOUNTING', async () => {
    for (const invalid of ['0', '0.0000', '-1', '36.62001', 'x']) {
      await asAdmin('post', '/api/v1/settings/exchange-rates')
        .send({ rate: invalid })
        .expect(400);
    }

    await request(app.getHttpServer())
      .post('/api/v1/settings/exchange-rates')
      .set('Authorization', `Bearer ${accountingToken}`)
      .send({ rate: '37.2500' })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/settings/exchange-rates')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ rate: '37.2500' })
      .expect(403);
  });

  it('9. Versiona el tipo de cambio USD→NIO y conserva histórico', async () => {
    const before = await prisma.exchangeRate.findFirstOrThrow({
      where: {
        establishmentId: sutiabaId,
        fromCurrency: 'USD',
        toCurrency: 'NIO',
        effectiveTo: null,
      },
      select: { id: true },
    });

    const res = await asAdmin('post', '/api/v1/settings/exchange-rates')
      .send({ rate: '37.2500' })
      .expect(201);
    createdExchangeRateIds.push(res.body.data.id);
    expect(new Prisma.Decimal(res.body.data.rate).equals(new Prisma.Decimal('37.25'))).toBe(true);

    const previous = await prisma.exchangeRate.findUniqueOrThrow({
      where: { id: before.id },
      select: { effectiveTo: true },
    });
    expect(previous.effectiveTo).not.toBeNull();

    const activeCount = await prisma.exchangeRate.count({
      where: {
        establishmentId: sutiabaId,
        fromCurrency: 'USD',
        toCurrency: 'NIO',
        effectiveTo: null,
      },
    });
    expect(activeCount).toBe(1);

    const history = await asAdmin('get', '/api/v1/settings/exchange-rates?limit=50').expect(200);
    expect(history.body.meta.total).toBeGreaterThanOrEqual(2);

    const audit = await prisma.auditLog.findFirst({
      where: {
        module: 'organization-settings',
        action: 'EXCHANGE_RATE_VERSIONED',
        entityId: res.body.data.id,
      },
    });
    expect(audit).not.toBeNull();
  });

  it('10. Aislamiento: X-Establishment-Id no asignado devuelve 403', async () => {
    const foreignId = '00000000-0000-4000-8000-000000000001';
    await asAdmin('get', '/api/v1/settings')
      .set('X-Establishment-Id', foreignId)
      .expect(403);
    await asAdmin('post', '/api/v1/settings/exchange-rates')
      .set('X-Establishment-Id', foreignId)
      .send({ rate: '38.0000' })
      .expect(403);
  });

  it('11. Concurrencia: dos POST simultáneos dejan EXACTAMENTE una tasa activa', async () => {
    const [a, b] = await Promise.all([
      asAdmin('post', '/api/v1/settings/exchange-rates').send({ rate: '38.1000' }),
      asAdmin('post', '/api/v1/settings/exchange-rates').send({ rate: '38.2000' }),
    ]);

    for (const res of [a, b]) {
      expect(res.status).toBe(201);
      createdExchangeRateIds.push(res.body.data.id);
    }

    const active = await prisma.exchangeRate.findMany({
      where: {
        establishmentId: sutiabaId,
        fromCurrency: 'USD',
        toCurrency: 'NIO',
        effectiveTo: null,
      },
      select: { id: true },
    });
    expect(active).toHaveLength(1);
  });

  it('12. Concurrencia: dos POST simultáneos de comisión dejan EXACTAMENTE una regla activa', async () => {
    const [a, b] = await Promise.all([
      asAdmin('post', '/api/v1/settings/commission-rules').send({ rate: '0.1300' }),
      asAdmin('post', '/api/v1/settings/commission-rules').send({ rate: '0.1400' }),
    ]);

    for (const res of [a, b]) {
      expect(res.status).toBe(201);
      createdCommissionRuleIds.push(res.body.data.id);
    }

    const active = await prisma.commissionRule.findMany({
      where: { establishmentId: sutiabaId, effectiveTo: null },
      select: { id: true },
    });
    expect(active).toHaveLength(1);
  });

  it('13. Logo institucional: solo GENERAL_ADMIN y queda auditado', async () => {
    await request(app.getHttpServer())
      .patch('/api/v1/settings/establishment-logo')
      .set('Authorization', `Bearer ${accountingToken}`)
      .send({ logoAssetPath: 'assets/cge-logo.png' })
      .expect(403);

    const res = await asAdmin('patch', '/api/v1/settings/establishment-logo')
      .send({ logoAssetPath: 'assets/cge-logo.png' })
      .expect(200);
    expect(res.body.data.logoAssetPath).toBe('assets/cge-logo.png');

    const audit = await prisma.auditLog.findFirst({
      where: {
        module: 'organization-settings',
        action: 'SETTINGS_UPDATED',
        entityType: 'establishment',
        entityId: sutiabaId,
      },
      orderBy: { createdAt: 'desc' },
    });
    expect(audit).not.toBeNull();
  });

  it('14. La base de prueba sigue siendo aislada y el establecimiento existe', async () => {
    expect(TEST_DB).toMatch(/(_test|_e2e)$/);
    await expect(
      prisma.establishment.count({ where: { id: sutiabaId, organizationId } }),
    ).resolves.toBe(1);
  });
});