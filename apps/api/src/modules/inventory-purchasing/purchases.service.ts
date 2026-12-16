import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  InventoryMovementType,
  Prisma,
  PurchaseStatus,
  StockCondition,
} from '@prisma/client';
import type { AuthenticatedUser } from '../../common/types/auth.types';
import { IdempotencyService } from '../../infrastructure/idempotency/idempotency.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type {
  CancelPurchaseDto,
  CreatePurchaseDto,
  ListPurchasesQueryDto,
} from './dto/purchasing.dto';
import {
  InventoryKardexService,
  type WarehouseMovementRequest,
} from './inventory-kardex.service';
import {
  computePurchaseTotals,
  formatDateOnlyIso,
  formatPurchaseNumber,
  parseStrictCalendarDate,
  resolvePrimarySaleCondition,
  type InventoryRequestMeta,
} from './utils/inventory-purchasing.util';

const PURCHASE_SELECT = {
  id: true,
  purchaseNumber: true,
  supplierId: true,
  purchaseDate: true,
  status: true,
  totalCostNio: true,
  notes: true,
  confirmedByUserId: true,
  confirmedAt: true,
  createdByUserId: true,
  createdAt: true,
  updatedAt: true,
  supplier: {
    select: {
      id: true,
      name: true,
      phone: true,
      brand: {
        select: { id: true, name: true, defaultColorHex: true },
      },
    },
  },
  createdByUser: {
    select: { id: true, fullName: true, role: true },
  },
  confirmedByUser: {
    select: { id: true, fullName: true, role: true },
  },
  items: {
    select: {
      id: true,
      productId: true,
      quantityReceived: true,
      emptiesReturnedToSupplier: true,
      unitCostNio: true,
      lineTotalNio: true,
      product: {
        select: {
          sku: true,
          name: true,
          colorOverride: true,
          tracksEmptyReturn: true,
          brand: {
            select: { name: true, defaultColorHex: true },
          },
          size: { select: { label: true } },
        },
      },
    },
    orderBy: { id: 'asc' },
  },
} satisfies Prisma.PurchaseSelect;

type SelectedPurchase = Prisma.PurchaseGetPayload<{
  select: typeof PURCHASE_SELECT;
}>;

export interface PurchaseDetailView {
  id: string;
  purchaseNumber: string;
  supplierId: string;
  supplierName: string;
  supplierBrandName: string | null;
  supplierBrandColorHex: string | null;
  purchaseDate: string;
  status: PurchaseStatus;
  totalCostNio: string;
  notes: string | null;
  createdBy: { id: string; fullName: string; role: string };
  confirmedBy: { id: string; fullName: string; role: string } | null;
  confirmedAt: Date | null;
  items: Array<{
    id: string;
    productId: string;
    sku: string;
    productName: string;
    brandName: string | null;
    brandColorHex: string | null;
    sizeLabel: string | null;
    tracksEmptyReturn: boolean;
    quantityReceived: number;
    emptiesReturnedToSupplier: number;
    unitCostNio: string;
    lineTotalNio: string;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class PurchasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
    private readonly audit: AuditService,
    private readonly inventoryKardex: InventoryKardexService,
  ) {}

