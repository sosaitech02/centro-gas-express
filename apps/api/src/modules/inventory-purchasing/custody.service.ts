import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DeliveryStatus,
  DeliveryType,
  DriverCustodyMovementType,
  InventoryMovementType,
  ParticipantRole,
  Prisma,
  SaleMode,
  StockCondition,
  UserRole,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { AuthenticatedUser } from '../../common/types/auth.types';
import { IdempotencyService } from '../../infrastructure/idempotency/idempotency.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type {
  ListDriverCustodyQueryDto,
  LoadDriverCustodyDto,
  ReturnDriverCustodyDto,
} from './dto/custody.dto';
import {
  InventoryKardexService,
  type WarehouseMovementRequest,
} from './inventory-kardex.service';
import {
  STOCK_CONDITION_LABELS,
  computeDriversPendingCustodyPlans,
  resolveLoadConditionForProduct,
  resolvePrimarySaleCondition,
  sortCustodyKeys,
  validateStockConditionForProduct,
  type ActiveDeliveryForCustodyInput,
  type DriverPendingDelivery,
  type DriverSuggestedLoadSummary,
  type InventoryRequestMeta,
} from './utils/inventory-purchasing.util';

export interface CustodyMovementRequest {
  driverId: string;
  driverCode: string;
  productId: string;
  sku: string;
  productName: string;
  tracksEmptyReturn: boolean;
  stockCondition: StockCondition;
  movementType: DriverCustodyMovementType;
  quantityDelta: number;
  deliveryId?: string | null;
}

export interface AppliedCustodyMovement {
  id: string;
  driverId: string;
  driverCode: string;
  productId: string;
  sku: string;
  productName: string;
  stockCondition: StockCondition;
  movementType: DriverCustodyMovementType;
  quantityDelta: number;
  balanceBefore: number;
  balanceAfter: number;
  deliveryId: string | null;
  createdAt: Date;
}

export interface DeliveryCustodyParticipant {
  driverId: string;
  driverCode: string;
  participantRole: ParticipantRole;
}

export interface StandardDeliveryCustodyItem {
  productId: string;
  sku: string;
  productName: string;
  tracksEmptyReturn: boolean;
  fulfillmentMode: SaleMode;
  quantity: number;
}

export interface ReplacementItemInput {
  productId: string;
  sku: string;
  productName: string;
  tracksEmptyReturn: boolean;
  quantity: number;
}

export interface DriverCustodyProductBalanceView {
  productId: string;
  sku: string;
  productName: string;
  brandName: string | null;
  brandColorHex: string | null;
  sizeLabel: string | null;
  tracksEmptyReturn: boolean;
  consumesMotoCapacity: boolean;
  balances: {
    FULL: number;
    EMPTY: number;
    DAMAGED_LEAK: number;
    STANDARD: number;
  };
  updatedAt: Date | null;
}

export interface DriverCustodySummaryView {
  driverId: string;
  driverCode: string;
  fullName: string;
  vehiclePlate: string | null;
  motoCylinderCapacity: number | null;
  isActive: boolean;
  totals: {
    FULL: number;
    EMPTY: number;
    DAMAGED_LEAK: number;
    STANDARD: number;
    motoCylindersFull: number;
  };
  items: DriverCustodyProductBalanceView[];
  pendingDeliveries: DriverPendingDelivery[];
  suggestedLoad: DriverSuggestedLoadSummary;
}

export interface DriverCustodyMovementView {
  id: string;
  driverId: string;
  driverCode: string;
  driverFullName: string;
  productId: string;
  sku: string;
  productName: string;
  brandName: string | null;
  brandColorHex: string | null;
  sizeLabel: string | null;
  stockCondition: StockCondition;
  movementType: DriverCustodyMovementType;
  quantityDelta: number;
  balanceBefore: number;
  balanceAfter: number;
  deliveryId: string | null;
  orderNumber: string | null;
  createdBy: { id: string; fullName: string; role: string };
  createdAt: Date;
}

export interface CustodyBatchResultView {
  operationId: string;
  driverId: string;
  driverCode: string;
  driverFullName: string;
  notes: string | null;
  custodyMovements: AppliedCustodyMovement[];
  warehouseMovements: Array<{
    id: string;
    productId: string;
    sku: string;
    productName: string;
    stockCondition: StockCondition;
    movementType: InventoryMovementType;
    quantityDelta: number;
    balanceBefore: number;
    balanceAfter: number;
  }>;
}

const CUSTODY_MOVEMENT_SELECT = {
  id: true,
  driverId: true,
  productId: true,
  stockCondition: true,
  movementType: true,
  quantityDelta: true,
  balanceBefore: true,
  balanceAfter: true,
  deliveryId: true,
  createdAt: true,
  driver: {
    select: {
      driverCode: true,
      user: { select: { fullName: true } },
    },
  },
  product: {
    select: {
      sku: true,
      name: true,
      colorOverride: true,
      brand: { select: { name: true, defaultColorHex: true } },
      size: { select: { label: true } },
    },
  },
  delivery: {
    select: {
      order: { select: { orderNumber: true } },
    },
  },
  createdByUser: {
    select: { id: true, fullName: true, role: true },
  },
} satisfies Prisma.DriverCustodyMovementSelect;

type SelectedCustodyMovement = Prisma.DriverCustodyMovementGetPayload<{
  select: typeof CUSTODY_MOVEMENT_SELECT;
}>;

