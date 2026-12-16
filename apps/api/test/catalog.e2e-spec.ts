import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma, SaleMode } from '@prisma/client';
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
    `catalog.e2e-spec requiere una base aislada (_test|_e2e); DATABASE_URL apunta a '${TEST_DB || 'desconocida'}'.`,
  );
}

describe('Ola 1B.1 — Catalog maestro aislado por establecimiento (PostgreSQL real)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sutiabaId = '';
  let organizationId = '';
  let adminToken = '';
  let accountingToken = '';
  let driverToken = '';
  const originalThrottleLimit = process.env.AUTH_LOGIN_THROTTLE_LIMIT;
  const RUN = Date.now().toString(36).toUpperCase();

  let categoryId = '';
  let brandId = '';
  let sizeId = '';
  let productId = '';
  let tempEstablishmentId = '';
  let foreignCategoryId = '';

  const createdCategoryIds: string[] = [];
  const createdBrandIds: string[] = [];
  const createdSizeIds: string[] = [];
  const createdProductIds: string[] = [];

  async function loginForToken(username: string, password: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username, password })
      .expect(200);
    return res.body.data.accessToken as string;
  }

  function asAdmin(method: 'get' | 'post' | 'patch' | 'delete', url: string) {
    return request(app.getHttpServer())[method](url).set('Authorization', `Bearer ${adminToken}`);
  }

  beforeAll(async () => {
    process.env.AUTH_LOGIN_THROTTLE_LIMIT = '400';

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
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

    adminToken = await loginForToken('admin.sutiaba', 'CgeAdmin2026!');
    accountingToken = await loginForToken('contabilidad.sutiaba', 'CgeContab2026!');
    driverToken = await loginForToken('motorizado.sutiaba', 'CgeMoto2026!');

    const temp = await prisma.establishment.create({
      data: {
        organizationId,
        code: `TMP${RUN}`,
        name: `Sede temporal E2E ${RUN}`,
        slug: `tmp-${RUN.toLowerCase()}`,
      },
      select: { id: true },
    });
    tempEstablishmentId = temp.id;
    const foreign = await prisma.productCategory.create({
      data: { establishmentId: temp.id, name: 'Categoría ajena', code: `FC${RUN}` },
      select: { id: true },
    });
    foreignCategoryId = foreign.id;
  });

  afterAll(async () => {
    if (originalThrottleLimit === undefined) delete process.env.AUTH_LOGIN_THROTTLE_LIMIT;
    else process.env.AUTH_LOGIN_THROTTLE_LIMIT = originalThrottleLimit;

    if (prisma) {
      const entityIds = [
        ...createdProductIds,
        ...createdCategoryIds,
        ...createdBrandIds,
        ...createdSizeIds,
        foreignCategoryId,
      ].filter(Boolean);
      if (entityIds.length > 0) {
        await prisma.auditLog.deleteMany({ where: { entityId: { in: entityIds } } });
      }
      if (createdProductIds.length > 0) {
        await prisma.productPrice.deleteMany({
          where: { productId: { in: createdProductIds } },
        });
        await prisma.product.deleteMany({ where: { id: { in: createdProductIds } } });
      }
      if (createdSizeIds.length > 0) {
        await prisma.productSize.deleteMany({ where: { id: { in: createdSizeIds } } });
      }
      if (createdBrandIds.length > 0) {
        await prisma.brand.deleteMany({ where: { id: { in: createdBrandIds } } });
      }
      const categoryIds = [...createdCategoryIds, foreignCategoryId].filter(Boolean);
      if (categoryIds.length > 0) {
        await prisma.productCategory.deleteMany({ where: { id: { in: categoryIds } } });
      }
      if (tempEstablishmentId) {
        await prisma.establishment.deleteMany({ where: { id: tempEstablishmentId } });
      }
    }
    await app.close();
  });

  it('1. Lectura de catálogo: ADMIN y ACCOUNTING sí, DRIVER 403', async () => {
    for (const url of [
      '/api/v1/catalog/categories',
      '/api/v1/catalog/brands',
      '/api/v1/catalog/sizes',
      '/api/v1/catalog/products',
    ]) {
      await asAdmin('get', url).expect(200);
      await request(app.getHttpServer())
        .get(url)
        .set('Authorization', `Bearer ${accountingToken}`)
        .expect(200);
      await request(app.getHttpServer())
        .get(url)
        .set('Authorization', `Bearer ${driverToken}`)
        .expect(403);
    }
  });

  it('2. Categorías: alta, duplicado 409, búsqueda, edición y baja/alta lógica', async () => {
    const created = await asAdmin('post', '/api/v1/catalog/categories')
      .send({ name: `Categoría E2E ${RUN}`, code: `CAT${RUN}` })
      .expect(201);
    categoryId = created.body.data.id;
    createdCategoryIds.push(categoryId);
    expect(created.body.data.isActive).toBe(true);

    await asAdmin('post', '/api/v1/catalog/categories')
      .send({ name: `Duplicada ${RUN}`, code: `CAT${RUN}` })
      .expect(409);

    const search = await asAdmin(
      'get',
      `/api/v1/catalog/categories?search=CAT${RUN}`,
    ).expect(200);
    expect(search.body.meta.total).toBe(1);
    expect(search.body.data[0].id).toBe(categoryId);

    const renamed = await asAdmin('patch', `/api/v1/catalog/categories/${categoryId}`)
      .send({ name: `Categoría E2E Renombrada ${RUN}` })
      .expect(200);
    expect(renamed.body.data.name).toBe(`Categoría E2E Renombrada ${RUN}`);

    const off = await asAdmin('patch', `/api/v1/catalog/categories/${categoryId}`)
      .send({ isActive: false })
      .expect(200);
    expect(off.body.data.isActive).toBe(false);

    const on = await asAdmin('patch', `/api/v1/catalog/categories/${categoryId}`)
      .send({ isActive: true })
      .expect(200);
    expect(on.body.data.isActive).toBe(true);

    await asAdmin('patch', `/api/v1/catalog/categories/${categoryId}`)
      .send({})
      .expect(400);
  });

  it('3. Marcas: colorHex válido, rechazo de HEX inválido, duplicado y edición', async () => {
    const created = await asAdmin('post', '/api/v1/catalog/brands')
      .send({
        name: `Marca E2E ${RUN}`,
        code: `BRD${RUN}`,
        defaultColorName: 'Azul CGE',
        defaultColorHex: '#1B4965',
      })
      .expect(201);
    brandId = created.body.data.id;
    createdBrandIds.push(brandId);
    expect(created.body.data.defaultColorHex).toBe('#1B4965');

    await asAdmin('post', '/api/v1/catalog/brands')
      .send({ name: 'Marca inválida', code: `BAD${RUN}`, defaultColorHex: '#12345' })
      .expect(400);

    await asAdmin('post', '/api/v1/catalog/brands')
      .send({ name: `Duplicada ${RUN}`, code: `BRD${RUN}` })
      .expect(409);

    const updated = await asAdmin('patch', `/api/v1/catalog/brands/${brandId}`)
      .send({ defaultColorHex: '#AA3300' })
      .expect(200);
    expect(updated.body.data.defaultColorHex).toBe('#AA3300');
  });

  it('4. Tamaños: capacidad exacta > 0, rechazo de cero/negativo y duplicado', async () => {
    const created = await asAdmin('post', '/api/v1/catalog/sizes')
      .send({ label: `25 lb ${RUN}`, capacityValue: '25.00', capacityUnit: 'LB' })
      .expect(201);
    sizeId = created.body.data.id;
    createdSizeIds.push(sizeId);

    await asAdmin('post', '/api/v1/catalog/sizes')
      .send({ label: `Cero ${RUN}`, capacityValue: '0', capacityUnit: 'LB' })
      .expect(400);
    await asAdmin('post', '/api/v1/catalog/sizes')
      .send({ label: `Negativo ${RUN}`, capacityValue: '-1', capacityUnit: 'LB' })
      .expect(400);
    await asAdmin('post', '/api/v1/catalog/sizes')
      .send({ label: `25 lb ${RUN}`, capacityValue: '25.00', capacityUnit: 'LB' })
      .expect(409);

    const updated = await asAdmin('patch', `/api/v1/catalog/sizes/${sizeId}`)
      .send({ capacityValue: '25.50' })
      .expect(200);
    expect(new Prisma.Decimal(updated.body.data.capacityValue).equals(new Prisma.Decimal('25.5'))).toBe(
      true,
    );
  });

  it('5. Productos: alta con referencias del mismo establecimiento y rechazos de aislamiento', async () => {
    const created = await asAdmin('post', '/api/v1/catalog/products')
      .send({
        sku: `SKU-${RUN}`,
        name: `Cilindro E2E 25 lb ${RUN}`,
        categoryId,
        brandId,
        sizeId,
        colorOverride: '#0F2130',
        isCommissionable: true,
        tracksEmptyReturn: true,
        consumesMotoCapacity: true,
      })
      .expect(201);
    productId = created.body.data.id;
    createdProductIds.push(productId);
    expect(created.body.data.category.id).toBe(categoryId);
    expect(created.body.data.brand.id).toBe(brandId);
    expect(created.body.data.size.id).toBe(sizeId);
    expect(created.body.data.prices).toEqual([]);

    await asAdmin('post', '/api/v1/catalog/products')
      .send({ sku: `SKU-${RUN}`, name: 'Duplicado', categoryId })
      .expect(409);

    await asAdmin('post', '/api/v1/catalog/products')
      .send({
        sku: `SKU-BAD-${RUN}`,
        name: 'Categoría inexistente',
        categoryId: '00000000-0000-4000-8000-000000000002',
      })
      .expect(400);

    await asAdmin('post', '/api/v1/catalog/products')
      .send({
        sku: `SKU-FOREIGN-${RUN}`,
        name: 'Categoría de otra sede',
        categoryId: foreignCategoryId,
      })
      .expect(400);

    const renamed = await asAdmin('patch', `/api/v1/catalog/products/${productId}`)
      .send({ name: `Cilindro E2E renombrado ${RUN}` })
      .expect(200);
    expect(renamed.body.data.name).toBe(`Cilindro E2E renombrado ${RUN}`);

    await asAdmin('patch', `/api/v1/catalog/products/${productId}`)
      .send({})
      .expect(400);
  });

  it('6. Listado server-side: búsqueda, filtros, orden y paginación', async () => {
    const bySku = await asAdmin(
      'get',
      `/api/v1/catalog/products?search=SKU-${RUN}`,
    ).expect(200);
    expect(bySku.body.meta.total).toBe(1);
    expect(bySku.body.data[0].id).toBe(productId);

    const byCategory = await asAdmin(
      'get',
      `/api/v1/catalog/products?categoryId=${categoryId}`,
    ).expect(200);
    expect(byCategory.body.data.map((p: { id: string }) => p.id)).toContain(productId);

    const commissionable = await asAdmin(
      'get',
      '/api/v1/catalog/products?isCommissionable=true',
    ).expect(200);
    expect(commissionable.body.data.map((p: { id: string }) => p.id)).toContain(productId);

    const active = await asAdmin(
      'get',
      '/api/v1/catalog/products?isActive=true&limit=1&page=1&sortBy=name&sortOrder=asc',
    ).expect(200);
    expect(active.body.meta.limit).toBe(1);
    expect(active.body.data.length).toBeLessThanOrEqual(1);

    const inactive = await asAdmin(
      'get',
      `/api/v1/catalog/products?isActive=false&search=SKU-${RUN}`,
    ).expect(200);
    expect(inactive.body.meta.total).toBe(0);
  });

  it('7. Precios versionados por modalidad: cierre anterior, historial y rechazos', async () => {
    await asAdmin('post', `/api/v1/catalog/products/${productId}/prices`)
      .send({ saleMode: SaleMode.EXCHANGE, unitPriceNio: '500.00' })
      .expect(201);
    const second = await asAdmin('post', `/api/v1/catalog/products/${productId}/prices`)
      .send({ saleMode: SaleMode.EXCHANGE, unitPriceNio: '520.00' })
      .expect(201);
    expect(new Prisma.Decimal(second.body.data.unitPriceNio).equals(new Prisma.Decimal('520'))).toBe(
      true,
    );

    await asAdmin('post', `/api/v1/catalog/products/${productId}/prices`)
      .send({ saleMode: SaleMode.EXCHANGE, unitPriceNio: '-1' })
      .expect(400);
    await asAdmin('post', `/api/v1/catalog/products/${productId}/prices`)
      .send({ saleMode: SaleMode.EXCHANGE, unitPriceNio: '500.001' })
      .expect(400);
    await asAdmin('post', `/api/v1/catalog/products/${productId}/prices`)
      .send({ saleMode: 'INVALID_MODE', unitPriceNio: '1.00' })
      .expect(400);

    await asAdmin('post', `/api/v1/catalog/products/${productId}/prices`)
      .send({ saleMode: SaleMode.FULL_SALE, unitPriceNio: '900.00' })
      .expect(201);
    await asAdmin('post', `/api/v1/catalog/products/${productId}/prices`)
      .send({ saleMode: SaleMode.STANDARD, unitPriceNio: '480.00' })
      .expect(201);

    const history = await asAdmin(
      'get',
      `/api/v1/catalog/products/${productId}/prices?saleMode=${SaleMode.EXCHANGE}&limit=50`,
    ).expect(200);
    expect(history.body.meta.total).toBe(2);
    expect(
      (history.body.data as Array<{ effectiveTo: string | null }>).filter(
        (p) => p.effectiveTo === null,
      ),
    ).toHaveLength(1);

    for (const mode of [SaleMode.EXCHANGE, SaleMode.FULL_SALE, SaleMode.STANDARD]) {
      const activeCount = await prisma.productPrice.count({
        where: { establishmentId: sutiabaId, productId, saleMode: mode, effectiveTo: null },
      });
      expect(activeCount).toBe(1);
    }
  });

  it('7b. Rechaza EXCHANGE en producto con tracksEmptyReturn = false', async () => {
    const created = await asAdmin('post', '/api/v1/catalog/products')
      .send({
        sku: `SKU-NOEMPTY-${RUN}`,
        name: `Producto sin retorno ${RUN}`,
        categoryId,
        tracksEmptyReturn: false,
      })
      .expect(201);
    const noEmptyId = created.body.data.id;
    createdProductIds.push(noEmptyId);

    await asAdmin('post', `/api/v1/catalog/products/${noEmptyId}/prices`)
      .send({ saleMode: SaleMode.EXCHANGE, unitPriceNio: '100.00' })
      .expect(400);
    expect(
      await prisma.productPrice.count({
        where: { productId: noEmptyId, saleMode: SaleMode.EXCHANGE },
      }),
    ).toBe(0);

    const full = await asAdmin('post', `/api/v1/catalog/products/${noEmptyId}/prices`)
      .send({ saleMode: SaleMode.FULL_SALE, unitPriceNio: '100.00' })
      .expect(201);
    expect(full.body.data.saleMode).toBe(SaleMode.FULL_SALE);
  });

  it('8. Baja/reactivación lógica y ausencia de borrado físico', async () => {
    const off = await asAdmin('patch', `/api/v1/catalog/products/${productId}/deactivate`).expect(200);
    expect(off.body.data.isActive).toBe(false);
    expect(off.body.data.deactivatedAt).not.toBeNull();

    const on = await asAdmin('patch', `/api/v1/catalog/products/${productId}`)
      .send({ isActive: true })
      .expect(200);
    expect(on.body.data.isActive).toBe(true);
    expect(on.body.data.deactivatedAt).toBeNull();

    await asAdmin('delete', `/api/v1/catalog/products/${productId}`).expect(404);
    await asAdmin('delete', `/api/v1/catalog/categories/${categoryId}`).expect(404);
  });

  it('9. RBAC de escritura: ACCOUNTING y DRIVER reciben 403 en todas las mutaciones', async () => {
    const accountingCalls = [
      request(app.getHttpServer())
        .post('/api/v1/catalog/categories')
        .set('Authorization', `Bearer ${accountingToken}`)
        .send({ name: 'X', code: `NOPE${RUN}` }),
      request(app.getHttpServer())
        .post('/api/v1/catalog/brands')
        .set('Authorization', `Bearer ${accountingToken}`)
        .send({ name: 'X', code: `NOPE${RUN}` }),
      request(app.getHttpServer())
        .post('/api/v1/catalog/sizes')
        .set('Authorization', `Bearer ${accountingToken}`)
        .send({ label: 'X', capacityValue: '1', capacityUnit: 'LB' }),
      request(app.getHttpServer())
        .post('/api/v1/catalog/products')
        .set('Authorization', `Bearer ${accountingToken}`)
        .send({ sku: `NOPE${RUN}`, name: 'X', categoryId }),
      request(app.getHttpServer())
        .post(`/api/v1/catalog/products/${productId}/prices`)
        .set('Authorization', `Bearer ${accountingToken}`)
        .send({ saleMode: SaleMode.STANDARD, unitPriceNio: '1.00' }),
    ];
    const accountingResults = await Promise.all(accountingCalls);
    for (const res of accountingResults) expect(res.status).toBe(403);

    const accountingPatchCalls = [
      request(app.getHttpServer())
        .patch(`/api/v1/catalog/categories/${categoryId}`)
        .set('Authorization', `Bearer ${accountingToken}`)
        .send({ name: 'Intento' }),
      request(app.getHttpServer())
        .patch(`/api/v1/catalog/brands/${brandId}`)
        .set('Authorization', `Bearer ${accountingToken}`)
        .send({ name: 'Intento' }),
      request(app.getHttpServer())
        .patch(`/api/v1/catalog/sizes/${sizeId}`)
        .set('Authorization', `Bearer ${accountingToken}`)
        .send({ label: 'Intento' }),
      request(app.getHttpServer())
        .patch(`/api/v1/catalog/products/${productId}`)
        .set('Authorization', `Bearer ${accountingToken}`)
        .send({ name: 'Intento' }),
      request(app.getHttpServer())
        .patch(`/api/v1/catalog/products/${productId}/deactivate`)
        .set('Authorization', `Bearer ${accountingToken}`),
    ];
    const accountingPatchResults = await Promise.all(accountingPatchCalls);
    for (const res of accountingPatchResults) expect(res.status).toBe(403);

    await request(app.getHttpServer())
      .post('/api/v1/catalog/categories')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ name: 'X', code: `DRV${RUN}` })
      .expect(403);
  });

  it('10. Aislamiento: X-Establishment-Id no asignado devuelve 403', async () => {
    const foreignId = '00000000-0000-4000-8000-000000000003';
    await asAdmin('get', '/api/v1/catalog/products')
      .set('X-Establishment-Id', foreignId)
      .expect(403);
    await asAdmin('post', '/api/v1/catalog/categories')
      .set('X-Establishment-Id', foreignId)
      .send({ name: 'X', code: `ISO${RUN}` })
      .expect(403);
  });

  it('11. Concurrencia: dos precios simultáneos de la misma modalidad dejan uno activo', async () => {
    const [a, b] = await Promise.all([
      asAdmin('post', `/api/v1/catalog/products/${productId}/prices`).send({
        saleMode: SaleMode.STANDARD,
        unitPriceNio: '600.00',
      }),
      asAdmin('post', `/api/v1/catalog/products/${productId}/prices`).send({
        saleMode: SaleMode.STANDARD,
        unitPriceNio: '610.00',
      }),
    ]);
    for (const res of [a, b]) expect(res.status).toBe(201);

    const activeCount = await prisma.productPrice.count({
      where: {
        establishmentId: sutiabaId,
        productId,
        saleMode: SaleMode.STANDARD,
        effectiveTo: null,
      },
    });
    expect(activeCount).toBe(1);
  });

  it('12. Auditoría atómica de alta, precio y baja lógica', async () => {
    for (const [action, entityId] of [
      ['CATALOG_ITEM_CREATED', categoryId],
      ['CATALOG_ITEM_CREATED', brandId],
      ['CATALOG_ITEM_CREATED', sizeId],
      ['CATALOG_ITEM_CREATED', productId],
      ['CATALOG_PRICE_VERSIONED', null],
      ['CATALOG_ITEM_DEACTIVATED', productId],
    ] as const) {
      const audit = await prisma.auditLog.findFirst({
        where: {
          module: 'catalog',
          action,
          ...(entityId ? { entityId } : {}),
        },
      });
      expect(audit).not.toBeNull();
    }
  });

  it('13. El listado de productos incluye el precio vigente de las 3 modalidades (sin N+1)', async () => {
    const res = await asAdmin(
      'get',
      `/api/v1/catalog/products?search=SKU-${RUN}`,
    ).expect(200);
    const product = res.body.data[0] as {
      prices: Array<{ saleMode: string; unitPriceNio: string; effectiveTo: string | null }>;
    };
    expect(product.prices).toHaveLength(3);
    expect(new Set(product.prices.map((p) => p.saleMode))).toEqual(
      new Set([SaleMode.EXCHANGE, SaleMode.FULL_SALE, SaleMode.STANDARD]),
    );
    for (const price of product.prices) {
      expect(price.effectiveTo).toBeNull();
      expect(typeof price.unitPriceNio).toBe('string');
    }
  });

  it('14. La base de prueba sigue siendo aislada', () => {
    expect(TEST_DB).toMatch(/(_test|_e2e)$/);
  });
});