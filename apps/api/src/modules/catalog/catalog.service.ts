import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, SaleMode } from '@prisma/client';
import type { AuthenticatedUser } from '../../common/types/auth.types';
import { parseExactDecimal } from '../../common/utils/decimal.util';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type {
  CreateBrandDto,
  ListBrandsQueryDto,
  UpdateBrandDto,
} from './dto/brand.dto';
import type {
  CreateCategoryDto,
  ListCategoriesQueryDto,
  UpdateCategoryDto,
} from './dto/category.dto';
import type { ListPricesQueryDto, VersionPriceDto } from './dto/price.dto';
import type {
  CreateProductDto,
  ListProductsQueryDto,
  UpdateProductDto,
} from './dto/product.dto';
import type { CreateSizeDto, ListSizesQueryDto, UpdateSizeDto } from './dto/size.dto';

export interface CatalogRequestMeta {
  requestId: string;
  ipAddress?: string;
  userAgent?: string;
}

const CATEGORY_SELECT = {
  id: true,
  name: true,
  code: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ProductCategorySelect;

const BRAND_SELECT = {
  id: true,
  name: true,
  code: true,
  defaultColorName: true,
  defaultColorHex: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.BrandSelect;

const SIZE_SELECT = {
  id: true,
  label: true,
  capacityValue: true,
  capacityUnit: true,
  isActive: true,
  createdAt: true,
} satisfies Prisma.ProductSizeSelect;

const PRICE_SELECT = {
  id: true,
  saleMode: true,
  unitPriceNio: true,
  effectiveFrom: true,
  effectiveTo: true,
  createdAt: true,
  createdByUser: { select: { id: true, username: true, fullName: true } },
} satisfies Prisma.ProductPriceSelect;

const PRODUCT_SELECT = {
  id: true,
  sku: true,
  name: true,
  colorOverride: true,
  isCommissionable: true,
  tracksEmptyReturn: true,
  consumesMotoCapacity: true,
  isActive: true,
  deactivatedAt: true,
  createdAt: true,
  updatedAt: true,
  category: { select: { id: true, name: true, code: true, isActive: true } },
  brand: {
    select: {
      id: true,
      name: true,
      code: true,
      defaultColorName: true,
      defaultColorHex: true,
      isActive: true,
    },
  },
  size: {
    select: {
      id: true,
      label: true,
      capacityValue: true,
      capacityUnit: true,
      isActive: true,
    },
  },
  prices: {
    where: { effectiveTo: null },
    select: PRICE_SELECT,
    orderBy: { effectiveFrom: 'desc' },
  },
} satisfies Prisma.ProductSelect;

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ==========================================================================
  // Categorías
  // ==========================================================================
  async listCategories(establishmentId: string, query: ListCategoriesQueryDto) {
    const where: Prisma.ProductCategoryWhereInput = { establishmentId };
    if (query.isActive !== undefined) where.isActive = query.isActive;
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { code: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.productCategory.count({ where }),
      this.prisma.productCategory.findMany({
        where,
        select: CATEGORY_SELECT,
        orderBy: [{ [query.sortBy]: query.sortOrder }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);

    return this.paginated(rows, total, query.page, query.limit);
  }

  async createCategory(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: CreateCategoryDto,
    meta: CatalogRequestMeta,
  ) {
    return this.withUniqueConflict(
      'CATEGORY_CODE_TAKEN',
      'Ya existe una categoría con ese código en el establecimiento.',
      async () => {
        const row = await this.prisma.$transaction(async (tx) => {
          const created = await tx.productCategory.create({
            data: {
              establishmentId,
              name: dto.name,
              code: dto.code,
              isActive: dto.isActive ?? true,
            },
            select: CATEGORY_SELECT,
          });
          await this.auditRecord(tx, {
            actor,
            establishmentId,
            entityType: 'product_category',
            entityId: created.id,
            action: 'CATALOG_ITEM_CREATED',
            afterData: this.categorySnapshot(created),
            meta,
          });
          return created;
        });
        return { data: row };
      },
    );
  }

  async updateCategory(
    actor: AuthenticatedUser,
    establishmentId: string,
    id: string,
    dto: UpdateCategoryDto,
    meta: CatalogRequestMeta,
  ) {
    this.assertHasFields(dto);
    return this.withUniqueConflict(
      'CATEGORY_CODE_TAKEN',
      'Ya existe una categoría con ese código en el establecimiento.',
      async () => {
        const row = await this.prisma.$transaction(async (tx) => {
          const current = await tx.productCategory.findFirst({
            where: { id, establishmentId },
            select: CATEGORY_SELECT,
          });
          if (!current) throw this.notFound('CATEGORY_NOT_FOUND', 'Categoría no encontrada.');

          const data: Prisma.ProductCategoryUncheckedUpdateInput = {};
          if (dto.name !== undefined) data.name = dto.name;
          if (dto.code !== undefined) data.code = dto.code;
          if (dto.isActive !== undefined) data.isActive = dto.isActive;

          const updated = await tx.productCategory.update({
            where: { id },
            data,
            select: CATEGORY_SELECT,
          });

          await this.auditRecord(tx, {
            actor,
            establishmentId,
            entityType: 'product_category',
            entityId: id,
            action:
              updated.isActive === false && current.isActive === true
                ? 'CATALOG_ITEM_DEACTIVATED'
                : 'CATALOG_ITEM_UPDATED',
            beforeData: this.categorySnapshot(current),
            afterData: this.categorySnapshot(updated),
            meta,
          });
          return updated;
        });
        return { data: row };
      },
    );
  }

  // ==========================================================================
  // Marcas
  // ==========================================================================
  async listBrands(establishmentId: string, query: ListBrandsQueryDto) {
    const where: Prisma.BrandWhereInput = { establishmentId };
    if (query.isActive !== undefined) where.isActive = query.isActive;
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { code: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.brand.count({ where }),
      this.prisma.brand.findMany({
        where,
        select: BRAND_SELECT,
        orderBy: [{ [query.sortBy]: query.sortOrder }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);

    return this.paginated(rows, total, query.page, query.limit);
  }

  async createBrand(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: CreateBrandDto,
    meta: CatalogRequestMeta,
  ) {
    return this.withUniqueConflict(
      'BRAND_CODE_TAKEN',
      'Ya existe una marca con ese código en el establecimiento.',
      async () => {
        const row = await this.prisma.$transaction(async (tx) => {
          const created = await tx.brand.create({
            data: {
              establishmentId,
              name: dto.name,
              code: dto.code,
              defaultColorName: dto.defaultColorName ?? null,
              defaultColorHex: dto.defaultColorHex ?? null,
              isActive: dto.isActive ?? true,
            },
            select: BRAND_SELECT,
          });
          await this.auditRecord(tx, {
            actor,
            establishmentId,
            entityType: 'brand',
            entityId: created.id,
            action: 'CATALOG_ITEM_CREATED',
            afterData: this.brandSnapshot(created),
            meta,
          });
          return created;
        });
        return { data: row };
      },
    );
  }

  async updateBrand(
    actor: AuthenticatedUser,
    establishmentId: string,
    id: string,
    dto: UpdateBrandDto,
    meta: CatalogRequestMeta,
  ) {
    this.assertHasFields(dto);
    return this.withUniqueConflict(
      'BRAND_CODE_TAKEN',
      'Ya existe una marca con ese código en el establecimiento.',
      async () => {
        const row = await this.prisma.$transaction(async (tx) => {
          const current = await tx.brand.findFirst({
            where: { id, establishmentId },
            select: BRAND_SELECT,
          });
          if (!current) throw this.notFound('BRAND_NOT_FOUND', 'Marca no encontrada.');

          const data: Prisma.BrandUncheckedUpdateInput = {};
          if (dto.name !== undefined) data.name = dto.name;
          if (dto.code !== undefined) data.code = dto.code;
          if (dto.defaultColorName !== undefined) {
            data.defaultColorName = dto.defaultColorName;
          }
          if (dto.defaultColorHex !== undefined) data.defaultColorHex = dto.defaultColorHex;
          if (dto.isActive !== undefined) data.isActive = dto.isActive;

          const updated = await tx.brand.update({
            where: { id },
            data,
            select: BRAND_SELECT,
          });

          await this.auditRecord(tx, {
            actor,
            establishmentId,
            entityType: 'brand',
            entityId: id,
            action:
              updated.isActive === false && current.isActive === true
                ? 'CATALOG_ITEM_DEACTIVATED'
                : 'CATALOG_ITEM_UPDATED',
            beforeData: this.brandSnapshot(current),
            afterData: this.brandSnapshot(updated),
            meta,
          });
          return updated;
        });
        return { data: row };
      },
    );
  }

  // ==========================================================================
  // Tamaños / presentaciones
  // ==========================================================================
  async listSizes(establishmentId: string, query: ListSizesQueryDto) {
    const where: Prisma.ProductSizeWhereInput = { establishmentId };
    if (query.isActive !== undefined) where.isActive = query.isActive;
    if (query.search) {
      where.label = { contains: query.search, mode: 'insensitive' };
    }

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.productSize.count({ where }),
      this.prisma.productSize.findMany({
        where,
        select: SIZE_SELECT,
        orderBy: [{ [query.sortBy]: query.sortOrder }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);

    return this.paginated(rows, total, query.page, query.limit);
  }

  async createSize(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: CreateSizeDto,
    meta: CatalogRequestMeta,
  ) {
    const capacityValue = parseExactDecimal(dto.capacityValue, {
      field: 'capacityValue',
      errorCode: 'INVALID_SIZE_CAPACITY',
      maxScale: 2,
      min: '0.01',
      max: '99999999.99',
    });

    return this.withUniqueConflict(
      'SIZE_LABEL_TAKEN',
      'Ya existe un tamaño con esa etiqueta en el establecimiento.',
      async () => {
        const row = await this.prisma.$transaction(async (tx) => {
          const created = await tx.productSize.create({
            data: {
              establishmentId,
              label: dto.label,
              capacityValue,
              capacityUnit: dto.capacityUnit,
              isActive: dto.isActive ?? true,
            },
            select: SIZE_SELECT,
          });
          await this.auditRecord(tx, {
            actor,
            establishmentId,
            entityType: 'product_size',
            entityId: created.id,
            action: 'CATALOG_ITEM_CREATED',
            afterData: this.sizeSnapshot(created),
            meta,
          });
          return created;
        });
        return { data: row };
      },
    );
  }

  async updateSize(
    actor: AuthenticatedUser,
    establishmentId: string,
    id: string,
    dto: UpdateSizeDto,
    meta: CatalogRequestMeta,
  ) {
    this.assertHasFields(dto);
    const capacityValue =
      dto.capacityValue !== undefined
        ? parseExactDecimal(dto.capacityValue, {
            field: 'capacityValue',
            errorCode: 'INVALID_SIZE_CAPACITY',
            maxScale: 2,
            min: '0.01',
            max: '99999999.99',
          })
        : undefined;

    return this.withUniqueConflict(
      'SIZE_LABEL_TAKEN',
      'Ya existe un tamaño con esa etiqueta en el establecimiento.',
      async () => {
        const row = await this.prisma.$transaction(async (tx) => {
          const current = await tx.productSize.findFirst({
            where: { id, establishmentId },
            select: SIZE_SELECT,
          });
          if (!current) throw this.notFound('SIZE_NOT_FOUND', 'Tamaño no encontrado.');

          const data: Prisma.ProductSizeUncheckedUpdateInput = {};
          if (dto.label !== undefined) data.label = dto.label;
          if (capacityValue !== undefined) data.capacityValue = capacityValue;
          if (dto.capacityUnit !== undefined) data.capacityUnit = dto.capacityUnit;
          if (dto.isActive !== undefined) data.isActive = dto.isActive;

          const updated = await tx.productSize.update({
            where: { id },
            data,
            select: SIZE_SELECT,
          });

          await this.auditRecord(tx, {
            actor,
            establishmentId,
            entityType: 'product_size',
            entityId: id,
            action:
              updated.isActive === false && current.isActive === true
                ? 'CATALOG_ITEM_DEACTIVATED'
                : 'CATALOG_ITEM_UPDATED',
            beforeData: this.sizeSnapshot(current),
            afterData: this.sizeSnapshot(updated),
            meta,
          });
          return updated;
        });
        return { data: row };
      },
    );
  }

  // ==========================================================================
  // Productos
  // ==========================================================================
  async listProducts(establishmentId: string, query: ListProductsQueryDto) {
    const where: Prisma.ProductWhereInput = { establishmentId };
    if (query.isActive !== undefined) where.isActive = query.isActive;
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.brandId) where.brandId = query.brandId;
    if (query.sizeId) where.sizeId = query.sizeId;
    if (query.isCommissionable !== undefined) {
      where.isCommissionable = query.isCommissionable;
    }
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { sku: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        select: PRODUCT_SELECT,
        orderBy: [{ [query.sortBy]: query.sortOrder }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);

    return this.paginated(rows, total, query.page, query.limit);
  }

  async createProduct(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: CreateProductDto,
    meta: CatalogRequestMeta,
  ) {
    return this.withUniqueConflict(
      'PRODUCT_SKU_TAKEN',
      'Ya existe un producto con ese SKU en el establecimiento.',
      async () => {
        const row = await this.prisma.$transaction(async (tx) => {
          await this.assertCategoryAvailable(tx, establishmentId, dto.categoryId);
          if (dto.brandId) {
            await this.assertBrandAvailable(tx, establishmentId, dto.brandId);
          }
          if (dto.sizeId) {
            await this.assertSizeAvailable(tx, establishmentId, dto.sizeId);
          }

          const created = await tx.product.create({
            data: {
              establishmentId,
              sku: dto.sku,
              name: dto.name,
              categoryId: dto.categoryId,
              brandId: dto.brandId ?? null,
              sizeId: dto.sizeId ?? null,
              colorOverride: dto.colorOverride ?? null,
              isCommissionable: dto.isCommissionable ?? false,
              tracksEmptyReturn: dto.tracksEmptyReturn ?? false,
              consumesMotoCapacity: dto.consumesMotoCapacity ?? false,
              isActive: dto.isActive ?? true,
            },
            select: PRODUCT_SELECT,
          });

          await this.auditRecord(tx, {
            actor,
            establishmentId,
            entityType: 'product',
            entityId: created.id,
            action: 'CATALOG_ITEM_CREATED',
            afterData: this.productSnapshot(created),
            meta,
          });
          return created;
        });
        return { data: row };
      },
    );
  }

  async updateProduct(
    actor: AuthenticatedUser,
    establishmentId: string,
    id: string,
    dto: UpdateProductDto,
    meta: CatalogRequestMeta,
  ) {
    this.assertHasFields(dto);
    return this.withUniqueConflict(
      'PRODUCT_SKU_TAKEN',
      'Ya existe un producto con ese SKU en el establecimiento.',
      async () => {
        const row = await this.prisma.$transaction(async (tx) => {
          const current = await tx.product.findFirst({
            where: { id, establishmentId },
            select: PRODUCT_SELECT,
          });
          if (!current) throw this.notFound('PRODUCT_NOT_FOUND', 'Producto no encontrado.');

          if (dto.categoryId !== undefined) {
            await this.assertCategoryAvailable(tx, establishmentId, dto.categoryId);
          }
          if (dto.brandId !== undefined && dto.brandId !== null) {
            await this.assertBrandAvailable(tx, establishmentId, dto.brandId);
          }
          if (dto.sizeId !== undefined && dto.sizeId !== null) {
            await this.assertSizeAvailable(tx, establishmentId, dto.sizeId);
          }

          const data: Prisma.ProductUncheckedUpdateInput = {};
          if (dto.sku !== undefined) data.sku = dto.sku;
          if (dto.name !== undefined) data.name = dto.name;
          if (dto.categoryId !== undefined) data.categoryId = dto.categoryId;
          if (dto.brandId !== undefined) data.brandId = dto.brandId;
          if (dto.sizeId !== undefined) data.sizeId = dto.sizeId;
          if (dto.colorOverride !== undefined) data.colorOverride = dto.colorOverride;
          if (dto.isCommissionable !== undefined) {
            data.isCommissionable = dto.isCommissionable;
          }
          if (dto.tracksEmptyReturn !== undefined) {
            data.tracksEmptyReturn = dto.tracksEmptyReturn;
          }
          if (dto.consumesMotoCapacity !== undefined) {
            data.consumesMotoCapacity = dto.consumesMotoCapacity;
          }
          if (dto.isActive !== undefined) {
            data.isActive = dto.isActive;
            if (dto.isActive === true && current.isActive === false) {
              data.deactivatedAt = null;
            } else if (dto.isActive === false && current.isActive === true) {
              data.deactivatedAt = new Date();
            }
          }

          const updated = await tx.product.update({
            where: { id },
            data,
            select: PRODUCT_SELECT,
          });

          await this.auditRecord(tx, {
            actor,
            establishmentId,
            entityType: 'product',
            entityId: id,
            action:
              updated.isActive === false && current.isActive === true
                ? 'CATALOG_ITEM_DEACTIVATED'
                : 'CATALOG_ITEM_UPDATED',
            beforeData: this.productSnapshot(current),
            afterData: this.productSnapshot(updated),
            meta,
          });
          return updated;
        });
        return { data: row };
      },
    );
  }

  async deactivateProduct(
    actor: AuthenticatedUser,
    establishmentId: string,
    id: string,
    meta: CatalogRequestMeta,
  ) {
    const row = await this.prisma.$transaction(async (tx) => {
      const current = await tx.product.findFirst({
        where: { id, establishmentId },
        select: PRODUCT_SELECT,
      });
      if (!current) throw this.notFound('PRODUCT_NOT_FOUND', 'Producto no encontrado.');

      if (!current.isActive) {
        return current;
      }

      const updated = await tx.product.update({
        where: { id },
        data: { isActive: false, deactivatedAt: new Date() },
        select: PRODUCT_SELECT,
      });

      await this.auditRecord(tx, {
        actor,
        establishmentId,
        entityType: 'product',
        entityId: id,
        action: 'CATALOG_ITEM_DEACTIVATED',
        beforeData: this.productSnapshot(current),
        afterData: this.productSnapshot(updated),
        meta,
      });
      return updated;
    });

    return { data: row };
  }

  // ==========================================================================
  // Precios versionados por modalidad
  // ==========================================================================
  async listProductPrices(
    establishmentId: string,
    productId: string,
    query: ListPricesQueryDto,
  ) {
    await this.getProductOrThrow(establishmentId, productId);

    const where: Prisma.ProductPriceWhereInput = { establishmentId, productId };
    if (query.saleMode) where.saleMode = query.saleMode;

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.productPrice.count({ where }),
      this.prisma.productPrice.findMany({
        where,
        select: PRICE_SELECT,
        orderBy: [{ effectiveFrom: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);

    return this.paginated(rows, total, query.page, query.limit);
  }

  async versionProductPrice(
    actor: AuthenticatedUser,
    establishmentId: string,
    productId: string,
    dto: VersionPriceDto,
    meta: CatalogRequestMeta,
  ) {
    const unitPriceNio = parseExactDecimal(dto.unitPriceNio, {
      field: 'unitPriceNio',
      errorCode: 'INVALID_PRODUCT_PRICE',
      maxScale: 2,
      min: '0',
      max: '9999999999.99',
    });

    return this.withUniqueConflict(
      'PRODUCT_PRICE_CONFLICT',
      'Otro precio para esta modalidad fue registrado simultáneamente. Recarga e intenta de nuevo.',
      async () => {
        const row = await this.prisma.$transaction(async (tx) => {
          // Bloqueo determinista sobre la fila del producto (siempre existe),
          // serializando la misma combinación producto/modalidad incluso sin precio activo.
          const locked = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id FROM products
            WHERE establishment_id = CAST(${establishmentId} AS uuid)
              AND id = CAST(${productId} AS uuid)
            FOR UPDATE
          `;
          if (locked.length === 0) {
            throw this.notFound('PRODUCT_NOT_FOUND', 'Producto no encontrado.');
          }

          const current = await tx.product.findUniqueOrThrow({
            where: { id: productId },
            select: { id: true, sku: true, name: true, tracksEmptyReturn: true },
          });

          // Coherencia EXCHANGE ↔ retorno de envase: no se puede fijar precio de
          // intercambio en un producto que no rastrea el retorno del vacío.
          if (dto.saleMode === SaleMode.EXCHANGE && !current.tracksEmptyReturn) {
            throw new BadRequestException({
              errorCode: 'EXCHANGE_REQUIRES_EMPTY_RETURN',
              message:
                'La modalidad EXCHANGE requiere que el producto tenga tracksEmptyReturn = true.',
            });
          }

          const active = await tx.productPrice.findFirst({
            where: {
              establishmentId,
              productId,
              saleMode: dto.saleMode,
              effectiveTo: null,
            },
            orderBy: { effectiveFrom: 'desc' },
          });

          const now = new Date();
          if (active) {
            await tx.productPrice.update({
              where: { id: active.id },
              data: { effectiveTo: now },
            });
          }

          const created = await tx.productPrice.create({
            data: {
              establishmentId,
              productId,
              saleMode: dto.saleMode,
              unitPriceNio,
              createdByUserId: actor.id,
            },
            select: PRICE_SELECT,
          });

          await this.auditRecord(tx, {
            actor,
            establishmentId,
            entityType: 'product_price',
            entityId: created.id,
            action: 'CATALOG_PRICE_VERSIONED',
            beforeData: active
              ? {
                  productId,
                  saleMode: active.saleMode,
                  unitPriceNio: active.unitPriceNio.toString(),
                  effectiveFrom: active.effectiveFrom.toISOString(),
                  effectiveTo: null,
                }
              : undefined,
            afterData: {
              productId,
              sku: current.sku,
              saleMode: created.saleMode,
              unitPriceNio: created.unitPriceNio.toString(),
              effectiveFrom: created.effectiveFrom.toISOString(),
              effectiveTo: null,
            },
            meta,
          });

          return created;
        });
        return { data: row };
      },
    );
  }

  // ==========================================================================
  // Helpers
  // ==========================================================================
  private paginated<T>(data: T[], total: number, page: number, limit: number) {
    return {
      data,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  private async getProductOrThrow(establishmentId: string, productId: string) {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, establishmentId },
      select: { id: true },
    });
    if (!product) throw this.notFound('PRODUCT_NOT_FOUND', 'Producto no encontrado.');
    return product;
  }

  private async assertCategoryAvailable(
    tx: Prisma.TransactionClient,
    establishmentId: string,
    categoryId: string,
  ): Promise<void> {
    const row = await tx.productCategory.findFirst({
      where: { id: categoryId, establishmentId, isActive: true },
      select: { id: true },
    });
    if (!row) {
      throw new BadRequestException({
        errorCode: 'CATEGORY_NOT_AVAILABLE',
        message: 'La categoría no existe, está inactiva o pertenece a otro establecimiento.',
      });
    }
  }

  private async assertBrandAvailable(
    tx: Prisma.TransactionClient,
    establishmentId: string,
    brandId: string,
  ): Promise<void> {
    const row = await tx.brand.findFirst({
      where: { id: brandId, establishmentId, isActive: true },
      select: { id: true },
    });
    if (!row) {
      throw new BadRequestException({
        errorCode: 'BRAND_NOT_AVAILABLE',
        message: 'La marca no existe, está inactiva o pertenece a otro establecimiento.',
      });
    }
  }

  private async assertSizeAvailable(
    tx: Prisma.TransactionClient,
    establishmentId: string,
    sizeId: string,
  ): Promise<void> {
    const row = await tx.productSize.findFirst({
      where: { id: sizeId, establishmentId, isActive: true },
      select: { id: true },
    });
    if (!row) {
      throw new BadRequestException({
        errorCode: 'SIZE_NOT_AVAILABLE',
        message: 'El tamaño no existe, está inactivo o pertenece a otro establecimiento.',
      });
    }
  }

  private assertHasFields(dto: object): void {
    const hasField = Object.values(dto).some((value) => value !== undefined);
    if (!hasField) {
      throw new BadRequestException({
        errorCode: 'EMPTY_UPDATE',
        message: 'Debes enviar al menos un campo a actualizar.',
      });
    }
  }

  private notFound(errorCode: string, message: string): NotFoundException {
    return new NotFoundException({ errorCode, message });
  }

  private async withUniqueConflict<T>(
    errorCode: string,
    message: string,
    fn: () => Promise<T>,
  ): Promise<T> {
    try {
      return await fn();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          throw new ConflictException({ errorCode, message });
        }
        if (error.code === 'P2034') {
          throw new ConflictException({
            errorCode: 'CONCURRENCY_CONFLICT',
            message:
              'La operación colisionó con otra escritura simultánea. Recarga e intenta de nuevo.',
          });
        }
      }
      throw error;
    }
  }

  private async auditRecord(
    tx: Prisma.TransactionClient,
    input: {
      actor: AuthenticatedUser;
      establishmentId: string;
      entityType: string;
      entityId: string;
      action: string;
      beforeData?: Prisma.InputJsonValue;
      afterData?: Prisma.InputJsonValue;
      meta: CatalogRequestMeta;
    },
  ): Promise<void> {
    await this.audit.record(
      {
        establishmentId: input.establishmentId,
        actorUserId: input.actor.id,
        actorRole: input.actor.role,
        module: 'catalog',
        entityType: input.entityType,
        entityId: input.entityId,
        action: input.action,
        beforeData: input.beforeData,
        afterData: input.afterData,
        metadata: {
          result: 'SUCCESS',
          ip: input.meta.ipAddress,
          userAgent: input.meta.userAgent,
        },
        requestId: input.meta.requestId,
      },
      tx,
    );
  }

  private categorySnapshot(row: {
    id: string;
    name: string;
    code: string;
    isActive: boolean;
  }): Prisma.InputJsonValue {
    return { id: row.id, name: row.name, code: row.code, isActive: row.isActive };
  }

  private brandSnapshot(row: {
    id: string;
    name: string;
    code: string;
    defaultColorName: string | null;
    defaultColorHex: string | null;
    isActive: boolean;
  }): Prisma.InputJsonValue {
    return {
      id: row.id,
      name: row.name,
      code: row.code,
      defaultColorName: row.defaultColorName,
      defaultColorHex: row.defaultColorHex,
      isActive: row.isActive,
    };
  }

  private sizeSnapshot(row: {
    id: string;
    label: string;
    capacityValue: Prisma.Decimal;
    capacityUnit: string;
    isActive: boolean;
  }): Prisma.InputJsonValue {
    return {
      id: row.id,
      label: row.label,
      capacityValue: row.capacityValue.toString(),
      capacityUnit: row.capacityUnit,
      isActive: row.isActive,
    };
  }

  private productSnapshot(row: {
    id: string;
    sku: string;
    name: string;
    isCommissionable: boolean;
    tracksEmptyReturn: boolean;
    consumesMotoCapacity: boolean;
    isActive: boolean;
    deactivatedAt: Date | null;
  }): Prisma.InputJsonValue {
    return {
      id: row.id,
      sku: row.sku,
      name: row.name,
      isCommissionable: row.isCommissionable,
      tracksEmptyReturn: row.tracksEmptyReturn,
      consumesMotoCapacity: row.consumesMotoCapacity,
      isActive: row.isActive,
      deactivatedAt: row.deactivatedAt ? row.deactivatedAt.toISOString() : null,
    };
  }
}