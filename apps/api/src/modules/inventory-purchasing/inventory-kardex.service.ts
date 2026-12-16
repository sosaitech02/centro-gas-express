import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  InventoryMovementType,
  Prisma,
  StockCondition,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { AuthenticatedUser } from '../../common/types/auth.types';
import { IdempotencyService } from '../../infrastructure/idempotency/idempotency.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type {
  CreateInventoryAdjustmentDto,
  ListInventoryBalancesQueryDto,
  ListInventoryKardexQueryDto,
} from './dto/inventory.dto';
import {
  STOCK_CONDITION_LABELS,
  parseStrictCalendarDate,
  sortWarehouseKeys,
  validateStockConditionForProduct,
  type InventoryRequestMeta,
} from './utils/inventory-purchasing.util';

export interface WarehouseMovementRequest {
  productId: string;
  productName: string;
  sku: string;
  tracksEmptyReturn: boolean;
  stockCondition: StockCondition;
  movementType: InventoryMovementType;
  quantityDelta: number;
  referenceType: string;
  referenceId: string;
  notes?: string | null;
}

export interface AppliedWarehouseMovement {
  id: string;
  productId: string;
  sku: string;
  productName: string;
  stockCondition: StockCondition;
  movementType: InventoryMovementType;
  quantityDelta: number;
  balanceBefore: number;
  balanceAfter: number;
  referenceType: string;
  referenceId: string;
  notes: string | null;
  createdAt: Date;
}

export interface ProductBalanceRowView {
  productId: string;
  sku: string;
  productName: string;
  categoryId: string;
  categoryName: string;
  categoryCode: string;
  brandId: string | null;
  brandName: string | null;
  brandColorName: string | null;
  brandColorHex: string | null;
  sizeId: string | null;
  sizeLabel: string | null;
  tracksEmptyReturn: boolean;
  consumesMotoCapacity: boolean;
  isActive: boolean;
  balances: {
    FULL: number;
    EMPTY: number;
    DAMAGED_LEAK: number;
    STANDARD: number;
  };
  primaryAvailable: number;
  isLowStock: boolean;
  updatedAt: Date | null;
}

export interface KardexMovementView {
  id: string;
  productId: string;
  sku: string;
  productName: string;
  brandName: string | null;
  brandColorHex: string | null;
  sizeLabel: string | null;
  tracksEmptyReturn: boolean;
  stockCondition: StockCondition;
  movementType: InventoryMovementType;
  quantityDelta: number;
  balanceBefore: number;
  balanceAfter: number;
  referenceType: string;
  referenceId: string;
  notes: string | null;
  createdBy: {
    id: string;
    fullName: string;
    role: string;
  };
  createdAt: Date;
}

const DEFAULT_LOW_STOCK_THRESHOLD = 5;

const KARDEX_SELECT = {
  id: true,
  productId: true,
  stockCondition: true,
  movementType: true,
  quantityDelta: true,
  balanceBefore: true,
  balanceAfter: true,
  referenceType: true,
  referenceId: true,
  notes: true,
  createdAt: true,
  product: {
    select: {
      sku: true,
      name: true,
      colorOverride: true,
      tracksEmptyReturn: true,
      brand: {
        select: {
          name: true,
          defaultColorHex: true,
        },
      },
      size: {
        select: { label: true },
      },
    },
  },
  createdByUser: {
    select: {
      id: true,
      fullName: true,
      role: true,
    },
  },
} satisfies Prisma.InventoryMovementSelect;

type SelectedKardexRow = Prisma.InventoryMovementGetPayload<{
  select: typeof KARDEX_SELECT;
}>;

