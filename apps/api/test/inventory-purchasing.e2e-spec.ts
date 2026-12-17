import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  DeliveryStatus,
  DeliveryType,
  DriverCustodyMovementType,
  InventoryMovementType,
  OrderStatus,
  PurchaseStatus,
  SaleMode,
  StockCondition,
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
    `inventory-purchasing.e2e-spec requiere una base aislada (_test|_e2e); DATABASE_URL apunta a '${TEST_DB || 'desconocida'}'.`,
  );
}

describe('Ola 3A.1 — Inventario/Kardex Dual, Custodia, Compras y DAMAGED_REPLACEMENT (PostgreSQL real)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let organizationId = '';
  let sutiabaId = '';
  let foreignEstId = '';

  let adminToken = '';
  let accountingToken = '';
  let driver1Token = '';

  let driver1Id = '';
  let driver2Id = '';

  let gasTg25Id = '';
  let gasGz25Id = '';
  let gasPg25Id = '';
  let water20LId = '';
  let tropigasBrandId = '';
  let sutiabaNeighborhoodId = '';
  let baseCustomerId = '';
  let baseLocationId = '';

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

    const products = await prisma.product.findMany({
      where: {
        establishmentId: sutiabaId,
        sku: { in: ['GAS-TG-25', 'GAS-GZ-25', 'GAS-PG-25', 'AGUA-GEN-20L'] },
      },
      select: { id: true, sku: true, brandId: true },
    });
    const bySku = new Map(products.map((p) => [p.sku, p]));
    gasTg25Id = bySku.get('GAS-TG-25')!.id;
    tropigasBrandId = bySku.get('GAS-TG-25')!.brandId!;
    gasGz25Id = bySku.get('GAS-GZ-25')!.id;
    gasPg25Id = bySku.get('GAS-PG-25')!.id;
    water20LId = bySku.get('AGUA-GEN-20L')!.id;

    const drv1 = await prisma.driver.findFirstOrThrow({
      where: { establishmentId: sutiabaId, driverCode: 'MOT-001' },
      select: { id: true },
    });
    driver1Id = drv1.id;

    adminToken = await loginForToken('admin.sutiaba', 'CgeAdmin2026!');
    accountingToken = await loginForToken(
      'contabilidad.sutiaba',
      'CgeContab2026!',
    );
    driver1Token = await loginForToken('motorizado.sutiaba', 'CgeMoto2026!');

    // Crear segundo motorizado para pruebas de custodia multi-chofer y aislamiento scope: own
    const createDrv2 = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `inv3a-drv2-${RUN}`)
      .send({
        username: `moto3a.${RUN.toLowerCase()}`,
        fullName: `Motorizado 3A ${RUN}`,
        role: 'DRIVER',
        driverProfile: {
          driverCode: `M3A-${RUN.slice(-4)}`,
          vehiclePlate: 'LE-33101',
          motoCylinderCapacity: 2,
        },
      })
      .expect(201);

    const drv2Row = await prisma.driver.findUniqueOrThrow({
      where: { userId: createDrv2.body.data.user.id as string },
      select: { id: true },
    });
    driver2Id = drv2Row.id;

    // Establecimiento secundario para pruebas de aislamiento multi-sede (DEC-006)
    const foreignEst = await prisma.establishment.create({
      data: {
        organizationId,
        code: `CGE-INV-EXT-${RUN}`,
        name: `Sucursal Externa Inv ${RUN}`,
        slug: `inv-ext-${RUN.toLowerCase()}`,
        isActive: true,
      },
      select: { id: true },
    });
    foreignEstId = foreignEst.id;

    // Cliente y ubicación base para probar ciclo completo con entrega y DAMAGED_REPLACEMENT
    const locRes = await request(app.getHttpServer())
      .post('/api/v1/locations')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `inv3a-loc-${RUN}`)
      .send({
        neighborhoodId: sutiabaNeighborhoodId,
        primaryAddress: `Del Parque Central Sutiaba ${RUN} 1 cuadra al norte`,
        additionalReferences: 'Casa verde esquina opuesta a pulpería',
      })
      .expect(201);
    baseLocationId = locRes.body.data.id as string;

    const custRes = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `inv3a-cust-${RUN}`)
      .send({
        fullName: `Cliente Inventario ${RUN}`,
        locations: [{ locationId: baseLocationId, isPrimary: true }],
      })
      .expect(201);
    baseCustomerId = custRes.body.data.id as string;
  });

  afterAll(async () => {
    process.env.AUTH_LOGIN_THROTTLE_LIMIT = originalThrottleLimit;
    if (app) {
      await app.close();
    }
  });

  // =========================================================================
  // 1. KARDEX DUAL, AJUSTES MANUALES, CONDICIONES Y RBAC (DEC-007)
  // =========================================================================

  it('1.1 ajustes Kardex dual (FULL/EMPTY/DAMAGED_LEAK/STANDARD), rechazo de condiciones incompatibles, no negativos, RBAC e idempotencia DEC-013', async () => {
    // ACCOUNTING y DRIVER bloqueados 403 en POST /inventory/adjustments; DRIVER bloqueado 403 en balances y kardex
    await request(app.getHttpServer())
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({
        productId: gasTg25Id,
        stockCondition: StockCondition.FULL,
        quantityDelta: 5,
        reason: 'Contabilidad no debe poder ajustar inventario',
      })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({
        productId: gasTg25Id,
        stockCondition: StockCondition.FULL,
        quantityDelta: 1,
        reason: 'Motorizado no debe poder ajustar inventario',
      })
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/inventory/balances')
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/inventory/kardex')
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(403);

    // Condiciones incompatibles rechazadas con 400 INVALID_STOCK_CONDITION_FOR_PRODUCT
    const badCylinderCond = await request(app.getHttpServer())
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({
        productId: gasTg25Id,
        stockCondition: StockCondition.STANDARD,
        quantityDelta: 2,
        reason: 'Cilindro no puede usar STANDARD',
      })
      .expect(400);
    expect(badCylinderCond.body.errorCode).toBe(
      'INVALID_STOCK_CONDITION_FOR_PRODUCT',
    );

    const badWaterCond = await request(app.getHttpServer())
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({
        productId: water20LId,
        stockCondition: StockCondition.FULL,
        quantityDelta: 2,
        reason: 'Garrafón de agua no puede usar FULL',
      })
      .expect(400);
    expect(badWaterCond.body.errorCode).toBe(
      'INVALID_STOCK_CONDITION_FOR_PRODUCT',
    );

    // Saldo negativo bloqueado 409 INSUFFICIENT_INVENTORY
    const negRes = await request(app.getHttpServer())
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({
        productId: gasPg25Id,
        stockCondition: StockCondition.FULL,
        quantityDelta: -1,
        reason: 'Intento de saldo negativo bloqueado',
      })
      .expect(409);
    expect(negRes.body.errorCode).toBe('INSUFFICIENT_INVENTORY');

    // Alta de inventario inicial en EMPTY (+6) para TropiGas 25 lb con replay idempotente DEC-013
    const adjKey = `adj-empty-init-${RUN}`;
    const adjPayload = {
      productId: gasTg25Id,
      stockCondition: StockCondition.EMPTY,
      quantityDelta: 6,
      reason: 'Conteo físico inicial de envases vacíos TropiGas 25 lb',
    };

    const firstAdj = await request(app.getHttpServer())
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', adjKey)
      .send(adjPayload)
      .expect(201);

    expect(firstAdj.body.data.movementType).toBe(
      InventoryMovementType.AUTHORIZED_ADJUSTMENT,
    );
    expect(firstAdj.body.data.quantityDelta).toBe(6);
    expect(firstAdj.body.data.balanceAfter).toBe(
      (firstAdj.body.data.balanceBefore as number) + 6,
    );

    const replayAdj = await request(app.getHttpServer())
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', adjKey)
      .send(adjPayload)
      .expect(200);

    expect(replayAdj.headers['idempotency-replayed']).toBe('true');
    expect(replayAdj.body.data.id).toBe(firstAdj.body.data.id);

    // Misma clave con distinto payload -> 409
    const mismatchAdj = await request(app.getHttpServer())
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', adjKey)
      .send({ ...adjPayload, quantityDelta: 7 })
      .expect(409);
    expect(mismatchAdj.body.errorCode).toBe(
      'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD',
    );

    // Ajuste válido STANDARD en agua (+4)
    await request(app.getHttpServer())
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `adj-water-init-${RUN}`)
      .send({
        productId: water20LId,
        stockCondition: StockCondition.STANDARD,
        quantityDelta: 4,
        reason: 'Conteo físico inicial de garrafones de agua 20 L',
      })
      .expect(201);

    // ACCOUNTING sí puede leer balances y Kardex
    const balRes = await request(app.getHttpServer())
      .get('/api/v1/inventory/balances?limit=50')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);

    const tgRow = (
      balRes.body.data as Array<{
        productId: string;
        balances: { FULL: number; EMPTY: number; DAMAGED_LEAK: number; STANDARD: number };
      }>
    ).find((r) => r.productId === gasTg25Id);
    expect(tgRow).toBeDefined();
    expect(tgRow!.balances.EMPTY).toBeGreaterThanOrEqual(6);

    const kardexRes = await request(app.getHttpServer())
      .get(`/api/v1/inventory/kardex?productId=${gasTg25Id}&limit=10`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);
    expect(
      (kardexRes.body.data as Array<{ id: string }>).some(
        (m) => m.id === firstAdj.body.data.id,
      ),
    ).toBe(true);
  });

  // =========================================================================
  // 2. CONCURRENCIA REAL (SELECT ... FOR UPDATE Y CERO SALDOS NEGATIVOS)
  // =========================================================================

  it('2.1 concurrencia real: 4 despachos simultáneos a custodia sobre stock FULL = 2 -> exactamente 2 pasan (201), 2 reciben 409, saldo final = 0 y SUM(delta) cuadra 1:1', async () => {
    // Garantizar saldo exacto = 2 en GAS-GZ-25 (FULL)
    const currentBal = await prisma.inventoryBalance.findUnique({
      where: {
        establishmentId_productId_stockCondition: {
          establishmentId: sutiabaId,
          productId: gasGz25Id,
          stockCondition: StockCondition.FULL,
        },
      },
      select: { quantity: true },
    });
    const deltaToTwo = 2 - (currentBal?.quantity ?? 0);
    if (deltaToTwo !== 0) {
      await request(app.getHttpServer())
        .post('/api/v1/inventory/adjustments')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Establishment-Id', sutiabaId)
        .set('Idempotency-Key', `conc-prep-gz-${RUN}`)
        .send({
          productId: gasGz25Id,
          stockCondition: StockCondition.FULL,
          quantityDelta: deltaToTwo,
          reason: 'Preparación de stock exacto = 2 para prueba de concurrencia FOR UPDATE',
        })
        .expect(201);
    }

    // Lanzar 4 cargas simultáneas de 1 cilindro c/u contra stock = 2
    const results = await Promise.all(
      [1, 2, 3, 4].map((idx) =>
        request(app.getHttpServer())
          .post('/api/v1/inventory/driver-custody/load')
          .set('Authorization', `Bearer ${accountingToken}`)
          .set('X-Establishment-Id', sutiabaId)
          .set('Idempotency-Key', `conc-load-gz-${RUN}-${idx}`)
          .send({
            driverId: idx % 2 === 0 ? driver2Id : driver1Id,
            items: [{ productId: gasGz25Id, quantity: 1 }],
            confirmCapacityOverride: true,
            notes: `Carga concurrente #${idx}`,
          }),
      ),
    );

    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 201, 409, 409]);

    for (const r of results.filter((x) => x.status === 409)) {
      expect(r.body.errorCode).toBe('INSUFFICIENT_INVENTORY');
    }

    // Verificar saldo físico exacto = 0 y cuadre 1:1 contra SUM(inventory_movements.quantity_delta)
    const finalBal = await prisma.inventoryBalance.findUniqueOrThrow({
      where: {
        establishmentId_productId_stockCondition: {
          establishmentId: sutiabaId,
          productId: gasGz25Id,
          stockCondition: StockCondition.FULL,
        },
      },
      select: { quantity: true },
    });
    expect(finalBal.quantity).toBe(0);

    const agg = await prisma.inventoryMovement.aggregate({
      where: {
        establishmentId: sutiabaId,
        productId: gasGz25Id,
        stockCondition: StockCondition.FULL,
      },
      _sum: { quantityDelta: true },
    });
    expect(agg._sum.quantityDelta).toBe(finalBal.quantity);
  });

  // =========================================================================
  // 3. PROVEEDORES Y COMPRAS / ABASTECIMIENTO (DEC-012 + DEC-013)
  // =========================================================================

  it('3.1 proveedores (Admin gestiona, Contabilidad lee) y compras (Contabilidad registra y confirma DEC-012) con Kardex atómico, rollback en vacíos insuficientes y replay idempotente', async () => {
    // ACCOUNTING bloqueado 403 en alta de proveedor; DRIVER bloqueado 403 en todo compras
    await request(app.getHttpServer())
      .post('/api/v1/purchasing/suppliers')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({ name: `Proveedor No Autorizado ${RUN}` })
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/purchasing/orders')
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(403);

    // GENERAL_ADMIN crea proveedor TropiGas
    const supRes = await request(app.getHttpServer())
      .post('/api/v1/purchasing/suppliers')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `sup-create-${RUN}`)
      .send({
        name: `Distribuidora TropiGas León ${RUN}`,
        brandId: tropigasBrandId,
        phone: '+505 2311-4400',
        notes: 'Proveedor oficial de cilindros llenos',
      })
      .expect(201);

    const supplierId = supRes.body.data.id as string;

    // Nombre duplicado -> 409 SUPPLIER_ALREADY_EXISTS
    await request(app.getHttpServer())
      .post('/api/v1/purchasing/suppliers')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({ name: `distribuidora tropigas león ${RUN}` })
      .expect(409);

    // Desactivación lógica + reactivación (0 borrado físico)
    const deactSup = await request(app.getHttpServer())
      .patch(`/api/v1/purchasing/suppliers/${supplierId}/deactivate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);
    expect(deactSup.body.data.isActive).toBe(false);

    const reactSup = await request(app.getHttpServer())
      .patch(`/api/v1/purchasing/suppliers/${supplierId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({ isActive: true })
      .expect(200);
    expect(reactSup.body.data.isActive).toBe(true);

    // ACCOUNTING lista proveedores -> 200
    const listSup = await request(app.getHttpServer())
      .get('/api/v1/purchasing/suppliers')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);
    expect(
      (listSup.body.data as Array<{ id: string }>).some(
        (s) => s.id === supplierId,
      ),
    ).toBe(true);

    // Rechazo 400 EMPTIES_RETURN_NOT_APPLICABLE si intenta devolver vacíos en producto sin tracksEmptyReturn
    const badEmpties = await request(app.getHttpServer())
      .post('/api/v1/purchasing/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({
        supplierId,
        purchaseDate: '2026-12-16',
        items: [
          {
            productId: water20LId,
            quantityReceived: 5,
            emptiesReturnedToSupplier: 2,
            unitCostNio: '40.00',
          },
        ],
      })
      .expect(400);
    expect(badEmpties.body.errorCode).toBe('EMPTIES_RETURN_NOT_APPLICABLE');

    // Prueba de rollback atómico: compra que devuelve 999 vacíos debe fallar con 409 sin alterar FULL ni status
    const badPurRes = await request(app.getHttpServer())
      .post('/api/v1/purchasing/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `pur-bad-empties-${RUN}`)
      .send({
        supplierId,
        purchaseDate: '2026-12-16',
        items: [
          {
            productId: gasTg25Id,
            quantityReceived: 10,
            emptiesReturnedToSupplier: 999,
            unitCostNio: '410.00',
          },
        ],
      })
      .expect(201);
    const badPurchaseId = badPurRes.body.data.id as string;

    const fullBeforeBad =
      (
        await prisma.inventoryBalance.findUnique({
          where: {
            establishmentId_productId_stockCondition: {
              establishmentId: sutiabaId,
              productId: gasTg25Id,
              stockCondition: StockCondition.FULL,
            },
          },
          select: { quantity: true },
        })
      )?.quantity ?? 0;

    const failConfirm = await request(app.getHttpServer())
      .post(`/api/v1/purchasing/orders/${badPurchaseId}/confirm`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `pur-bad-confirm-${RUN}`)
      .expect(409);
    expect(failConfirm.body.errorCode).toBe('INSUFFICIENT_INVENTORY');

    const fullAfterBad =
      (
        await prisma.inventoryBalance.findUnique({
          where: {
            establishmentId_productId_stockCondition: {
              establishmentId: sutiabaId,
              productId: gasTg25Id,
              stockCondition: StockCondition.FULL,
            },
          },
          select: { quantity: true },
        })
      )?.quantity ?? 0;
    expect(fullAfterBad).toBe(fullBeforeBad);

    // Cancelar (anular) la compra borrador -> VOIDED; intentar confirmarla -> 422
    const cancelRes = await request(app.getHttpServer())
      .post(`/api/v1/purchasing/orders/${badPurchaseId}/cancel`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `pur-bad-cancel-${RUN}`)
      .send({ reason: 'Cantidad de vacíos capturada incorrectamente' })
      .expect(200);
    expect(cancelRes.body.data.status).toBe(PurchaseStatus.VOIDED);

    await request(app.getHttpServer())
      .post(`/api/v1/purchasing/orders/${badPurchaseId}/confirm`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(422);

    // ACCOUNTING registra y confirma compra real DEC-012 (+10 FULL, -4 EMPTY, costo exacto Decimal)
    const emptyBefore = (
      await prisma.inventoryBalance.findUniqueOrThrow({
        where: {
          establishmentId_productId_stockCondition: {
            establishmentId: sutiabaId,
            productId: gasTg25Id,
            stockCondition: StockCondition.EMPTY,
          },
        },
        select: { quantity: true },
      })
    ).quantity;

    const purRes = await request(app.getHttpServer())
      .post('/api/v1/purchasing/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `pur-valid-${RUN}`)
      .send({
        supplierId,
        purchaseDate: '2026-12-16',
        notes: 'Abastecimiento semanal TropiGas',
        items: [
          {
            productId: gasTg25Id,
            quantityReceived: 10,
            emptiesReturnedToSupplier: 4,
            unitCostNio: '410.25',
          },
        ],
      })
      .expect(201);

    expect(purRes.body.data.purchaseNumber).toMatch(/^PUR-\d{6}$/);
    expect(purRes.body.data.status).toBe(PurchaseStatus.DRAFT);
    expect(purRes.body.data.totalCostNio).toBe('4102.50');

    const purchaseId = purRes.body.data.id as string;
    const confirmKey = `pur-confirm-${RUN}`;

    const confRes = await request(app.getHttpServer())
      .post(`/api/v1/purchasing/orders/${purchaseId}/confirm`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', confirmKey)
      .expect(200);

    expect(confRes.body.data.status).toBe(PurchaseStatus.CONFIRMED);
    expect(confRes.body.data.confirmedAt).toBeTruthy();

    // Replay idempotente DEC-013 sin duplicar Kardex ni auditoría
    const confReplay = await request(app.getHttpServer())
      .post(`/api/v1/purchasing/orders/${purchaseId}/confirm`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', confirmKey)
      .expect(200);
    expect(confReplay.headers['idempotency-replayed']).toBe('true');

    // Doble confirmación con otra clave -> 409 PURCHASE_ALREADY_CONFIRMED
    const doubleConf = await request(app.getHttpServer())
      .post(`/api/v1/purchasing/orders/${purchaseId}/confirm`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `pur-confirm-dup-${RUN}`)
      .expect(409);
    expect(doubleConf.body.errorCode).toBe('PURCHASE_ALREADY_CONFIRMED');

    // No se puede cancelar una compra ya confirmada -> 422
    await request(app.getHttpServer())
      .post(`/api/v1/purchasing/orders/${purchaseId}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({ reason: 'Intento anular confirmada' })
      .expect(422);

    // Verificar saldos exactos en almacén y auditoría PURCHASE_CONFIRMED
    const fullAfter = (
      await prisma.inventoryBalance.findUniqueOrThrow({
        where: {
          establishmentId_productId_stockCondition: {
            establishmentId: sutiabaId,
            productId: gasTg25Id,
            stockCondition: StockCondition.FULL,
          },
        },
        select: { quantity: true },
      })
    ).quantity;
    const emptyAfter = (
      await prisma.inventoryBalance.findUniqueOrThrow({
        where: {
          establishmentId_productId_stockCondition: {
            establishmentId: sutiabaId,
            productId: gasTg25Id,
            stockCondition: StockCondition.EMPTY,
          },
        },
        select: { quantity: true },
      })
    ).quantity;

    expect(fullAfter).toBe(fullBeforeBad + 10);
    expect(emptyAfter).toBe(emptyBefore - 4);

    const purAudit = await prisma.auditLog.findFirst({
      where: {
        establishmentId: sutiabaId,
        entityType: 'purchase',
        entityId: purchaseId,
        action: 'PURCHASE_CONFIRMED',
      },
    });
    expect(purAudit).not.toBeNull();
  });

  // =========================================================================
  // 4. CICLO COMPLETO CUSTODIA + ENTREGA EXCHANGE/FULL_SALE/STANDARD + DAMAGED_REPLACEMENT
  // =========================================================================

  it('4.1 ciclo completo: carga a custodia -> entrega EXCHANGE (FULL->EMPTY) -> retorno EMPTY -> DAMAGED_REPLACEMENT (DAMAGED_LEAK sin duplicar venta ni tocar Ola 3B)', async () => {
    const commEntriesBefore = await prisma.commissionEntry.count();
    const commSettleBefore = await prisma.commissionSettlement.count();
    const commAdjBefore = await prisma.commissionAdjustment.count();
    const paymentsBefore = await prisma.payment.count();
    const cashSessionsBefore = await prisma.cashSession.count();
    const cashMovementsBefore = await prisma.cashMovement.count();
    const driverCashBefore = await prisma.driverCashSettlement.count();

    // Limpiar custodia previa de driver1 para gasTg25Id si hubiera (devolviéndola o leyendo baseline)
    const getCustodyQty = async (
      driverId: string,
      productId: string,
      condition: StockCondition,
    ) => {
      const row = await prisma.driverCustodyBalance.findUnique({
        where: {
          establishmentId_driverId_productId_stockCondition: {
            establishmentId: sutiabaId,
            driverId,
            productId,
            stockCondition: condition,
          },
        },
        select: { quantity: true },
      });
      return row?.quantity ?? 0;
    };

    const getWarehouseQty = async (
      productId: string,
      condition: StockCondition,
    ) => {
      const row = await prisma.inventoryBalance.findUnique({
        where: {
          establishmentId_productId_stockCondition: {
            establishmentId: sutiabaId,
            productId,
            stockCondition: condition,
          },
        },
        select: { quantity: true },
      });
      return row?.quantity ?? 0;
    };

    // DRIVER solo consulta su propia custodia (scope: own); consultar otro driverId -> 403
    await request(app.getHttpServer())
      .get('/api/v1/inventory/driver-custody')
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/inventory/driver-custody?driverId=${driver2Id}`)
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/inventory/driver-custody/load')
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({ driverId: driver1Id, items: [{ productId: gasTg25Id, quantity: 1 }] })
      .expect(403);

    const whFull0 = await getWarehouseQty(gasTg25Id, StockCondition.FULL);
    const whEmpty0 = await getWarehouseQty(gasTg25Id, StockCondition.EMPTY);
    const whDamaged0 = await getWarehouseQty(
      gasTg25Id,
      StockCondition.DAMAGED_LEAK,
    );
    const drvFull0 = await getCustodyQty(
      driver1Id,
      gasTg25Id,
      StockCondition.FULL,
    );
    const drvEmpty0 = await getCustodyQty(
      driver1Id,
      gasTg25Id,
      StockCondition.EMPTY,
    );

    // 1) Cargar 2 cilindros FULL TropiGas 25 lb + 1 garrafón STANDARD a custodia de driver1
    await request(app.getHttpServer())
      .post('/api/v1/inventory/driver-custody/load')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `cust-load-main-${RUN}`)
      .send({
        driverId: driver1Id,
        items: [
          { productId: gasTg25Id, quantity: 2 },
          { productId: water20LId, quantity: 1 },
        ],
        confirmCapacityOverride: true,
        notes: 'Salida ruta matutina Sutiaba',
      })
      .expect(201);

    expect(await getWarehouseQty(gasTg25Id, StockCondition.FULL)).toBe(
      whFull0 - 2,
    );
    expect(await getCustodyQty(driver1Id, gasTg25Id, StockCondition.FULL)).toBe(
      drvFull0 + 2,
    );

    // 2) Crear pedido EXCHANGE (1 TropiGas 25 lb + 1 Agua 20 L), asignar driver1 y completar DELIVERED
    const orderRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `ord-cycle-${RUN}`)
      .send({
        customerId: baseCustomerId,
        locationId: baseLocationId,
        items: [
          {
            productId: gasTg25Id,
            fulfillmentMode: SaleMode.EXCHANGE,
            quantity: 1,
          },
          {
            productId: water20LId,
            fulfillmentMode: SaleMode.STANDARD,
            quantity: 1,
          },
        ],
        assignDriverIds: [driver1Id],
        confirmCapacityOverride: true,
      })
      .expect(201);

    const orderId = orderRes.body.data.id as string;
    const originalTotalNio = orderRes.body.data.totalNio as string;
    const stdDeliveryId = orderRes.body.data.activeDelivery.id as string;

    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${stdDeliveryId}/transition`)
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `tr-cycle-transit-${RUN}`)
      .send({ toStatus: DeliveryStatus.IN_TRANSIT })
      .expect(200);

    const stdDeliveredRes = await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${stdDeliveryId}/transition`)
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `tr-cycle-deliv-${RUN}`)
      .send({ toStatus: DeliveryStatus.DELIVERED })
      .expect(200);

    expect(stdDeliveredRes.body.data.status).toBe(DeliveryStatus.DELIVERED);
    const originalOrderSnapshot = await prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      select: {
        status: true,
        totalNio: true,
        saleConfirmedAt: true,
        deliveredAt: true,
      },
    });
    expect(originalOrderSnapshot.status).toBe(OrderStatus.DELIVERED);
    expect(originalOrderSnapshot.totalNio.toFixed(2)).toBe(originalTotalNio);

    // Custodia: FULL bajó 1, EMPTY subió 1 (EXCHANGE)
    expect(await getCustodyQty(driver1Id, gasTg25Id, StockCondition.FULL)).toBe(
      drvFull0 + 1,
    );
    expect(
      await getCustodyQty(driver1Id, gasTg25Id, StockCondition.EMPTY),
    ).toBe(drvEmpty0 + 1);

    // 3) Retornar el cilindro EMPTY a bodega -> cuadra 1:1 con Kardex; intentar devolver de más -> 409 INSUFFICIENT_CUSTODY
    await request(app.getHttpServer())
      .post('/api/v1/inventory/driver-custody/return')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `cust-ret-empty-${RUN}`)
      .send({
        driverId: driver1Id,
        items: [
          {
            productId: gasTg25Id,
            stockCondition: StockCondition.EMPTY,
            quantity: 1,
          },
        ],
        notes: 'Retorno de envase vacío de intercambio',
      })
      .expect(201);

    expect(await getWarehouseQty(gasTg25Id, StockCondition.EMPTY)).toBe(
      whEmpty0 + 1,
    );
    expect(
      await getCustodyQty(driver1Id, gasTg25Id, StockCondition.EMPTY),
    ).toBe(drvEmpty0);

    const overReturn = await request(app.getHttpServer())
      .post('/api/v1/inventory/driver-custody/return')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({
        driverId: driver1Id,
        items: [
          {
            productId: gasTg25Id,
            stockCondition: StockCondition.EMPTY,
            quantity: 99,
          },
        ],
      })
      .expect(409);
    expect(overReturn.body.errorCode).toBe('INSUFFICIENT_CUSTODY');

    // 4) Flujo DAMAGED_REPLACEMENT sobre el pedido DELIVERED (sin duplicar venta ni comisión)
    // Sin motivo -> 400 REPLACEMENT_REASON_REQUIRED
    const noReasonRep = await request(app.getHttpServer())
      .post('/api/v1/deliveries')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({
        orderId,
        deliveryType: DeliveryType.DAMAGED_REPLACEMENT,
        driverIds: [driver1Id],
      })
      .expect(400);
    expect(noReasonRep.body.errorCode).toBe('REPLACEMENT_REASON_REQUIRED');

    // Producto no cilindro en replacementItems -> 400 INVALID_REPLACEMENT_ITEM
    const badItemRep = await request(app.getHttpServer())
      .post('/api/v1/deliveries')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({
        orderId,
        deliveryType: DeliveryType.DAMAGED_REPLACEMENT,
        driverIds: [driver1Id],
        reason: 'Intento con agua no cilindro',
        replacementItems: [{ productId: water20LId, quantity: 1 }],
      })
      .expect(400);
    expect(badItemRep.body.errorCode).toBe('INVALID_REPLACEMENT_ITEM');

    const ordersCountBeforeRep = await prisma.order.count({
      where: { establishmentId: sutiabaId },
    });

    // Despachar reposición real de 1 cilindro TropiGas 25 lb
    const repDispatchRes = await request(app.getHttpServer())
      .post('/api/v1/deliveries')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `dmg-rep-disp-${RUN}`)
      .send({
        orderId,
        deliveryType: DeliveryType.DAMAGED_REPLACEMENT,
        driverIds: [driver1Id],
        reason: 'Cliente reportó fuga en válvula tras entrega',
        replacementItems: [{ productId: gasTg25Id, quantity: 1 }],
        confirmCapacityOverride: true,
      })
      .expect(201);

    const repDeliveryId = repDispatchRes.body.data.id as string;
    expect(repDispatchRes.body.data.deliveryType).toBe(
      DeliveryType.DAMAGED_REPLACEMENT,
    );
    expect(repDispatchRes.body.data.replacementItems).toHaveLength(1);
    expect(repDispatchRes.body.data.replacementItems[0].productId).toBe(
      gasTg25Id,
    );
    expect(repDispatchRes.body.data.replacementItems[0].quantity).toBe(1);

    // Almacén bajó 1 FULL (DAMAGED_REPLACEMENT_OUT) y driver1 custodia subió 1 FULL (LOADED_FROM_STORE)
    expect(await getWarehouseQty(gasTg25Id, StockCondition.FULL)).toBe(
      whFull0 - 3,
    );
    expect(await getCustodyQty(driver1Id, gasTg25Id, StockCondition.FULL)).toBe(
      drvFull0 + 2,
    );

    const repDispAudit = await prisma.auditLog.findFirst({
      where: {
        establishmentId: sutiabaId,
        entityType: 'delivery',
        entityId: repDeliveryId,
        action: 'DAMAGED_REPLACEMENT_DISPATCHED',
      },
    });
    expect(repDispAudit).not.toBeNull();

    // Completar la reposición en móvil: IN_TRANSIT -> DELIVERED
    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${repDeliveryId}/transition`)
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `dmg-rep-transit-${RUN}`)
      .send({ toStatus: DeliveryStatus.IN_TRANSIT })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${repDeliveryId}/transition`)
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `dmg-rep-deliv-${RUN}`)
      .send({ toStatus: DeliveryStatus.DELIVERED })
      .expect(200);

    // Custodia driver1: FULL -1, DAMAGED_LEAK +1 (DAMAGED_COLLECTED)
    expect(await getCustodyQty(driver1Id, gasTg25Id, StockCondition.FULL)).toBe(
      drvFull0 + 1,
    );
    expect(
      await getCustodyQty(driver1Id, gasTg25Id, StockCondition.DAMAGED_LEAK),
    ).toBe(1);

    // Retornar cilindro dañado a bodega -> ingresa en inventory_balances DAMAGED_LEAK (DAMAGED_RECEIVE_IN)
    await request(app.getHttpServer())
      .post('/api/v1/inventory/driver-custody/return')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `cust-ret-dmg-${RUN}`)
      .send({
        driverId: driver1Id,
        items: [
          {
            productId: gasTg25Id,
            stockCondition: StockCondition.DAMAGED_LEAK,
            quantity: 1,
          },
        ],
        notes: 'Ingreso de cilindro con fuga retirado al cliente',
      })
      .expect(201);

    expect(
      await getCustodyQty(driver1Id, gasTg25Id, StockCondition.DAMAGED_LEAK),
    ).toBe(0);
    expect(await getWarehouseQty(gasTg25Id, StockCondition.DAMAGED_LEAK)).toBe(
      whDamaged0 + 1,
    );

    // Pedido original conserva intacto total comercial, fechas y conteo total de pedidos (0 ventas duplicadas)
    const orderAfterRep = await prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      select: {
        status: true,
        totalNio: true,
        saleConfirmedAt: true,
        deliveredAt: true,
      },
    });
    expect(orderAfterRep.status).toBe(OrderStatus.DELIVERED);
    expect(orderAfterRep.totalNio.toFixed(2)).toBe(originalTotalNio);
    expect(orderAfterRep.saleConfirmedAt?.toISOString()).toBe(
      originalOrderSnapshot.saleConfirmedAt?.toISOString(),
    );
    expect(orderAfterRep.deliveredAt?.toISOString()).toBe(
      originalOrderSnapshot.deliveredAt?.toISOString(),
    );
    expect(
      await prisma.order.count({ where: { establishmentId: sutiabaId } }),
    ).toBe(ordersCountBeforeRep);

    // Cuadre matemático 1:1 en Kardex y Custodia para gasTg25Id
    for (const cond of [
      StockCondition.FULL,
      StockCondition.EMPTY,
      StockCondition.DAMAGED_LEAK,
    ]) {
      const whBal = await getWarehouseQty(gasTg25Id, cond);
      const whSum = await prisma.inventoryMovement.aggregate({
        where: {
          establishmentId: sutiabaId,
          productId: gasTg25Id,
          stockCondition: cond,
        },
        _sum: { quantityDelta: true },
      });
      expect(whSum._sum.quantityDelta ?? 0).toBe(whBal);

      const drvBal = await getCustodyQty(driver1Id, gasTg25Id, cond);
      const drvSum = await prisma.driverCustodyMovement.aggregate({
        where: {
          establishmentId: sutiabaId,
          driverId: driver1Id,
          productId: gasTg25Id,
          stockCondition: cond,
        },
        _sum: { quantityDelta: true },
      });
      expect(drvSum._sum.quantityDelta ?? 0).toBe(drvBal);
    }

    // Ola 3B: la entrega STANDARD_ORDER devengó exactamente 1 comisión (solo por el cilindro comisionable);
    // DAMAGED_REPLACEMENT devengó 0 comisiones; 0 escrituras en liquidaciones ni Caja/Pagos.
    expect(await prisma.commissionEntry.count()).toBe(commEntriesBefore + 1);
    expect(
      await prisma.commissionEntry.count({
        where: { establishmentId: sutiabaId, deliveryId: stdDeliveryId },
      }),
    ).toBe(1);
    expect(
      await prisma.commissionEntry.count({
        where: { establishmentId: sutiabaId, deliveryId: repDeliveryId },
      }),
    ).toBe(0);
    expect(await prisma.commissionSettlement.count()).toBe(commSettleBefore);
    expect(await prisma.commissionAdjustment.count()).toBe(commAdjBefore);
    expect(await prisma.payment.count()).toBe(paymentsBefore);
    expect(await prisma.cashSession.count()).toBe(cashSessionsBefore);
    expect(await prisma.cashMovement.count()).toBe(cashMovementsBefore);
    expect(await prisma.driverCashSettlement.count()).toBe(driverCashBefore);
  });

  // =========================================================================
  // 5. CUSTODIA INSUFICIENTE AL ENTREGAR + AISLAMIENTO MULTI-SEDE (DEC-006)
  // =========================================================================

  it('5.1 rechaza 409 INSUFFICIENT_CUSTODY si el motorizado intenta entregar sin stock en custodia y bloquea 403 en sede ajena', async () => {
    // Pedido de GAS-PG-25 (driver2 tiene 0 en custodia) -> falla 409 INSUFFICIENT_CUSTODY al marcar DELIVERED
    const ordRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `ord-nocust-${RUN}`)
      .send({
        customerId: baseCustomerId,
        locationId: baseLocationId,
        items: [
          {
            productId: gasPg25Id,
            fulfillmentMode: SaleMode.FULL_SALE,
            quantity: 1,
          },
        ],
        assignDriverIds: [driver2Id],
        confirmCapacityOverride: true,
      })
      .expect(201);

    const delId = ordRes.body.data.activeDelivery.id as string;

    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${delId}/transition`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `tr-nocust-transit-${RUN}`)
      .send({ toStatus: DeliveryStatus.IN_TRANSIT })
      .expect(200);

    const failDeliv = await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${delId}/transition`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `tr-nocust-deliv-${RUN}`)
      .send({ toStatus: DeliveryStatus.DELIVERED })
      .expect(409);
    expect(failDeliv.body.errorCode).toBe('INSUFFICIENT_CUSTODY');

    // Limpiar entrega/pedido abierto para no contaminar capacidad en suites posteriores
    await request(app.getHttpServer())
      .post(`/api/v1/orders/${ordRes.body.data.id as string}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .send({ reason: 'Limpieza tras prueba INSUFFICIENT_CUSTODY' })
      .expect(200);

    // Aislamiento multi-establecimiento (DEC-006) -> 403 en todos los endpoints de Ola 3A
    await request(app.getHttpServer())
      .get('/api/v1/inventory/balances')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', foreignEstId)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/inventory/kardex')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', foreignEstId)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/inventory/driver-custody')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', foreignEstId)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/purchasing/suppliers')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', foreignEstId)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/purchasing/orders')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', foreignEstId)
      .expect(403);
  });

  // =========================================================================
  // 6. FULL_SALE NO ACREDITA VACÍO + VERIFICACIÓN DE MOVIMIENTOS DE CUSTODIA
  // =========================================================================

  it('6.1 entrega FULL_SALE descuenta FULL de custodia y NO acredita EMPTY', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `fs-adj-pg-${RUN}`)
      .send({
        productId: gasPg25Id,
        stockCondition: StockCondition.FULL,
        quantityDelta: 1,
        reason: 'Ingreso inicial PetroGas 25 lb para prueba FULL_SALE',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/inventory/driver-custody/load')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `fs-load-pg-${RUN}`)
      .send({
        driverId: driver2Id,
        items: [{ productId: gasPg25Id, quantity: 1 }],
        confirmCapacityOverride: true,
      })
      .expect(201);

    const ordRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `fs-ord-pg-${RUN}`)
      .send({
        customerId: baseCustomerId,
        locationId: baseLocationId,
        items: [
          {
            productId: gasPg25Id,
            fulfillmentMode: SaleMode.FULL_SALE,
            quantity: 1,
          },
        ],
        assignDriverIds: [driver2Id],
        confirmCapacityOverride: true,
      })
      .expect(201);

    const delId = ordRes.body.data.activeDelivery.id as string;

    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${delId}/transition`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `fs-transit-pg-${RUN}`)
      .send({ toStatus: DeliveryStatus.IN_TRANSIT })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${delId}/transition`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `fs-deliv-pg-${RUN}`)
      .send({ toStatus: DeliveryStatus.DELIVERED })
      .expect(200);

    const moves = await prisma.driverCustodyMovement.findMany({
      where: { establishmentId: sutiabaId, deliveryId: delId },
      select: { movementType: true, stockCondition: true, quantityDelta: true },
    });
    expect(moves).toEqual([
      {
        movementType: DriverCustodyMovementType.DELIVERED_TO_CUSTOMER,
        stockCondition: StockCondition.FULL,
        quantityDelta: -1,
      },
    ]);

    const emptyBal = await prisma.driverCustodyBalance.findUnique({
      where: {
        establishmentId_driverId_productId_stockCondition: {
          establishmentId: sutiabaId,
          driverId: driver2Id,
          productId: gasPg25Id,
          stockCondition: StockCondition.EMPTY,
        },
      },
      select: { quantity: true },
    });
    expect(emptyBal?.quantity ?? 0).toBe(0);
  });

  // =========================================================================
  // 7. CARGA GUIADA DE CUSTODIA POR ENTREGAS ACTIVAS (OLA 3A.3)
  // =========================================================================

  it('7.1 GET /inventory/driver-custody calcula faltante neto, warehouseAvailableQty, pasa a cubierta tras /load, excluye DAMAGED_REPLACEMENT y respeta scope: own de DRIVER', async () => {
    // Crear motorizado hermético exclusivo para 7.1 (independiente del orden de suites Jest)
    const createGuidedDrv1 = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `g3a3-drv1-${RUN}`)
      .send({
        username: `moto.g3a3a.${RUN.toLowerCase()}`,
        fullName: 'Motorizado Guiado A',
        role: 'DRIVER',
        driverProfile: {
          driverCode: `MG1-${RUN.slice(-4)}`,
          vehiclePlate: 'LE-33201',
          motoCylinderCapacity: 4,
        },
      })
      .expect(201);
    const guidedDrv1Id = (
      await prisma.driver.findUniqueOrThrow({
        where: { userId: createGuidedDrv1.body.data.user.id as string },
        select: { id: true },
      })
    ).id;

    // Asegurar existencias en bodega para gasTg25Id (FULL) y water20LId (STANDARD)
    await request(app.getHttpServer())
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `g3a3-adj-tg-${RUN}`)
      .send({
        productId: gasTg25Id,
        stockCondition: StockCondition.FULL,
        quantityDelta: 5,
        reason: 'Stock bodega para prueba carga guiada 3A.3 (TropiGas 25 lb)',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `g3a3-adj-water-${RUN}`)
      .send({
        productId: water20LId,
        stockCondition: StockCondition.STANDARD,
        quantityDelta: 3,
        reason: 'Stock bodega para prueba carga guiada 3A.3 (Agua)',
      })
      .expect(201);

    // Pre-cargar 1 TropiGas 25 lb al motorizado para comprobar cálculo de faltante NETO (requiere 3 - lleva 1 = 2)
    await request(app.getHttpServer())
      .post('/api/v1/inventory/driver-custody/load')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `g3a3-preload-${RUN}`)
      .send({
        driverId: guidedDrv1Id,
        items: [{ productId: gasTg25Id, quantity: 1 }],
        notes: 'Carga previa para probar faltante neto',
      })
      .expect(201);

    const whTgRow = await prisma.inventoryBalance.findUnique({
      where: {
        establishmentId_productId_stockCondition: {
          establishmentId: sutiabaId,
          productId: gasTg25Id,
          stockCondition: StockCondition.FULL,
        },
      },
      select: { quantity: true },
    });
    const whTgAvailable = whTgRow?.quantity ?? 0;

    // Crear pedido estándar asignado a guidedDrv1Id (3 TG + 1 Agua; lleva 1 TG -> faltante neto = 2 TG + 1 Agua)
    const ordRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `g3a3-ord-${RUN}`)
      .send({
        customerId: baseCustomerId,
        locationId: baseLocationId,
        items: [
          {
            productId: gasTg25Id,
            fulfillmentMode: SaleMode.EXCHANGE,
            quantity: 3,
          },
          {
            productId: water20LId,
            fulfillmentMode: SaleMode.STANDARD,
            quantity: 1,
          },
        ],
        assignDriverIds: [guidedDrv1Id],
        confirmCapacityOverride: true,
      })
      .expect(201);

    const orderId = ordRes.body.data.id as string;
    const orderNumber = ordRes.body.data.orderNumber as string;
    const deliveryId = ordRes.body.data.activeDelivery.id as string;

    // 1. GET /inventory/driver-custody debe devolver faltante neto exacto (2 TG + 1 Agua = 3) y stock real de bodega
    const pendingRes = await request(app.getHttpServer())
      .get(`/api/v1/inventory/driver-custody?driverId=${guidedDrv1Id}`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);

    const drvPending = pendingRes.body.data[0];
    expect(drvPending.pendingDeliveries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          deliveryId,
          orderId,
          orderNumber,
          isSharedDelivery: false,
          coDrivers: [],
        }),
      ]),
    );
    expect(drvPending.suggestedLoad.isLoadCovered).toBe(false);
    expect(drvPending.suggestedLoad.totalShortfallUnits).toBe(3);

    const suggestedTg = drvPending.suggestedLoad.items.find(
      (i: { productId: string }) => i.productId === gasTg25Id,
    );
    const suggestedWater = drvPending.suggestedLoad.items.find(
      (i: { productId: string }) => i.productId === water20LId,
    );
    expect(suggestedTg).toMatchObject({
      productId: gasTg25Id,
      stockCondition: StockCondition.FULL,
      requiredQty: 3,
      currentCustodyQty: 1,
      suggestedLoadQty: 2,
      warehouseAvailableQty: whTgAvailable,
    });
    expect(suggestedWater).toMatchObject({
      productId: water20LId,
      stockCondition: StockCondition.STANDARD,
      requiredQty: 1,
      currentCustodyQty: 0,
      suggestedLoadQty: 1,
    });

    // DRIVER scope: own solo recibe su propio registro y bloquea 403 al consultar otro motorizado
    const driverOwnRes = await request(app.getHttpServer())
      .get('/api/v1/inventory/driver-custody')
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);
    expect(driverOwnRes.body.data).toHaveLength(1);
    expect(driverOwnRes.body.data[0].driverId).toBe(driver1Id);
    expect(driverOwnRes.body.data[0].suggestedLoad).toBeDefined();

    await request(app.getHttpServer())
      .get(`/api/v1/inventory/driver-custody?driverId=${guidedDrv1Id}`)
      .set('Authorization', `Bearer ${driver1Token}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(403);

    // 2. Cargar exactamente los ítems sugeridos -> GET /inventory/driver-custody pasa a isLoadCovered: true
    await request(app.getHttpServer())
      .post('/api/v1/inventory/driver-custody/load')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `g3a3-load-${RUN}`)
      .send({
        driverId: guidedDrv1Id,
        items: [
          { productId: gasTg25Id, quantity: 2 },
          { productId: water20LId, quantity: 1 },
        ],
        notes: `Carga para ${orderNumber}`,
        confirmCapacityOverride: true,
      })
      .expect(201);

    const coveredRes = await request(app.getHttpServer())
      .get(`/api/v1/inventory/driver-custody?driverId=${guidedDrv1Id}`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);
    expect(coveredRes.body.data[0].suggestedLoad.isLoadCovered).toBe(true);
    expect(coveredRes.body.data[0].suggestedLoad.items).toEqual([]);

    // 3. Entregar pedido y despachar DAMAGED_REPLACEMENT -> NO debe aparecer como faltante pendiente
    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId}/transition`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `g3a3-tr1-${RUN}`)
      .send({ toStatus: DeliveryStatus.IN_TRANSIT })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId}/transition`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `g3a3-tr2-${RUN}`)
      .send({ toStatus: DeliveryStatus.DELIVERED })
      .expect(200);

    const repRes = await request(app.getHttpServer())
      .post('/api/v1/deliveries')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `g3a3-rep-${RUN}`)
      .send({
        orderId,
        deliveryType: DeliveryType.DAMAGED_REPLACEMENT,
        driverIds: [guidedDrv1Id],
        reason: 'Prueba exclusión de reposición en carga guiada 3A.3',
        replacementItems: [{ productId: gasTg25Id, quantity: 1 }],
        confirmCapacityOverride: true,
      })
      .expect(201);

    const repDeliveryId = repRes.body.data.id as string;

    const afterRepRes = await request(app.getHttpServer())
      .get(`/api/v1/inventory/driver-custody?driverId=${guidedDrv1Id}`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);
    const repInPending = afterRepRes.body.data[0].pendingDeliveries.find(
      (d: { deliveryId: string }) => d.deliveryId === repDeliveryId,
    );
    expect(repInPending).toBeUndefined();
    expect(afterRepRes.body.data[0].suggestedLoad.isLoadCovered).toBe(true);
    expect(afterRepRes.body.data[0].suggestedLoad.items).toEqual([]);

    // Cerrar la reposición limpiamente
    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${repDeliveryId}/transition`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `g3a3-rep-tr1-${RUN}`)
      .send({ toStatus: DeliveryStatus.IN_TRANSIT })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${repDeliveryId}/transition`)
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `g3a3-rep-tr2-${RUN}`)
      .send({ toStatus: DeliveryStatus.DELIVERED })
      .expect(200);
  });

  it('7.2 entrega compartida (2 motorizados): NO duplica sugerencia individual y se cubre con carga combinada', async () => {
    // Crear dos motorizados herméticos exclusivos para 7.2
    const createSh1 = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `g3a3-sh-drv1-${RUN}`)
      .send({
        username: `moto.sh1.${RUN.toLowerCase()}`,
        fullName: 'Motorizado Compartido Uno',
        role: 'DRIVER',
        driverProfile: {
          driverCode: `MS1-${RUN.slice(-4)}`,
          vehiclePlate: 'LE-33301',
          motoCylinderCapacity: 3,
        },
      })
      .expect(201);
    const createSh2 = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `g3a3-sh-drv2-${RUN}`)
      .send({
        username: `moto.sh2.${RUN.toLowerCase()}`,
        fullName: 'Motorizado Compartido Dos',
        role: 'DRIVER',
        driverProfile: {
          driverCode: `MS2-${RUN.slice(-4)}`,
          vehiclePlate: 'LE-33302',
          motoCylinderCapacity: 3,
        },
      })
      .expect(201);

    const shDrv1Id = (
      await prisma.driver.findUniqueOrThrow({
        where: { userId: createSh1.body.data.user.id as string },
        select: { id: true },
      })
    ).id;
    const shDrv2Id = (
      await prisma.driver.findUniqueOrThrow({
        where: { userId: createSh2.body.data.user.id as string },
        select: { id: true },
      })
    ).id;

    await request(app.getHttpServer())
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `g3a3-sh-adj-${RUN}`)
      .send({
        productId: gasPg25Id,
        stockCondition: StockCondition.FULL,
        quantityDelta: 4,
        reason: 'Stock PetroGas 25 lb para entrega compartida 3A.3',
      })
      .expect(201);

    const sharedOrdRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `g3a3-sh-ord-${RUN}`)
      .send({
        customerId: baseCustomerId,
        locationId: baseLocationId,
        items: [
          {
            productId: gasPg25Id,
            fulfillmentMode: SaleMode.EXCHANGE,
            quantity: 2,
          },
        ],
        assignDriverIds: [shDrv1Id, shDrv2Id],
        confirmCapacityOverride: true,
      })
      .expect(201);

    const sharedOrderId = sharedOrdRes.body.data.id as string;
    const sharedOrderNumber = sharedOrdRes.body.data.orderNumber as string;

    const listBefore = await request(app.getHttpServer())
      .get('/api/v1/inventory/driver-custody')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);

    const d1Before = listBefore.body.data.find(
      (d: { driverId: string }) => d.driverId === shDrv1Id,
    );
    const d2Before = listBefore.body.data.find(
      (d: { driverId: string }) => d.driverId === shDrv2Id,
    );

    // Ninguno duplica la carga en suggestedLoad.items
    expect(d1Before.suggestedLoad.items).toEqual([]);
    expect(d2Before.suggestedLoad.items).toEqual([]);
    expect(d1Before.suggestedLoad.hasSharedDeliveries).toBe(true);
    expect(d2Before.suggestedLoad.hasSharedDeliveries).toBe(true);
    expect(d1Before.suggestedLoad.isLoadCovered).toBe(false);
    expect(d2Before.suggestedLoad.isLoadCovered).toBe(false);

    const d1Shared = d1Before.pendingDeliveries.find(
      (p: { orderNumber: string }) => p.orderNumber === sharedOrderNumber,
    );
    expect(d1Shared.isSharedDelivery).toBe(true);
    expect(d1Shared.coDrivers).toHaveLength(1);
    expect(d1Shared.coDrivers[0].driverId).toBe(shDrv2Id);
    expect(d1Shared.remainingCombinedItems).toEqual([
      expect.objectContaining({
        productId: gasPg25Id,
        requiredQty: 2,
        shortfallQty: 2,
      }),
    ]);

    // Cargar 1 a shDrv1 y 1 a shDrv2 -> combinados cubren los 2 cilindros
    await request(app.getHttpServer())
      .post('/api/v1/inventory/driver-custody/load')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `g3a3-sh-l1-${RUN}`)
      .send({
        driverId: shDrv1Id,
        items: [{ productId: gasPg25Id, quantity: 1 }],
        confirmCapacityOverride: true,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/inventory/driver-custody/load')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `g3a3-sh-l2-${RUN}`)
      .send({
        driverId: shDrv2Id,
        items: [{ productId: gasPg25Id, quantity: 1 }],
        confirmCapacityOverride: true,
      })
      .expect(201);

    const listAfter = await request(app.getHttpServer())
      .get('/api/v1/inventory/driver-custody')
      .set('Authorization', `Bearer ${accountingToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .expect(200);

    const d1After = listAfter.body.data.find(
      (d: { driverId: string }) => d.driverId === shDrv1Id,
    );
    const d2After = listAfter.body.data.find(
      (d: { driverId: string }) => d.driverId === shDrv2Id,
    );
    expect(d1After.suggestedLoad.isLoadCovered).toBe(true);
    expect(d2After.suggestedLoad.isLoadCovered).toBe(true);
    expect(d1After.suggestedLoad.sharedPendingDeliveries).toEqual([]);
    expect(d2After.suggestedLoad.sharedPendingDeliveries).toEqual([]);

    // Liberar el pedido compartido de prueba
    await request(app.getHttpServer())
      .post(`/api/v1/orders/${sharedOrderId}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Establishment-Id', sutiabaId)
      .set('Idempotency-Key', `g3a3-sh-cancel-${RUN}`)
      .send({ reason: 'Limpieza de pedido compartido E2E 7.2' })
      .expect(200);
  });
});
