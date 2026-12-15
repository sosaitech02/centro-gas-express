import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { Prisma, PrismaClient, SaleMode, UserRole } from '@prisma/client';

const prisma = new PrismaClient();

const ORG_ID = '00000000-0000-4000-8000-000000000001';

async function main() {
  console.log('Iniciando seed idempotente de Centro Gas Express — Sutiaba...');

  // 1. Organización raíz
  const org = await prisma.organization.upsert({
    where: { id: ORG_ID },
    update: { name: 'Centro Gas Express', isActive: true },
    create: {
      id: ORG_ID,
      name: 'Centro Gas Express',
      legalName: null,
      isActive: true,
    },
  });

  // 2. Establecimiento inicial: Centro Gas Express Sutiaba
  const sutiaba = await prisma.establishment.upsert({
    where: { code: 'CGE-SUTIABA' },
    update: {
      name: 'Centro Gas Express — Sutiaba',
      slug: 'sutiaba',
      isActive: true,
    },
    create: {
      organizationId: org.id,
      code: 'CGE-SUTIABA',
      name: 'Centro Gas Express — Sutiaba',
      slug: 'sutiaba',
      isActive: true,
    },
  });

  // 3. Usuarios locales de prueba (3 roles oficiales, contraseñas hasheadas bcrypt costo 12)
  const devPasswordHashes = {
    admin: await bcrypt.hash('CgeAdmin2026!', 12),
    accounting: await bcrypt.hash('CgeContab2026!', 12),
    driver: await bcrypt.hash('CgeMoto2026!', 12),
  };

  const adminUser = await prisma.user.upsert({
    where: { username: 'admin.sutiaba' },
    update: {
      fullName: 'María López',
      role: UserRole.GENERAL_ADMIN,
      isActive: true,
    },
    create: {
      username: 'admin.sutiaba',
      email: 'admin@centrogasexpress.local',
      fullName: 'María López',
      passwordHash: devPasswordHashes.admin,
      role: UserRole.GENERAL_ADMIN,
      isActive: true,
      mustChangePassword: false,
    },
  });

  const accountingUser = await prisma.user.upsert({
    where: { username: 'contabilidad.sutiaba' },
    update: {
      fullName: 'Elena Vargas',
      role: UserRole.ACCOUNTING,
      isActive: true,
    },
    create: {
      username: 'contabilidad.sutiaba',
      email: 'contabilidad@centrogasexpress.local',
      fullName: 'Elena Vargas',
      passwordHash: devPasswordHashes.accounting,
      role: UserRole.ACCOUNTING,
      isActive: true,
      mustChangePassword: false,
      createdByUserId: adminUser.id,
    },
  });

  const driverUser = await prisma.user.upsert({
    where: { username: 'motorizado.sutiaba' },
    update: {
      fullName: 'Carlos Ruiz',
      role: UserRole.DRIVER,
      isActive: true,
    },
    create: {
      username: 'motorizado.sutiaba',
      email: 'motorizado@centrogasexpress.local',
      fullName: 'Carlos Ruiz',
      passwordHash: devPasswordHashes.driver,
      role: UserRole.DRIVER,
      isActive: true,
      mustChangePassword: false,
      createdByUserId: adminUser.id,
    },
  });

  for (const u of [adminUser, accountingUser, driverUser]) {
    await prisma.userEstablishment.upsert({
      where: {
        userId_establishmentId: {
          userId: u.id,
          establishmentId: sutiaba.id,
        },
      },
      update: { isDefault: true, isActive: true },
      create: {
        userId: u.id,
        establishmentId: sutiaba.id,
        isDefault: true,
        isActive: true,
      },
    });
  }

  // Perfil de Motorizado vinculado al usuario DRIVER
  await prisma.driver.upsert({
    where: { userId: driverUser.id },
    update: {
      driverCode: 'MOT-001',
      vehiclePlate: 'LE-40218',
      motoCylinderCapacity: 2,
      isActive: true,
    },
    create: {
      establishmentId: sutiaba.id,
      userId: driverUser.id,
      driverCode: 'MOT-001',
      vehiclePlate: 'LE-40218',
      motoCylinderCapacity: 2,
      isActive: true,
    },
  });

  // 4. Configuraciones iniciales (RF-CFG, PROP-OQ-004, PROP-OQ-006, DEC-010)
  await prisma.establishmentSetting.upsert({
    where: { establishmentId: sutiaba.id },
    update: {
      locationProbableThreshold: new Prisma.Decimal('0.8500'),
      locationSuggestedThreshold: new Prisma.Decimal('0.6000'),
      defaultCurrency: 'NIO',
      updatedByUserId: adminUser.id,
    },
    create: {
      establishmentId: sutiaba.id,
      locationProbableThreshold: new Prisma.Decimal('0.8500'),
      locationSuggestedThreshold: new Prisma.Decimal('0.6000'),
      defaultCurrency: 'NIO',
      updatedByUserId: adminUser.id,
    },
  });

  const activeCommissionRule = await prisma.commissionRule.findFirst({
    where: { establishmentId: sutiaba.id, effectiveTo: null },
  });
  if (!activeCommissionRule) {
    await prisma.commissionRule.create({
      data: {
        establishmentId: sutiaba.id,
        rate: new Prisma.Decimal('0.1000'),
        splitPolicy: 'EQUAL_50_50',
        defaultTwoDriverWeights: { PRINCIPAL: 0.5, SUPPORT: 0.5 },
        createdByUserId: adminUser.id,
      },
    });
  }

  const activeExchangeRate = await prisma.exchangeRate.findFirst({
    where: {
      establishmentId: sutiaba.id,
      fromCurrency: 'USD',
      toCurrency: 'NIO',
      effectiveTo: null,
    },
  });
  if (!activeExchangeRate) {
    await prisma.exchangeRate.create({
      data: {
        establishmentId: sutiaba.id,
        fromCurrency: 'USD',
        toCurrency: 'NIO',
        rate: new Prisma.Decimal('36.6200'),
        createdByUserId: adminUser.id,
      },
    });
  }

  // 5. Catálogo base de Sutiaba (Categorías, Marcas, Tamaños, Productos y Precios)
  const categoriesData = [
    { code: 'CILINDRO_GAS', name: 'Cilindro de Gas' },
    { code: 'AGUA', name: 'Garrafón de Agua' },
    { code: 'ACCESORIO', name: 'Accesorios' },
  ];
  const categories: Record<string, string> = {};
  for (const c of categoriesData) {
    const rec = await prisma.productCategory.upsert({
      where: { establishmentId_code: { establishmentId: sutiaba.id, code: c.code } },
      update: { name: c.name, isActive: true },
      create: { establishmentId: sutiaba.id, code: c.code, name: c.name, isActive: true },
    });
    categories[c.code] = rec.id;
  }

  const brandsData = [
    { code: 'TROPIGAS', name: 'TropiGas', colorName: 'Naranja', colorHex: '#EA580C' },
    { code: 'GAS_Z', name: 'Gas Z', colorName: 'Amarillo Ocre', colorHex: '#CA8A04' },
    { code: 'PETROGAS', name: 'PetroGas', colorName: 'Azul Cielo', colorHex: '#0284C7' },
    { code: 'ESO', name: 'ESO', colorName: 'Verde', colorHex: '#16A34A' },
    { code: 'GENERICA', name: 'Genérica', colorName: 'Acero', colorHex: '#475569' },
  ];
  const brands: Record<string, string> = {};
  for (const b of brandsData) {
    const rec = await prisma.brand.upsert({
      where: { establishmentId_code: { establishmentId: sutiaba.id, code: b.code } },
      update: {
        name: b.name,
        defaultColorName: b.colorName,
        defaultColorHex: b.colorHex,
        isActive: true,
      },
      create: {
        establishmentId: sutiaba.id,
        code: b.code,
        name: b.name,
        defaultColorName: b.colorName,
        defaultColorHex: b.colorHex,
        isActive: true,
      },
    });
    brands[b.code] = rec.id;
  }

  const sizesData = [
    { label: '10 lb', capacityValue: '10.00', capacityUnit: 'lb' },
    { label: '25 lb', capacityValue: '25.00', capacityUnit: 'lb' },
    { label: '100 lb', capacityValue: '100.00', capacityUnit: 'lb' },
    { label: '20 L', capacityValue: '20.00', capacityUnit: 'L' },
    { label: 'Estándar', capacityValue: '1.00', capacityUnit: 'unidad' },
  ];
  const sizes: Record<string, string> = {};
  for (const s of sizesData) {
    const rec = await prisma.productSize.upsert({
      where: { establishmentId_label: { establishmentId: sutiaba.id, label: s.label } },
      update: {
        capacityValue: new Prisma.Decimal(s.capacityValue),
        capacityUnit: s.capacityUnit,
        isActive: true,
      },
      create: {
        establishmentId: sutiaba.id,
        label: s.label,
        capacityValue: new Prisma.Decimal(s.capacityValue),
        capacityUnit: s.capacityUnit,
        isActive: true,
      },
    });
    sizes[s.label] = rec.id;
  }

  const productsData: Array<{
    sku: string;
    name: string;
    categoryCode: string;
    brandCode: string;
    sizeLabel: string;
    isCommissionable: boolean;
    tracksEmptyReturn: boolean;
    consumesMotoCapacity: boolean;
    prices: Array<{ mode: SaleMode; priceNio: string }>;
  }> = [
    {
      sku: 'GAS-TG-25',
      name: 'Cilindro TropiGas 25 lb',
      categoryCode: 'CILINDRO_GAS',
      brandCode: 'TROPIGAS',
      sizeLabel: '25 lb',
      isCommissionable: true,
      tracksEmptyReturn: true,
      consumesMotoCapacity: true,
      prices: [
        { mode: SaleMode.EXCHANGE, priceNio: '500.00' },
        { mode: SaleMode.FULL_SALE, priceNio: '1450.00' },
      ],
    },
    {
      sku: 'GAS-TG-10',
      name: 'Cilindro TropiGas 10 lb',
      categoryCode: 'CILINDRO_GAS',
      brandCode: 'TROPIGAS',
      sizeLabel: '10 lb',
      isCommissionable: true,
      tracksEmptyReturn: true,
      consumesMotoCapacity: true,
      prices: [
        { mode: SaleMode.EXCHANGE, priceNio: '230.00' },
        { mode: SaleMode.FULL_SALE, priceNio: '850.00' },
      ],
    },
    {
      sku: 'GAS-GZ-25',
      name: 'Cilindro Gas Z 25 lb',
      categoryCode: 'CILINDRO_GAS',
      brandCode: 'GAS_Z',
      sizeLabel: '25 lb',
      isCommissionable: true,
      tracksEmptyReturn: true,
      consumesMotoCapacity: true,
      prices: [
        { mode: SaleMode.EXCHANGE, priceNio: '490.00' },
        { mode: SaleMode.FULL_SALE, priceNio: '1420.00' },
      ],
    },
    {
      sku: 'GAS-PG-25',
      name: 'Cilindro PetroGas 25 lb',
      categoryCode: 'CILINDRO_GAS',
      brandCode: 'PETROGAS',
      sizeLabel: '25 lb',
      isCommissionable: true,
      tracksEmptyReturn: true,
      consumesMotoCapacity: true,
      prices: [
        { mode: SaleMode.EXCHANGE, priceNio: '495.00' },
        { mode: SaleMode.FULL_SALE, priceNio: '1440.00' },
      ],
    },
    {
      sku: 'GAS-ESO-100',
      name: 'Cilindro ESO 100 lb',
      categoryCode: 'CILINDRO_GAS',
      brandCode: 'ESO',
      sizeLabel: '100 lb',
      isCommissionable: true,
      tracksEmptyReturn: true,
      consumesMotoCapacity: true,
      prices: [
        { mode: SaleMode.EXCHANGE, priceNio: '2100.00' },
        { mode: SaleMode.FULL_SALE, priceNio: '4800.00' },
      ],
    },
    {
      sku: 'AGUA-GEN-20L',
      name: 'Garrafón de Agua 20 L',
      categoryCode: 'AGUA',
      brandCode: 'GENERICA',
      sizeLabel: '20 L',
      isCommissionable: false,
      tracksEmptyReturn: false,
      consumesMotoCapacity: false,
      prices: [{ mode: SaleMode.STANDARD, priceNio: '65.00' }],
    },
    {
      sku: 'ACC-GEN-VALV',
      name: 'Válvula estándar para cilindro',
      categoryCode: 'ACCESORIO',
      brandCode: 'GENERICA',
      sizeLabel: 'Estándar',
      isCommissionable: false,
      tracksEmptyReturn: false,
      consumesMotoCapacity: false,
      prices: [{ mode: SaleMode.STANDARD, priceNio: '180.00' }],
    },
  ];

  for (const p of productsData) {
    const prod = await prisma.product.upsert({
      where: { establishmentId_sku: { establishmentId: sutiaba.id, sku: p.sku } },
      update: {
        name: p.name,
        isCommissionable: p.isCommissionable,
        tracksEmptyReturn: p.tracksEmptyReturn,
        consumesMotoCapacity: p.consumesMotoCapacity,
        isActive: true,
      },
      create: {
        establishmentId: sutiaba.id,
        sku: p.sku,
        name: p.name,
        categoryId: categories[p.categoryCode],
        brandId: brands[p.brandCode],
        sizeId: sizes[p.sizeLabel],
        isCommissionable: p.isCommissionable,
        tracksEmptyReturn: p.tracksEmptyReturn,
        consumesMotoCapacity: p.consumesMotoCapacity,
        isActive: true,
      },
    });

    for (const pr of p.prices) {
      const existingPrice = await prisma.productPrice.findFirst({
        where: {
          establishmentId: sutiaba.id,
          productId: prod.id,
          saleMode: pr.mode,
          effectiveTo: null,
        },
      });
      if (!existingPrice) {
        await prisma.productPrice.create({
          data: {
            establishmentId: sutiaba.id,
            productId: prod.id,
            saleMode: pr.mode,
            unitPriceNio: new Prisma.Decimal(pr.priceNio),
            createdByUserId: adminUser.id,
          },
        });
      }
    }
  }

  // 6. Barrios base de León
  const neighborhoodsData = [
    { name: 'Sutiaba', normalizedName: 'sutiaba', aliases: ['Subtiava', 'Barrio Sutiaba'] },
    { name: 'Guadalupe', normalizedName: 'guadalupe', aliases: ['Barrio Guadalupe'] },
    { name: 'Laborío', normalizedName: 'laborio', aliases: ['El Laborío', 'Barrio Laborío'] },
    { name: 'San Felipe', normalizedName: 'san felipe', aliases: ['Barrio San Felipe'] },
    { name: 'El Calvario', normalizedName: 'el calvario', aliases: ['Calvario'] },
  ];
  for (const n of neighborhoodsData) {
    await prisma.neighborhood.upsert({
      where: {
        establishmentId_normalizedName: {
          establishmentId: sutiaba.id,
          normalizedName: n.normalizedName,
        },
      },
      update: { name: n.name, aliases: n.aliases, municipality: 'León', isActive: true },
      create: {
        establishmentId: sutiaba.id,
        name: n.name,
        normalizedName: n.normalizedName,
        municipality: 'León',
        aliases: n.aliases,
        isActive: true,
      },
    });
  }

  // 7. Caja registradora principal de Sutiaba
  await prisma.cashRegister.upsert({
    where: {
      establishmentId_code: {
        establishmentId: sutiaba.id,
        code: 'CAJA-SUTIABA-01',
      },
    },
    update: { name: 'Caja Principal Sutiaba', isActive: true },
    create: {
      establishmentId: sutiaba.id,
      code: 'CAJA-SUTIABA-01',
      name: 'Caja Principal Sutiaba',
      isActive: true,
    },
  });

  console.log('Seed idempotente completado con éxito para Centro Gas Express — Sutiaba.');
}

main()
  .catch((err) => {
    console.error('Error ejecutando seed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