@Injectable()
export class InventoryKardexService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Motor transaccional reutilizable de Kardex dual en almacén.
   * Adquiere bloqueos FOR UPDATE en orden determinista (productId ASC, stockCondition ASC)
   * y garantiza cero saldos negativos + historial inmutable en inventory_movements.
   */
  async applyWarehouseMovementsTx(
    tx: Prisma.TransactionClient,
    establishmentId: string,
    actorUserId: string,
    movements: WarehouseMovementRequest[],
  ): Promise<AppliedWarehouseMovement[]> {
    if (movements.length === 0) {
      return [];
    }

    // 1. Validar invariantes antes de bloquear
    for (const m of movements) {
      if (!Number.isInteger(m.quantityDelta) || m.quantityDelta === 0) {
        throw new BadRequestException({
          errorCode: 'INVALID_QUANTITY_DELTA',
          message: 'quantityDelta debe ser un entero distinto de cero.',
        });
      }
      validateStockConditionForProduct(
        m.productName,
        m.tracksEmptyReturn,
        m.stockCondition,
      );
    }

    // 2. Desduplicar y ordenar llaves (productId, stockCondition) para evitar deadlocks
    const uniqueKeyMap = new Map<
      string,
      { productId: string; stockCondition: StockCondition }
    >();
    for (const m of movements) {
      const k = `${m.productId}:${m.stockCondition}`;
      if (!uniqueKeyMap.has(k)) {
        uniqueKeyMap.set(k, {
          productId: m.productId,
          stockCondition: m.stockCondition,
        });
      }
    }
    const sortedKeys = sortWarehouseKeys(Array.from(uniqueKeyMap.values()));

    // 3. Upsert lock-safe + SELECT ... FOR UPDATE determinista
    const lockedBalances = new Map<string, { id: string; quantity: number }>();
    for (const key of sortedKeys) {
      await tx.$executeRaw`
        INSERT INTO inventory_balances (
          id,
          establishment_id,
          product_id,
          stock_condition,
          quantity,
          updated_at
        )
        VALUES (
          gen_random_uuid(),
          CAST(${establishmentId} AS uuid),
          CAST(${key.productId} AS uuid),
          CAST(${key.stockCondition} AS "StockCondition"),
          0,
          NOW()
        )
        ON CONFLICT (establishment_id, product_id, stock_condition) DO NOTHING
      `;

      const rows = await tx.$queryRaw<Array<{ id: string; quantity: number }>>`
        SELECT id, quantity
        FROM inventory_balances
        WHERE establishment_id = CAST(${establishmentId} AS uuid)
          AND product_id = CAST(${key.productId} AS uuid)
          AND stock_condition = CAST(${key.stockCondition} AS "StockCondition")
        FOR UPDATE
      `;

      if (rows.length === 0) {
        throw new ConflictException({
          errorCode: 'INVENTORY_LOCK_FAILED',
          message: 'No fue posible adquirir el bloqueo de inventario en almacén.',
        });
      }

      lockedBalances.set(`${key.productId}:${key.stockCondition}`, {
        id: rows[0].id,
        quantity: Number(rows[0].quantity),
      });
    }

    // 4. Aplicar movimientos en orden, validar >= 0 y registrar en Kardex inmutable
    const applied: AppliedWarehouseMovement[] = [];
    for (const m of movements) {
      const mapKey = `${m.productId}:${m.stockCondition}`;
      const state = lockedBalances.get(mapKey)!;
      const balanceBefore = state.quantity;
      const balanceAfter = balanceBefore + m.quantityDelta;

      if (balanceAfter < 0) {
        const required = Math.abs(m.quantityDelta);
        throw new ConflictException({
          errorCode: 'INSUFFICIENT_INVENTORY',
          message: `Existencia insuficiente de ${m.productName} (${STOCK_CONDITION_LABELS[m.stockCondition]}): disponible ${balanceBefore}, requerido ${required}.`,
          details: [
            {
              productId: m.productId,
              sku: m.sku,
              productName: m.productName,
              stockCondition: m.stockCondition,
              available: balanceBefore,
              required,
            },
          ],
        });
      }

      await tx.inventoryBalance.update({
        where: { id: state.id },
        data: { quantity: balanceAfter },
      });
      state.quantity = balanceAfter;

      const created = await tx.inventoryMovement.create({
        data: {
          establishmentId,
          productId: m.productId,
          stockCondition: m.stockCondition,
          movementType: m.movementType,
          quantityDelta: m.quantityDelta,
          balanceBefore,
          balanceAfter,
          referenceType: m.referenceType,
          referenceId: m.referenceId,
          notes: m.notes ?? null,
          createdByUserId: actorUserId,
        },
        select: {
          id: true,
          createdAt: true,
        },
      });

      applied.push({
        id: created.id,
        productId: m.productId,
        sku: m.sku,
        productName: m.productName,
        stockCondition: m.stockCondition,
        movementType: m.movementType,
        quantityDelta: m.quantityDelta,
        balanceBefore,
        balanceAfter,
        referenceType: m.referenceType,
        referenceId: m.referenceId,
        notes: m.notes ?? null,
        createdAt: created.createdAt,
      });
    }

    return applied;
  }

  async listBalances(
    establishmentId: string,
    query: ListInventoryBalancesQueryDto,
  ) {
    const lowStockThreshold =
      query.lowStockThreshold ?? DEFAULT_LOW_STOCK_THRESHOLD;
    const includeInactive = query.includeInactive === true;
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    // 1. Resumen global sobre productos activos del establecimiento
    const allActiveProducts = await this.prisma.product.findMany({
      where: {
        establishmentId,
        isActive: true,
      },
      select: {
        id: true,
        tracksEmptyReturn: true,
        inventoryBalances: {
          where: { establishmentId },
          select: { stockCondition: true, quantity: true },
        },
      },
    });

    let totalFull = 0;
    let totalEmpty = 0;
    let totalDamagedLeak = 0;
    let totalStandard = 0;
    let lowStockProductsCount = 0;

    for (const prod of allActiveProducts) {
      let full = 0;
      let empty = 0;
      let damaged = 0;
      let standard = 0;
      for (const b of prod.inventoryBalances) {
        if (b.stockCondition === StockCondition.FULL) full = b.quantity;
        else if (b.stockCondition === StockCondition.EMPTY) empty = b.quantity;
        else if (b.stockCondition === StockCondition.DAMAGED_LEAK)
          damaged = b.quantity;
        else if (b.stockCondition === StockCondition.STANDARD)
          standard = b.quantity;
      }
      totalFull += full;
      totalEmpty += empty;
      totalDamagedLeak += damaged;
      totalStandard += standard;
      const primaryQty = prod.tracksEmptyReturn ? full : standard;
      if (primaryQty <= lowStockThreshold) {
        lowStockProductsCount += 1;
      }
    }

    // 2. Consulta filtrada de productos con saldos
    const productWhere: Prisma.ProductWhereInput = {
      establishmentId,
      ...(includeInactive ? {} : { isActive: true }),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.brandId ? { brandId: query.brandId } : {}),
      ...(query.sizeId ? { sizeId: query.sizeId } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { sku: { contains: query.search, mode: 'insensitive' } },
              {
                brand: {
                  name: { contains: query.search, mode: 'insensitive' },
                },
              },
            ],
          }
        : {}),
    };

    const products = await this.prisma.product.findMany({
      where: productWhere,
      select: {
        id: true,
        sku: true,
        name: true,
        categoryId: true,
        brandId: true,
        sizeId: true,
        colorOverride: true,
        tracksEmptyReturn: true,
        consumesMotoCapacity: true,
        isActive: true,
        category: { select: { name: true, code: true } },
        brand: {
          select: {
            name: true,
            defaultColorName: true,
            defaultColorHex: true,
          },
        },
        size: { select: { label: true } },
        inventoryBalances: {
          where: { establishmentId },
          select: {
            stockCondition: true,
            quantity: true,
            updatedAt: true,
          },
        },
      },
      orderBy: [
        { tracksEmptyReturn: 'desc' },
        { name: 'asc' },
      ],
    });

    const mappedAll: ProductBalanceRowView[] = products.map((p) => {
      const balances = {
        FULL: 0,
        EMPTY: 0,
        DAMAGED_LEAK: 0,
        STANDARD: 0,
      };
      let latestUpdatedAt: Date | null = null;
      for (const b of p.inventoryBalances) {
        balances[b.stockCondition] = b.quantity;
        if (!latestUpdatedAt || b.updatedAt > latestUpdatedAt) {
          latestUpdatedAt = b.updatedAt;
        }
      }
      const primaryAvailable = p.tracksEmptyReturn
        ? balances.FULL
        : balances.STANDARD;

      return {
        productId: p.id,
        sku: p.sku,
        productName: p.name,
        categoryId: p.categoryId,
        categoryName: p.category.name,
        categoryCode: p.category.code,
        brandId: p.brandId,
        brandName: p.brand?.name ?? null,
        brandColorName: p.brand?.defaultColorName ?? null,
        brandColorHex: p.colorOverride ?? p.brand?.defaultColorHex ?? null,
        sizeId: p.sizeId,
        sizeLabel: p.size?.label ?? null,
        tracksEmptyReturn: p.tracksEmptyReturn,
        consumesMotoCapacity: p.consumesMotoCapacity,
        isActive: p.isActive,
        balances,
        primaryAvailable,
        isLowStock: primaryAvailable <= lowStockThreshold,
        updatedAt: latestUpdatedAt,
      };
    });

    const filtered = mappedAll.filter((row) => {
      if (query.lowStockOnly && !row.isLowStock) return false;
      if (query.stockCondition) {
        if (
          (query.stockCondition === StockCondition.FULL ||
            query.stockCondition === StockCondition.EMPTY) &&
          !row.tracksEmptyReturn
        ) {
          return false;
        }
        if (
          query.stockCondition === StockCondition.STANDARD &&
          row.tracksEmptyReturn
        ) {
          return false;
        }
        if (
          query.stockCondition === StockCondition.DAMAGED_LEAK &&
          row.balances.DAMAGED_LEAK <= 0
        ) {
          return false;
        }
      }
      return true;
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const start = (page - 1) * limit;
    const paginated = filtered.slice(start, start + limit);

    return {
      data: paginated,
      summary: {
        totalFull,
        totalEmpty,
        totalDamagedLeak,
        totalStandard,
        lowStockProductsCount,
        totalProductsCount: allActiveProducts.length,
        lowStockThreshold,
      },
      meta: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  async listKardex(
    establishmentId: string,
    query: ListInventoryKardexQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    let dateRange: { gte?: Date; lte?: Date } | undefined;
    if (query.dateFrom || query.dateTo) {
      const gte = query.dateFrom
        ? parseStrictCalendarDate(query.dateFrom, 'dateFrom')
        : undefined;
      const lte = query.dateTo
        ? (() => {
            const d = parseStrictCalendarDate(query.dateTo, 'dateTo');
            d.setUTCHours(23, 59, 59, 999);
            return d;
          })()
        : undefined;

      if (gte && lte && gte > lte) {
        throw new BadRequestException({
          errorCode: 'INVALID_DATE_RANGE',
          message: 'dateFrom no puede ser posterior a dateTo.',
        });
      }
      dateRange = { ...(gte ? { gte } : {}), ...(lte ? { lte } : {}) };
    }

    const where: Prisma.InventoryMovementWhereInput = {
      establishmentId,
      ...(query.productId ? { productId: query.productId } : {}),
      ...(query.stockCondition ? { stockCondition: query.stockCondition } : {}),
      ...(query.movementType ? { movementType: query.movementType } : {}),
      ...(query.createdByUserId
        ? { createdByUserId: query.createdByUserId }
        : {}),
      ...(dateRange ? { createdAt: dateRange } : {}),
      ...(query.search
        ? {
            OR: [
              { notes: { contains: query.search, mode: 'insensitive' } },
              {
                product: {
                  name: { contains: query.search, mode: 'insensitive' },
                },
              },
              {
                product: {
                  sku: { contains: query.search, mode: 'insensitive' },
                },
              },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.inventoryMovement.count({ where }),
      this.prisma.inventoryMovement.findMany({
        where,
        select: KARDEX_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
      }),
    ]);

    return {
      data: rows.map((row) => this.mapKardexRow(row)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async recordAdjustment(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: CreateInventoryAdjustmentDto,
    rawIdempotencyKey: string | undefined,
    meta: InventoryRequestMeta,
  ) {
    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    return this.idempotency.execute<KardexMovementView>({
      operationKey: 'POST:/inventory/adjustments',
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        productId: dto.productId,
        stockCondition: dto.stockCondition,
        quantityDelta: dto.quantityDelta,
        reason: dto.reason,
      },
      responseStatus: 201,
      resourceType: 'inventory_movement',
      resourceId: dto.productId,
      execute: async (tx) => {
        const product = await tx.product.findFirst({
          where: { id: dto.productId, establishmentId },
          select: {
            id: true,
            sku: true,
            name: true,
            tracksEmptyReturn: true,
            isActive: true,
          },
        });

        if (!product) {
          throw new NotFoundException({
            errorCode: 'PRODUCT_NOT_FOUND',
            message: 'El producto indicado no existe en este establecimiento.',
          });
        }

        if (!product.isActive) {
          throw new ConflictException({
            errorCode: 'PRODUCT_INACTIVE',
            message: `El producto "${product.name}" se encuentra inactivo y no admite ajustes.`,
          });
        }

        const adjustmentRefId = randomUUID();
        const [applied] = await this.applyWarehouseMovementsTx(
          tx,
          establishmentId,
          actor.id,
          [
            {
              productId: product.id,
              productName: product.name,
              sku: product.sku,
              tracksEmptyReturn: product.tracksEmptyReturn,
              stockCondition: dto.stockCondition,
              movementType: InventoryMovementType.AUTHORIZED_ADJUSTMENT,
              quantityDelta: dto.quantityDelta,
              referenceType: 'INVENTORY_ADJUSTMENT',
              referenceId: adjustmentRefId,
              notes: dto.reason,
            },
          ],
        );

        const row = await tx.inventoryMovement.findUniqueOrThrow({
          where: { id: applied.id },
          select: KARDEX_SELECT,
        });
        const mapped = this.mapKardexRow(row);

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'inventory-purchasing',
            entityType: 'inventory_movement',
            entityId: mapped.id,
            action: 'INVENTORY_ADJUSTMENT_RECORDED',
            beforeData: {
              productId: product.id,
              sku: product.sku,
              stockCondition: dto.stockCondition,
              balance: applied.balanceBefore,
            },
            afterData: {
              movementId: mapped.id,
              productId: product.id,
              sku: product.sku,
              stockCondition: dto.stockCondition,
              quantityDelta: applied.quantityDelta,
              balance: applied.balanceAfter,
            },
            metadata: {
              reason: dto.reason,
              referenceId: adjustmentRefId,
              result: 'SUCCESS',
              ip: meta.ipAddress,
              userAgent: meta.userAgent,
            },
            requestId: meta.requestId,
          },
          tx,
        );

        return mapped;
      },
      sanitizeForReplay: (result) => result,
    });
  }

  private mapKardexRow(row: SelectedKardexRow): KardexMovementView {
    return {
      id: row.id,
      productId: row.productId,
      sku: row.product.sku,
      productName: row.product.name,
      brandName: row.product.brand?.name ?? null,
      brandColorHex:
        row.product.colorOverride ?? row.product.brand?.defaultColorHex ?? null,
      sizeLabel: row.product.size?.label ?? null,
      tracksEmptyReturn: row.product.tracksEmptyReturn,
      stockCondition: row.stockCondition,
      movementType: row.movementType,
      quantityDelta: row.quantityDelta,
      balanceBefore: row.balanceBefore,
      balanceAfter: row.balanceAfter,
      referenceType: row.referenceType,
      referenceId: row.referenceId,
      notes: row.notes,
      createdBy: {
        id: row.createdByUser.id,
        fullName: row.createdByUser.fullName,
        role: row.createdByUser.role,
      },
      createdAt: row.createdAt,
    };
  }
}
