import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  CashDirection,
  CashMovementType,
  CashSessionStatus,
  CommissionEntryStatus,
  CommissionSettlementStatus,
  Currency,
  DeliveryStatus,
  DeliveryType,
  ParticipantRole,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  SaleMode,
  StockCondition,
  UserRole,
} from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';

function isolatedDatabaseName(): string {
  const raw = process.env.DATABASE_URL ?? '';
  try {
    return new URL(raw.replace(/^postgresql:/, 'http:')).pathname.replace(
      /^\//,
      '',
    );
  } catch {
    return '';
  }
}

const TEST_DB = isolatedDatabaseName();
if (!/(_test|_e2e)$/.test(TEST_DB)) {
  throw new Error(
    `commissions-cash.e2e-spec requiere una base aislada (_test|_e2e); DATABASE_URL apunta a '${TEST_DB || 'desconocida'}'.`,
  );
}

describe('Ola 3B.1 — Comisiones/Liquidaciones y Caja Multimoneda/Pagos/Cierre Físico (PostgreSQL real)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let organizationId = '';
  let sutiabaId = '';
  let foreignEstId = '';
  let cashRegisterId = '';

  let adminToken = '';
  let accountingToken = '';
  let driverAToken = '';
  let driverBToken = '';

  let driverAId = '';
  let driverBId = '';

  let gasTg25Id = '';
  let water20LId = '';
  let gasTg25ExchangePrice = '';
  let customerId = '';
  let locationId = '';

  let deliveredOrderCashNioId = '';
  let deliveredOrderCashUsdId = '';
  let deliveredOrderPosNioId = '';
  let deliveredOrderPosUsdId = '';
  let deliveredOrderSharedId = '';
  let deliveredOrderOnlyWaterId = '';
  let pendingNotDeliveredOrderId = '';

  let activeSessionId = '';
  let draftSettlementId = '';
  let settledSettlementId = '';

  const RUN = Date.now().toString(36).toUpperCase();
  const originalThrottleLimit = process.env.AUTH_LOGIN_THROTTLE_LIMIT;

  async function loginForToken(
    username: string,
    password: string,
  ): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username, password })
      .expect(200);
    return res.body.data.accessToken as string;
  }

  async function createHermeticDriver(suffix: string) {
    const username = `drv3b_${suffix}_${RUN}`.toLowerCase();
    const res = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `usr-3b-${suffix}-${RUN}`)
      .send({
        fullName: `Motorizado 3B ${suffix}`,
        username,
        role: UserRole.DRIVER,
        driverProfile: {
          driverCode: `M3B-${suffix}-${RUN.slice(-3)}`,
          vehiclePlate: `LE-3B${suffix}1`,
          motoCylinderCapacity: 4,
        },
      })
      .expect(201);

    const tempPassword = res.body.data.temporaryPassword as string;
    const userId = res.body.data.user.id as string;
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username, password: tempPassword })
      .expect(200);

    const newPassword = `Cge3B!Pass${suffix}99`;
    await request(app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${loginRes.body.data.accessToken}`)
      .send({
        currentPassword: tempPassword,
        newPassword,
      })
      .expect(200);

    const token = await loginForToken(username, newPassword);
    const driver = await prisma.driver.findFirstOrThrow({
      where: { establishmentId: sutiabaId, userId },
      select: { id: true },
    });
    return { driverId: driver.id, token };
  }

  async function deliverStandardOrder(params: {
    key: string;
    items: Array<{ productId: string; fulfillmentMode: SaleMode; quantity: number }>;
    participants: Array<{
      driverId: string;
      participantRole: ParticipantRole;
      weight: string;
    }>;
    driverToken: string;
    expectedPaymentMethod?: PaymentMethod;
    expectedTenderAmount?: string;
  }) {
    const ordRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `ord-${params.key}-${RUN}`)
      .send({
        customerId,
        locationId,
        items: params.items,
        assignParticipants: params.participants,
        confirmCapacityOverride: true,
        ...(params.expectedPaymentMethod
          ? { expectedPaymentMethod: params.expectedPaymentMethod }
          : {}),
        ...(params.expectedTenderAmount
          ? { expectedTenderAmount: params.expectedTenderAmount }
          : {}),
      })
      .expect(201);

    const orderId = ordRes.body.data.id as string;
    const deliveryId = ordRes.body.data.activeDelivery.id as string;

    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId}/transition`)
      .set('Authorization', `Bearer ${params.driverToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `tr-in-${params.key}-${RUN}`)
      .send({ toStatus: DeliveryStatus.IN_TRANSIT })
      .expect(200);

    const delRes = await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId}/transition`)
      .set('Authorization', `Bearer ${params.driverToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `tr-del-${params.key}-${RUN}`)
      .send({ toStatus: DeliveryStatus.DELIVERED })
      .expect(200);

    return {
      orderId,
      deliveryId,
      totalNio: ordRes.body.data.totalNio as string,
      deliveryData: delRes.body.data,
    };
  }

  beforeAll(async () => {
    process.env.AUTH_LOGIN_THROTTLE_LIMIT = '300';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);

    const sutiaba = await prisma.establishment.findUniqueOrThrow({
      where: { code: 'CGE-SUTIABA' },
      select: { id: true, organizationId: true },
    });
    sutiabaId = sutiaba.id;
    organizationId = sutiaba.organizationId;

    const register = await prisma.cashRegister.findFirstOrThrow({
      where: { establishmentId: sutiabaId, isActive: true },
      orderBy: { code: 'asc' },
      select: { id: true },
    });
    cashRegisterId = register.id;

    // Garantizar que no quede sesión abierta de ejecuciones previas en la caja principal
    await prisma.cashSession.updateMany({
      where: {
        establishmentId: sutiabaId,
        cashRegisterId,
        status: CashSessionStatus.OPEN,
      },
      data: {
        status: CashSessionStatus.CLOSED,
        closedAt: new Date(),
      },
    });

    const products = await prisma.product.findMany({
      where: {
        establishmentId: sutiabaId,
        sku: { in: ['GAS-TG-25', 'AGUA-GEN-20L'] },
      },
      select: {
        id: true,
        sku: true,
        prices: {
          where: { effectiveTo: null, saleMode: SaleMode.EXCHANGE },
          select: { unitPriceNio: true },
          take: 1,
        },
      },
    });
    const bySku = new Map(products.map((p) => [p.sku, p]));
    gasTg25Id = bySku.get('GAS-TG-25')!.id;
    gasTg25ExchangePrice = bySku
      .get('GAS-TG-25')!
      .prices[0].unitPriceNio.toFixed(2);
    water20LId = bySku.get('AGUA-GEN-20L')!.id;

    adminToken = await loginForToken('admin.sutiaba', 'CgeAdmin2026!');
    accountingToken = await loginForToken(
      'contabilidad.sutiaba',
      'CgeContab2026!',
    );

    const nb = await prisma.neighborhood.findFirstOrThrow({
      where: { establishmentId: sutiabaId, isActive: true },
      select: { id: true },
    });

    const locRes = await request(app.getHttpServer())
      .post('/api/v1/locations')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `loc-3b-${RUN}`)
      .send({
        neighborhoodId: nb.id,
        primaryAddress: `Del parque Sutiaba 3c al sur, casa 3B-${RUN}`,
      })
      .expect(201);
    locationId = locRes.body.data.id;

    const custRes = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `cust-3b-${RUN}`)
      .send({
        fullName: `Cliente Caja Comisiones ${RUN}`,
        locations: [{ locationId, isPrimary: true }],
      })
      .expect(201);
    customerId = custRes.body.data.id;

    // Crear 2 motorizados herméticos exclusivos para esta suite
    const drvA = await createHermeticDriver('A');
    const drvB = await createHermeticDriver('B');
    driverAId = drvA.driverId;
    driverAToken = drvA.token;
    driverBId = drvB.driverId;
    driverBToken = drvB.token;

    // Abastecer bodega y cargar custodia amplia para ambos motorizados
    await request(app.getHttpServer())
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `adj-3b-gas-${RUN}`)
      .send({
        productId: gasTg25Id,
        stockCondition: StockCondition.FULL,
        quantityDelta: 30,
        reason: 'Stock inicial prueba Ola 3B.1 cilindros',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `adj-3b-water-${RUN}`)
      .send({
        productId: water20LId,
        stockCondition: StockCondition.STANDARD,
        quantityDelta: 20,
        reason: 'Stock inicial prueba Ola 3B.1 agua',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/inventory/driver-custody/load')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `load-drvA-${RUN}`)
      .send({
        driverId: driverAId,
        items: [
          { productId: gasTg25Id, quantity: 12 },
          { productId: water20LId, quantity: 6 },
        ],
        confirmCapacityOverride: true,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/inventory/driver-custody/load')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `load-drvB-${RUN}`)
      .send({
        driverId: driverBId,
        items: [{ productId: gasTg25Id, quantity: 6 }],
        confirmCapacityOverride: true,
      })
      .expect(201);

    // Crear sede ajena para pruebas de aislamiento multi-establecimiento (DEC-006)
    const foreignEst = await prisma.establishment.create({
      data: {
        organizationId,
        code: `CGE-3B-EXT-${RUN}`,
        name: `Sucursal Externa 3B ${RUN}`,
        slug: `ext-3b-${RUN.toLowerCase()}`,
        isActive: true,
      },
      select: { id: true },
    });
    foreignEstId = foreignEst.id;
  });

  afterAll(async () => {
    // Restaurar tasa de comisión estándar 0.1000 por seguridad entre suites
    const currentRule = await prisma.commissionRule.findFirst({
      where: { establishmentId: sutiabaId, effectiveTo: null },
      select: { rate: true },
    });
    if (currentRule && currentRule.rate.toFixed(4) !== '0.1000') {
      await request(app.getHttpServer())
        .post('/api/v1/settings/commission-rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Establishment-Id', sutiabaId)
        .set('Idempotency-Key', `restore-rule-3b-${RUN}`)
        .send({
          rate: '0.1000',
          splitPolicy: 'EQUAL_50_50',
          defaultTwoDriverWeights: { PRINCIPAL: '0.5000', SUPPORT: '0.5000' },
        });
    }

    if (originalThrottleLimit === undefined) {
      delete process.env.AUTH_LOGIN_THROTTLE_LIMIT;
    } else {
      process.env.AUTH_LOGIN_THROTTLE_LIMIT = originalThrottleLimit;
    }
    await app.close();
  });

  // =========================================================================
  // 1. MOTOR DE COMISIONES: DEVENGO ATÓMICO, REPARTO 1/2 MOTORIZADOS Y EXCLUSIONES
  // =========================================================================

  it('1.1 devenga comisión atómica para 1 motorizado (excluyendo agua), 2 motorizados (50/50) y 0 en agua pura, FAILED y DAMAGED_REPLACEMENT', async () => {
    // A) Pedido mixto (1 cilindro comisionable + 1 agua no comisionable), 1 motorizado -> solo comisiona el cilindro
    const single = await deliverStandardOrder({
      key: 'single-nio',
      items: [
        { productId: gasTg25Id, fulfillmentMode: SaleMode.EXCHANGE, quantity: 1 },
        { productId: water20LId, fulfillmentMode: SaleMode.STANDARD, quantity: 1 },
      ],
      participants: [
        {
          driverId: driverAId,
          participantRole: ParticipantRole.PRINCIPAL,
          weight: '1.0000',
        },
      ],
      driverToken: driverAToken,
      expectedPaymentMethod: PaymentMethod.CASH_NIO,
      expectedTenderAmount: '1000.00',
    });
    deliveredOrderCashNioId = single.orderId;

    const singleEntries = await prisma.commissionEntry.findMany({
      where: { establishmentId: sutiabaId, deliveryId: single.deliveryId },
    });
    expect(singleEntries).toHaveLength(1);
    expect(singleEntries[0].driverId).toBe(driverAId);
    expect(singleEntries[0].commissionableBaseNio.toFixed(2)).toBe(
      gasTg25ExchangePrice,
    );
    const expectedSinglePool = new Prisma.Decimal(gasTg25ExchangePrice)
      .mul(new Prisma.Decimal('0.1000'))
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
      .toFixed(2);
    expect(singleEntries[0].poolAmountNio.toFixed(2)).toBe(expectedSinglePool);
    expect(singleEntries[0].amountNio.toFixed(2)).toBe(expectedSinglePool);
    expect(singleEntries[0].status).toBe(CommissionEntryStatus.ACCRUED);
    expect(single.deliveryData.myCommission?.amountNio).toBe(expectedSinglePool);

    // B) Pedido compartido 2 motorizados (50/50): 2 cilindros -> bolsa única repartida 50/50
    const shared = await deliverStandardOrder({
      key: 'shared-50-50',
      items: [
        { productId: gasTg25Id, fulfillmentMode: SaleMode.EXCHANGE, quantity: 2 },
      ],
      participants: [
        {
          driverId: driverAId,
          participantRole: ParticipantRole.PRINCIPAL,
          weight: '0.5000',
        },
        {
          driverId: driverBId,
          participantRole: ParticipantRole.SUPPORT,
          weight: '0.5000',
        },
      ],
      driverToken: driverAToken,
    });
    deliveredOrderSharedId = shared.orderId;

    const sharedEntries = await prisma.commissionEntry.findMany({
      where: { establishmentId: sutiabaId, deliveryId: shared.deliveryId },
      orderBy: { participantRole: 'asc' },
    });
    expect(sharedEntries).toHaveLength(2);
    const sumShared = sharedEntries[0].amountNio.plus(sharedEntries[1].amountNio);
    expect(sumShared.toFixed(2)).toBe(sharedEntries[0].poolAmountNio.toFixed(2));
    expect(sharedEntries[0].weightSnapshot.toFixed(4)).toBe('0.5000');
    expect(sharedEntries[1].weightSnapshot.toFixed(4)).toBe('0.5000');

    // C) Pedido únicamente de agua (isCommissionable = false) -> 0 commission_entries
    const onlyWater = await deliverStandardOrder({
      key: 'only-water',
      items: [
        { productId: water20LId, fulfillmentMode: SaleMode.STANDARD, quantity: 1 },
      ],
      participants: [
        {
          driverId: driverAId,
          participantRole: ParticipantRole.PRINCIPAL,
          weight: '1.0000',
        },
      ],
      driverToken: driverAToken,
    });
    deliveredOrderOnlyWaterId = onlyWater.orderId;
    expect(
      await prisma.commissionEntry.count({
        where: { establishmentId: sutiabaId, deliveryId: onlyWater.deliveryId },
      }),
    ).toBe(0);

    // D) Entrega DAMAGED_REPLACEMENT -> 0 comisiones
    const repRes = await request(app.getHttpServer())
      .post('/api/v1/deliveries')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `rep-3b-${RUN}`)
      .send({
        orderId: deliveredOrderCashNioId,
        deliveryType: DeliveryType.DAMAGED_REPLACEMENT,
        driverIds: [driverAId],
        reason: 'Cilindro con fuga en válvula para prueba 3B',
        replacementItems: [{ productId: gasTg25Id, quantity: 1 }],
      })
      .expect(201);
    const repDeliveryId = repRes.body.data.id as string;

    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${repDeliveryId}/transition`)
      .set('Authorization', `Bearer ${driverAToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `rep-in-${RUN}`)
      .send({ toStatus: DeliveryStatus.IN_TRANSIT })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${repDeliveryId}/transition`)
      .set('Authorization', `Bearer ${driverAToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `rep-del-${RUN}`)
      .send({ toStatus: DeliveryStatus.DELIVERED })
      .expect(200);

    expect(
      await prisma.commissionEntry.count({
        where: { establishmentId: sutiabaId, deliveryId: repDeliveryId },
      }),
    ).toBe(0);

    // E) Entrega FAILED -> 0 comisiones
    const failOrderRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `ord-fail-3b-${RUN}`)
      .send({
        customerId,
        locationId,
        items: [
          { productId: gasTg25Id, fulfillmentMode: SaleMode.EXCHANGE, quantity: 1 },
        ],
        assignDriverIds: [driverAId],
        confirmCapacityOverride: true,
      })
      .expect(201);
    pendingNotDeliveredOrderId = failOrderRes.body.data.id;
    const failDelId = failOrderRes.body.data.activeDelivery.id as string;

    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${failDelId}/transition`)
      .set('Authorization', `Bearer ${driverAToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `tr-fail-3b-${RUN}`)
      .send({
        toStatus: DeliveryStatus.FAILED,
        failureReason: 'Cliente no atendió el timbre en domicilio',
      })
      .expect(200);

    expect(
      await prisma.commissionEntry.count({
        where: { establishmentId: sutiabaId, deliveryId: failDelId },
      }),
    ).toBe(0);
  });

  it('1.2 cambiar la tasa de commission_rules NO altera comisiones históricas previas', async () => {
    const beforeSnapshot = await prisma.commissionEntry.findMany({
      where: { establishmentId: sutiabaId, driverId: driverAId },
      select: { id: true, rateSnapshot: true, amountNio: true },
      orderBy: { id: 'asc' },
    });
    expect(beforeSnapshot.length).toBeGreaterThanOrEqual(2);

    try {
      // Cambiar tasa vigente a 15 % (0.1500)
      await request(app.getHttpServer())
        .post('/api/v1/settings/commission-rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Establishment-Id', sutiabaId)
        .set('Idempotency-Key', `rule-15-${RUN}`)
        .send({
          rate: '0.1500',
          splitPolicy: 'EQUAL_50_50',
          defaultTwoDriverWeights: { PRINCIPAL: '0.5000', SUPPORT: '0.5000' },
        })
        .expect(201);

      // Entregar nuevo pedido con la nueva regla 15 %
      const at15 = await deliverStandardOrder({
        key: 'usd-order',
        items: [
          { productId: gasTg25Id, fulfillmentMode: SaleMode.EXCHANGE, quantity: 1 },
        ],
        participants: [
          {
            driverId: driverAId,
            participantRole: ParticipantRole.PRINCIPAL,
            weight: '1.0000',
          },
        ],
        driverToken: driverAToken,
        expectedPaymentMethod: PaymentMethod.CASH_USD,
        expectedTenderAmount: '20.00',
      });
      deliveredOrderCashUsdId = at15.orderId;

      const newEntry = await prisma.commissionEntry.findFirstOrThrow({
        where: { establishmentId: sutiabaId, deliveryId: at15.deliveryId },
      });
      expect(newEntry.rateSnapshot.toFixed(4)).toBe('0.1500');

      // Verificar que las entradas históricas conservan exactamente su rateSnapshot 0.1000 y amountNio original
      const afterSnapshot = await prisma.commissionEntry.findMany({
        where: {
          establishmentId: sutiabaId,
          id: { in: beforeSnapshot.map((b) => b.id) },
        },
        select: { id: true, rateSnapshot: true, amountNio: true },
        orderBy: { id: 'asc' },
      });
      expect(
        afterSnapshot.map((a) => ({
          id: a.id,
          rate: a.rateSnapshot.toFixed(4),
          amt: a.amountNio.toFixed(2),
        })),
      ).toEqual(
        beforeSnapshot.map((b) => ({
          id: b.id,
          rate: b.rateSnapshot.toFixed(4),
          amt: b.amountNio.toFixed(2),
        })),
      );
    } finally {
      // Restaurar 10 % vigente inmediatamente
      await request(app.getHttpServer())
        .post('/api/v1/settings/commission-rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Establishment-Id', sutiabaId)
        .set('Idempotency-Key', `rule-10-back-${RUN}`)
        .send({
          rate: '0.1000',
          splitPolicy: 'EQUAL_50_50',
          defaultTwoDriverWeights: { PRINCIPAL: '0.5000', SUPPORT: '0.5000' },
        })
        .expect(201);
    }
  });

  // =========================================================================
  // 2. PRE-LIQUIDACIÓN DRAFT (CONTABILIDAD), LIQUIDACIÓN INMUTABLE SETTLED & AJUSTES (ADMIN) + RBAC DRIVER
  // =========================================================================

  it('2.1 DEC-012: Contabilidad crea pre-liquidación DRAFT (201), recibe 403 en settle/adjust; Admin aprueba SETTLED y registra ajuste auditado', async () => {
    const today = new Date().toISOString().slice(0, 10);

    // 1) ACCOUNTING prepara pre-liquidación DRAFT para driverA -> 201
    const prepKey = `prep-settle-a-${RUN}`;
    const draftRes = await request(app.getHttpServer())
      .post('/api/v1/commissions/settlements')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', prepKey)
      .send({
        driverId: driverAId,
        periodStart: '2020-01-01',
        periodEnd: today,
      })
      .expect(201);

    draftSettlementId = draftRes.body.data.id as string;
    expect(draftRes.body.data.status).toBe(CommissionSettlementStatus.DRAFT);
    expect(draftRes.body.data.settlementNumber).toMatch(/^LIQ-\d{6}$/);
    expect(draftRes.body.data.entriesCount).toBeGreaterThanOrEqual(3);

    // Replay idempotente DEC-013 -> misma liquidación sin duplicar (200 + Idempotency-Replayed: true)
    const replayDraft = await request(app.getHttpServer())
      .post('/api/v1/commissions/settlements')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', prepKey)
      .send({
        driverId: driverAId,
        periodStart: '2020-01-01',
        periodEnd: today,
      })
      .expect(200);
    expect(replayDraft.headers['idempotency-replayed']).toBe('true');
    expect(replayDraft.body.data.id).toBe(draftSettlementId);

    // 2) ACCOUNTING intenta liquidar definitivamente -> 403 FORBIDDEN (DEC-012)
    await request(app.getHttpServer())
      .post(`/api/v1/commissions/settlements/${draftSettlementId}/settle`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `acct-forbid-settle-${RUN}`)
      .send({ confirmSettlement: true })
      .expect(403);

    // 3) ACCOUNTING intenta registrar nota de ajuste -> 403 FORBIDDEN (DEC-012)
    await request(app.getHttpServer())
      .post('/api/v1/commissions/adjustments')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `acct-forbid-adj-${RUN}`)
      .send({
        driverId: driverAId,
        settlementId: draftSettlementId,
        amountNio: '-10.00',
        reason: 'Intento no autorizado de Contabilidad',
      })
      .expect(403);

    // 4) DRIVER no ve borradores DRAFT en GET /commissions/settlements
    const drvDraftCheck = await request(app.getHttpServer())
      .get('/api/v1/commissions/settlements')
      .set('Authorization', `Bearer ${driverAToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);
    expect(
      (drvDraftCheck.body.data as Array<{ id: string }>).some(
        (s) => s.id === draftSettlementId,
      ),
    ).toBe(false);

    // 5) GENERAL_ADMIN aprueba y congela SETTLED -> 200
    const settleRes = await request(app.getHttpServer())
      .post(`/api/v1/commissions/settlements/${draftSettlementId}/settle`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `admin-settle-${RUN}`)
      .send({ confirmSettlement: true })
      .expect(200);

    settledSettlementId = settleRes.body.data.id as string;
    expect(settleRes.body.data.status).toBe(CommissionSettlementStatus.SETTLED);
    expect(settleRes.body.data.settledAt).toBeTruthy();
    expect(
      (settleRes.body.data.entries as Array<{ status: string }>).every(
        (e) => e.status === CommissionEntryStatus.SETTLED,
      ),
    ).toBe(true);

    // 6) Reintentar liquidar un corte SETTLED con nueva llave -> 409 CONFLICT
    await request(app.getHttpServer())
      .post(`/api/v1/commissions/settlements/${settledSettlementId}/settle`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `admin-resettle-${RUN}`)
      .send({ confirmSettlement: true })
      .expect(409);

    // 7) Intentar anular un corte SETTLED -> 409 IMMUTABLE
    await request(app.getHttpServer())
      .post(`/api/v1/commissions/settlements/${settledSettlementId}/void`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `admin-void-settled-${RUN}`)
      .send({ reason: 'Intento anular liquidación ya aprobada' })
      .expect(409);

    // 8) GENERAL_ADMIN registra nota de ajuste negativa sobre liquidación SETTLED (sin mutar totales históricos congelados)
    const netBeforeAdj = settleRes.body.data.netPayableNio as string;
    const adjRes = await request(app.getHttpServer())
      .post('/api/v1/commissions/adjustments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `admin-adj-${RUN}`)
      .send({
        driverId: driverAId,
        settlementId: settledSettlementId,
        amountNio: '-15.00',
        reason: 'Ajuste posterior auditado por corrección de pedido',
      })
      .expect(201);
    expect(adjRes.body.data.amountNio).toBe('-15.00');

    const settledAfterAdj = await prisma.commissionSettlement.findUniqueOrThrow({
      where: { id: settledSettlementId },
      select: { netPayableNio: true, status: true },
    });
    expect(settledAfterAdj.status).toBe(CommissionSettlementStatus.SETTLED);
    expect(settledAfterAdj.netPayableNio.toFixed(2)).toBe(netBeforeAdj);

    // 9) Anular un borrador DRAFT de driverB libera sus comisiones sin borrado físico
    const draftBRes = await request(app.getHttpServer())
      .post('/api/v1/commissions/settlements')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `prep-settle-b-${RUN}`)
      .send({
        driverId: driverBId,
        periodStart: '2020-01-01',
        periodEnd: today,
      })
      .expect(201);
    const draftBId = draftBRes.body.data.id as string;

    const voidBRes = await request(app.getHttpServer())
      .post(`/api/v1/commissions/settlements/${draftBId}/void`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `void-draft-b-${RUN}`)
      .send({ reason: 'Corrección antes de aprobación final' })
      .expect(200);
    expect(voidBRes.body.data.status).toBe(CommissionSettlementStatus.VOIDED);

    // Entradas de driverB quedaron libres nuevamente (settlementId === null)
    const releasedCount = await prisma.commissionEntry.count({
      where: {
        establishmentId: sutiabaId,
        driverId: driverBId,
        settlementId: null,
      },
    });
    expect(releasedCount).toBeGreaterThanOrEqual(1);
  });

  it('2.2 RBAC DRIVER: solo consulta sus propias comisiones/liquidaciones SETTLED (403 ajenas y 403 en todos los endpoints de caja)', async () => {
    // DRIVER A lee sus propias entradas -> 200
    const ownEntries = await request(app.getHttpServer())
      .get('/api/v1/commissions/entries')
      .set('Authorization', `Bearer ${driverAToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);
    expect(ownEntries.body.data.length).toBeGreaterThanOrEqual(3);
    expect(
      (ownEntries.body.data as Array<{ driverId: string }>).every(
        (e) => e.driverId === driverAId,
      ),
    ).toBe(true);

    // DRIVER A ve su liquidación ya SETTLED -> 200
    const ownSettled = await request(app.getHttpServer())
      .get('/api/v1/commissions/settlements')
      .set('Authorization', `Bearer ${driverAToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);
    expect(
      (ownSettled.body.data as Array<{ id: string }>).some(
        (s) => s.id === settledSettlementId,
      ),
    ).toBe(true);

    // DRIVER A intenta leer comisiones de DRIVER B -> 403
    await request(app.getHttpServer())
      .get(`/api/v1/commissions/entries?driverId=${driverBId}`)
      .set('Authorization', `Bearer ${driverAToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(403);

    // DRIVER A intenta leer liquidaciones en DRAFT -> 403
    await request(app.getHttpServer())
      .get('/api/v1/commissions/settlements?status=DRAFT')
      .set('Authorization', `Bearer ${driverAToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(403);

    // DRIVER A intenta crear liquidación -> 403
    await request(app.getHttpServer())
      .post('/api/v1/commissions/settlements')
      .set('Authorization', `Bearer ${driverAToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `drv-forbid-settle-${RUN}`)
      .send({
        driverId: driverAId,
        periodStart: '2026-01-01',
        periodEnd: '2026-12-31',
      })
      .expect(403);

    // DRIVER A recibe 403 en TODOS los endpoints de Caja y Pagos
    await request(app.getHttpServer())
      .get('/api/v1/cash/registers')
      .set('Authorization', `Bearer ${driverAToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/cash/sessions/open')
      .set('Authorization', `Bearer ${driverAToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `drv-forbid-open-${RUN}`)
      .send({
        cashRegisterId,
        openingCashNio: '1000.00',
        openingCashUsd: '0.00',
      })
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/cash/sessions/current')
      .set('Authorization', `Bearer ${driverAToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/payments')
      .set('Authorization', `Bearer ${driverAToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(403);
  });

  // =========================================================================
  // 3. CAJA MULTIMONEDA: APERTURA ÚNICA CONCURRENTE, PAGOS (C$/USD/POS), ANULACIÓN, MOVIMIENTOS Y CIERRE FÍSICO
  // =========================================================================

  it('3.1 apertura concurrente (Promise.all) garantiza 1 sola sesión OPEN (201 + 409) y bloquea sede ajena (403)', async () => {
    // Aislamiento multi-establecimiento: X-Establishment-Id ajeno -> 403
    await request(app.getHttpServer())
      .get('/api/v1/cash/registers')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', foreignEstId)
      .expect(403);

    // Dos intentos simultáneos con distintas Idempotency-Key sobre la misma caja -> uno 201, uno 409
    const [r1, r2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/cash/sessions/open')
        .set('Authorization', `Bearer ${accountingToken}`)
        .set('X-Establishment-Id', sutiabaId)
        .set('Idempotency-Key', `open-race-1-${RUN}`)
        .send({
          cashRegisterId,
          openingCashNio: '1000.00',
          openingCashUsd: '10.00',
          notes: 'Apertura turno prueba 3B.1',
        }),
      request(app.getHttpServer())
        .post('/api/v1/cash/sessions/open')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Establishment-Id', sutiabaId)
        .set('Idempotency-Key', `open-race-2-${RUN}`)
        .send({
          cashRegisterId,
          openingCashNio: '1000.00',
          openingCashUsd: '10.00',
          notes: 'Apertura concurrente que debe fallar',
        }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const winner = r1.status === 201 ? r1 : r2;
    const loser = r1.status === 409 ? r1 : r2;
    activeSessionId = winner.body.data.id as string;
    expect(loser.body.errorCode).toBe('CASH_SESSION_ALREADY_OPEN');
  });

  it('3.2 registra pagos CASH_NIO, CASH_USD (vuelto en C$), DEBIT_POS_NIO, DEBIT_POS_USD, previene doble cobro concurrente (409), replay DEC-013 y void exclusivo Admin', async () => {
    // Entregar 2 pedidos adicionales para DEBIT_POS_NIO y DEBIT_POS_USD
    const posNioOrd = await deliverStandardOrder({
      key: 'pos-nio',
      items: [
        { productId: gasTg25Id, fulfillmentMode: SaleMode.EXCHANGE, quantity: 1 },
      ],
      participants: [
        {
          driverId: driverBId,
          participantRole: ParticipantRole.PRINCIPAL,
          weight: '1.0000',
        },
      ],
      driverToken: driverBToken,
      expectedPaymentMethod: PaymentMethod.DEBIT_POS_NIO,
    });
    deliveredOrderPosNioId = posNioOrd.orderId;

    const posUsdOrd = await deliverStandardOrder({
      key: 'pos-usd',
      items: [
        { productId: gasTg25Id, fulfillmentMode: SaleMode.EXCHANGE, quantity: 1 },
      ],
      participants: [
        {
          driverId: driverBId,
          participantRole: ParticipantRole.PRINCIPAL,
          weight: '1.0000',
        },
      ],
      driverToken: driverBToken,
      expectedPaymentMethod: PaymentMethod.DEBIT_POS_USD,
    });
    deliveredOrderPosUsdId = posUsdOrd.orderId;

    // 0) Pedido NO entregado (FAILED) -> 409 ORDER_NOT_ELIGIBLE_FOR_PAYMENT
    const badStatusPay = await request(app.getHttpServer())
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `pay-bad-status-${RUN}`)
      .send({
        orderId: pendingNotDeliveredOrderId,
        cashSessionId: activeSessionId,
        paymentMethod: PaymentMethod.CASH_NIO,
        amountOriginal: '1000.00',
      })
      .expect(409);
    expect(badStatusPay.body.errorCode).toBe('ORDER_NOT_ELIGIBLE_FOR_PAYMENT');

    // 1) GET /orders?status=DELIVERED&paymentStatus=UNPAID expone pedidos pendientes con DEC-014
    const unpaidRes = await request(app.getHttpServer())
      .get('/api/v1/orders?status=DELIVERED&paymentStatus=UNPAID&limit=50')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);
    const unpaidIds = (unpaidRes.body.data as Array<{ id: string }>).map(
      (o) => o.id,
    );
    expect(unpaidIds).toContain(deliveredOrderCashNioId);
    expect(unpaidIds).toContain(deliveredOrderCashUsdId);

    // 2) Pago CASH_NIO con replay idempotente DEC-013
    const cashNioKey = `pay-cash-nio-${RUN}`;
    const payNioRes = await request(app.getHttpServer())
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', cashNioKey)
      .send({
        orderId: deliveredOrderCashNioId,
        cashSessionId: activeSessionId,
        paymentMethod: PaymentMethod.CASH_NIO,
        currency: Currency.NIO,
        amountOriginal: '1000.00',
      })
      .expect(201);

    const cashNioPaymentId = payNioRes.body.data.paymentId as string;
    expect(payNioRes.body.data.currency).toBe(Currency.NIO);
    expect(payNioRes.body.data.amountNio).toBe('1000.00');
    expect(Number(payNioRes.body.data.changeNio)).toBeGreaterThan(0);

    // Replay idempotente con misma llave -> no duplica pago ni cash_movement
    const payMovCountBeforeReplay = await prisma.cashMovement.count({
      where: { establishmentId: sutiabaId, cashSessionId: activeSessionId },
    });
    const replayPayNio = await request(app.getHttpServer())
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', cashNioKey)
      .send({
        orderId: deliveredOrderCashNioId,
        cashSessionId: activeSessionId,
        paymentMethod: PaymentMethod.CASH_NIO,
        currency: Currency.NIO,
        amountOriginal: '1000.00',
      })
      .expect(200);
    expect(replayPayNio.headers['idempotency-replayed']).toBe('true');
    expect(replayPayNio.body.data.paymentId).toBe(cashNioPaymentId);
    expect(
      await prisma.cashMovement.count({
        where: { establishmentId: sutiabaId, cashSessionId: activeSessionId },
      }),
    ).toBe(payMovCountBeforeReplay);

    // 3) GET /orders/:id ahora refleja isPaid: true + payment real
    const paidOrderDetail = await request(app.getHttpServer())
      .get(`/api/v1/orders/${deliveredOrderCashNioId}`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);
    expect(paidOrderDetail.body.data.isPaid).toBe(true);
    expect(paidOrderDetail.body.data.payment?.id).toBe(cashNioPaymentId);

    // 4) Doble cobro concurrente (Promise.all) sobre deliveredOrderCashUsdId -> uno 201 y uno 409 ORDER_ALREADY_PAID
    const [pUsd1, pUsd2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${accountingToken}`)
        .set('X-Establishment-Id', sutiabaId)
        .set('Idempotency-Key', `pay-usd-race-1-${RUN}`)
        .send({
          orderId: deliveredOrderCashUsdId,
          cashSessionId: activeSessionId,
          paymentMethod: PaymentMethod.CASH_USD,
          currency: Currency.USD,
          amountOriginal: '20.00',
        }),
      request(app.getHttpServer())
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Establishment-Id', sutiabaId)
        .set('Idempotency-Key', `pay-usd-race-2-${RUN}`)
        .send({
          orderId: deliveredOrderCashUsdId,
          cashSessionId: activeSessionId,
          paymentMethod: PaymentMethod.CASH_USD,
          currency: Currency.USD,
          amountOriginal: '20.00',
        }),
    ]);

    const usdStatuses = [pUsd1.status, pUsd2.status].sort((a, b) => a - b);
    expect(usdStatuses).toEqual([201, 409]);
    const usdWin = pUsd1.status === 201 ? pUsd1 : pUsd2;
    const usdLose = pUsd1.status === 409 ? pUsd1 : pUsd2;
    expect(usdLose.body.errorCode).toBe('ORDER_ALREADY_PAID');
    expect(usdWin.body.data.currency).toBe(Currency.USD);
    expect(usdWin.body.data.exchangeRateApplied).toBeTruthy();
    expect(Number(usdWin.body.data.changeNio)).toBeGreaterThan(0);

    // 5) DEBIT_POS_NIO rechaza PAN en posReference (400) y acepta voucher válido (201, sin crear cash_movement)
    await request(app.getHttpServer())
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `pay-pos-pan-${RUN}`)
      .send({
        orderId: deliveredOrderPosNioId,
        cashSessionId: activeSessionId,
        paymentMethod: PaymentMethod.DEBIT_POS_NIO,
        amountOriginal: posNioOrd.totalNio,
        posReference: '4532-1111-2222-3333',
      })
      .expect(400);

    const cashMovBeforePos = await prisma.cashMovement.count({
      where: { establishmentId: sutiabaId, cashSessionId: activeSessionId },
    });
    const posNioPay = await request(app.getHttpServer())
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `pay-pos-nio-${RUN}`)
      .send({
        orderId: deliveredOrderPosNioId,
        cashSessionId: activeSessionId,
        paymentMethod: PaymentMethod.DEBIT_POS_NIO,
        amountOriginal: posNioOrd.totalNio,
        posReference: 'AUT-778899',
      })
      .expect(201);
    expect(posNioPay.body.data.changeNio).toBe('0.00');
    expect(posNioPay.body.data.posReference).toBe('AUT-778899');
    // POS jamás inserta efectivo en cash_movements
    expect(
      await prisma.cashMovement.count({
        where: { establishmentId: sutiabaId, cashSessionId: activeSessionId },
      }),
    ).toBe(cashMovBeforePos);

    // 6) DEBIT_POS_USD con auto-cálculo y snapshot de tipo de cambio
    const posUsdPay = await request(app.getHttpServer())
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `pay-pos-usd-${RUN}`)
      .send({
        orderId: deliveredOrderPosUsdId,
        cashSessionId: activeSessionId,
        paymentMethod: PaymentMethod.DEBIT_POS_USD,
        posReference: 'VCH-USD-442',
      })
      .expect(201);
    expect(posUsdPay.body.data.currency).toBe(Currency.USD);
    expect(posUsdPay.body.data.changeNio).toBe('0.00');
    expect(posUsdPay.body.data.exchangeRateApplied).toBeTruthy();

    // 7) Anulación de pago (POST /payments/:id/void): ACCOUNTING -> 403; GENERAL_ADMIN -> 200 (status VOIDED sin DELETE físico)
    const waterPay = await request(app.getHttpServer())
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `pay-water-${RUN}`)
      .send({
        orderId: deliveredOrderOnlyWaterId,
        cashSessionId: activeSessionId,
        paymentMethod: PaymentMethod.CASH_NIO,
        amountOriginal: '100.00',
      })
      .expect(201);
    const waterPaymentId = waterPay.body.data.paymentId as string;

    await request(app.getHttpServer())
      .post(`/api/v1/payments/${waterPaymentId}/void`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `acct-forbid-void-pay-${RUN}`)
      .send({ reason: 'Contabilidad no debe poder anular cobros' })
      .expect(403);

    const voidedPay = await request(app.getHttpServer())
      .post(`/api/v1/payments/${waterPaymentId}/void`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `admin-void-pay-${RUN}`)
      .send({ reason: 'Error de digitación en método de pago' })
      .expect(200);
    expect(voidedPay.body.data.status).toBe(PaymentStatus.VOIDED);

    // El registro sigue existiendo en BD (cero DELETE físico) y permite volver a cobrar si se requiere
    const persistedVoided = await prisma.payment.findUnique({
      where: { id: waterPaymentId },
      select: { status: true },
    });
    expect(persistedVoided?.status).toBe(PaymentStatus.VOIDED);
  });

  it('3.3 movimientos manuales, rendición de motorizado, cierre físico separado con consolidado C$ y bloqueo 409 tras cierre', async () => {
    // 1) Movimiento manual de efectivo (gasto operativo de combustible)
    await request(app.getHttpServer())
      .post('/api/v1/cash/movements')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `mov-exp-${RUN}`)
      .send({
        cashSessionId: activeSessionId,
        movementType: CashMovementType.EXPENSE_OUT,
        currency: Currency.NIO,
        direction: CashDirection.OUT,
        amountOriginal: '150.00',
        notes: 'Combustible motos turno mañana',
      })
      .expect(201);

    // 2) Rendición de motorizado
    const drvCashRes = await request(app.getHttpServer())
      .post('/api/v1/cash/driver-settlements')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `drv-cash-${RUN}`)
      .send({
        cashSessionId: activeSessionId,
        driverId: driverAId,
        receivedCashNio: '500.00',
        receivedCashUsd: '20.00',
        receivedPosVouchersNio: '0.00',
        receivedPosVouchersUsd: '0.00',
        notes: 'Entrega de efectivo turno mañana motorizado A',
      })
      .expect(201);
    expect(drvCashRes.body.data.receivedCashUsd).toBe('20.00');

    // 3) Consultar sesión activa en vivo con desglose separado exacto
    const currentRes = await request(app.getHttpServer())
      .get('/api/v1/cash/sessions/current')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);

    const cur = currentRes.body.data;
    expect(cur.id).toBe(activeSessionId);
    expect(cur.status).toBe(CashSessionStatus.OPEN);
    expect(cur.expectedCashUsd).toBe('30.00'); // 10.00 apertura + 20.00 pago CASH_USD
    expect(Number(cur.expectedDebitPosNio)).toBeGreaterThan(0);
    expect(Number(cur.expectedDebitPosUsd)).toBeGreaterThan(0);
    expect(cur.expectedConsolidatedNio).toBeTruthy();

    // 4) Cierre físico separado (introducimos un faltante intencional de C$ 20.00 en Efectivo C$)
    const countedCashNio = new Prisma.Decimal(cur.expectedCashNio)
      .minus(new Prisma.Decimal('20.00'))
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
      .toFixed(2);
    const closeRes = await request(app.getHttpServer())
      .post(`/api/v1/cash/sessions/${activeSessionId}/close`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `close-sess-${RUN}`)
      .send({
        countedCashNio,
        countedCashUsd: cur.expectedCashUsd,
        countedDebitPosNio: cur.expectedDebitPosNio,
        countedDebitPosUsd: cur.expectedDebitPosUsd,
        notes: 'Cierre físico turno prueba 3B.1 con faltante controlado',
      })
      .expect(200);

    expect(closeRes.body.data.status).toBe(CashSessionStatus.CLOSED);
    expect(closeRes.body.data.closingExchangeRateSnapshot).toBeTruthy();
    expect(closeRes.body.data.differenceCashNio).toBe('-20.00');
    expect(closeRes.body.data.differenceCashUsd).toBe('0.00');
    expect(closeRes.body.data.differenceDebitPosNio).toBe('0.00');
    expect(closeRes.body.data.differenceDebitPosUsd).toBe('0.00');
    expect(closeRes.body.data.differenceNio).toBe('-20.00');

    // 5) Intentar cobrar sobre sesión ya CLOSED -> 409 CASH_SESSION_NOT_OPEN
    const closedPay = await request(app.getHttpServer())
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `pay-after-close-${RUN}`)
      .send({
        orderId: deliveredOrderSharedId,
        cashSessionId: activeSessionId,
        paymentMethod: PaymentMethod.CASH_NIO,
        amountOriginal: '2000.00',
      })
      .expect(409);
    expect(closedPay.body.errorCode).toBe('CASH_SESSION_NOT_OPEN');

    // 6) Intentar registrar movimiento manual sobre sesión cerrada -> 409
    await request(app.getHttpServer())
      .post('/api/v1/cash/movements')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `mov-after-close-${RUN}`)
      .send({
        cashSessionId: activeSessionId,
        movementType: CashMovementType.EXPENSE_OUT,
        currency: Currency.NIO,
        direction: CashDirection.OUT,
        amountOriginal: '50.00',
        notes: 'Intento post cierre',
      })
      .expect(409);

    // 7) Intentar volver a cerrar la sesión -> 409 CASH_SESSION_ALREADY_CLOSED
    await request(app.getHttpServer())
      .post(`/api/v1/cash/sessions/${activeSessionId}/close`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `reclose-sess-${RUN}`)
      .send({
        countedCashNio,
        countedCashUsd: cur.expectedCashUsd,
        countedDebitPosNio: cur.expectedDebitPosNio,
        countedDebitPosUsd: cur.expectedDebitPosUsd,
      })
      .expect(409);

    // 8) GET /cash/sessions/current sin sesión abierta -> 404 CASH_SESSION_NOT_OPEN
    await request(app.getHttpServer())
      .get('/api/v1/cash/sessions/current')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(404);

    // 9) GET /cash/sessions lista el cierre histórico
    const historyRes = await request(app.getHttpServer())
      .get('/api/v1/cash/sessions?status=CLOSED')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);
    expect(
      (historyRes.body.data as Array<{ id: string }>).some(
        (s) => s.id === activeSessionId,
      ),
    ).toBe(true);
  });
});