@Injectable()
export class CustodyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
    private readonly audit: AuditService,
    private readonly inventoryKardex: InventoryKardexService,
  ) {}

  /**
   * Motor transaccional de custodia en ruta.
   * Adquiere bloqueos FOR UPDATE en orden determinista (driverId ASC, productId ASC, stockCondition ASC)
   * y garantiza saldos no negativos + historial inmutable en driver_custody_movements.
   */
  async applyCustodyMovementsTx(
    tx: Prisma.TransactionClient,
    establishmentId: string,
    actorUserId: string,
    movements: CustodyMovementRequest[],
  ): Promise<AppliedCustodyMovement[]> {
    if (movements.length === 0) return [];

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

    const uniqueKeyMap = new Map<
      string,
      { driverId: string; productId: string; stockCondition: StockCondition }
    >();
    for (const m of movements) {
      const k = `${m.driverId}:${m.productId}:${m.stockCondition}`;
      if (!uniqueKeyMap.has(k)) {
        uniqueKeyMap.set(k, {
          driverId: m.driverId,
          productId: m.productId,
          stockCondition: m.stockCondition,
        });
      }
    }

    const sortedKeys = sortCustodyKeys(Array.from(uniqueKeyMap.values()));
    const locked = new Map<string, { id: string; quantity: number }>();

    for (const key of sortedKeys) {
      const row = await this.lockSingleCustodyRowTx(
        tx,
        establishmentId,
        key.driverId,
        key.productId,
        key.stockCondition,
      );
      locked.set(`${key.driverId}:${key.productId}:${key.stockCondition}`, row);
    }

    const applied: AppliedCustodyMovement[] = [];
    for (const m of movements) {
      const k = `${m.driverId}:${m.productId}:${m.stockCondition}`;
      const state = locked.get(k)!;
      const balanceBefore = state.quantity;
      const balanceAfter = balanceBefore + m.quantityDelta;

      if (balanceAfter < 0) {
        const required = Math.abs(m.quantityDelta);
        throw new ConflictException({
          errorCode: 'INSUFFICIENT_CUSTODY',
          message: `Custodia insuficiente de ${m.driverCode} para ${m.productName} (${STOCK_CONDITION_LABELS[m.stockCondition]}): en custodia ${balanceBefore}, requerido ${required}.`,
          details: [
            {
              driverId: m.driverId,
              driverCode: m.driverCode,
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

      await tx.driverCustodyBalance.update({
        where: { id: state.id },
        data: { quantity: balanceAfter },
      });
      state.quantity = balanceAfter;

      const created = await tx.driverCustodyMovement.create({
        data: {
          establishmentId,
          driverId: m.driverId,
          productId: m.productId,
          stockCondition: m.stockCondition,
          movementType: m.movementType,
          quantityDelta: m.quantityDelta,
          balanceBefore,
          balanceAfter,
          deliveryId: m.deliveryId ?? null,
          createdByUserId: actorUserId,
        },
        select: { id: true, createdAt: true },
      });

      applied.push({
        id: created.id,
        driverId: m.driverId,
        driverCode: m.driverCode,
        productId: m.productId,
        sku: m.sku,
        productName: m.productName,
        stockCondition: m.stockCondition,
        movementType: m.movementType,
        quantityDelta: m.quantityDelta,
        balanceBefore,
        balanceAfter,
        deliveryId: m.deliveryId ?? null,
        createdAt: created.createdAt,
      });
    }

    return applied;
  }

  async listDriverCustody(
    actor: AuthenticatedUser,
    establishmentId: string,
    query: ListDriverCustodyQueryDto,
  ) {
    let scopedDriverId = query.driverId;

    if (actor.role === UserRole.DRIVER) {
      const ownDriver = await this.prisma.driver.findFirst({
        where: { establishmentId, userId: actor.id },
        select: { id: true },
      });
      if (!ownDriver) {
        throw new ForbiddenException({
          errorCode: 'DRIVER_PROFILE_NOT_FOUND',
          message:
            'Tu usuario no cuenta con un perfil de motorizado asignado en este establecimiento.',
        });
      }
      if (query.driverId && query.driverId !== ownDriver.id) {
        throw new ForbiddenException({
          errorCode: 'CUSTODY_ACCESS_DENIED',
          message: 'Solo puedes consultar tu propia custodia de cilindros.',
        });
      }
      scopedDriverId = ownDriver.id;
    }

    const [
      drivers,
      activeStandardDeliveries,
      unfilteredCustodyBalances,
      warehouseBalances,
    ] = await Promise.all([
      this.prisma.driver.findMany({
        where: {
          establishmentId,
          ...(scopedDriverId ? { id: scopedDriverId } : {}),
        },
        select: {
          id: true,
          driverCode: true,
          vehiclePlate: true,
          motoCylinderCapacity: true,
          isActive: true,
          user: { select: { fullName: true, isActive: true } },
          custodyBalances: {
            where: {
              establishmentId,
              ...(query.productId ? { productId: query.productId } : {}),
              ...(query.stockCondition
                ? { stockCondition: query.stockCondition }
                : {}),
            },
            select: {
              productId: true,
              stockCondition: true,
              quantity: true,
              updatedAt: true,
              product: {
                select: {
                  sku: true,
                  name: true,
                  colorOverride: true,
                  tracksEmptyReturn: true,
                  consumesMotoCapacity: true,
                  brand: { select: { name: true, defaultColorHex: true } },
                  size: { select: { label: true } },
                },
              },
            },
          },
        },
        orderBy: [{ isActive: 'desc' }, { driverCode: 'asc' }],
      }),
      // Entregas activas estándar (excluye DAMAGED_REPLACEMENT) para cálculo autoritativo de carga sugerida
      this.prisma.delivery.findMany({
        where: {
          establishmentId,
          deliveryType: DeliveryType.STANDARD_ORDER,
          status: { in: [DeliveryStatus.ASSIGNED, DeliveryStatus.IN_TRANSIT] },
        },
        select: {
          id: true,
          orderId: true,
          deliveryType: true,
          status: true,
          assignedAt: true,
          order: {
            select: {
              orderNumber: true,
              snapshotCustomerName: true,
              items: {
                select: {
                  productId: true,
                  quantity: true,
                  product: {
                    select: {
                      sku: true,
                      name: true,
                      colorOverride: true,
                      tracksEmptyReturn: true,
                      consumesMotoCapacity: true,
                      brand: { select: { name: true, defaultColorHex: true } },
                      size: { select: { label: true } },
                    },
                  },
                },
              },
            },
          },
          participants: {
            select: {
              driverId: true,
              driver: {
                select: {
                  driverCode: true,
                  user: { select: { fullName: true } },
                },
              },
            },
            orderBy: [{ participantRole: 'asc' }, { createdAt: 'asc' }],
          },
        },
        orderBy: [{ assignedAt: 'asc' }, { id: 'asc' }],
      }),
      // Saldos reales sin filtro de condición/producto para faltante neto exacto (incluye co-conductores)
      this.prisma.driverCustodyBalance.findMany({
        where: {
          establishmentId,
          stockCondition: { in: [StockCondition.FULL, StockCondition.STANDARD] },
          quantity: { gt: 0 },
        },
        select: {
          driverId: true,
          productId: true,
          stockCondition: true,
          quantity: true,
        },
      }),
      // Existencias disponibles en bodega (FULL/STANDARD) para detectar faltante en bodega sin mutar
      this.prisma.inventoryBalance.findMany({
        where: {
          establishmentId,
          stockCondition: { in: [StockCondition.FULL, StockCondition.STANDARD] },
          quantity: { gt: 0 },
        },
        select: {
          productId: true,
          stockCondition: true,
          quantity: true,
        },
      }),
    ]);

    const custodyByDriverProductCondition = new Map<string, number>();
    for (const bal of unfilteredCustodyBalances) {
      custodyByDriverProductCondition.set(
        `${bal.driverId}:${bal.productId}:${bal.stockCondition}`,
        bal.quantity,
      );
    }

    const warehouseByProductCondition = new Map<string, number>();
    for (const bal of warehouseBalances) {
      warehouseByProductCondition.set(
        `${bal.productId}:${bal.stockCondition}`,
        bal.quantity,
      );
    }

    const activeDeliveryInputs: ActiveDeliveryForCustodyInput[] =
      activeStandardDeliveries.map((d) => ({
        deliveryId: d.id,
        orderId: d.orderId,
        orderNumber: d.order.orderNumber,
        customerName: d.order.snapshotCustomerName,
        deliveryType: d.deliveryType,
        deliveryStatus: d.status,
        assignedAt: d.assignedAt,
        participants: d.participants.map((p) => ({
          driverId: p.driverId,
          driverCode: p.driver.driverCode,
          fullName: p.driver.user.fullName,
        })),
        items: d.order.items.map((item) => ({
          productId: item.productId,
          sku: item.product.sku,
          productName: item.product.name,
          brandName: item.product.brand?.name ?? null,
          brandColorHex:
            item.product.colorOverride ??
            item.product.brand?.defaultColorHex ??
            null,
          sizeName: item.product.size?.label ?? null,
          tracksEmptyReturn: item.product.tracksEmptyReturn,
          consumesMotoCapacity: item.product.consumesMotoCapacity,
          quantity: item.quantity,
        })),
      }));

    const pendingPlans = computeDriversPendingCustodyPlans({
      targetDriverIds: drivers.map((d) => d.id),
      activeDeliveries: activeDeliveryInputs,
      custodyByDriverProductCondition,
      warehouseByProductCondition,
    });

    const summary = {
      totalFull: 0,
      totalEmpty: 0,
      totalDamagedLeak: 0,
      totalStandard: 0,
      driversWithCustodyCount: 0,
    };

    const driverViews: DriverCustodySummaryView[] = drivers.map((drv) => {
      const productMap = new Map<string, DriverCustodyProductBalanceView>();
      const totals = {
        FULL: 0,
        EMPTY: 0,
        DAMAGED_LEAK: 0,
        STANDARD: 0,
        motoCylindersFull: 0,
      };

      for (const b of drv.custodyBalances) {
        if (b.quantity <= 0) continue;
        let entry = productMap.get(b.productId);
        if (!entry) {
          entry = {
            productId: b.productId,
            sku: b.product.sku,
            productName: b.product.name,
            brandName: b.product.brand?.name ?? null,
            brandColorHex:
              b.product.colorOverride ??
              b.product.brand?.defaultColorHex ??
              null,
            sizeLabel: b.product.size?.label ?? null,
            tracksEmptyReturn: b.product.tracksEmptyReturn,
            consumesMotoCapacity: b.product.consumesMotoCapacity,
            balances: {
              FULL: 0,
              EMPTY: 0,
              DAMAGED_LEAK: 0,
              STANDARD: 0,
            },
            updatedAt: b.updatedAt,
          };
          productMap.set(b.productId, entry);
        }
        entry.balances[b.stockCondition] = b.quantity;
        if (!entry.updatedAt || b.updatedAt > entry.updatedAt) {
          entry.updatedAt = b.updatedAt;
        }
        totals[b.stockCondition] += b.quantity;
        if (
          b.stockCondition === StockCondition.FULL &&
          b.product.consumesMotoCapacity
        ) {
          totals.motoCylindersFull += b.quantity;
        }
      }

      summary.totalFull += totals.FULL;
      summary.totalEmpty += totals.EMPTY;
      summary.totalDamagedLeak += totals.DAMAGED_LEAK;
      summary.totalStandard += totals.STANDARD;
      if (
        totals.FULL + totals.EMPTY + totals.DAMAGED_LEAK + totals.STANDARD >
        0
      ) {
        summary.driversWithCustodyCount += 1;
      }

      const items = Array.from(productMap.values()).sort((a, b) =>
        a.productName.localeCompare(b.productName),
      );
      const pendingPlan = pendingPlans.get(drv.id) ?? {
        pendingDeliveries: [],
        suggestedLoad: {
          isLoadCovered: true,
          totalRequiredCylinders: 0,
          totalShortfallUnits: 0,
          hasSharedDeliveries: false,
          hasWarehouseShortage: false,
          items: [],
          sharedPendingDeliveries: [],
        },
      };

      return {
        driverId: drv.id,
        driverCode: drv.driverCode,
        fullName: drv.user.fullName,
        vehiclePlate: drv.vehiclePlate,
        motoCylinderCapacity: drv.motoCylinderCapacity,
        isActive: drv.isActive && drv.user.isActive,
        totals,
        items,
        pendingDeliveries: pendingPlan.pendingDeliveries,
        suggestedLoad: pendingPlan.suggestedLoad,
      };
    });

    const movementsPage = query.movementsPage ?? 1;
    const movementsLimit = query.movementsLimit ?? 20;
    const movementsSkip = (movementsPage - 1) * movementsLimit;

    const movementWhere: Prisma.DriverCustodyMovementWhereInput = {
      establishmentId,
      ...(scopedDriverId ? { driverId: scopedDriverId } : {}),
      ...(query.productId ? { productId: query.productId } : {}),
      ...(query.stockCondition ? { stockCondition: query.stockCondition } : {}),
    };

    const [movementsTotal, movementRows] = await Promise.all([
      this.prisma.driverCustodyMovement.count({ where: movementWhere }),
      this.prisma.driverCustodyMovement.findMany({
        where: movementWhere,
        select: CUSTODY_MOVEMENT_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: movementsSkip,
        take: movementsLimit,
      }),
    ]);

    return {
      data: driverViews,
      summary,
      movements: {
        data: movementRows.map((m) => this.mapMovementRow(m)),
        meta: {
          page: movementsPage,
          limit: movementsLimit,
          total: movementsTotal,
          totalPages: Math.max(1, Math.ceil(movementsTotal / movementsLimit)),
        },
      },
    };
  }

  async loadToDriver(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: LoadDriverCustodyDto,
    rawIdempotencyKey: string | undefined,
    meta: InventoryRequestMeta,
  ) {
    const seenProducts = new Set<string>();
    for (const item of dto.items) {
      if (seenProducts.has(item.productId)) {
        throw new BadRequestException({
          errorCode: 'DUPLICATE_PRODUCT_IN_BATCH',
          message:
            'No puedes repetir el mismo producto en la misma carga de custodia.',
        });
      }
      seenProducts.add(item.productId);
    }

    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    return this.idempotency.execute<CustodyBatchResultView>({
      operationKey: 'POST:/inventory/driver-custody/load',
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        driverId: dto.driverId,
        items: dto.items.map((i) => ({
          productId: i.productId,
          stockCondition: i.stockCondition ?? null,
          quantity: i.quantity,
        })),
        confirmCapacityOverride: dto.confirmCapacityOverride === true,
        notes: dto.notes ?? null,
      },
      responseStatus: 201,
      resourceType: 'driver_custody',
      resourceId: dto.driverId,
      execute: async (tx) => {
        // Jerarquía global de bloqueos: drivers -> inventory_balances -> driver_custody_balances
        const lockedDrv = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id
          FROM drivers
          WHERE establishment_id = CAST(${establishmentId} AS uuid)
            AND id = CAST(${dto.driverId} AS uuid)
          FOR UPDATE
        `;
        if (lockedDrv.length === 0) {
          throw new NotFoundException({
            errorCode: 'DRIVER_NOT_FOUND',
            message: 'El motorizado seleccionado no existe en este establecimiento.',
          });
        }

        const driver = await tx.driver.findFirstOrThrow({
          where: { id: dto.driverId, establishmentId },
          select: {
            id: true,
            driverCode: true,
            motoCylinderCapacity: true,
            isActive: true,
            user: { select: { fullName: true, isActive: true } },
          },
        });

        if (!driver.isActive || !driver.user.isActive) {
          throw new ConflictException({
            errorCode: 'DRIVER_INACTIVE',
            message: `El motorizado ${driver.driverCode} (${driver.user.fullName}) no se encuentra activo para recibir carga.`,
          });
        }

        const products = await tx.product.findMany({
          where: {
            establishmentId,
            id: { in: dto.items.map((i) => i.productId) },
          },
          select: {
            id: true,
            sku: true,
            name: true,
            tracksEmptyReturn: true,
            consumesMotoCapacity: true,
            isActive: true,
          },
        });
        const productById = new Map(products.map((p) => [p.id, p]));

        const operationId = randomUUID();
        const warehouseReqs: WarehouseMovementRequest[] = [];
        const custodyReqs: CustodyMovementRequest[] = [];
        let incomingCylinders = 0;

        for (const item of dto.items) {
          const prod = productById.get(item.productId);
          if (!prod) {
            throw new BadRequestException({
              errorCode: 'PRODUCT_NOT_FOUND',
              message:
                'Uno o más productos seleccionados no existen en este establecimiento.',
            });
          }
          if (!prod.isActive) {
            throw new ConflictException({
              errorCode: 'PRODUCT_INACTIVE',
              message: `El producto "${prod.name}" está inactivo y no puede cargarse a custodia.`,
            });
          }

          const condition = resolveLoadConditionForProduct(
            prod.name,
            prod.tracksEmptyReturn,
            item.stockCondition,
          );

          if (prod.consumesMotoCapacity && condition === StockCondition.FULL) {
            incomingCylinders += item.quantity;
          }

          warehouseReqs.push({
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku,
            tracksEmptyReturn: prod.tracksEmptyReturn,
            stockCondition: condition,
            movementType: InventoryMovementType.DISPATCH_OUT,
            quantityDelta: -item.quantity,
            referenceType: 'DRIVER_CUSTODY_LOAD',
            referenceId: operationId,
            notes:
              dto.notes ??
              `Carga a custodia de ${driver.driverCode} (${driver.user.fullName})`,
          });

          custodyReqs.push({
            driverId: driver.id,
            driverCode: driver.driverCode,
            productId: prod.id,
            sku: prod.sku,
            productName: prod.name,
            tracksEmptyReturn: prod.tracksEmptyReturn,
            stockCondition: condition,
            movementType: DriverCustodyMovementType.LOADED_FROM_STORE,
            quantityDelta: item.quantity,
            deliveryId: null,
          });
        }

        // Verificar capacidad de moto sobre custodia FULL vigente (si el driver tiene capacidad configurada)
        if (driver.motoCylinderCapacity !== null && incomingCylinders > 0) {
          const currentFullBalances = await tx.driverCustodyBalance.findMany({
            where: {
              establishmentId,
              driverId: driver.id,
              stockCondition: StockCondition.FULL,
              quantity: { gt: 0 },
              product: { consumesMotoCapacity: true },
            },
            select: { quantity: true },
          });
          const currentCylinders = currentFullBalances.reduce(
            (sum, b) => sum + b.quantity,
            0,
          );
          const projected = currentCylinders + incomingCylinders;
          if (
            projected > driver.motoCylinderCapacity &&
            dto.confirmCapacityOverride !== true
          ) {
            throw new ConflictException({
              errorCode: 'DRIVER_CAPACITY_EXCEEDED',
              message: `La carga proyectada (${projected} cilindros) supera la capacidad configurada de ${driver.driverCode} (${driver.motoCylinderCapacity} cilindros). Confirma explícitamente si deseas autorizar la carga.`,
              details: [
                {
                  driverId: driver.id,
                  driverCode: driver.driverCode,
                  motoCylinderCapacity: driver.motoCylinderCapacity,
                  currentCustodyCylinders: currentCylinders,
                  incomingCylinders,
                  projectedCylinders: projected,
                },
              ],
            });
          }
        }

        // 1. Descontar almacén (bloqueo FOR UPDATE en inventory_balances)
        const warehouseMovements =
          await this.inventoryKardex.applyWarehouseMovementsTx(
            tx,
            establishmentId,
            actor.id,
            warehouseReqs,
          );

        // 2. Acreditar custodia del motorizado (bloqueo FOR UPDATE en driver_custody_balances)
        const custodyMovements = await this.applyCustodyMovementsTx(
          tx,
          establishmentId,
          actor.id,
          custodyReqs,
        );

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'inventory-purchasing',
            entityType: 'driver_custody',
            entityId: driver.id,
            action: 'DRIVER_CUSTODY_LOADED',
            afterData: {
              operationId,
              driverId: driver.id,
              driverCode: driver.driverCode,
              items: custodyMovements.map((c) => ({
                productId: c.productId,
                stockCondition: c.stockCondition,
                quantityDelta: c.quantityDelta,
                custodyAfter: c.balanceAfter,
              })),
            },
            metadata: {
              notes: dto.notes ?? null,
              capacityOverride: dto.confirmCapacityOverride === true,
              result: 'SUCCESS',
              ip: meta.ipAddress,
              userAgent: meta.userAgent,
            },
            requestId: meta.requestId,
          },
          tx,
        );

        return {
          operationId,
          driverId: driver.id,
          driverCode: driver.driverCode,
          driverFullName: driver.user.fullName,
          notes: dto.notes ?? null,
          custodyMovements,
          warehouseMovements: warehouseMovements.map((w) => ({
            id: w.id,
            productId: w.productId,
            sku: w.sku,
            productName: w.productName,
            stockCondition: w.stockCondition,
            movementType: w.movementType,
            quantityDelta: w.quantityDelta,
            balanceBefore: w.balanceBefore,
            balanceAfter: w.balanceAfter,
          })),
        };
      },
      sanitizeForReplay: (result) => result,
    });
  }

  async returnFromDriver(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: ReturnDriverCustodyDto,
    rawIdempotencyKey: string | undefined,
    meta: InventoryRequestMeta,
  ) {
    const seenKeys = new Set<string>();
    for (const item of dto.items) {
      const k = `${item.productId}:${item.stockCondition}`;
      if (seenKeys.has(k)) {
        throw new BadRequestException({
          errorCode: 'DUPLICATE_ITEM_IN_BATCH',
          message:
            'No puedes repetir la misma combinación de producto y condición en el mismo retorno.',
        });
      }
      seenKeys.add(k);
    }

    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    return this.idempotency.execute<CustodyBatchResultView>({
      operationKey: 'POST:/inventory/driver-custody/return',
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        driverId: dto.driverId,
        items: dto.items.map((i) => ({
          productId: i.productId,
          stockCondition: i.stockCondition,
          quantity: i.quantity,
        })),
        notes: dto.notes ?? null,
      },
      responseStatus: 201,
      resourceType: 'driver_custody',
      resourceId: dto.driverId,
      execute: async (tx) => {
        // Jerarquía global de bloqueos: drivers -> inventory_balances -> driver_custody_balances
        const lockedDrv = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id
          FROM drivers
          WHERE establishment_id = CAST(${establishmentId} AS uuid)
            AND id = CAST(${dto.driverId} AS uuid)
          FOR UPDATE
        `;
        if (lockedDrv.length === 0) {
          throw new NotFoundException({
            errorCode: 'DRIVER_NOT_FOUND',
            message: 'El motorizado seleccionado no existe en este establecimiento.',
          });
        }

        const driver = await tx.driver.findFirstOrThrow({
          where: { id: dto.driverId, establishmentId },
          select: {
            id: true,
            driverCode: true,
            user: { select: { fullName: true } },
          },
        });

        const uniqueProductIds = Array.from(
          new Set(dto.items.map((i) => i.productId)),
        );
        const products = await tx.product.findMany({
          where: {
            establishmentId,
            id: { in: uniqueProductIds },
          },
          select: {
            id: true,
            sku: true,
            name: true,
            tracksEmptyReturn: true,
          },
        });
        const productById = new Map(products.map((p) => [p.id, p]));

        const operationId = randomUUID();
        const warehouseReqs: WarehouseMovementRequest[] = [];
        const custodyReqs: CustodyMovementRequest[] = [];

        for (const item of dto.items) {
          const prod = productById.get(item.productId);
          if (!prod) {
            throw new BadRequestException({
              errorCode: 'PRODUCT_NOT_FOUND',
              message:
                'Uno o más productos seleccionados no existen en este establecimiento.',
            });
          }

          validateStockConditionForProduct(
            prod.name,
            prod.tracksEmptyReturn,
            item.stockCondition,
          );

          const warehouseMoveType =
            item.stockCondition === StockCondition.DAMAGED_LEAK
              ? InventoryMovementType.DAMAGED_RECEIVE_IN
              : InventoryMovementType.DRIVER_RETURN_IN;

          warehouseReqs.push({
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku,
            tracksEmptyReturn: prod.tracksEmptyReturn,
            stockCondition: item.stockCondition,
            movementType: warehouseMoveType,
            quantityDelta: item.quantity,
            referenceType: 'DRIVER_CUSTODY_RETURN',
            referenceId: operationId,
            notes:
              dto.notes ??
              `Retorno desde custodia de ${driver.driverCode} (${driver.user.fullName})`,
          });

          custodyReqs.push({
            driverId: driver.id,
            driverCode: driver.driverCode,
            productId: prod.id,
            sku: prod.sku,
            productName: prod.name,
            tracksEmptyReturn: prod.tracksEmptyReturn,
            stockCondition: item.stockCondition,
            movementType: DriverCustodyMovementType.RETURNED_TO_STORE,
            quantityDelta: -item.quantity,
            deliveryId: null,
          });
        }

        // Orden global estricto: inventory_balances -> driver_custody_balances.
        // Si falla custodia (409 INSUFFICIENT_CUSTODY), PostgreSQL revierte toda la transacción ACID.
        const warehouseMovements =
          await this.inventoryKardex.applyWarehouseMovementsTx(
            tx,
            establishmentId,
            actor.id,
            warehouseReqs,
          );

        const custodyMovements = await this.applyCustodyMovementsTx(
          tx,
          establishmentId,
          actor.id,
          custodyReqs,
        );

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'inventory-purchasing',
            entityType: 'driver_custody',
            entityId: driver.id,
            action: 'DRIVER_CUSTODY_RETURNED',
            afterData: {
              operationId,
              driverId: driver.id,
              driverCode: driver.driverCode,
              items: custodyMovements.map((c) => ({
                productId: c.productId,
                stockCondition: c.stockCondition,
                quantityDelta: c.quantityDelta,
                custodyAfter: c.balanceAfter,
              })),
            },
            metadata: {
              notes: dto.notes ?? null,
              result: 'SUCCESS',
              ip: meta.ipAddress,
              userAgent: meta.userAgent,
            },
            requestId: meta.requestId,
          },
          tx,
        );

        return {
          operationId,
          driverId: driver.id,
          driverCode: driver.driverCode,
          driverFullName: driver.user.fullName,
          notes: dto.notes ?? null,
          custodyMovements,
          warehouseMovements: warehouseMovements.map((w) => ({
            id: w.id,
            productId: w.productId,
            sku: w.sku,
            productName: w.productName,
            stockCondition: w.stockCondition,
            movementType: w.movementType,
            quantityDelta: w.quantityDelta,
            balanceBefore: w.balanceBefore,
            balanceAfter: w.balanceAfter,
          })),
        };
      },
      sanitizeForReplay: (result) => result,
    });
  }

  /**
   * Liquida la custodia de los participantes de una entrega STANDARD_ORDER al pasar a DELIVERED:
   * - Descuenta FULL (si tracksEmptyReturn) o STANDARD (si no) en DELIVERED_TO_CUSTOMER.
   * - Si fulfillmentMode = EXCHANGE y tracksEmptyReturn = true, acredita EMPTY en EMPTY_COLLECTED.
   * Soporta 1 o 2 motorizados (consumiendo en prioridad PRINCIPAL -> SUPPORT/SUBSTITUTE).
   */
  async liquidateStandardDeliveryCustodyTx(
    tx: Prisma.TransactionClient,
    establishmentId: string,
    actorUserId: string,
    deliveryId: string,
    participants: DeliveryCustodyParticipant[],
    items: StandardDeliveryCustodyItem[],
  ): Promise<AppliedCustodyMovement[]> {
    if (items.length === 0 || participants.length === 0) return [];

    // Priorizar PRINCIPAL primero, luego SUPPORT/SUBSTITUTE
    const orderedParticipants = [...participants].sort((a, b) => {
      const rank = (r: ParticipantRole) =>
        r === ParticipantRole.PRINCIPAL
          ? 0
          : r === ParticipantRole.SUPPORT
            ? 1
            : 2;
      const diff = rank(a.participantRole) - rank(b.participantRole);
      if (diff !== 0) return diff;
      return a.driverId.localeCompare(b.driverId);
    });

    // Consolidar por (productId, fulfillmentMode)
    const consolidatedMap = new Map<string, StandardDeliveryCustodyItem>();
    for (const item of items) {
      const key = `${item.productId}:${item.fulfillmentMode}`;
      const existing = consolidatedMap.get(key);
      if (existing) {
        existing.quantity += item.quantity;
      } else {
        consolidatedMap.set(key, { ...item });
      }
    }
    const consolidatedItems = Array.from(consolidatedMap.values()).sort((a, b) =>
      a.productId.localeCompare(b.productId),
    );

    // Adquirir bloqueos deterministas (driverId ASC, productId ASC, stockCondition ASC)
    const lockTargets: Array<{
      driverId: string;
      productId: string;
      stockCondition: StockCondition;
    }> = [];
    const seenLock = new Set<string>();
    for (const p of orderedParticipants) {
      for (const item of consolidatedItems) {
        const outCond = resolvePrimarySaleCondition(item.tracksEmptyReturn);
        const outKey = `${p.driverId}:${item.productId}:${outCond}`;
        if (!seenLock.has(outKey)) {
          seenLock.add(outKey);
          lockTargets.push({
            driverId: p.driverId,
            productId: item.productId,
            stockCondition: outCond,
          });
        }
        if (item.tracksEmptyReturn && item.fulfillmentMode === SaleMode.EXCHANGE) {
          const emptyKey = `${p.driverId}:${item.productId}:${StockCondition.EMPTY}`;
          if (!seenLock.has(emptyKey)) {
            seenLock.add(emptyKey);
            lockTargets.push({
              driverId: p.driverId,
              productId: item.productId,
              stockCondition: StockCondition.EMPTY,
            });
          }
        }
      }
    }

    const sortedTargets = sortCustodyKeys(lockTargets);
    const lockedBalances = new Map<string, { id: string; quantity: number }>();
    for (const t of sortedTargets) {
      const row = await this.lockSingleCustodyRowTx(
        tx,
        establishmentId,
        t.driverId,
        t.productId,
        t.stockCondition,
      );
      lockedBalances.set(`${t.driverId}:${t.productId}:${t.stockCondition}`, row);
    }

    const applied: AppliedCustodyMovement[] = [];

    for (const item of consolidatedItems) {
      const outCondition = resolvePrimarySaleCondition(item.tracksEmptyReturn);
      let remaining = item.quantity;

      // Comprobar disponibilidad combinada de los participantes antes de descontar
      let totalAvailable = 0;
      for (const p of orderedParticipants) {
        const state = lockedBalances.get(
          `${p.driverId}:${item.productId}:${outCondition}`,
        )!;
        totalAvailable += state.quantity;
      }

      if (totalAvailable < item.quantity) {
        const driverCodes = orderedParticipants
          .map((p) => p.driverCode)
          .join(', ');
        throw new ConflictException({
          errorCode: 'INSUFFICIENT_CUSTODY',
          message: `Custodia insuficiente en motorizado(s) [${driverCodes}] para entregar ${item.productName} (${STOCK_CONDITION_LABELS[outCondition]}): disponible en custodia ${totalAvailable}, requerido ${item.quantity}. Carga cilindros a custodia antes de confirmar la entrega.`,
          details: [
            {
              productId: item.productId,
              sku: item.sku,
              productName: item.productName,
              stockCondition: outCondition,
              available: totalAvailable,
              required: item.quantity,
              drivers: orderedParticipants.map((p) => p.driverCode),
            },
          ],
        });
      }

      for (const p of orderedParticipants) {
        if (remaining <= 0) break;
        const outKey = `${p.driverId}:${item.productId}:${outCondition}`;
        const outState = lockedBalances.get(outKey)!;
        const take = Math.min(remaining, outState.quantity);
        if (take <= 0) continue;

        const outBefore = outState.quantity;
        const outAfter = outBefore - take;
        await tx.driverCustodyBalance.update({
          where: { id: outState.id },
          data: { quantity: outAfter },
        });
        outState.quantity = outAfter;

        const outMove = await tx.driverCustodyMovement.create({
          data: {
            establishmentId,
            driverId: p.driverId,
            productId: item.productId,
            stockCondition: outCondition,
            movementType: DriverCustodyMovementType.DELIVERED_TO_CUSTOMER,
            quantityDelta: -take,
            balanceBefore: outBefore,
            balanceAfter: outAfter,
            deliveryId,
            createdByUserId: actorUserId,
          },
          select: { id: true, createdAt: true },
        });

        applied.push({
          id: outMove.id,
          driverId: p.driverId,
          driverCode: p.driverCode,
          productId: item.productId,
          sku: item.sku,
          productName: item.productName,
          stockCondition: outCondition,
          movementType: DriverCustodyMovementType.DELIVERED_TO_CUSTOMER,
          quantityDelta: -take,
          balanceBefore: outBefore,
          balanceAfter: outAfter,
          deliveryId,
          createdAt: outMove.createdAt,
        });

        if (item.tracksEmptyReturn && item.fulfillmentMode === SaleMode.EXCHANGE) {
          const emptyKey = `${p.driverId}:${item.productId}:${StockCondition.EMPTY}`;
          const emptyState = lockedBalances.get(emptyKey)!;
          const emptyBefore = emptyState.quantity;
          const emptyAfter = emptyBefore + take;

          await tx.driverCustodyBalance.update({
            where: { id: emptyState.id },
            data: { quantity: emptyAfter },
          });
          emptyState.quantity = emptyAfter;

          const emptyMove = await tx.driverCustodyMovement.create({
            data: {
              establishmentId,
              driverId: p.driverId,
              productId: item.productId,
              stockCondition: StockCondition.EMPTY,
              movementType: DriverCustodyMovementType.EMPTY_COLLECTED,
              quantityDelta: take,
              balanceBefore: emptyBefore,
              balanceAfter: emptyAfter,
              deliveryId,
              createdByUserId: actorUserId,
            },
            select: { id: true, createdAt: true },
          });

          applied.push({
            id: emptyMove.id,
            driverId: p.driverId,
            driverCode: p.driverCode,
            productId: item.productId,
            sku: item.sku,
            productName: item.productName,
            stockCondition: StockCondition.EMPTY,
            movementType: DriverCustodyMovementType.EMPTY_COLLECTED,
            quantityDelta: take,
            balanceBefore: emptyBefore,
            balanceAfter: emptyAfter,
            deliveryId,
            createdAt: emptyMove.createdAt,
          });
        }

        remaining -= take;
      }
    }

    return applied;
  }

  /**
   * Al despachar una reposición DAMAGED_REPLACEMENT:
   * Saca cilindros FULL del almacén (DAMAGED_REPLACEMENT_OUT) y los acredita en custodia del
   * motorizado PRINCIPAL vinculados a deliveryId (LOADED_FROM_STORE), sin generar venta ni comisión.
   */
  async dispatchDamagedReplacementTx(
    tx: Prisma.TransactionClient,
    establishmentId: string,
    actorUserId: string,
    deliveryId: string,
    principalDriver: { id: string; driverCode: string },
    items: ReplacementItemInput[],
    reason: string,
  ): Promise<{
    warehouseMovements: Awaited<
      ReturnType<InventoryKardexService['applyWarehouseMovementsTx']>
    >;
    custodyMovements: AppliedCustodyMovement[];
  }> {
    const warehouseReqs: WarehouseMovementRequest[] = items.map((item) => ({
      productId: item.productId,
      productName: item.productName,
      sku: item.sku,
      tracksEmptyReturn: item.tracksEmptyReturn,
      stockCondition: StockCondition.FULL,
      movementType: InventoryMovementType.DAMAGED_REPLACEMENT_OUT,
      quantityDelta: -item.quantity,
      referenceType: 'DELIVERY',
      referenceId: deliveryId,
      notes: `[Reposición por fuga/daño] ${reason}`,
    }));

    const custodyReqs: CustodyMovementRequest[] = items.map((item) => ({
      driverId: principalDriver.id,
      driverCode: principalDriver.driverCode,
      productId: item.productId,
      sku: item.sku,
      productName: item.productName,
      tracksEmptyReturn: item.tracksEmptyReturn,
      stockCondition: StockCondition.FULL,
      movementType: DriverCustodyMovementType.LOADED_FROM_STORE,
      quantityDelta: item.quantity,
      deliveryId,
    }));

    // Orden global estricto: inventory_balances -> driver_custody_balances
    const warehouseMovements =
      await this.inventoryKardex.applyWarehouseMovementsTx(
        tx,
        establishmentId,
        actorUserId,
        warehouseReqs,
      );

    const custodyMovements = await this.applyCustodyMovementsTx(
      tx,
      establishmentId,
      actorUserId,
      custodyReqs,
    );

    return { warehouseMovements, custodyMovements };
  }

  /**
   * Al completarse (DELIVERED) una reposición DAMAGED_REPLACEMENT:
   * - Descuenta FULL en custodia del motorizado (DELIVERED_TO_CUSTOMER).
   * - Acredita DAMAGED_LEAK en custodia del motorizado (DAMAGED_COLLECTED).
   * Cuando el motorizado regresa a bodega, devuelve DAMAGED_LEAK vía /driver-custody/return (DAMAGED_RECEIVE_IN).
   */
  async completeDamagedReplacementTx(
    tx: Prisma.TransactionClient,
    establishmentId: string,
    actorUserId: string,
    deliveryId: string,
    participants: DeliveryCustodyParticipant[],
  ): Promise<AppliedCustodyMovement[]> {
    const loadedRows = await tx.driverCustodyMovement.findMany({
      where: {
        establishmentId,
        deliveryId,
        movementType: DriverCustodyMovementType.LOADED_FROM_STORE,
      },
      select: {
        driverId: true,
        productId: true,
        quantityDelta: true,
        driver: { select: { driverCode: true } },
        product: {
          select: { sku: true, name: true, tracksEmptyReturn: true },
        },
      },
      orderBy: [{ productId: 'asc' }, { createdAt: 'asc' }],
    });

    if (loadedRows.length === 0) {
      throw new ConflictException({
        errorCode: 'REPLACEMENT_ITEMS_NOT_FOUND',
        message:
          'No se encontraron cilindros despachados en custodia para completar esta reposición.',
      });
    }

    const principal =
      participants.find((p) => p.participantRole === ParticipantRole.PRINCIPAL) ??
      participants[0];

    const movements: CustodyMovementRequest[] = [];
    for (const row of loadedRows) {
      const targetDriverId =
        participants.some((p) => p.driverId === row.driverId)
          ? row.driverId
          : principal.driverId;
      const targetDriverCode =
        participants.find((p) => p.driverId === targetDriverId)?.driverCode ??
        row.driver.driverCode;
      const qty = Math.abs(row.quantityDelta);

      movements.push({
        driverId: targetDriverId,
        driverCode: targetDriverCode,
        productId: row.productId,
        sku: row.product.sku,
        productName: row.product.name,
        tracksEmptyReturn: row.product.tracksEmptyReturn,
        stockCondition: StockCondition.FULL,
        movementType: DriverCustodyMovementType.DELIVERED_TO_CUSTOMER,
        quantityDelta: -qty,
        deliveryId,
      });

      movements.push({
        driverId: targetDriverId,
        driverCode: targetDriverCode,
        productId: row.productId,
        sku: row.product.sku,
        productName: row.product.name,
        tracksEmptyReturn: row.product.tracksEmptyReturn,
        stockCondition: StockCondition.DAMAGED_LEAK,
        movementType: DriverCustodyMovementType.DAMAGED_COLLECTED,
        quantityDelta: qty,
        deliveryId,
      });
    }

    return this.applyCustodyMovementsTx(
      tx,
      establishmentId,
      actorUserId,
      movements,
    );
  }

  /**
   * Al reasignar una reposición DAMAGED_REPLACEMENT a un nuevo motorizado PRINCIPAL:
   * transfiere la custodia de los cilindros FULL despachados hacia el nuevo motorizado.
   */
  async transferDamagedReplacementCustodyTx(
    tx: Prisma.TransactionClient,
    establishmentId: string,
    actorUserId: string,
    oldDeliveryId: string,
    newDeliveryId: string,
    newPrincipal: { id: string; driverCode: string },
  ): Promise<void> {
    const loadedRows = await tx.driverCustodyMovement.findMany({
      where: {
        establishmentId,
        deliveryId: oldDeliveryId,
        movementType: DriverCustodyMovementType.LOADED_FROM_STORE,
      },
      select: {
        driverId: true,
        productId: true,
        quantityDelta: true,
        driver: { select: { driverCode: true } },
        product: {
          select: { sku: true, name: true, tracksEmptyReturn: true },
        },
      },
      orderBy: [{ productId: 'asc' }],
    });

    if (loadedRows.length === 0) return;

    const movements: CustodyMovementRequest[] = [];
    for (const row of loadedRows) {
      const qty = Math.abs(row.quantityDelta);
      movements.push({
        driverId: row.driverId,
        driverCode: row.driver.driverCode,
        productId: row.productId,
        sku: row.product.sku,
        productName: row.product.name,
        tracksEmptyReturn: row.product.tracksEmptyReturn,
        stockCondition: StockCondition.FULL,
        movementType: DriverCustodyMovementType.RETURNED_TO_STORE,
        quantityDelta: -qty,
        deliveryId: oldDeliveryId,
      });
      movements.push({
        driverId: newPrincipal.id,
        driverCode: newPrincipal.driverCode,
        productId: row.productId,
        sku: row.product.sku,
        productName: row.product.name,
        tracksEmptyReturn: row.product.tracksEmptyReturn,
        stockCondition: StockCondition.FULL,
        movementType: DriverCustodyMovementType.LOADED_FROM_STORE,
        quantityDelta: qty,
        deliveryId: newDeliveryId,
      });
    }

    if (movements.length > 0) {
      await this.applyCustodyMovementsTx(
        tx,
        establishmentId,
        actorUserId,
        movements,
      );
    }
  }

  private async lockSingleCustodyRowTx(
    tx: Prisma.TransactionClient,
    establishmentId: string,
    driverId: string,
    productId: string,
    stockCondition: StockCondition,
  ): Promise<{ id: string; quantity: number }> {
    await tx.$executeRaw`
      INSERT INTO driver_custody_balances (
        id,
        establishment_id,
        driver_id,
        product_id,
        stock_condition,
        quantity,
        updated_at
      )
      VALUES (
        gen_random_uuid(),
        CAST(${establishmentId} AS uuid),
        CAST(${driverId} AS uuid),
        CAST(${productId} AS uuid),
        CAST(${stockCondition} AS "StockCondition"),
        0,
        NOW()
      )
      ON CONFLICT (establishment_id, driver_id, product_id, stock_condition) DO NOTHING
    `;

    const rows = await tx.$queryRaw<Array<{ id: string; quantity: number }>>`
      SELECT id, quantity
      FROM driver_custody_balances
      WHERE establishment_id = CAST(${establishmentId} AS uuid)
        AND driver_id = CAST(${driverId} AS uuid)
        AND product_id = CAST(${productId} AS uuid)
        AND stock_condition = CAST(${stockCondition} AS "StockCondition")
      FOR UPDATE
    `;

    if (rows.length === 0) {
      throw new ConflictException({
        errorCode: 'CUSTODY_LOCK_FAILED',
        message:
          'No fue posible adquirir el bloqueo de custodia del motorizado.',
      });
    }

    return {
      id: rows[0].id,
      quantity: Number(rows[0].quantity),
    };
  }

  private mapMovementRow(
    row: SelectedCustodyMovement,
  ): DriverCustodyMovementView {
    return {
      id: row.id,
      driverId: row.driverId,
      driverCode: row.driver.driverCode,
      driverFullName: row.driver.user.fullName,
      productId: row.productId,
      sku: row.product.sku,
      productName: row.product.name,
      brandName: row.product.brand?.name ?? null,
      brandColorHex:
        row.product.colorOverride ?? row.product.brand?.defaultColorHex ?? null,
      sizeLabel: row.product.size?.label ?? null,
      stockCondition: row.stockCondition,
      movementType: row.movementType,
      quantityDelta: row.quantityDelta,
      balanceBefore: row.balanceBefore,
      balanceAfter: row.balanceAfter,
      deliveryId: row.deliveryId,
      orderNumber: row.delivery?.order.orderNumber ?? null,
      createdBy: {
        id: row.createdByUser.id,
        fullName: row.createdByUser.fullName,
        role: row.createdByUser.role,
      },
      createdAt: row.createdAt,
    };
  }
}
