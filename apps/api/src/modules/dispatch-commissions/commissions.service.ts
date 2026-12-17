import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  CommissionEntryStatus,
  CommissionSettlementStatus,
  DeliveryType,
  ParticipantRole,
  Prisma,
  UserRole,
} from '@prisma/client';
import type { AuthenticatedUser } from '../../common/types/auth.types';
import { IdempotencyService } from '../../infrastructure/idempotency/idempotency.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { DispatchRequestMeta } from './drivers.service';
import type {
  CreateCommissionAdjustmentDto,
  ListCommissionAdjustmentsQueryDto,
  ListCommissionEntriesQueryDto,
  ListCommissionSettlementsQueryDto,
  PrepareCommissionSettlementDto,
  SettleCommissionSettlementDto,
  VoidCommissionSettlementDto,
} from './dto/commission.dto';
import {
  calculateDeliveryCommissions,
  computeCommissionableBaseNio,
  parseSettlementPeriodDates,
  parseSignedNonZeroNioDecimal,
  type CommissionableItemInput,
  type DeliveryParticipantCommissionInput,
} from './utils/commissions.util';
import { parseOptionalDateRange } from './utils/dispatch.util';

const COMMISSION_ENTRY_SELECT = {
  id: true,
  deliveryId: true,
  orderId: true,
  driverId: true,
  commissionRuleId: true,
  participantRole: true,
  rateSnapshot: true,
  commissionableBaseNio: true,
  poolAmountNio: true,
  weightSnapshot: true,
  amountNio: true,
  status: true,
  settlementId: true,
  accruedAt: true,
  order: {
    select: {
      orderNumber: true,
      totalNio: true,
      deliveredAt: true,
      snapshotCustomerName: true,
    },
  },
  delivery: {
    select: {
      deliveryType: true,
      deliveredAt: true,
    },
  },
  driver: {
    select: {
      id: true,
      driverCode: true,
      user: { select: { id: true, fullName: true } },
    },
  },
  settlement: {
    select: {
      id: true,
      settlementNumber: true,
      status: true,
    },
  },
} satisfies Prisma.CommissionEntrySelect;

type SelectedCommissionEntry = Prisma.CommissionEntryGetPayload<{
  select: typeof COMMISSION_ENTRY_SELECT;
}>;

const COMMISSION_SETTLEMENT_SELECT = {
  id: true,
  settlementNumber: true,
  driverId: true,
  periodStart: true,
  periodEnd: true,
  totalEntriesNio: true,
  totalAdjustmentsNio: true,
  netPayableNio: true,
  status: true,
  preparedByUserId: true,
  preparedAt: true,
  settledByUserId: true,
  settledAt: true,
  driver: {
    select: {
      id: true,
      driverCode: true,
      user: { select: { id: true, fullName: true } },
    },
  },
  preparedByUser: {
    select: { id: true, fullName: true, role: true },
  },
  settledByUser: {
    select: { id: true, fullName: true, role: true },
  },
  entries: {
    select: COMMISSION_ENTRY_SELECT,
    orderBy: [{ accruedAt: 'asc' }, { id: 'asc' }],
  },
  adjustments: {
    select: {
      id: true,
      driverId: true,
      commissionEntryId: true,
      settlementId: true,
      amountNio: true,
      reason: true,
      createdAt: true,
      approvedByUser: {
        select: { id: true, fullName: true, role: true },
      },
    },
    orderBy: { createdAt: 'asc' },
  },
} satisfies Prisma.CommissionSettlementSelect;

type SelectedCommissionSettlement = Prisma.CommissionSettlementGetPayload<{
  select: typeof COMMISSION_SETTLEMENT_SELECT;
}>;

const COMMISSION_ADJUSTMENT_SELECT = {
  id: true,
  driverId: true,
  commissionEntryId: true,
  settlementId: true,
  amountNio: true,
  reason: true,
  createdAt: true,
  driver: {
    select: {
      id: true,
      driverCode: true,
      user: { select: { id: true, fullName: true } },
    },
  },
  approvedByUser: {
    select: { id: true, fullName: true, role: true },
  },
  commissionEntry: {
    select: {
      id: true,
      orderId: true,
      amountNio: true,
      order: { select: { orderNumber: true } },
    },
  },
  settlement: {
    select: {
      id: true,
      settlementNumber: true,
      status: true,
    },
  },
} satisfies Prisma.CommissionAdjustmentSelect;

type SelectedCommissionAdjustment = Prisma.CommissionAdjustmentGetPayload<{
  select: typeof COMMISSION_ADJUSTMENT_SELECT;
}>;

export interface AccruedDeliveryCommissionSummary {
  accrued: boolean;
  commissionRuleId: string | null;
  rateSnapshot: string | null;
  commissionableBaseNio: string;
  poolAmountNio: string;
  entries: Array<{
    id: string;
    driverId: string;
    participantRole: string;
    weightSnapshot: string;
    amountNio: string;
  }>;
}