  async list(establishmentId: string, query: ListPurchasesQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    let dateRange: { gte?: Date; lte?: Date } | undefined;
    if (query.dateFrom || query.dateTo) {
      const gte = query.dateFrom
        ? parseStrictCalendarDate(query.dateFrom, 'dateFrom')
        : undefined;
      const lte = query.dateTo
        ? parseStrictCalendarDate(query.dateTo, 'dateTo')
        : undefined;

      if (gte && lte && gte > lte) {
        throw new BadRequestException({
          errorCode: 'INVALID_DATE_RANGE',
          message: 'dateFrom no puede ser posterior a dateTo.',
        });
      }
      dateRange = { ...(gte ? { gte } : {}), ...(lte ? { lte } : {}) };
    }

    const where: Prisma.PurchaseWhereInput = {
      establishmentId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
      ...(dateRange ? { purchaseDate: dateRange } : {}),
      ...(query.search
        ? {
            OR: [
              { purchaseNumber: { contains: query.search, mode: 'insensitive' } },
              { notes: { contains: query.search, mode: 'insensitive' } },
              {
                supplier: {
                  name: { contains: query.search, mode: 'insensitive' },
                },
              },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.purchase.count({ where }),
      this.prisma.purchase.findMany({
        where,
        select: PURCHASE_SELECT,
        orderBy: [{ purchaseDate: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
    ]);

    return {
      data: rows.map((row) => this.mapPurchase(row)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getById(
    establishmentId: string,
    purchaseId: string,
  ): Promise<{ data: PurchaseDetailView }> {
    const row = await this.prisma.purchase.findFirst({
      where: { id: purchaseId, establishmentId },
      select: PURCHASE_SELECT,
    });

    if (!row) {
      throw new NotFoundException({
        errorCode: 'PURCHASE_NOT_FOUND',
        message: 'La compra solicitada no existe en este establecimiento.',
      });
    }

    return { data: this.mapPurchase(row) };
  }

  async create(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: CreatePurchaseDto,
    rawIdempotencyKey: string | undefined,
    meta: InventoryRequestMeta,
  ) {
    const purchaseDate = parseStrictCalendarDate(
      dto.purchaseDate,
      'purchaseDate',
    );
    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    const normalizedItems = dto.items.map((item) => ({
      productId: item.productId,
      quantityReceived: item.quantityReceived,
      emptiesReturnedToSupplier: item.emptiesReturnedToSupplier ?? 0,
      unitCostNio: item.unitCostNio,
    }));

    // Validar unicidad de productId dentro de una misma compra
    const seenProducts = new Set<string>();
    for (const item of normalizedItems) {
      if (seenProducts.has(item.productId)) {
        throw new BadRequestException({
          errorCode: 'DUPLICATE_PRODUCT_IN_PURCHASE',
          message:
            'No puedes repetir el mismo producto en dos líneas distintas de la misma compra.',
        });
      }
      seenProducts.add(item.productId);
    }

    const { lines, totalCostNio } = computePurchaseTotals(normalizedItems);

    return this.idempotency.execute<PurchaseDetailView>({
      operationKey: 'POST:/purchasing/orders',
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        supplierId: dto.supplierId,
        purchaseDate: dto.purchaseDate,
        notes: dto.notes ?? null,
        items: lines.map((l) => ({
          productId: l.productId,
          quantityReceived: l.quantityReceived,
          emptiesReturnedToSupplier: l.emptiesReturnedToSupplier,
          unitCostNio: l.unitCostNio.toFixed(2),
        })),
      },
      responseStatus: 201,
      resourceType: 'purchase',
      execute: async (tx) => {
        const supplier = await tx.supplier.findFirst({
          where: { id: dto.supplierId, establishmentId },
          select: { id: true, name: true, isActive: true },
        });

        if (!supplier) {
          throw new NotFoundException({
            errorCode: 'SUPPLIER_NOT_FOUND',
            message: 'El proveedor seleccionado no existe en este establecimiento.',
          });
        }

        if (!supplier.isActive) {
          throw new ConflictException({
            errorCode: 'SUPPLIER_INACTIVE',
            message: `El proveedor "${supplier.name}" está inactivo y no admite nuevas compras.`,
          });
        }

        const productIds = lines.map((l) => l.productId);
        const products = await tx.product.findMany({
          where: {
            establishmentId,
            id: { in: productIds },
          },
          select: {
            id: true,
            sku: true,
            name: true,
            tracksEmptyReturn: true,
            isActive: true,
          },
        });

        const productById = new Map(products.map((p) => [p.id, p]));
        for (const line of lines) {
          const prod = productById.get(line.productId);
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
              message: `El producto "${prod.name}" está inactivo y no puede incluirse en una compra.`,
            });
          }
          if (!prod.tracksEmptyReturn && line.emptiesReturnedToSupplier > 0) {
            throw new BadRequestException({
              errorCode: 'EMPTIES_RETURN_NOT_APPLICABLE',
              message: `El producto "${prod.name}" no controla envases vacíos; emptiesReturnedToSupplier debe ser 0.`,
            });
          }
        }

        const purchaseNumber = await this.nextPurchaseNumberTx(
          tx,
          establishmentId,
        );

        const createdHeader = await tx.purchase.create({
          data: {
            establishmentId,
            purchaseNumber,
            supplierId: supplier.id,
            purchaseDate,
            status: PurchaseStatus.DRAFT,
            totalCostNio,
            notes: dto.notes ?? null,
            createdByUserId: actor.id,
          },
          select: { id: true },
        });

        await tx.purchaseItem.createMany({
          data: lines.map((l) => ({
            establishmentId,
            purchaseId: createdHeader.id,
            productId: l.productId,
            quantityReceived: l.quantityReceived,
            emptiesReturnedToSupplier: l.emptiesReturnedToSupplier,
            unitCostNio: l.unitCostNio,
            lineTotalNio: l.lineTotalNio,
          })),
        });

        const created = await tx.purchase.findUniqueOrThrow({
          where: { id: createdHeader.id },
          select: PURCHASE_SELECT,
        });

        const mapped = this.mapPurchase(created);

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'inventory-purchasing',
            entityType: 'purchase',
            entityId: mapped.id,
            action: 'PURCHASE_CREATED',
            afterData: {
              purchaseNumber: mapped.purchaseNumber,
              supplierId: mapped.supplierId,
              supplierName: mapped.supplierName,
              purchaseDate: mapped.purchaseDate,
              status: mapped.status,
              totalCostNio: mapped.totalCostNio,
              itemCount: mapped.items.length,
            },
            metadata: {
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

  async confirm(
    actor: AuthenticatedUser,
    establishmentId: string,
    purchaseId: string,
    rawIdempotencyKey: string | undefined,
    meta: InventoryRequestMeta,
  ) {
    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    return this.idempotency.execute<PurchaseDetailView>({
      operationKey: `POST:/purchasing/orders/${purchaseId}/confirm`,
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: { purchaseId },
      responseStatus: 200,
      resourceType: 'purchase',
      resourceId: purchaseId,
      execute: async (tx) => {
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id
          FROM purchases
          WHERE establishment_id = CAST(${establishmentId} AS uuid)
            AND id = CAST(${purchaseId} AS uuid)
          FOR UPDATE
        `;

        if (locked.length === 0) {
          throw new NotFoundException({
            errorCode: 'PURCHASE_NOT_FOUND',
            message: 'La compra solicitada no existe en este establecimiento.',
          });
        }

        const existing = await tx.purchase.findFirst({
          where: { id: purchaseId, establishmentId },
          select: PURCHASE_SELECT,
        });

        if (!existing) {
          throw new NotFoundException({
            errorCode: 'PURCHASE_NOT_FOUND',
            message: 'La compra solicitada no existe en este establecimiento.',
          });
        }

        if (existing.status === PurchaseStatus.CONFIRMED) {
          throw new ConflictException({
            errorCode: 'PURCHASE_ALREADY_CONFIRMED',
            message: `La compra ${existing.purchaseNumber} ya fue confirmada e ingresada al inventario.`,
          });
        }

        if (existing.status === PurchaseStatus.VOIDED) {
          throw new UnprocessableEntityException({
            errorCode: 'PURCHASE_ALREADY_VOIDED',
            message: `La compra ${existing.purchaseNumber} está anulada y no puede confirmarse.`,
          });
        }

        const warehouseMovements: WarehouseMovementRequest[] = [];
        for (const item of existing.items) {
          warehouseMovements.push({
            productId: item.productId,
            productName: item.product.name,
            sku: item.product.sku,
            tracksEmptyReturn: item.product.tracksEmptyReturn,
            stockCondition: resolvePrimarySaleCondition(
              item.product.tracksEmptyReturn,
            ),
            movementType: InventoryMovementType.PURCHASE_IN,
            quantityDelta: item.quantityReceived,
            referenceType: 'PURCHASE',
            referenceId: existing.id,
            notes: `Ingreso por compra ${existing.purchaseNumber} (${existing.supplier.name})`,
          });

          if (item.emptiesReturnedToSupplier > 0) {
            warehouseMovements.push({
              productId: item.productId,
              productName: item.product.name,
              sku: item.product.sku,
              tracksEmptyReturn: item.product.tracksEmptyReturn,
              stockCondition: StockCondition.EMPTY,
              movementType: InventoryMovementType.SUPPLIER_EMPTY_OUT,
              quantityDelta: -item.emptiesReturnedToSupplier,
              referenceType: 'PURCHASE',
              referenceId: existing.id,
              notes: `Entrega de envases vacíos al proveedor en compra ${existing.purchaseNumber}`,
            });
          }
        }

        const appliedMovements =
          await this.inventoryKardex.applyWarehouseMovementsTx(
            tx,
            establishmentId,
            actor.id,
            warehouseMovements,
          );

        const now = new Date();
        const confirmed = await tx.purchase.update({
          where: { id: existing.id },
          data: {
            status: PurchaseStatus.CONFIRMED,
            confirmedByUserId: actor.id,
            confirmedAt: now,
          },
          select: PURCHASE_SELECT,
        });

        const mapped = this.mapPurchase(confirmed);

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'inventory-purchasing',
            entityType: 'purchase',
            entityId: mapped.id,
            action: 'PURCHASE_CONFIRMED',
            beforeData: {
              purchaseNumber: existing.purchaseNumber,
              status: existing.status,
            },
            afterData: {
              purchaseNumber: mapped.purchaseNumber,
              status: mapped.status,
              totalCostNio: mapped.totalCostNio,
              confirmedAt: mapped.confirmedAt,
              kardexMovements: appliedMovements.map((m) => ({
                movementId: m.id,
                productId: m.productId,
                stockCondition: m.stockCondition,
                movementType: m.movementType,
                quantityDelta: m.quantityDelta,
                balanceBefore: m.balanceBefore,
                balanceAfter: m.balanceAfter,
              })),
            },
            metadata: {
              supplierId: mapped.supplierId,
              supplierName: mapped.supplierName,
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

  async cancel(
    actor: AuthenticatedUser,
    establishmentId: string,
    purchaseId: string,
    dto: CancelPurchaseDto,
    rawIdempotencyKey: string | undefined,
    meta: InventoryRequestMeta,
  ) {
    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    return this.idempotency.execute<PurchaseDetailView>({
      operationKey: `POST:/purchasing/orders/${purchaseId}/cancel`,
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        purchaseId,
        reason: dto.reason,
      },
      responseStatus: 200,
      resourceType: 'purchase',
      resourceId: purchaseId,
      execute: async (tx) => {
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id
          FROM purchases
          WHERE establishment_id = CAST(${establishmentId} AS uuid)
            AND id = CAST(${purchaseId} AS uuid)
          FOR UPDATE
        `;

        if (locked.length === 0) {
          throw new NotFoundException({
            errorCode: 'PURCHASE_NOT_FOUND',
            message: 'La compra solicitada no existe en este establecimiento.',
          });
        }

        const existing = await tx.purchase.findFirst({
          where: { id: purchaseId, establishmentId },
          select: PURCHASE_SELECT,
        });

        if (!existing) {
          throw new NotFoundException({
            errorCode: 'PURCHASE_NOT_FOUND',
            message: 'La compra solicitada no existe en este establecimiento.',
          });
        }

        if (existing.status === PurchaseStatus.CONFIRMED) {
          throw new UnprocessableEntityException({
            errorCode: 'PURCHASE_CONFIRMED_CANNOT_BE_CANCELLED',
            message: `La compra ${existing.purchaseNumber} ya fue confirmada en Kardex y no puede anularse. Si requieres corregir existencias, utiliza un ajuste autorizado de inventario.`,
          });
        }

        if (existing.status === PurchaseStatus.VOIDED) {
          throw new ConflictException({
            errorCode: 'PURCHASE_ALREADY_VOIDED',
            message: `La compra ${existing.purchaseNumber} ya se encuentra anulada.`,
          });
        }

        const mergedNotes = existing.notes
          ? `${existing.notes}\n[Anulada] ${dto.reason}`
          : `[Anulada] ${dto.reason}`;

        const voided = await tx.purchase.update({
          where: { id: existing.id },
          data: {
            status: PurchaseStatus.VOIDED,
            notes: mergedNotes,
          },
          select: PURCHASE_SELECT,
        });

        const mapped = this.mapPurchase(voided);

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'inventory-purchasing',
            entityType: 'purchase',
            entityId: mapped.id,
            action: 'PURCHASE_VOIDED',
            beforeData: {
              purchaseNumber: existing.purchaseNumber,
              status: existing.status,
            },
            afterData: {
              purchaseNumber: mapped.purchaseNumber,
              status: mapped.status,
            },
            metadata: {
              reason: dto.reason,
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

  private async nextPurchaseNumberTx(
    tx: Prisma.TransactionClient,
    establishmentId: string,
  ): Promise<string> {
    await tx.$executeRaw`
      SELECT pg_advisory_xact_lock(hashtext(${`cge:purchase_number:${establishmentId}`}))
    `;

    const lastRows = await tx.$queryRaw<Array<{ max_seq: number | null }>>`
      SELECT MAX(
        CASE
          WHEN purchase_number ~ '^PUR-[0-9]+$'
          THEN CAST(SUBSTRING(purchase_number FROM 5) AS INTEGER)
          ELSE NULL
        END
      ) AS max_seq
      FROM purchases
      WHERE establishment_id = CAST(${establishmentId} AS uuid)
    `;

    const nextSeq = Number(lastRows[0]?.max_seq ?? 0) + 1;
    return formatPurchaseNumber(nextSeq);
  }

  private mapPurchase(row: SelectedPurchase): PurchaseDetailView {
    return {
      id: row.id,
      purchaseNumber: row.purchaseNumber,
      supplierId: row.supplierId,
      supplierName: row.supplier.name,
      supplierBrandName: row.supplier.brand?.name ?? null,
      supplierBrandColorHex: row.supplier.brand?.defaultColorHex ?? null,
      purchaseDate: formatDateOnlyIso(row.purchaseDate),
      status: row.status,
      totalCostNio: row.totalCostNio.toFixed(2),
      notes: row.notes,
      createdBy: {
        id: row.createdByUser.id,
        fullName: row.createdByUser.fullName,
        role: row.createdByUser.role,
      },
      confirmedBy: row.confirmedByUser
        ? {
            id: row.confirmedByUser.id,
            fullName: row.confirmedByUser.fullName,
            role: row.confirmedByUser.role,
          }
        : null,
      confirmedAt: row.confirmedAt,
      items: row.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        sku: item.product.sku,
        productName: item.product.name,
        brandName: item.product.brand?.name ?? null,
        brandColorHex:
          item.product.colorOverride ??
          item.product.brand?.defaultColorHex ??
          null,
        sizeLabel: item.product.size?.label ?? null,
        tracksEmptyReturn: item.product.tracksEmptyReturn,
        quantityReceived: item.quantityReceived,
        emptiesReturnedToSupplier: item.emptiesReturnedToSupplier,
        unitCostNio: item.unitCostNio.toFixed(2),
        lineTotalNio: item.lineTotalNio.toFixed(2),
      })),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
