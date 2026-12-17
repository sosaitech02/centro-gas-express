import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  DeliveryStatus,
  DeliveryType,
  OrderSourceChannel,
  OrderStatus,
  ParticipantRole,
  PaymentMethod,
  Prisma,
  SaleMode,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';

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
    `orders-dispatch.e2e-spec requiere una base aislada (_test|_e2e); DATABASE_URL apunta a '${TEST_DB || 'desconocida'}'.`,
  );
}

describe('Ola 2B.1 — OrdersModule y Despacho Operativo / Motorizado (PostgreSQL real)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let organizationId = '';
  let sutiabaId = '';
  let foreignEstId = '';

  let adminToken = '';
  let accountingToken = '';
  let driver1Token = '';
  let driver2Token = '';

  let driver1Id = '';
  let driver2Id = '';
  let driver2UserId = '';
  let sutiabaNeighborhoodId = '';

  let gas25ProductId = '';
  let gas25ExchangePrice = '';
  let accessoryProductId = '';
  let foreignDriverId = '';

  let existingCustomerId = '';
  let existingLocationId = '';

  const RUN = Date.now().toString(36).toUpperCase();
  const PHONE_SUFFIX = String(Date.now()).slice(-4);
  const SHARED_PHONE = `8871${PHONE_SUFFIX}`;
  const originalThrottleLimit = process.env.AUTH_LOGIN_THROTTLE_LIMIT;

  async function loginForToken(username: string, password: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username, password })
      .expect(200);
    return res.body.data.accessToken as string;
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

    const nb = await prisma.neighborhood.findFirstOrThrow({
      where: { establishmentId: sutiabaId, isActive: true },
      orderBy: { name: 'asc' },
      select: { id: true },
    });
    sutiabaNeighborhoodId = nb.id;

    // Productos seed: cilindro 25 lb con EXCHANGE y accesorio sin tracksEmptyReturn
    const gas25 = await prisma.product.findFirstOrThrow({
      where: {
        establishmentId: sutiabaId,
        isActive: true,
        tracksEmptyReturn: true,
        consumesMotoCapacity: true,
      },
      select: {
        id: true,
        prices: {
          where: { saleMode: SaleMode.EXCHANGE, effectiveTo: null },
          select: { unitPriceNio: true },
        },
      },
    });
    gas25ProductId = gas25.id;
    gas25ExchangePrice = gas25.prices[0].unitPriceNio.toFixed(2);

    const accessory = await prisma.product.findFirstOrThrow({
      where: {
        establishmentId: sutiabaId,
        isActive: true,
        tracksEmptyReturn: false,
      },
      select: { id: true },
    });
    accessoryProductId = accessory.id;

    const driver1 = await prisma.driver.findFirstOrThrow({
      where: {
        establishmentId: sutiabaId,
        driverCode: 'MOT-001',
        isActive: true,
      },
      select: { id: true },
    });
    driver1Id = driver1.id;

    adminToken = await loginForToken('admin.sutiaba', 'CgeAdmin2026!');
    accountingToken = await loginForToken('contabilidad.sutiaba', 'CgeContab2026!');
    driver1Token = await loginForToken('motorizado.sutiaba', 'CgeMoto2026!');

    // Crear segundo motorizado vía API real (POST /users) y activar contraseña propia
    const createDriver2 = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `e2e-drv2-${RUN}`)
      .send({
        username: `moto2.${RUN.toLowerCase()}`,
        fullName: `Segundo Motorizado ${RUN}`,
        role: 'DRIVER',
        driverProfile: {
          driverCode: `MOT2-${RUN.slice(-4)}`,
          vehiclePlate: 'LE-99812',
          motoCylinderCapacity: 2,
        },
      })
      .expect(201);

    driver2UserId = createDriver2.body.data.user.id as string;
    const tempPass = createDriver2.body.data.temporaryPassword as string;
    const drv2Row = await prisma.driver.findUniqueOrThrow({
      where: { userId: driver2UserId },
      select: { id: true },
    });
    driver2Id = drv2Row.id;

    const drv2InitToken = await loginForToken(
      `moto2.${RUN.toLowerCase()}`,
      tempPass,
    );
    await request(app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${drv2InitToken}`)
      .send({
        currentPassword: tempPass,
        newPassword: 'CgeMoto2Pass2026!',
      })
      .expect(200);
    driver2Token = await loginForToken(
      `moto2.${RUN.toLowerCase()}`,
      'CgeMoto2Pass2026!',
    );

    // Crear establecimiento secundario para pruebas de aislamiento multi-sede
    const foreignEst = await prisma.establishment.create({
      data: {
        organizationId,
        code: `CGE-EXT-${RUN}`,
        name: `Sucursal Externa ${RUN}`,
        slug: `ext-${RUN.toLowerCase()}`,
        isActive: true,
      },
      select: { id: true },
    });
    foreignEstId = foreignEst.id;

    const foreignUser = await prisma.user.create({
      data: {
        username: `ext.drv.${RUN.toLowerCase()}`,
        fullName: 'Motorizado Externo',
        passwordHash: '$2a$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234',
        role: 'DRIVER',
        isActive: true,
        mustChangePassword: false,
      },
      select: { id: true },
    });
    const foreignDriver = await prisma.driver.create({
      data: {
        establishmentId: foreignEstId,
        userId: foreignUser.id,
        driverCode: `EXT-${RUN.slice(-4)}`,
        motoCylinderCapacity: 4,
        isActive: true,
      },
      select: { id: true },
    });
    foreignDriverId = foreignDriver.id;

    // Sembrar 1 cliente + 1 ubicación base en Sutiaba vía endpoints reales
    const locRes = await request(app.getHttpServer())
      .post('/api/v1/locations')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `e2e-loc-base-${RUN}`)
      .send({
        neighborhoodId: sutiabaNeighborhoodId,
        primaryAddress: `De la Iglesia Sutiaba ${RUN} 2 cuadras al oeste`,
        additionalReferences: 'Casa celeste con portón de hierro',
      })
      .expect(201);
    existingLocationId = locRes.body.data.id as string;

    const custRes = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `e2e-cust-base-${RUN}`)
      .send({
        fullName: `Cliente Base ${RUN}`,
        phones: [{ rawPhone: `+505 ${SHARED_PHONE}`, isPrimary: true }],
        locations: [{ locationId: existingLocationId, isPrimary: true }],
      })
      .expect(201);
    existingCustomerId = custRes.body.data.id as string;
  });

  afterAll(async () => {
    process.env.AUTH_LOGIN_THROTTLE_LIMIT = originalThrottleLimit;
    if (app) {
      await app.close();
    }
  });

  // =========================================================================
  // 1. RECEPCIÓN RÁPIDA ATÓMICA (POST /api/v1/orders)
  // =========================================================================

  it('1.1 crea pedido con cliente y ubicación existentes en PENDING_APPROVAL y audita ORDER_CREATED', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `ord-existing-${RUN}`)
      .send({
        customerId: existingCustomerId,
        locationId: existingLocationId,
        sourceChannel: OrderSourceChannel.PHONE,
        items: [
          {
            productId: gas25ProductId,
            fulfillmentMode: SaleMode.EXCHANGE,
            quantity: 1,
          },
        ],
      })
      .expect(201);

    expect(res.body.data.orderNumber).toMatch(/^ORD-\d{6}$/);
    expect(res.body.data.status).toBe(OrderStatus.PENDING_APPROVAL);
    expect(res.body.data.totalNio).toBe(gas25ExchangePrice);
    expect(res.body.data.location.primaryAddress).toContain(
      `De la Iglesia Sutiaba ${RUN}`,
    );
    expect(res.body.data.location.additionalReferences).toBe(
      'Casa celeste con portón de hierro',
    );
    expect(res.body.data.createdCustomerInline).toBe(false);
    expect(res.body.data.createdLocationInline).toBe(false);
    expect(res.body.data.statusHistory).toHaveLength(1);

    const audit = await prisma.auditLog.findFirst({
      where: {
        establishmentId: sutiabaId,
        entityType: 'order',
        entityId: res.body.data.id as string,
        action: 'ORDER_CREATED',
      },
    });
    expect(audit).not.toBeNull();
  });

  it('1.2 crea pedido atómico con inlineCustomer SIN teléfono + inlineLocation nueva, vínculo N:M y snapshots inmutables ante cambio de precio', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `ord-inline-nophone-${RUN}`)
      .send({
        inlineCustomer: {
          fullName: `Doña Lucía Sin Teléfono ${RUN}`,
          phone: null,
        },
        inlineLocation: {
          neighborhoodId: sutiabaNeighborhoodId,
          primaryAddress: `Del Mercado Central ${RUN} 3 cuadras al norte`,
          additionalReferences: 'Frente a pulpería La Esquina, portón café',
        },
        items: [
          {
            productId: gas25ProductId,
            fulfillmentMode: SaleMode.EXCHANGE,
            quantity: 2,
          },
        ],
      })
      .expect(201);

    const orderId = res.body.data.id as string;
    const customerId = res.body.data.customerId as string;
    const locationId = res.body.data.locationId as string;

    expect(res.body.data.createdCustomerInline).toBe(true);
    expect(res.body.data.createdLocationInline).toBe(true);
    expect(res.body.data.customer.phones).toEqual([]);
    expect(res.body.data.location.primaryAddress).toBe(
      `Del Mercado Central ${RUN} 3 cuadras al norte`,
    );
    expect(res.body.data.location.additionalReferences).toBe(
      'Frente a pulpería La Esquina, portón café',
    );
    const expectedTotal = new Prisma.Decimal(gas25ExchangePrice).mul(2).toFixed(2);
    expect(res.body.data.totalNio).toBe(expectedTotal);

    // Verificar vínculo N:M creado automáticamente
    const link = await prisma.customerLocation.findUnique({
      where: {
        establishmentId_customerId_locationId: {
          establishmentId: sutiabaId,
          customerId,
          locationId,
        },
      },
    });
    expect(link?.isActive).toBe(true);
    expect(link?.isPrimary).toBe(true);

    // Cambiar precio vigente del catálogo y comprobar que el snapshot histórico del pedido NO cambia
    const nextPrice = new Prisma.Decimal(gas25ExchangePrice).plus(25).toFixed(2);
    await request(app.getHttpServer())
      .post(`/api/v1/catalog/products/${gas25ProductId}/prices`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({ saleMode: SaleMode.EXCHANGE, unitPriceNio: nextPrice })
      .expect(201);

    const fetched = await request(app.getHttpServer())
      .get(`/api/v1/orders/${orderId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);

    expect(fetched.body.data.totalNio).toBe(expectedTotal);
    expect(fetched.body.data.items[0].unitPriceNioSnapshot).toBe(gas25ExchangePrice);

    // Restaurar precio original para pruebas posteriores
    await request(app.getHttpServer())
      .post(`/api/v1/catalog/products/${gas25ProductId}/prices`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({ saleMode: SaleMode.EXCHANGE, unitPriceNio: gas25ExchangePrice })
      .expect(201);
  });

  it('1.3 inlineCustomer con teléfono compartido devuelve sharedPhoneWarning sin bloquear ni fusionar', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `ord-shared-phone-${RUN}`)
      .send({
        inlineCustomer: {
          fullName: `Familiar Teléfono Compartido ${RUN}`,
          phone: SHARED_PHONE,
        },
        locationId: existingLocationId,
        items: [
          {
            productId: gas25ProductId,
            fulfillmentMode: SaleMode.EXCHANGE,
            quantity: 1,
          },
        ],
      })
      .expect(201);

    expect(res.body.data.sharedPhoneWarning).toBe(true);
    expect(res.body.data.sharedPhoneMatches).toHaveLength(1);
    expect(res.body.data.customerId).not.toBe(existingCustomerId);
  });

  it('1.4 inlineLocation duplicada (cardinal abajo<->oeste) retorna 409 POSSIBLE_DUPLICATE sin huérfanos y permite confirmDuplicate=true auditando LOCATION_MATCH_DECISION', async () => {
    const beforeOrders = await prisma.order.count({
      where: { establishmentId: sutiabaId },
    });
    const beforeCustomers = await prisma.customer.count({
      where: { establishmentId: sutiabaId },
    });

    const dupRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `ord-dup-reject-${RUN}`)
      .send({
        inlineCustomer: { fullName: `Cliente Rollback Dup ${RUN}` },
        inlineLocation: {
          neighborhoodId: sutiabaNeighborhoodId,
          primaryAddress: `De la Iglesia Sutiaba ${RUN} 2 cdra abajo`,
          additionalReferences: 'Portón negro contiguo',
        },
        items: [
          {
            productId: gas25ProductId,
            fulfillmentMode: SaleMode.EXCHANGE,
            quantity: 1,
          },
        ],
      })
      .expect(409);

    expect(dupRes.body.errorCode).toBe('POSSIBLE_DUPLICATE');
    expect(dupRes.body.details[0].candidates.length).toBeGreaterThanOrEqual(1);

    // Rollback total: ni cliente ni pedido se crearon
    expect(
      await prisma.order.count({ where: { establishmentId: sutiabaId } }),
    ).toBe(beforeOrders);
    expect(
      await prisma.customer.count({ where: { establishmentId: sutiabaId } }),
    ).toBe(beforeCustomers);

    // Con confirmDuplicate=true se crea todo atómicamente y audita LOCATION_MATCH_DECISION
    const confirmedRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `ord-dup-confirm-${RUN}`)
      .send({
        inlineCustomer: { fullName: `Cliente Confirmado Dup ${RUN}` },
        inlineLocation: {
          neighborhoodId: sutiabaNeighborhoodId,
          primaryAddress: `De la Iglesia Sutiaba ${RUN} 2 cdra abajo`,
          additionalReferences: 'Portón negro contiguo',
          confirmDuplicate: true,
        },
        items: [
          {
            productId: gas25ProductId,
            fulfillmentMode: SaleMode.EXCHANGE,
            quantity: 1,
          },
        ],
      })
      .expect(201);

    const decisionAudit = await prisma.auditLog.findFirst({
      where: {
        establishmentId: sutiabaId,
        entityType: 'location',
        entityId: confirmedRes.body.data.locationId as string,
        action: 'LOCATION_MATCH_DECISION',
      },
    });
    expect(decisionAudit).not.toBeNull();
  });

  it('1.5 rechaza 400 EXCHANGE_REQUIRES_EMPTY_RETURN en producto sin tracksEmptyReturn', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `ord-bad-exchange-${RUN}`)
      .send({
        customerId: existingCustomerId,
        locationId: existingLocationId,
        items: [
          {
            productId: accessoryProductId,
            fulfillmentMode: SaleMode.EXCHANGE,
            quantity: 1,
          },
        ],
      })
      .expect(400);

    expect(res.body.errorCode).toBe('EXCHANGE_REQUIRES_EMPTY_RETURN');
  });

  it('1.6 POST /orders con assignDriverIds crea pedido y entrega en 1 transacción, y revierte todo si excede capacidad de moto', async () => {
    const beforeOrders = await prisma.order.count({
      where: { establishmentId: sutiabaId },
    });

    // MOT-001 tiene capacidad 2; pedir 3 cilindros con 1 motorizado debe abortar TODA la transacción
    const capFail = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `ord-cap-fail-${RUN}`)
      .send({
        inlineCustomer: { fullName: `Rollback Capacidad ${RUN}` },
        locationId: existingLocationId,
        items: [
          {
            productId: gas25ProductId,
            fulfillmentMode: SaleMode.EXCHANGE,
            quantity: 3,
          },
        ],
        assignDriverIds: [driver1Id],
      })
      .expect(409);

    expect(capFail.body.errorCode).toBe('DRIVER_CAPACITY_EXCEEDED');
    expect(
      await prisma.order.count({ where: { establishmentId: sutiabaId } }),
    ).toBe(beforeOrders);

    // Con 2 cilindros cabe exacto en MOT-001 -> pedido + entrega creados atómicamente en estado ASSIGNED
    const assignedRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `ord-immediate-assign-${RUN}`)
      .send({
        customerId: existingCustomerId,
        locationId: existingLocationId,
        items: [
          {
            productId: gas25ProductId,
            fulfillmentMode: SaleMode.EXCHANGE,
            quantity: 2,
          },
        ],
        assignDriverIds: [driver1Id],
      })
      .expect(201);

    expect(assignedRes.body.data.status).toBe(OrderStatus.ASSIGNED);
    expect(assignedRes.body.data.activeDelivery).not.toBeNull();
    expect(assignedRes.body.data.activeDelivery.status).toBe(DeliveryStatus.ASSIGNED);
    expect(assignedRes.body.data.activeDelivery.participants).toHaveLength(1);
    expect(assignedRes.body.data.activeDelivery.participants[0].driverId).toBe(
      driver1Id,
    );

    // GET /drivers refleja carga viva: MOT-001 = 2/2 (AT_CAPACITY)
    const driversRes = await request(app.getHttpServer())
      .get('/api/v1/drivers?isActive=true')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);

    const d1 = (driversRes.body.data as Array<{
      id: string;
      activeCylinderLoad: number;
      availableCapacity: number;
      availabilityStatus: string;
    }>).find((d) => d.id === driver1Id);
    expect(d1?.activeCylinderLoad).toBe(2);
    expect(d1?.availableCapacity).toBe(0);
    expect(d1?.availabilityStatus).toBe('AT_CAPACITY');

    // Cancelar este pedido para liberar carga de MOT-001 y probar liberación + motivo obligatorio
    await request(app.getHttpServer())
      .post(`/api/v1/orders/${assignedRes.body.data.id}/cancel`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({ reason: 'ok' })
      .expect(400);

    const cancelRes = await request(app.getHttpServer())
      .post(`/api/v1/orders/${assignedRes.body.data.id}/cancel`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `ord-cancel-${RUN}`)
      .send({ reason: 'Cliente canceló por cambio de horario' })
      .expect(200);

    expect(cancelRes.body.data.status).toBe(OrderStatus.CANCELLED);
    expect(cancelRes.body.data.activeDelivery).toBeNull();
  });

  // =========================================================================
  // 2. DESPACHO (1–2 MOTORIZADOS), REASIGNACIÓN Y CONCURRENCIA
  // =========================================================================

  it('2.1 soporta asignación de 2 motorizados (capacidad combinada 2+2 >= 3), reasignación sin borrado físico y control de capacidad', async () => {
    const orderRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `ord-two-drivers-${RUN}`)
      .send({
        customerId: existingCustomerId,
        locationId: existingLocationId,
        autoApprove: true,
        items: [
          {
            productId: gas25ProductId,
            fulfillmentMode: SaleMode.EXCHANGE,
            quantity: 3,
          },
        ],
      })
      .expect(201);

    const orderId = orderRes.body.data.id as string;
    expect(orderRes.body.data.status).toBe(OrderStatus.APPROVED);

    // 1 motorizado con capacidad 2 falla con 409 DRIVER_CAPACITY_EXCEEDED
    await request(app.getHttpServer())
      .post('/api/v1/deliveries')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `del-1drv-fail-${RUN}`)
      .send({
        orderId,
        driverIds: [driver1Id],
      })
      .expect(409);

    // 2 motorizados (capacidad 2 + 2 = 4 >= 3) con reparto 50/50 por defecto -> 201 Created
    const delRes = await request(app.getHttpServer())
      .post('/api/v1/deliveries')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `del-2drv-ok-${RUN}`)
      .send({
        orderId,
        participants: [
          { driverId: driver1Id, participantRole: ParticipantRole.PRINCIPAL },
          { driverId: driver2Id, participantRole: ParticipantRole.SUPPORT },
        ],
      })
      .expect(201);

    const deliveryId = delRes.body.data.id as string;
    expect(delRes.body.data.participants).toHaveLength(2);
    expect(delRes.body.data.participants[0].weight).toBe('0.5000');
    expect(delRes.body.data.participants[1].weight).toBe('0.5000');

    // Reasignación cambiando pesos (60/40) sobre los mismos participantes
    const reassignRes = await request(app.getHttpServer())
      .patch(`/api/v1/deliveries/${deliveryId}/reassign`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `del-reassign-${RUN}`)
      .send({
        participants: [
          {
            driverId: driver1Id,
            participantRole: ParticipantRole.PRINCIPAL,
            weight: '0.6000',
          },
          {
            driverId: driver2Id,
            participantRole: ParticipantRole.SUPPORT,
            weight: '0.4000',
          },
        ],
        reason: 'Ajuste operativo de apoyo',
      })
      .expect(200);

    expect(reassignRes.body.data.participants[0].weight).toBe('0.6000');
    expect(reassignRes.body.data.participants[1].weight).toBe('0.4000');

    // Liberar cancelando el pedido
    await request(app.getHttpServer())
      .post(`/api/v1/orders/${orderId}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({ reason: 'Cierre de escenario de prueba 2 motorizados' })
      .expect(200);
  });

  it('2.2 concurrencia real: 5 POST /orders generan códigos únicos y 2 POST /deliveries simultáneos solo permiten 1 asignación', async () => {
    // 5 altas concurrentes de pedido
    const concurrentOrders = await Promise.all(
      Array.from({ length: 5 }, (_, idx) =>
        request(app.getHttpServer())
          .post('/api/v1/orders')
          .set('Authorization', `Bearer ${accountingToken}`)
          .set('X-Establishment-Id', sutiabaId)
          .set('Idempotency-Key', `ord-conc-${RUN}-${idx}`)
          .send({
            customerId: existingCustomerId,
            locationId: existingLocationId,
            autoApprove: true,
            items: [
              {
                productId: gas25ProductId,
                fulfillmentMode: SaleMode.EXCHANGE,
                quantity: 1,
              },
            ],
          }),
      ),
    );

    const statuses = concurrentOrders.map((r) => r.status);
    expect(statuses).toEqual([201, 201, 201, 201, 201]);

    const orderNumbers = new Set(
      concurrentOrders.map((r) => r.body.data.orderNumber as string),
    );
    expect(orderNumbers.size).toBe(5);

    // 2 asignaciones simultáneas sobre el mismo pedido aprobado
    const raceOrderId = concurrentOrders[0].body.data.id as string;
    const [a, b] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/deliveries')
        .set('Authorization', `Bearer ${accountingToken}`)
        .set('X-Establishment-Id', sutiabaId)
        .set('Idempotency-Key', `del-race-a-${RUN}`)
        .send({ orderId: raceOrderId, driverIds: [driver1Id] }),
      request(app.getHttpServer())
        .post('/api/v1/deliveries')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Establishment-Id', sutiabaId)
        .set('Idempotency-Key', `del-race-b-${RUN}`)
        .send({ orderId: raceOrderId, driverIds: [driver2Id] }),
    ]);

    const raceStatuses = [a.status, b.status].sort();
    expect(raceStatuses[0]).toBe(201);
    expect([409, 422]).toContain(raceStatuses[1]);

    const activeDeliveries = await prisma.delivery.count({
      where: {
        establishmentId: sutiabaId,
        orderId: raceOrderId,
        status: { in: [DeliveryStatus.ASSIGNED, DeliveryStatus.IN_TRANSIT] },
      },
    });
    expect(activeDeliveries).toBe(1);

    // Liberar pedido de carrera
    await request(app.getHttpServer())
      .post(`/api/v1/orders/${raceOrderId}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({ reason: 'Limpieza tras prueba de concurrencia' })
      .expect(200);
  });

  // =========================================================================
  // 3. FLUJO MÓVIL DEL MOTORIZADO, DURACIÓN DUAL, RBAC, AISLAMIENTO E IDEMPOTENCIA
  // =========================================================================

  it('3.1 flujo móvil DRIVER (ASSIGNED -> IN_TRANSIT -> DELIVERED), duración dual, liquidación de custodia (Ola 3A), bloqueo 403 a DRIVER ajeno y frontera cero-Ola-3B', async () => {
    // Fixture temporal de Ola 3A en cge_sutiaba_test: ingresar 1 cilindro FULL en almacén y cargarlo a custodia del motorizado
    await request(app.getHttpServer())
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `ord-mobile-stock-${RUN}`)
      .send({
        productId: gas25ProductId,
        stockCondition: 'FULL',
        quantityDelta: 1,
        reason: 'Carga de fixture para prueba de entrega móvil Ola 2B/3A',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/inventory/driver-custody/load')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `ord-mobile-load-${RUN}`)
      .send({
        driverId: driver1Id,
        items: [{ productId: gas25ProductId, quantity: 1 }],
        confirmCapacityOverride: true,
      })
      .expect(201);

    const orderRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `ord-mobile-flow-${RUN}`)
      .send({
        customerId: existingCustomerId,
        locationId: existingLocationId,
        items: [
          {
            productId: gas25ProductId,
            fulfillmentMode: SaleMode.EXCHANGE,
            quantity: 1,
          },
        ],
        assignDriverIds: [driver1Id],
      })
      .expect(201);

    const orderId = orderRes.body.data.id as string;
    const deliveryId = orderRes.body.data.activeDelivery.id as string;

    // DRIVER 1 ve su entrega en /deliveries/my?scope=active con dirección principal y referencias separadas
    const myActive = await request(app.getHttpServer())
      .get('/api/v1/deliveries/my?scope=active')
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);

    const mine = (myActive.body.data as Array<{ id: string; location: { primaryAddress: string; additionalReferences: string | null } }>).find(
      (d) => d.id === deliveryId,
    );
    expect(mine).toBeDefined();
    expect(mine?.location.primaryAddress).toContain(`De la Iglesia Sutiaba ${RUN}`);
    expect(mine?.location.additionalReferences).toBe(
      'Casa celeste con portón de hierro',
    );

    // DRIVER 2 (ajeno) NO puede leer ni mutar la entrega ni el pedido -> 403 Forbidden
    await request(app.getHttpServer())
      .get(`/api/v1/deliveries/${deliveryId}`)
      .set('Authorization', `Bearer ${driver2Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/orders/${orderId}`)
      .set('Authorization', `Bearer ${driver2Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId}/transition`)
      .set('Authorization', `Bearer ${driver2Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `tr-unauth-${RUN}`)
      .send({ toStatus: DeliveryStatus.IN_TRANSIT })
      .expect(403);

    // Salto inválido ASSIGNED -> DELIVERED bloqueado con 409
    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId}/transition`)
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `tr-skip-${RUN}`)
      .send({ toStatus: DeliveryStatus.DELIVERED })
      .expect(409);

    // Paso 1: ASSIGNED -> IN_TRANSIT
    const inTransitRes = await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId}/transition`)
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `tr-transit-${RUN}`)
      .send({ toStatus: DeliveryStatus.IN_TRANSIT })
      .expect(200);

    expect(inTransitRes.body.data.status).toBe(DeliveryStatus.IN_TRANSIT);
    expect(inTransitRes.body.data.inTransitAt).toBeTruthy();

    // Paso 2: IN_TRANSIT -> DELIVERED (con replay idempotente DEC-013)
    const deliveredKey = `tr-delivered-${RUN}`;
    const deliveredRes = await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId}/transition`)
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', deliveredKey)
      .send({ toStatus: DeliveryStatus.DELIVERED })
      .expect(200);

    expect(deliveredRes.body.data.status).toBe(DeliveryStatus.DELIVERED);
    expect(deliveredRes.body.data.orderStatus).toBe(OrderStatus.DELIVERED);
    expect(typeof deliveredRes.body.data.totalDurationSeconds).toBe('number');
    expect(typeof deliveredRes.body.data.transitDurationSeconds).toBe('number');
    expect(deliveredRes.body.data.assignedToDeliveredSeconds).toBe(
      deliveredRes.body.data.totalDurationSeconds,
    );
    expect(deliveredRes.body.data.inTransitToDeliveredSeconds).toBe(
      deliveredRes.body.data.transitDurationSeconds,
    );

    const auditCountBeforeReplay = await prisma.auditLog.count({
      where: {
        establishmentId: sutiabaId,
        entityType: 'delivery',
        entityId: deliveryId,
        action: 'DELIVERY_TRANSITIONED',
      },
    });

    // Replay idempotente con misma clave y payload -> Idempotency-Replayed: true sin duplicar auditoría
    const replayRes = await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId}/transition`)
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', deliveredKey)
      .send({ toStatus: DeliveryStatus.DELIVERED })
      .expect(200);

    expect(replayRes.headers['idempotency-replayed']).toBe('true');
    expect(replayRes.body.data.deliveredAt).toBe(deliveredRes.body.data.deliveredAt);
    expect(
      await prisma.auditLog.count({
        where: {
          establishmentId: sutiabaId,
          entityType: 'delivery',
          entityId: deliveryId,
          action: 'DELIVERY_TRANSITIONED',
        },
      }),
    ).toBe(auditCountBeforeReplay);

    // No se puede cancelar un pedido ya DELIVERED -> 422
    await request(app.getHttpServer())
      .post(`/api/v1/orders/${orderId}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({ reason: 'Intento cancelar entregado' })
      .expect(422);

    // Historial del motorizado (SCR-20): contabiliza entrega, cilindros y duraciones
    const historyRes = await request(app.getHttpServer())
      .get('/api/v1/deliveries/my?scope=completed')
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);

    expect(historyRes.body.summary.completedDeliveriesCount).toBeGreaterThanOrEqual(1);
    expect(historyRes.body.summary.deliveredCylindersCount).toBeGreaterThanOrEqual(1);
    expect(typeof historyRes.body.summary.avgTotalDurationSeconds).toBe('number');
    expect(typeof historyRes.body.summary.avgTransitDurationSeconds).toBe('number');

    // Custodia liquidada en Ola 3A (DELIVERED_TO_CUSTOMER + EMPTY_COLLECTED) y comisión devengada en Ola 3B (10 % estándar; 0 pagos hasta Caja)
    expect(
      await prisma.driverCustodyMovement.count({
        where: { establishmentId: sutiabaId, deliveryId },
      }),
    ).toBe(2);
    const accruedEntries = await prisma.commissionEntry.findMany({
      where: { establishmentId: sutiabaId, deliveryId },
      select: { amountNio: true, status: true },
    });
    expect(accruedEntries).toHaveLength(1);
    expect(accruedEntries[0].status).toBe('ACCRUED');
    expect(Number(accruedEntries[0].amountNio.toFixed(2))).toBeGreaterThan(0);
    expect(
      await prisma.payment.count({ where: { establishmentId: sutiabaId, orderId } }),
    ).toBe(0);
  });

  it('3.2 flujo FAILED exige motivo obligatorio y permite re-despacho posterior', async () => {
    const orderRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `ord-fail-flow-${RUN}`)
      .send({
        customerId: existingCustomerId,
        locationId: existingLocationId,
        items: [
          {
            productId: gas25ProductId,
            fulfillmentMode: SaleMode.EXCHANGE,
            quantity: 1,
          },
        ],
        assignDriverIds: [driver1Id],
      })
      .expect(201);

    const orderId = orderRes.body.data.id as string;
    const deliveryId = orderRes.body.data.activeDelivery.id as string;

    // Sin motivo -> 400 FAILURE_REASON_REQUIRED
    const missingReason = await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId}/transition`)
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({ toStatus: DeliveryStatus.FAILED })
      .expect(400);
    expect(missingReason.body.errorCode).toBe('FAILURE_REASON_REQUIRED');

    // Con motivo válido -> FAILED
    const failedRes = await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId}/transition`)
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `tr-failed-${RUN}`)
      .send({
        toStatus: DeliveryStatus.FAILED,
        failureReason: 'Casa cerrada, nadie respondió en domicilio',
      })
      .expect(200);

    expect(failedRes.body.data.status).toBe(DeliveryStatus.FAILED);
    expect(failedRes.body.data.orderStatus).toBe(OrderStatus.FAILED);

    // Re-despacho posterior permitido sobre pedido FAILED
    const redispatch = await request(app.getHttpServer())
      .post('/api/v1/deliveries')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `del-redispatch-${RUN}`)
      .send({ orderId, driverIds: [driver2Id] })
      .expect(201);

    expect(redispatch.body.data.status).toBe(DeliveryStatus.ASSIGNED);

    // Limpiar cancelando
    await request(app.getHttpServer())
      .post(`/api/v1/orders/${orderId}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({ reason: 'Cierre de prueba FAILED y re-despacho' })
      .expect(200);
  });

  it('3.3 RBAC estricto, bloqueo DAMAGED_REPLACEMENT (Ola 3), aislamiento multi-sede e idempotencia POST /orders y POST /deliveries', async () => {
    // DRIVER bloqueado en creación, asignación y administración de motorizados
    await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({
        customerId: existingCustomerId,
        locationId: existingLocationId,
        items: [
          {
            productId: gas25ProductId,
            fulfillmentMode: SaleMode.EXCHANGE,
            quantity: 1,
          },
        ],
      })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/deliveries')
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({
        orderId: randomUUID(),
        driverIds: [driver1Id],
      })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/drivers/${driver1Id}`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({ motoCylinderCapacity: 4 })
      .expect(403);

    // Aislamiento multi-establecimiento: header ajeno -> 403 ESTABLISHMENT_ACCESS_DENIED
    await request(app.getHttpServer())
      .get('/api/v1/orders')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', foreignEstId)
      .expect(403);

    // Replay idempotente en POST /orders y conflicto 409 por payload distinto
    const idemKey = `ord-idem-replay-${RUN}`;
    const payload = {
      customerId: existingCustomerId,
      locationId: existingLocationId,
      autoApprove: true,
      items: [
        {
          productId: gas25ProductId,
          fulfillmentMode: SaleMode.EXCHANGE,
          quantity: 1,
        },
      ],
    };

    const first = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', idemKey)
      .send(payload)
      .expect(201);

    const replay = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', idemKey)
      .send(payload)
      .expect(200);

    expect(replay.headers['idempotency-replayed']).toBe('true');
    expect(replay.body.data.id).toBe(first.body.data.id);

    const conflict = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', idemKey)
      .send({
        ...payload,
        items: [
          {
            productId: gas25ProductId,
            fulfillmentMode: SaleMode.EXCHANGE,
            quantity: 2,
          },
        ],
      })
      .expect(409);
    expect(conflict.body.errorCode).toBe(
      'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD',
    );

    // Motorizado de otra sede no puede asignarse a pedido de Sutiaba -> 400 DRIVER_NOT_FOUND
    const orderId = first.body.data.id as string;
    const foreignAssign = await request(app.getHttpServer())
      .post('/api/v1/deliveries')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({ orderId, driverIds: [foreignDriverId] })
      .expect(400);
    expect(foreignAssign.body.errorCode).toBe('DRIVER_NOT_FOUND');

    // DAMAGED_REPLACEMENT (Ola 3A) sobre pedido APPROVED (no entregado) -> 422 DAMAGED_REPLACEMENT_REQUIRES_DELIVERED_ORDER
    const dmgRes = await request(app.getHttpServer())
      .post('/api/v1/deliveries')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({
        orderId,
        deliveryType: DeliveryType.DAMAGED_REPLACEMENT,
        driverIds: [driver1Id],
        reason: 'Intento reposición sobre pedido no entregado',
      })
      .expect(422);
    expect(dmgRes.body.errorCode).toBe(
      'DAMAGED_REPLACEMENT_REQUIRES_DELIVERED_ORDER',
    );

    // Replay idempotente en POST /deliveries
    const delKey = `del-idem-replay-${RUN}`;
    const delFirst = await request(app.getHttpServer())
      .post('/api/v1/deliveries')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', delKey)
      .send({ orderId, driverIds: [driver1Id] })
      .expect(201);

    const delReplay = await request(app.getHttpServer())
      .post('/api/v1/deliveries')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', delKey)
      .send({ orderId, driverIds: [driver1Id] })
      .expect(200);

    expect(delReplay.headers['idempotency-replayed']).toBe('true');
    expect(delReplay.body.data.id).toBe(delFirst.body.data.id);
  });

  // =========================================================================
  // 4. DEC-014 — PAGO PREVISTO Y CÁLCULO DE CAMBIO PARA DESPACHO DE MOTORIZADOS
  // =========================================================================

  it('4.1 DEC-014: CASH_NIO, CASH_USD (con snapshot TC y cambio en C$), DEBIT_POS_NIO, validaciones 400, PATCH borrador, visibilidad DRIVER, idempotencia y cero escrituras en Caja', async () => {
    const tropigas25 = await prisma.product.findFirstOrThrow({
      where: { establishmentId: sutiabaId, sku: 'GAS-TG-25', isActive: true },
      select: { id: true },
    });
    const gasTg25Id = tropigas25.id;

    const paymentsBefore = await prisma.payment.count();
    const cashSessionsBefore = await prisma.cashSession.count();
    const cashMovementsBefore = await prisma.cashMovement.count();

    // 1) Pedido sin pago previsto (retrocompatibilidad -> 4 campos en null)
    const noPayRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `dec014-none-${RUN}`)
      .send({
        customerId: existingCustomerId,
        locationId: existingLocationId,
        items: [
          {
            productId: gasTg25Id,
            fulfillmentMode: SaleMode.EXCHANGE,
            quantity: 1,
          },
        ],
      })
      .expect(201);

    expect(noPayRes.body.data.expectedPaymentMethod).toBeNull();
    expect(noPayRes.body.data.expectedTenderAmount).toBeNull();
    expect(noPayRes.body.data.expectedExchangeRateSnapshot).toBeNull();
    expect(noPayRes.body.data.expectedChangeNio).toBeNull();

    // 2) PATCH borrador PENDING_APPROVAL permite agregar y limpiar pago previsto recalculando contra totalNio (C$ 500.00)
    const patchDraft = await request(app.getHttpServer())
      .patch(`/api/v1/orders/${noPayRes.body.data.id as string}`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({
        expectedPaymentMethod: PaymentMethod.CASH_NIO,
        expectedTenderAmount: '1000.00',
      })
      .expect(200);

    expect(patchDraft.body.data.expectedPaymentMethod).toBe(PaymentMethod.CASH_NIO);
    expect(patchDraft.body.data.expectedTenderAmount).toBe('1000.00');
    expect(patchDraft.body.data.expectedChangeNio).toBe('500.00');

    const patchClear = await request(app.getHttpServer())
      .patch(`/api/v1/orders/${noPayRes.body.data.id as string}`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({
        expectedPaymentMethod: null,
      })
      .expect(200);

    expect(patchClear.body.data.expectedPaymentMethod).toBeNull();
    expect(patchClear.body.data.expectedTenderAmount).toBeNull();
    expect(patchClear.body.data.expectedChangeNio).toBeNull();

    // 3) Validaciones 400 (monto insuficiente, POS con monto, monto sin método)
    const insufficientRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({
        customerId: existingCustomerId,
        locationId: existingLocationId,
        items: [
          {
            productId: gasTg25Id,
            fulfillmentMode: SaleMode.EXCHANGE,
            quantity: 1,
          },
        ],
        expectedPaymentMethod: PaymentMethod.CASH_NIO,
        expectedTenderAmount: '400.00',
      })
      .expect(400);
    expect(insufficientRes.body.errorCode).toBe('EXPECTED_TENDER_INSUFFICIENT');

    const posTenderRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({
        customerId: existingCustomerId,
        locationId: existingLocationId,
        items: [
          {
            productId: gasTg25Id,
            fulfillmentMode: SaleMode.EXCHANGE,
            quantity: 1,
          },
        ],
        expectedPaymentMethod: PaymentMethod.DEBIT_POS_NIO,
        expectedTenderAmount: '500.00',
      })
      .expect(400);
    expect(posTenderRes.body.errorCode).toBe('TENDER_AMOUNT_NOT_APPLICABLE_FOR_POS');

    const noMethodTenderRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({
        customerId: existingCustomerId,
        locationId: existingLocationId,
        items: [
          {
            productId: gasTg25Id,
            fulfillmentMode: SaleMode.EXCHANGE,
            quantity: 1,
          },
        ],
        expectedTenderAmount: '1000.00',
      })
      .expect(400);
    expect(noMethodTenderRes.body.errorCode).toBe('EXPECTED_PAYMENT_METHOD_REQUIRED');

    // 4) Pedido con CASH_NIO (C$ 500.00 con C$ 1,000.00 -> cambio C$ 500.00) + asignación + idempotencia DEC-013
    const cashNioKey = `dec014-cash-nio-${RUN}`;
    const cashNioPayload = {
      customerId: existingCustomerId,
      locationId: existingLocationId,
      items: [
        {
          productId: gasTg25Id,
          fulfillmentMode: SaleMode.EXCHANGE,
          quantity: 1,
        },
      ],
      expectedPaymentMethod: PaymentMethod.CASH_NIO,
      expectedTenderAmount: '1000.00',
      assignDriverIds: [driver1Id],
      confirmCapacityOverride: true,
    };

    const cashNioRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', cashNioKey)
      .send(cashNioPayload)
      .expect(201);

    expect(cashNioRes.body.data.totalNio).toBe('500.00');
    expect(cashNioRes.body.data.expectedPaymentMethod).toBe(PaymentMethod.CASH_NIO);
    expect(cashNioRes.body.data.expectedTenderAmount).toBe('1000.00');
    expect(cashNioRes.body.data.expectedExchangeRateSnapshot).toBeNull();
    expect(cashNioRes.body.data.expectedChangeNio).toBe('500.00');

    // Replay idempotente con misma clave y mismo payload -> 200
    const cashNioReplay = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', cashNioKey)
      .send(cashNioPayload)
      .expect(200);
    expect(cashNioReplay.headers['idempotency-replayed']).toBe('true');
    expect(cashNioReplay.body.data.id).toBe(cashNioRes.body.data.id);

    // Misma Idempotency-Key cambiando expectedTenderAmount -> 409
    const cashNioMismatch = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', cashNioKey)
      .send({ ...cashNioPayload, expectedTenderAmount: '600.00' })
      .expect(409);
    expect(cashNioMismatch.body.errorCode).toBe(
      'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD',
    );

    const cashNioOrderId = cashNioRes.body.data.id as string;
    const cashNioDeliveryId = cashNioRes.body.data.activeDelivery.id as string;

    // 5) Pedido con CASH_USD ($20.00 a TC vigente 36.6200 = C$ 732.40 para total C$ 500.00 -> cambio C$ 232.40)
    const cashUsdRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `dec014-cash-usd-${RUN}`)
      .send({
        customerId: existingCustomerId,
        locationId: existingLocationId,
        items: [
          {
            productId: gasTg25Id,
            fulfillmentMode: SaleMode.EXCHANGE,
            quantity: 1,
          },
        ],
        expectedPaymentMethod: PaymentMethod.CASH_USD,
        expectedTenderAmount: '20.00',
      })
      .expect(201);

    expect(cashUsdRes.body.data.expectedPaymentMethod).toBe(PaymentMethod.CASH_USD);
    expect(cashUsdRes.body.data.expectedTenderAmount).toBe('20.00');
    expect(cashUsdRes.body.data.expectedExchangeRateSnapshot).toBe('36.6200');
    expect(cashUsdRes.body.data.expectedChangeNio).toBe('232.40');

    // 6) Pedido con DEBIT_POS_NIO (sin tender ni cambio)
    const posRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `dec014-pos-nio-${RUN}`)
      .send({
        customerId: existingCustomerId,
        locationId: existingLocationId,
        items: [
          {
            productId: gasTg25Id,
            fulfillmentMode: SaleMode.EXCHANGE,
            quantity: 1,
          },
        ],
        expectedPaymentMethod: PaymentMethod.DEBIT_POS_NIO,
      })
      .expect(201);

    expect(posRes.body.data.expectedPaymentMethod).toBe(PaymentMethod.DEBIT_POS_NIO);
    expect(posRes.body.data.expectedTenderAmount).toBeNull();
    expect(posRes.body.data.expectedExchangeRateSnapshot).toBeNull();
    expect(posRes.body.data.expectedChangeNio).toBeNull();

    // 7) Visibilidad en GET /orders, GET /orders/:id, GET /deliveries/my y GET /deliveries/:id
    const listOrdersRes = await request(app.getHttpServer())
      .get('/api/v1/orders?limit=50')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);
    const listedCashOrder = (
      listOrdersRes.body.data as Array<{
        id: string;
        expectedPaymentMethod: string | null;
        expectedChangeNio: string | null;
      }>
    ).find((o) => o.id === cashNioOrderId);
    expect(listedCashOrder?.expectedPaymentMethod).toBe(PaymentMethod.CASH_NIO);
    expect(listedCashOrder?.expectedChangeNio).toBe('500.00');

    const detailOrderRes = await request(app.getHttpServer())
      .get(`/api/v1/orders/${cashUsdRes.body.data.id as string}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);
    expect(detailOrderRes.body.data.expectedExchangeRateSnapshot).toBe('36.6200');
    expect(detailOrderRes.body.data.expectedChangeNio).toBe('232.40');

    // DRIVER asignado ve pago previsto/cambio en /deliveries/my y /deliveries/:id
    const myDelivRes = await request(app.getHttpServer())
      .get('/api/v1/deliveries/my?scope=active')
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);
    const myCashDeliv = (
      myDelivRes.body.data as Array<{
        id: string;
        expectedPaymentMethod: string | null;
        expectedTenderAmount: string | null;
        expectedChangeNio: string | null;
      }>
    ).find((d) => d.id === cashNioDeliveryId);
    expect(myCashDeliv?.expectedPaymentMethod).toBe(PaymentMethod.CASH_NIO);
    expect(myCashDeliv?.expectedTenderAmount).toBe('1000.00');
    expect(myCashDeliv?.expectedChangeNio).toBe('500.00');

    const delivDetailRes = await request(app.getHttpServer())
      .get(`/api/v1/deliveries/${cashNioDeliveryId}`)
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);
    expect(delivDetailRes.body.data.expectedPaymentMethod).toBe(
      PaymentMethod.CASH_NIO,
    );
    expect(delivDetailRes.body.data.expectedTenderAmount).toBe('1000.00');
    expect(delivDetailRes.body.data.expectedChangeNio).toBe('500.00');

    // DRIVER ajeno sigue bloqueado 403
    await request(app.getHttpServer())
      .get(`/api/v1/deliveries/${cashNioDeliveryId}`)
      .set('Authorization', `Bearer ${driver2Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(403);

    // 8) Frontera estricta Ola 3B: 0 escrituras en payments, cash_sessions ni cash_movements
    expect(await prisma.payment.count()).toBe(paymentsBefore);
    expect(await prisma.cashSession.count()).toBe(cashSessionsBefore);
    expect(await prisma.cashMovement.count()).toBe(cashMovementsBefore);
  });
});