@Injectable()
export class CommissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Devengo atómico e idempotente de comisiones dentro de la misma transacción
   * de confirmación de entrega (POST /deliveries/:id/transition -> DELIVERED).
   * - Únicamente aplica a DeliveryType.STANDARD_ORDER (jamás DAMAGED_REPLACEMENT).
   * - Usa exclusivamente ítems con isCommissionableSnapshot === true.
   * - Respeta UNIQUE (delivery_id, driver_id) y PROP-OQ-004 (bolsa única + cuadre de centavos).
   */
  async accrueForDeliveredStandardOrderTx(
    tx: Prisma.TransactionClient,
    params: {
      establishmentId: string;
      actor: AuthenticatedUser;
      deliveryId: string;
      deliveryType: DeliveryType;
      orderId: string;
      orderNumber: string;
      items: ReadonlyArray<CommissionableItemInput>;
      participants: ReadonlyArray<DeliveryParticipantCommissionInput>;
      now: Date;
      meta: DispatchRequestMeta;
    },
  ): Promise<AccruedDeliveryCommissionSummary> {
    if (params.deliveryType !== DeliveryType.STANDARD_ORDER) {
      return {
        accrued: false,
        commissionRuleId: null,
        rateSnapshot: null,
        commissionableBaseNio: '0.00',
        poolAmountNio: '0.00',
        entries: [],
      };
    }

    const baseNio = computeCommissionableBaseNio(params.items);
    if (baseNio.lte(0) || params.participants.length === 0) {
      return {
        accrued: false,
        commissionRuleId: null,
        rateSnapshot: null,
        commissionableBaseNio: baseNio.toFixed(2),
        poolAmountNio: '0.00',
        entries: [],
      };
    }

    // Guardia de idempotencia estructural sobre UNIQUE (delivery_id, driver_id)
    const existingEntries = await tx.commissionEntry.findMany({
      where: {
        establishmentId: params.establishmentId,
        deliveryId: params.deliveryId,
      },
      select: {
        id: true,
        driverId: true,
        commissionRuleId: true,
        participantRole: true,
        rateSnapshot: true,
        commissionableBaseNio: true,
        poolAmountNio: true,
        weightSnapshot: true,
        amountNio: true,
      },
    });
    if (existingEntries.length > 0) {
      return {
        accrued: true,
        commissionRuleId: existingEntries[0].commissionRuleId,
        rateSnapshot: existingEntries[0].rateSnapshot.toFixed(4),
        commissionableBaseNio: existingEntries[0].commissionableBaseNio.toFixed(2),
        poolAmountNio: existingEntries[0].poolAmountNio.toFixed(2),
        entries: existingEntries.map((e) => ({
          id: e.id,
          driverId: e.driverId,
          participantRole: e.participantRole,
          weightSnapshot: e.weightSnapshot.toFixed(4),
          amountNio: e.amountNio.toFixed(2),
        })),
      };
    }

    const activeRule = await tx.commissionRule.findFirst({
      where: {
        establishmentId: params.establishmentId,
        effectiveTo: null,
      },
      select: {
        id: true,
        rate: true,
        splitPolicy: true,
      },
    });

    if (!activeRule) {
      throw new ConflictException({
        errorCode: 'ACTIVE_COMMISSION_RULE_NOT_FOUND',
        message:
          'No existe una regla de comisión vigente configurada para este establecimiento.',
      });
    }

    const calculation = calculateDeliveryCommissions({
      items: params.items,
      participants: params.participants,
      ruleRate: activeRule.rate,
    });

    const createdEntries: AccruedDeliveryCommissionSummary['entries'] = [];
    for (const share of calculation.shares) {
      const created = await tx.commissionEntry.create({
        data: {
          establishmentId: params.establishmentId,
          deliveryId: params.deliveryId,
          orderId: params.orderId,
          driverId: share.driverId,
          commissionRuleId: activeRule.id,
          participantRole: share.participantRole,
          rateSnapshot: calculation.rateSnapshot,
          commissionableBaseNio: calculation.commissionableBaseNio,
          poolAmountNio: calculation.poolAmountNio,
          weightSnapshot: share.weightSnapshot,
          amountNio: share.amountNio,
          status: CommissionEntryStatus.ACCRUED,
          accruedAt: params.now,
        },
        select: {
          id: true,
          driverId: true,
          participantRole: true,
          weightSnapshot: true,
          amountNio: true,
        },
      });
      createdEntries.push({
        id: created.id,
        driverId: created.driverId,
        participantRole: created.participantRole,
        weightSnapshot: created.weightSnapshot.toFixed(4),
        amountNio: created.amountNio.toFixed(2),
      });
    }

    await this.audit.record(
      {
        establishmentId: params.establishmentId,
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        module: 'dispatch-commissions',
        entityType: 'commission_entry',
        entityId: params.deliveryId,
        action: 'COMMISSION_ACCRUED',
        afterData: {
          deliveryId: params.deliveryId,
          orderId: params.orderId,
          orderNumber: params.orderNumber,
          commissionRuleId: activeRule.id,
          rateSnapshot: calculation.rateSnapshot.toFixed(4),
          commissionableBaseNio: calculation.commissionableBaseNio.toFixed(2),
          poolAmountNio: calculation.poolAmountNio.toFixed(2),
          entries: createdEntries,
        },
        metadata: {
          result: 'SUCCESS',
          ip: params.meta.ipAddress,
          userAgent: params.meta.userAgent,
        },
        requestId: params.meta.requestId,
      },
      tx,
    );

    return {
      accrued: true,
      commissionRuleId: activeRule.id,
      rateSnapshot: calculation.rateSnapshot.toFixed(4),
      commissionableBaseNio: calculation.commissionableBaseNio.toFixed(2),
      poolAmountNio: calculation.poolAmountNio.toFixed(2),
      entries: createdEntries,
    };
  }

  async listEntries(
    actor: AuthenticatedUser,
    establishmentId: string,
    query: ListCommissionEntriesQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const dateRange = parseOptionalDateRange(query.dateFrom, query.dateTo);

    const driverScopeId = await this.resolveEffectiveDriverFilter(
      actor,
      establishmentId,
      query.driverId,
    );

    const where: Prisma.CommissionEntryWhereInput = {
      establishmentId,
      ...(driverScopeId ? { driverId: driverScopeId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.settlementId ? { settlementId: query.settlementId } : {}),
      ...(query.unsettledOnly
        ? {
            settlementId: null,
            status: {
              in: [
                CommissionEntryStatus.ACCRUED,
                CommissionEntryStatus.PENDING,
              ],
            },
          }
        : {}),
      ...(dateRange ? { accruedAt: dateRange } : {}),
    };

    const summaryBaseWhere: Prisma.CommissionEntryWhereInput = {
      establishmentId,
      ...(driverScopeId ? { driverId: driverScopeId } : {}),
      ...(dateRange ? { accruedAt: dateRange } : {}),
    };

    const [
      total,
      rows,
      pendingUnassignedAgg,
      inDraftAgg,
      settledAgg,
      draftSettlementsCount,
      adjustmentsAgg,
      activeRule,
    ] = await Promise.all([
      this.prisma.commissionEntry.count({ where }),
      this.prisma.commissionEntry.findMany({
        where,
        select: COMMISSION_ENTRY_SELECT,
        orderBy: [{ accruedAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.commissionEntry.aggregate({
        where: {
          ...summaryBaseWhere,
          settlementId: null,
          status: {
            in: [CommissionEntryStatus.ACCRUED, CommissionEntryStatus.PENDING],
          },
        },
        _count: { _all: true },
        _sum: { amountNio: true },
      }),
      this.prisma.commissionEntry.aggregate({
        where: {
          ...summaryBaseWhere,
          settlementId: { not: null },
          status: {
            in: [CommissionEntryStatus.ACCRUED, CommissionEntryStatus.PENDING],
          },
        },
        _count: { _all: true },
        _sum: { amountNio: true },
      }),
      this.prisma.commissionEntry.aggregate({
        where: {
          ...summaryBaseWhere,
          status: CommissionEntryStatus.SETTLED,
        },
        _count: { _all: true },
        _sum: { amountNio: true },
      }),
      actor.role === UserRole.DRIVER
        ? Promise.resolve(0)
        : this.prisma.commissionSettlement.count({
            where: {
              establishmentId,
              ...(driverScopeId ? { driverId: driverScopeId } : {}),
              status: CommissionSettlementStatus.DRAFT,
            },
          }),
      this.prisma.commissionAdjustment.aggregate({
        where: {
          establishmentId,
          ...(driverScopeId ? { driverId: driverScopeId } : {}),
          ...(dateRange ? { createdAt: dateRange } : {}),
        },
        _count: { _all: true },
        _sum: { amountNio: true },
      }),
      this.prisma.commissionRule.findFirst({
        where: { establishmentId, effectiveTo: null },
        select: {
          id: true,
          rate: true,
          splitPolicy: true,
          effectiveFrom: true,
        },
      }),
    ]);

    const pendingUnassignedNio = (
      pendingUnassignedAgg._sum.amountNio ?? new Prisma.Decimal('0.00')
    ).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const inDraftNio = (
      inDraftAgg._sum.amountNio ?? new Prisma.Decimal('0.00')
    ).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const unsettledTotalNio = pendingUnassignedNio
      .plus(inDraftNio)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const settledTotalNio = (
      settledAgg._sum.amountNio ?? new Prisma.Decimal('0.00')
    ).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const adjustmentsTotalNio = (
      adjustmentsAgg._sum.amountNio ?? new Prisma.Decimal('0.00')
    ).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    return {
      data: rows.map((row) => this.mapEntry(row)),
      summary: {
        pendingToSettleCount: pendingUnassignedAgg._count._all,
        pendingToSettleNio: pendingUnassignedNio.toFixed(2),
        inDraftCount: inDraftAgg._count._all,
        inDraftNio: inDraftNio.toFixed(2),
        unsettledEntriesCount:
          pendingUnassignedAgg._count._all + inDraftAgg._count._all,
        unsettledTotalNio: unsettledTotalNio.toFixed(2),
        settledEntriesCount: settledAgg._count._all,
        settledTotalNio: settledTotalNio.toFixed(2),
        draftSettlementsCount:
          actor.role === UserRole.DRIVER ? null : draftSettlementsCount,
        adjustmentsCount: adjustmentsAgg._count._all,
        adjustmentsTotalNio: adjustmentsTotalNio.toFixed(2),
        activeRule: activeRule
          ? {
              id: activeRule.id,
              rate: activeRule.rate.toFixed(4),
              splitPolicy: activeRule.splitPolicy,
              effectiveFrom: activeRule.effectiveFrom,
            }
          : null,
      },
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async listSettlements(
    actor: AuthenticatedUser,
    establishmentId: string,
    query: ListCommissionSettlementsQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const dateRange = parseOptionalDateRange(query.dateFrom, query.dateTo);

    const driverScopeId = await this.resolveEffectiveDriverFilter(
      actor,
      establishmentId,
      query.driverId,
    );

    // Per API-CONTRACTS.md §2.7: DRIVER solo consulta sus propias liquidaciones SETTLED
    if (
      actor.role === UserRole.DRIVER &&
      query.status &&
      query.status !== CommissionSettlementStatus.SETTLED
    ) {
      throw new ForbiddenException({
        errorCode: 'COMMISSION_ACCESS_DENIED',
        message: 'Solo puedes consultar tus propias liquidaciones confirmadas.',
      });
    }

    const effectiveStatus =
      actor.role === UserRole.DRIVER
        ? CommissionSettlementStatus.SETTLED
        : query.status;

    const where: Prisma.CommissionSettlementWhereInput = {
      establishmentId,
      ...(driverScopeId ? { driverId: driverScopeId } : {}),
      ...(effectiveStatus ? { status: effectiveStatus } : {}),
      ...(dateRange ? { preparedAt: dateRange } : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.commissionSettlement.count({ where }),
      this.prisma.commissionSettlement.findMany({
        where,
        select: COMMISSION_SETTLEMENT_SELECT,
        orderBy: [{ preparedAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
      }),
    ]);

    return {
      data: rows.map((row) => this.mapSettlement(row)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async listAdjustments(
    actor: AuthenticatedUser,
    establishmentId: string,
    query: ListCommissionAdjustmentsQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const dateRange = parseOptionalDateRange(query.dateFrom, query.dateTo);

    const driverScopeId = await this.resolveEffectiveDriverFilter(
      actor,
      establishmentId,
      query.driverId,
    );

    const where: Prisma.CommissionAdjustmentWhereInput = {
      establishmentId,
      ...(driverScopeId ? { driverId: driverScopeId } : {}),
      ...(query.settlementId ? { settlementId: query.settlementId } : {}),
      ...(dateRange ? { createdAt: dateRange } : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.commissionAdjustment.count({ where }),
      this.prisma.commissionAdjustment.findMany({
        where,
        select: COMMISSION_ADJUSTMENT_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
      }),
    ]);

    return {
      data: rows.map((row) => this.mapAdjustment(row)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async prepareSettlement(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: PrepareCommissionSettlementDto,
    rawIdempotencyKey: string | undefined,
    meta: DispatchRequestMeta,
  ) {
    const period = parseSettlementPeriodDates(dto.periodStart, dto.periodEnd);
    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    const uniqueEntryIds = dto.entryIds
      ? Array.from(new Set(dto.entryIds))
      : undefined;
    const uniqueAdjustmentIds = dto.adjustmentIds
      ? Array.from(new Set(dto.adjustmentIds))
      : undefined;

    return this.idempotency.execute({
      operationKey: 'POST:/commissions/settlements',
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        driverId: dto.driverId,
        periodStart: dto.periodStart,
        periodEnd: dto.periodEnd,
        entryIds: uniqueEntryIds ?? null,
        adjustmentIds: uniqueAdjustmentIds ?? null,
      },
      responseStatus: 201,
      resourceType: 'commission_settlement',
      execute: async (tx) => {
        const driver = await tx.driver.findFirst({
          where: { id: dto.driverId, establishmentId },
          select: {
            id: true,
            driverCode: true,
            user: { select: { fullName: true } },
          },
        });
        if (!driver) {
          throw new NotFoundException({
            errorCode: 'DRIVER_NOT_FOUND',
            message: 'El motorizado seleccionado no existe en este establecimiento.',
          });
        }

        // Bloqueo FOR UPDATE sobre las commission_entries elegibles
        let lockedEntries: Array<{ id: string; amount_nio: Prisma.Decimal }>;
        if (uniqueEntryIds && uniqueEntryIds.length > 0) {
          lockedEntries = await tx.$queryRaw<
            Array<{ id: string; amount_nio: Prisma.Decimal }>
          >`
            SELECT id, amount_nio
            FROM commission_entries
            WHERE establishment_id = CAST(${establishmentId} AS uuid)
              AND driver_id = CAST(${dto.driverId} AS uuid)
              AND id IN (${Prisma.join(
                uniqueEntryIds.map((id) => Prisma.sql`CAST(${id} AS uuid)`),
              )})
              AND settlement_id IS NULL
              AND status IN ('ACCRUED', 'PENDING')
            ORDER BY accrued_at ASC, id ASC
            FOR UPDATE
          `;
          if (lockedEntries.length !== uniqueEntryIds.length) {
            throw new ConflictException({
              errorCode: 'COMMISSION_ENTRIES_NOT_ELIGIBLE',
              message:
                'Una o más comisiones seleccionadas ya fueron asociadas a una liquidación o no pertenecen al motorizado.',
            });
          }
        } else {
          lockedEntries = await tx.$queryRaw<
            Array<{ id: string; amount_nio: Prisma.Decimal }>
          >`
            SELECT id, amount_nio
            FROM commission_entries
            WHERE establishment_id = CAST(${establishmentId} AS uuid)
              AND driver_id = CAST(${dto.driverId} AS uuid)
              AND settlement_id IS NULL
              AND status IN ('ACCRUED', 'PENDING')
              AND accrued_at >= ${period.rangeStartUtc}
              AND accrued_at <= ${period.rangeEndUtc}
            ORDER BY accrued_at ASC, id ASC
            FOR UPDATE
          `;
        }

        if (lockedEntries.length === 0) {
          throw new ConflictException({
            errorCode: 'NO_ELIGIBLE_COMMISSION_ENTRIES',
            message:
              'No existen comisiones devengadas pendientes de liquidar para este motorizado en el período seleccionado.',
          });
        }

        let lockedAdjustments: Array<{
          id: string;
          amount_nio: Prisma.Decimal;
        }> = [];
        if (uniqueAdjustmentIds && uniqueAdjustmentIds.length > 0) {
          lockedAdjustments = await tx.$queryRaw<
            Array<{ id: string; amount_nio: Prisma.Decimal }>
          >`
            SELECT id, amount_nio
            FROM commission_adjustments
            WHERE establishment_id = CAST(${establishmentId} AS uuid)
              AND driver_id = CAST(${dto.driverId} AS uuid)
              AND id IN (${Prisma.join(
                uniqueAdjustmentIds.map(
                  (id) => Prisma.sql`CAST(${id} AS uuid)`,
                ),
              )})
              AND settlement_id IS NULL
            ORDER BY created_at ASC, id ASC
            FOR UPDATE
          `;
          if (lockedAdjustments.length !== uniqueAdjustmentIds.length) {
            throw new ConflictException({
              errorCode: 'COMMISSION_ADJUSTMENTS_NOT_ELIGIBLE',
              message:
                'Uno o más ajustes seleccionados ya pertenecen a otra liquidación o no corresponden al motorizado.',
            });
          }
        }

        const totalEntriesNio = lockedEntries
          .reduce(
            (acc, row) => acc.plus(new Prisma.Decimal(row.amount_nio)),
            new Prisma.Decimal('0.00'),
          )
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

        const totalAdjustmentsNio = lockedAdjustments
          .reduce(
            (acc, row) => acc.plus(new Prisma.Decimal(row.amount_nio)),
            new Prisma.Decimal('0.00'),
          )
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

        const netPayableNio = totalEntriesNio
          .plus(totalAdjustmentsNio)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

        if (netPayableNio.lt(0)) {
          throw new UnprocessableEntityException({
            errorCode: 'SETTLEMENT_NET_PAYABLE_NEGATIVE',
            message:
              'El total neto a pagar de la pre-liquidación no puede ser negativo.',
          });
        }

        const settlementNumber = await this.generateNextSettlementNumber(
          tx,
          establishmentId,
        );
        const now = new Date();

        const created = await tx.commissionSettlement.create({
          data: {
            establishmentId,
            settlementNumber,
            driverId: dto.driverId,
            periodStart: period.startDate,
            periodEnd: period.endDate,
            totalEntriesNio,
            totalAdjustmentsNio,
            netPayableNio,
            status: CommissionSettlementStatus.DRAFT,
            preparedByUserId: actor.id,
            preparedAt: now,
          },
          select: { id: true },
        });

        await tx.commissionEntry.updateMany({
          where: {
            establishmentId,
            id: { in: lockedEntries.map((e) => e.id) },
          },
          data: {
            settlementId: created.id,
          },
        });

        if (lockedAdjustments.length > 0) {
          await tx.commissionAdjustment.updateMany({
            where: {
              establishmentId,
              id: { in: lockedAdjustments.map((a) => a.id) },
            },
            data: {
              settlementId: created.id,
            },
          });
        }

        const full = await tx.commissionSettlement.findUniqueOrThrow({
          where: { id: created.id },
          select: COMMISSION_SETTLEMENT_SELECT,
        });
        const mapped = this.mapSettlement(full);

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'dispatch-commissions',
            entityType: 'commission_settlement',
            entityId: mapped.id,
            action: 'COMMISSION_SETTLEMENT_PREPARED',
            afterData: {
              settlementNumber: mapped.settlementNumber,
              driverId: mapped.driverId,
              driverCode: driver.driverCode,
              periodStart: mapped.periodStart,
              periodEnd: mapped.periodEnd,
              entriesCount: mapped.entries.length,
              totalEntriesNio: mapped.totalEntriesNio,
              totalAdjustmentsNio: mapped.totalAdjustmentsNio,
              netPayableNio: mapped.netPayableNio,
              status: mapped.status,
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

  async settleSettlement(
    actor: AuthenticatedUser,
    establishmentId: string,
    settlementId: string,
    dto: SettleCommissionSettlementDto,
    rawIdempotencyKey: string | undefined,
    meta: DispatchRequestMeta,
  ) {
    if (dto.confirmSettlement === false) {
      throw new BadRequestException({
        errorCode: 'SETTLEMENT_CONFIRMATION_REQUIRED',
        message: 'Debes confirmar explícitamente la liquidación definitiva.',
      });
    }

    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    return this.idempotency.execute({
      operationKey: `POST:/commissions/settlements/${settlementId}/settle`,
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        settlementId,
        confirmSettlement: dto.confirmSettlement ?? true,
      },
      responseStatus: 200,
      resourceType: 'commission_settlement',
      resourceId: settlementId,
      execute: async (tx) => {
        const locked = await tx.$queryRaw<
          Array<{ id: string; status: CommissionSettlementStatus }>
        >`
          SELECT id, status
          FROM commission_settlements
          WHERE establishment_id = CAST(${establishmentId} AS uuid)
            AND id = CAST(${settlementId} AS uuid)
          FOR UPDATE
        `;

        if (locked.length === 0) {
          throw new NotFoundException({
            errorCode: 'COMMISSION_SETTLEMENT_NOT_FOUND',
            message: 'La liquidación solicitada no existe en este establecimiento.',
          });
        }

        if (locked[0].status === CommissionSettlementStatus.SETTLED) {
          throw new ConflictException({
            errorCode: 'COMMISSION_SETTLEMENT_ALREADY_SETTLED',
            message:
              'Esta liquidación ya fue aprobada y congelada definitivamente.',
          });
        }

        if (locked[0].status === CommissionSettlementStatus.VOIDED) {
          throw new UnprocessableEntityException({
            errorCode: 'COMMISSION_SETTLEMENT_VOIDED',
            message: 'No se puede aprobar una pre-liquidación anulada.',
          });
        }

        const before = await tx.commissionSettlement.findUniqueOrThrow({
          where: { id: settlementId },
          select: {
            id: true,
            settlementNumber: true,
            status: true,
            totalEntriesNio: true,
            totalAdjustmentsNio: true,
            netPayableNio: true,
          },
        });

        const lockedEntries = await tx.$queryRaw<
          Array<{
            id: string;
            amount_nio: Prisma.Decimal;
            status: CommissionEntryStatus;
          }>
        >`
          SELECT id, amount_nio, status
          FROM commission_entries
          WHERE establishment_id = CAST(${establishmentId} AS uuid)
            AND settlement_id = CAST(${settlementId} AS uuid)
          FOR UPDATE
        `;

        if (lockedEntries.length === 0) {
          throw new UnprocessableEntityException({
            errorCode: 'COMMISSION_SETTLEMENT_EMPTY',
            message:
              'La pre-liquidación no contiene comisiones vinculadas para liquidar.',
          });
        }

        const alreadyClosedEntry = lockedEntries.find(
          (e) =>
            e.status === CommissionEntryStatus.SETTLED ||
            e.status === CommissionEntryStatus.VOIDED,
        );
        if (alreadyClosedEntry) {
          throw new ConflictException({
            errorCode: 'COMMISSION_ENTRY_ALREADY_FINALIZED',
            message:
              'Una o más comisiones del corte ya se encuentran liquidadas o anuladas.',
          });
        }

        const linkedAdjustments = await tx.commissionAdjustment.findMany({
          where: {
            establishmentId,
            settlementId,
          },
          select: { amountNio: true },
        });

        const totalEntriesNio = lockedEntries
          .reduce(
            (acc, row) => acc.plus(new Prisma.Decimal(row.amount_nio)),
            new Prisma.Decimal('0.00'),
          )
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

        const totalAdjustmentsNio = linkedAdjustments
          .reduce(
            (acc, row) => acc.plus(new Prisma.Decimal(row.amountNio)),
            new Prisma.Decimal('0.00'),
          )
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

        const netPayableNio = totalEntriesNio
          .plus(totalAdjustmentsNio)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

        if (netPayableNio.lt(0)) {
          throw new UnprocessableEntityException({
            errorCode: 'SETTLEMENT_NET_PAYABLE_NEGATIVE',
            message:
              'El monto neto a pagar de la liquidación no puede ser negativo.',
          });
        }

        const now = new Date();
        await tx.commissionSettlement.update({
          where: { id: settlementId },
          data: {
            status: CommissionSettlementStatus.SETTLED,
            totalEntriesNio,
            totalAdjustmentsNio,
            netPayableNio,
            settledByUserId: actor.id,
            settledAt: now,
          },
        });

        await tx.commissionEntry.updateMany({
          where: {
            establishmentId,
            settlementId,
          },
          data: {
            status: CommissionEntryStatus.SETTLED,
          },
        });

        const full = await tx.commissionSettlement.findUniqueOrThrow({
          where: { id: settlementId },
          select: COMMISSION_SETTLEMENT_SELECT,
        });
        const mapped = this.mapSettlement(full);

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'dispatch-commissions',
            entityType: 'commission_settlement',
            entityId: mapped.id,
            action: 'COMMISSION_SETTLED',
            beforeData: {
              settlementNumber: before.settlementNumber,
              status: before.status,
              totalEntriesNio: before.totalEntriesNio.toFixed(2),
              totalAdjustmentsNio: before.totalAdjustmentsNio.toFixed(2),
              netPayableNio: before.netPayableNio.toFixed(2),
            },
            afterData: {
              settlementNumber: mapped.settlementNumber,
              status: mapped.status,
              entriesCount: mapped.entries.length,
              totalEntriesNio: mapped.totalEntriesNio,
              totalAdjustmentsNio: mapped.totalAdjustmentsNio,
              netPayableNio: mapped.netPayableNio,
              settledAt: mapped.settledAt,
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

  async voidDraftSettlement(
    actor: AuthenticatedUser,
    establishmentId: string,
    settlementId: string,
    dto: VoidCommissionSettlementDto,
    rawIdempotencyKey: string | undefined,
    meta: DispatchRequestMeta,
  ) {
    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    return this.idempotency.execute({
      operationKey: `POST:/commissions/settlements/${settlementId}/void`,
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        settlementId,
        reason: dto.reason ?? null,
      },
      responseStatus: 200,
      resourceType: 'commission_settlement',
      resourceId: settlementId,
      execute: async (tx) => {
        const locked = await tx.$queryRaw<
          Array<{ id: string; status: CommissionSettlementStatus }>
        >`
          SELECT id, status
          FROM commission_settlements
          WHERE establishment_id = CAST(${establishmentId} AS uuid)
            AND id = CAST(${settlementId} AS uuid)
          FOR UPDATE
        `;

        if (locked.length === 0) {
          throw new NotFoundException({
            errorCode: 'COMMISSION_SETTLEMENT_NOT_FOUND',
            message: 'La liquidación solicitada no existe en este establecimiento.',
          });
        }

        if (locked[0].status === CommissionSettlementStatus.SETTLED) {
          throw new ConflictException({
            errorCode: 'COMMISSION_SETTLEMENT_IMMUTABLE',
            message:
              'No se puede anular una liquidación ya aprobada definitivamente. Registra una nota de ajuste auditada.',
          });
        }

        if (locked[0].status === CommissionSettlementStatus.VOIDED) {
          throw new ConflictException({
            errorCode: 'COMMISSION_SETTLEMENT_ALREADY_VOIDED',
            message: 'Esta pre-liquidación ya se encuentra anulada.',
          });
        }

        const releasedEntries = await tx.commissionEntry.updateMany({
          where: {
            establishmentId,
            settlementId,
          },
          data: {
            settlementId: null,
          },
        });

        await tx.commissionAdjustment.updateMany({
          where: {
            establishmentId,
            settlementId,
          },
          data: {
            settlementId: null,
          },
        });

        await tx.commissionSettlement.update({
          where: { id: settlementId },
          data: {
            status: CommissionSettlementStatus.VOIDED,
          },
        });

        const full = await tx.commissionSettlement.findUniqueOrThrow({
          where: { id: settlementId },
          select: COMMISSION_SETTLEMENT_SELECT,
        });
        const mapped = this.mapSettlement(full);

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'dispatch-commissions',
            entityType: 'commission_settlement',
            entityId: mapped.id,
            action: 'COMMISSION_SETTLEMENT_VOIDED',
            beforeData: {
              settlementNumber: mapped.settlementNumber,
              status: CommissionSettlementStatus.DRAFT,
            },
            afterData: {
              settlementNumber: mapped.settlementNumber,
              status: mapped.status,
              releasedEntriesCount: releasedEntries.count,
            },
            metadata: {
              reason: dto.reason ?? null,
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

  async createAdjustment(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: CreateCommissionAdjustmentDto,
    rawIdempotencyKey: string | undefined,
    meta: DispatchRequestMeta,
  ) {
    const amountNio = parseSignedNonZeroNioDecimal(dto.amountNio);
    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    return this.idempotency.execute({
      operationKey: 'POST:/commissions/adjustments',
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        driverId: dto.driverId,
        commissionEntryId: dto.commissionEntryId ?? null,
        settlementId: dto.settlementId ?? null,
        amountNio: amountNio.toFixed(2),
        reason: dto.reason,
      },
      responseStatus: 201,
      resourceType: 'commission_adjustment',
      execute: async (tx) => {
        const driver = await tx.driver.findFirst({
          where: { id: dto.driverId, establishmentId },
          select: { id: true, driverCode: true },
        });
        if (!driver) {
          throw new NotFoundException({
            errorCode: 'DRIVER_NOT_FOUND',
            message: 'El motorizado seleccionado no existe en este establecimiento.',
          });
        }

        if (dto.commissionEntryId) {
          const entry = await tx.commissionEntry.findFirst({
            where: {
              id: dto.commissionEntryId,
              establishmentId,
            },
            select: { id: true, driverId: true },
          });
          if (!entry) {
            throw new NotFoundException({
              errorCode: 'COMMISSION_ENTRY_NOT_FOUND',
              message:
                'La comisión de referencia no existe en este establecimiento.',
            });
          }
          if (entry.driverId !== dto.driverId) {
            throw new BadRequestException({
              errorCode: 'COMMISSION_ENTRY_DRIVER_MISMATCH',
              message:
                'La comisión de referencia no pertenece al motorizado indicado.',
            });
          }
        }

        let settlementBefore: {
          status: CommissionSettlementStatus;
          totalAdjustmentsNio: string;
          netPayableNio: string;
        } | null = null;
        let settlementAfter: {
          status: CommissionSettlementStatus;
          totalAdjustmentsNio: string;
          netPayableNio: string;
        } | null = null;

        if (dto.settlementId) {
          const lockedSettlement = await tx.$queryRaw<
            Array<{
              id: string;
              driver_id: string;
              status: CommissionSettlementStatus;
              total_entries_nio: Prisma.Decimal;
              total_adjustments_nio: Prisma.Decimal;
              net_payable_nio: Prisma.Decimal;
            }>
          >`
            SELECT id, driver_id, status, total_entries_nio, total_adjustments_nio, net_payable_nio
            FROM commission_settlements
            WHERE establishment_id = CAST(${establishmentId} AS uuid)
              AND id = CAST(${dto.settlementId} AS uuid)
            FOR UPDATE
          `;

          if (lockedSettlement.length === 0) {
            throw new NotFoundException({
              errorCode: 'COMMISSION_SETTLEMENT_NOT_FOUND',
              message:
                'La liquidación de referencia no existe en este establecimiento.',
            });
          }

          const s = lockedSettlement[0];
          if (s.driver_id !== dto.driverId) {
            throw new BadRequestException({
              errorCode: 'COMMISSION_SETTLEMENT_DRIVER_MISMATCH',
              message:
                'La liquidación de referencia no pertenece al motorizado indicado.',
            });
          }
          if (s.status === CommissionSettlementStatus.VOIDED) {
            throw new UnprocessableEntityException({
              errorCode: 'COMMISSION_SETTLEMENT_VOIDED',
              message:
                'No se pueden registrar ajustes sobre una pre-liquidación anulada.',
            });
          }

          settlementBefore = {
            status: s.status,
            totalAdjustmentsNio: new Prisma.Decimal(
              s.total_adjustments_nio,
            ).toFixed(2),
            netPayableNio: new Prisma.Decimal(s.net_payable_nio).toFixed(2),
          };

          // Si el corte es DRAFT, recalcula totales del borrador; si ya es SETTLED,
          // conserva inmutables los totales históricos del corte (RNF-DAT-05 / PROP-OQ-004).
          if (s.status === CommissionSettlementStatus.DRAFT) {
            const nextAdjustments = new Prisma.Decimal(s.total_adjustments_nio)
              .plus(amountNio)
              .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
            const nextNetPayable = new Prisma.Decimal(s.total_entries_nio)
              .plus(nextAdjustments)
              .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

            if (nextNetPayable.lt(0)) {
              throw new UnprocessableEntityException({
                errorCode: 'SETTLEMENT_NET_PAYABLE_NEGATIVE',
                message:
                  'Este ajuste dejaría negativo el monto neto a pagar de la pre-liquidación.',
              });
            }

            await tx.commissionSettlement.update({
              where: { id: s.id },
              data: {
                totalAdjustmentsNio: nextAdjustments,
                netPayableNio: nextNetPayable,
              },
            });

            settlementAfter = {
              status: s.status,
              totalAdjustmentsNio: nextAdjustments.toFixed(2),
              netPayableNio: nextNetPayable.toFixed(2),
            };
          } else {
            settlementAfter = settlementBefore;
          }
        }

        const created = await tx.commissionAdjustment.create({
          data: {
            establishmentId,
            driverId: dto.driverId,
            commissionEntryId: dto.commissionEntryId ?? null,
            settlementId: dto.settlementId ?? null,
            amountNio,
            reason: dto.reason,
            approvedByUserId: actor.id,
          },
          select: COMMISSION_ADJUSTMENT_SELECT,
        });

        const mapped = this.mapAdjustment(created);

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'dispatch-commissions',
            entityType: 'commission_adjustment',
            entityId: mapped.id,
            action: 'COMMISSION_ADJUSTED',
            ...(settlementBefore
              ? { beforeData: { settlement: settlementBefore } }
              : {}),
            afterData: {
              adjustmentId: mapped.id,
              driverId: mapped.driverId,
              driverCode: driver.driverCode,
              commissionEntryId: mapped.commissionEntryId,
              settlementId: mapped.settlementId,
              amountNio: mapped.amountNio,
              reason: mapped.reason,
              ...(settlementAfter ? { settlement: settlementAfter } : {}),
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

  private async resolveEffectiveDriverFilter(
    actor: AuthenticatedUser,
    establishmentId: string,
    requestedDriverId: string | undefined,
  ): Promise<string | undefined> {
    if (actor.role !== UserRole.DRIVER) {
      return requestedDriverId;
    }

    const driver = await this.prisma.driver.findFirst({
      where: { establishmentId, userId: actor.id },
      select: { id: true },
    });
    if (!driver) {
      throw new ForbiddenException({
        errorCode: 'DRIVER_PROFILE_NOT_FOUND',
        message:
          'Tu usuario no cuenta con un perfil de motorizado asignado en este establecimiento.',
      });
    }

    if (requestedDriverId && requestedDriverId !== driver.id) {
      throw new ForbiddenException({
        errorCode: 'COMMISSION_ACCESS_DENIED',
        message: 'Solo puedes consultar tus propias comisiones y liquidaciones.',
      });
    }

    return driver.id;
  }

  private async generateNextSettlementNumber(
    tx: Prisma.TransactionClient,
    establishmentId: string,
  ): Promise<string> {
    await tx.$executeRaw`
      SELECT pg_advisory_xact_lock(
        hashtext('cge_settlement_number_seq'),
        hashtext(${establishmentId})
      )
    `;

    const existing = await tx.commissionSettlement.findMany({
      where: { establishmentId },
      select: { settlementNumber: true },
    });

    let maxNum = 0;
    for (const row of existing) {
      const m = /^LIQ-(\d+)$/i.exec(row.settlementNumber);
      if (m) {
        const n = Number(m[1]);
        if (n > maxNum) maxNum = n;
      }
    }

    return `LIQ-${String(maxNum + 1).padStart(6, '0')}`;
  }

  private mapEntry(row: SelectedCommissionEntry) {
    return {
      id: row.id,
      deliveryId: row.deliveryId,
      orderId: row.orderId,
      orderNumber: row.order.orderNumber,
      orderTotalNio: row.order.totalNio.toFixed(2),
      customerName: row.order.snapshotCustomerName,
      deliveredAt: row.delivery.deliveredAt ?? row.order.deliveredAt,
      driverId: row.driverId,
      driverCode: row.driver.driverCode,
      driverFullName: row.driver.user.fullName,
      commissionRuleId: row.commissionRuleId,
      participantRole: row.participantRole as ParticipantRole,
      rateSnapshot: row.rateSnapshot.toFixed(4),
      commissionableBaseNio: row.commissionableBaseNio.toFixed(2),
      poolAmountNio: row.poolAmountNio.toFixed(2),
      weightSnapshot: row.weightSnapshot.toFixed(4),
      amountNio: row.amountNio.toFixed(2),
      status: row.status,
      settlementId: row.settlementId,
      settlementNumber: row.settlement?.settlementNumber ?? null,
      settlementStatus: row.settlement?.status ?? null,
      accruedAt: row.accruedAt,
    };
  }

  private mapSettlement(row: SelectedCommissionSettlement) {
    return {
      id: row.id,
      settlementNumber: row.settlementNumber,
      driverId: row.driverId,
      driver: {
        id: row.driver.id,
        driverCode: row.driver.driverCode,
        fullName: row.driver.user.fullName,
      },
      periodStart: row.periodStart.toISOString().slice(0, 10),
      periodEnd: row.periodEnd.toISOString().slice(0, 10),
      totalEntriesNio: row.totalEntriesNio.toFixed(2),
      totalAdjustmentsNio: row.totalAdjustmentsNio.toFixed(2),
      netPayableNio: row.netPayableNio.toFixed(2),
      status: row.status,
      preparedByUser: row.preparedByUser,
      preparedAt: row.preparedAt,
      settledByUser: row.settledByUser,
      settledAt: row.settledAt,
      entriesCount: row.entries.length,
      entries: row.entries.map((entry) => this.mapEntry(entry)),
      adjustments: row.adjustments.map((adj) => ({
        id: adj.id,
        driverId: adj.driverId,
        commissionEntryId: adj.commissionEntryId,
        settlementId: adj.settlementId,
        amountNio: adj.amountNio.toFixed(2),
        reason: adj.reason,
        approvedByUser: adj.approvedByUser,
        createdAt: adj.createdAt,
      })),
    };
  }

  private mapAdjustment(row: SelectedCommissionAdjustment) {
    return {
      id: row.id,
      driverId: row.driverId,
      driver: {
        id: row.driver.id,
        driverCode: row.driver.driverCode,
        fullName: row.driver.user.fullName,
      },
      commissionEntryId: row.commissionEntryId,
      commissionEntry: row.commissionEntry
        ? {
            id: row.commissionEntry.id,
            orderId: row.commissionEntry.orderId,
            orderNumber: row.commissionEntry.order.orderNumber,
            amountNio: row.commissionEntry.amountNio.toFixed(2),
          }
        : null,
      settlementId: row.settlementId,
      settlement: row.settlement,
      amountNio: row.amountNio.toFixed(2),
      reason: row.reason,
      approvedByUser: row.approvedByUser,
      createdAt: row.createdAt,
    };
  }
}
