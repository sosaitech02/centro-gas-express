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
  DeliveryStatus,
  DeliveryType,
  DriverCustodyMovementType,
  OrderStatus,
  ParticipantRole,
  PaymentMethod,
  Prisma,
  UserRole,
} from '@prisma/client';
import type { AuthenticatedUser } from '../../common/types/auth.types';
import { IdempotencyService } from '../../infrastructure/idempotency/idempotency.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  CustodyService,
  type ReplacementItemInput,
} from '../inventory-purchasing/custody.service';
import {
  CommissionsService,
  type AccruedDeliveryCommissionSummary,
} from './commissions.service';
import { DriversService, type DispatchRequestMeta } from './drivers.service';
import type {
  AssignDeliveryDto,
  ListMyDeliveriesQueryDto,
  ReassignDeliveryDto,
  TransitionDeliveryDto,
} from './dto/delivery.dto';
import {
  computeDualDeliveryDurations,
  evaluateDriversCapacity,
  normalizeDeliveryParticipants,
  parseOptionalDateRange,
  type DriverCapacitySnapshot,
} from './utils/dispatch.util';

const DELIVERY_SELECT = {
  id: true,
  orderId: true,
  deliveryType: true,
  status: true,
  assignedAt: true,
  inTransitAt: true,
  deliveredAt: true,
  failureReason: true,
  updatedAt: true,
  participants: {
    select: {
      id: true,
      driverId: true,
      participantRole: true,
      weight: true,
      driver: {
        select: {
          id: true,
          driverCode: true,
          vehiclePlate: true,
          motoCylinderCapacity: true,
          user: {
            select: {
              id: true,
              fullName: true,
              username: true,
            },
          },
        },
      },
    },
    orderBy: [{ participantRole: 'asc' }, { createdAt: 'asc' }],
  },
  custodyMovements: {
    where: {
      movementType: DriverCustodyMovementType.LOADED_FROM_STORE,
    },
    select: {
      productId: true,
      quantityDelta: true,
      product: {
        select: {
          sku: true,
          name: true,
          colorOverride: true,
          consumesMotoCapacity: true,
          brand: {
            select: {
              name: true,
              defaultColorHex: true,
            },
          },
          size: { select: { label: true } },
        },
      },
    },
    orderBy: { createdAt: 'asc' },
  },
  commissionEntries: {
    select: {
      id: true,
      driverId: true,
      amountNio: true,
      status: true,
      rateSnapshot: true,
      weightSnapshot: true,
      commissionableBaseNio: true,
      poolAmountNio: true,
    },
  },
  order: {
    select: {
      id: true,
      orderNumber: true,
      status: true,
      sourceChannel: true,
      totalNio: true,
      expectedPaymentMethod: true,
      expectedTenderAmount: true,
      expectedExchangeRateSnapshot: true,
      expectedChangeNio: true,
      snapshotCustomerName: true,
      snapshotPrimaryAddress: true,
      snapshotAdditionalReferences: true,
      snapshotNeighborhoodName: true,
      assignedAt: true,
      inTransitAt: true,
      deliveredAt: true,
      totalDurationSeconds: true,
      transitDurationSeconds: true,
      createdAt: true,
      customer: {
        select: {
          id: true,
          customerCode: true,
          phones: {
            where: { isActive: true },
            orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
            take: 1,
            select: { normalizedPhone: true, rawPhone: true },
          },
        },
      },
      items: {
        select: {
          id: true,
          productId: true,
          fulfillmentMode: true,
          quantity: true,
          unitPriceNioSnapshot: true,
          lineTotalNio: true,
          isCommissionableSnapshot: true,
          product: {
            select: {
              sku: true,
              name: true,
              colorOverride: true,
              consumesMotoCapacity: true,
              tracksEmptyReturn: true,
              brand: {
                select: {
                  name: true,
                  code: true,
                  defaultColorName: true,
                  defaultColorHex: true,
                },
              },
              size: {
                select: {
                  label: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      },
    },
  },
} satisfies Prisma.DeliverySelect;

type SelectedDelivery = Prisma.DeliveryGetPayload<{
  select: typeof DELIVERY_SELECT;
}>;

export interface DeliveryView {
  id: string;
  deliveryId: string;
  orderId: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  deliveryType: DeliveryType;
  status: DeliveryStatus;
  assignedAt: Date;
  inTransitAt: Date | null;
  deliveredAt: Date | null;
  failureReason: string | null;
  totalDurationSeconds: number | null;
  transitDurationSeconds: number | null;
  assignedToDeliveredSeconds: number | null;
  inTransitToDeliveredSeconds: number | null;
  customer: {
    id: string;
    customerCode: string;
    fullName: string;
    primaryPhone: string | null;
  };
  location: {
    neighborhoodName: string | null;
    primaryAddress: string;
    additionalReferences: string | null;
  };
  totalNio: string;
  expectedPaymentMethod: PaymentMethod | null;
  expectedTenderAmount: string | null;
  expectedExchangeRateSnapshot: string | null;
  expectedChangeNio: string | null;
  cylinderLoad: number;
  items: Array<{
    id: string;
    productId: string;
    sku: string;
    productName: string;
    brandName: string | null;
    brandColorHex: string | null;
    sizeLabel: string | null;
    fulfillmentMode: string;
    quantity: number;
    consumesMotoCapacity: boolean;
    unitPriceNioSnapshot: string;
    lineTotalNio: string;
  }>;
  participants: Array<{
    id: string;
    driverId: string;
    driverCode: string;
    fullName: string;
    vehiclePlate: string | null;
    participantRole: ParticipantRole;
    weight: string;
  }>;
  replacementItems: Array<{
    productId: string;
    sku: string;
    productName: string;
    brandName: string | null;
    brandColorHex: string | null;
    sizeLabel: string | null;
    quantity: number;
  }> | null;
  myCommission?: {
    id: string;
    amountNio: string;
    status: CommissionEntryStatus;
    rateSnapshot: string;
    weightSnapshot: string;
  } | null;
  updatedAt: Date;
}

export interface AssignWithinTransactionInput {
  orderId: string;
  deliveryType?: DeliveryType;
  participants?: Array<{
    driverId: string;
    participantRole?: ParticipantRole;
    weight?: string;
  }>;
  driverIds?: string[];
  confirmCapacityOverride?: boolean;
  reason?: string | null;
  replacementItems?: Array<{
    productId: string;
    quantity: number;
  }>;
}

@Injectable()
export class DeliveriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
    private readonly audit: AuditService,
    private readonly driversService: DriversService,
    private readonly custodyService: CustodyService,
    private readonly commissionsService: CommissionsService,
  ) {}

  async assign(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: AssignDeliveryDto,
    rawIdempotencyKey: string | undefined,
    meta: DispatchRequestMeta,
  ) {
    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    return this.idempotency.execute<DeliveryView>({
      operationKey: 'POST:/deliveries',
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        orderId: dto.orderId,
        deliveryType: dto.deliveryType ?? DeliveryType.STANDARD_ORDER,
        participants: dto.participants
          ? dto.participants.map((p) => ({
              driverId: p.driverId,
              participantRole: p.participantRole ?? null,
              weight: p.weight ?? null,
            }))
          : null,
        driverIds: dto.driverIds ? [...dto.driverIds] : null,
        reason: dto.reason ?? null,
        replacementItems: dto.replacementItems
          ? dto.replacementItems.map((i) => ({
              productId: i.productId,
              quantity: i.quantity,
            }))
          : null,
        confirmCapacityOverride: dto.confirmCapacityOverride === true,
      },
      responseStatus: 201,
      resourceType: 'delivery',
      resourceId: dto.orderId,
      execute: async (tx) =>
        this.assignInTransaction(
          tx,
          actor,
          establishmentId,
          {
            orderId: dto.orderId,
            deliveryType: dto.deliveryType,
            participants: dto.participants,
            driverIds: dto.driverIds,
            reason: dto.reason,
            replacementItems: dto.replacementItems,
            confirmCapacityOverride: dto.confirmCapacityOverride,
          },
          meta,
        ),
      sanitizeForReplay: (result) => result,
    });
  }

  /**
   * Asigna 1–2 motorizados dentro de una transacción Prisma ya abierta.
   * Reutilizada por POST /deliveries (STANDARD_ORDER y DAMAGED_REPLACEMENT)
   * y por POST /orders con asignación inmediata (SCR-04).
   */
  async assignInTransaction(
    tx: Prisma.TransactionClient,
    actor: AuthenticatedUser,
    establishmentId: string,
    input: AssignWithinTransactionInput,
    meta: DispatchRequestMeta,
  ): Promise<DeliveryView> {
    const deliveryType = input.deliveryType ?? DeliveryType.STANDARD_ORDER;
    const isReplacement = deliveryType === DeliveryType.DAMAGED_REPLACEMENT;

    if (
      !isReplacement &&
      input.replacementItems &&
      input.replacementItems.length > 0
    ) {
      throw new BadRequestException({
        errorCode: 'REPLACEMENT_ITEMS_ONLY_FOR_DAMAGED_REPLACEMENT',
        message:
          'replacementItems solo aplica para despachos de reposición por fuga o daño (DAMAGED_REPLACEMENT).',
      });
    }

    if (isReplacement && (!input.reason || input.reason.trim().length < 5)) {
      throw new BadRequestException({
        errorCode: 'REPLACEMENT_REASON_REQUIRED',
        message:
          'Debes indicar un motivo de al menos 5 caracteres para despachar una reposición por cilindro dañado o con fuga.',
      });
    }

    // 1. Leer regla de comisión activa solo para reparto por defecto 50/50 (sin generar comisiones)
    const activeRule = await tx.commissionRule.findFirst({
      where: { establishmentId, effectiveTo: null },
      select: { defaultTwoDriverWeights: true },
    });
    const defaultWeights =
      activeRule?.defaultTwoDriverWeights &&
      typeof activeRule.defaultTwoDriverWeights === 'object' &&
      !Array.isArray(activeRule.defaultTwoDriverWeights)
        ? (activeRule.defaultTwoDriverWeights as {
            PRINCIPAL?: number | string;
            SUPPORT?: number | string;
          })
        : null;

    const participants = normalizeDeliveryParticipants(
      { participants: input.participants, driverIds: input.driverIds },
      defaultWeights,
    );

    // 2. Bloqueo determinista FOR UPDATE: orders -> drivers
    const lockedOrders = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM orders
      WHERE establishment_id = CAST(${establishmentId} AS uuid)
        AND id = CAST(${input.orderId} AS uuid)
      FOR UPDATE
    `;
    if (lockedOrders.length === 0) {
      throw new NotFoundException({
        errorCode: 'ORDER_NOT_FOUND',
        message: 'El pedido solicitado no existe en este establecimiento.',
      });
    }

    const sortedDriverIds = [...participants.map((p) => p.driverId)].sort();
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM drivers
      WHERE establishment_id = CAST(${establishmentId} AS uuid)
        AND id = ANY(CAST(${sortedDriverIds} AS uuid[]))
      ORDER BY id ASC
      FOR UPDATE
    `;

    // 3. Validar estado elegible del pedido y ausencia de entrega activa
    const order = await tx.order.findFirst({
      where: { id: input.orderId, establishmentId },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        items: {
          select: {
            productId: true,
            quantity: true,
            product: {
              select: {
                sku: true,
                name: true,
                consumesMotoCapacity: true,
                tracksEmptyReturn: true,
              },
            },
          },
        },
        deliveries: {
          where: {
            status: { in: [DeliveryStatus.ASSIGNED, DeliveryStatus.IN_TRANSIT] },
          },
          select: { id: true, status: true },
        },
      },
    });

    if (!order) {
      throw new NotFoundException({
        errorCode: 'ORDER_NOT_FOUND',
        message: 'El pedido solicitado no existe en este establecimiento.',
      });
    }

    if (order.deliveries.length > 0) {
      throw new ConflictException({
        errorCode: 'ORDER_ALREADY_HAS_ACTIVE_DELIVERY',
        message:
          'Este pedido ya tiene una entrega activa asignada. Utiliza reasignación si deseas cambiar de motorizado.',
      });
    }

    const resolvedReplacementItems: ReplacementItemInput[] = [];
    let cylinderLoadToCheck = 0;

    if (isReplacement) {
      if (order.status !== OrderStatus.DELIVERED) {
        throw new UnprocessableEntityException({
          errorCode: 'DAMAGED_REPLACEMENT_REQUIRES_DELIVERED_ORDER',
          message:
            'Solo se puede despachar una reposición por cilindro dañado/fuga sobre un pedido previamente entregado.',
        });
      }

      // Consolidar cilindros elegibles (tracksEmptyReturn = true) del pedido original
      const eligibleByProduct = new Map<
        string,
        {
          productId: string;
          sku: string;
          productName: string;
          tracksEmptyReturn: boolean;
          consumesMotoCapacity: boolean;
          maxQuantity: number;
        }
      >();

      for (const item of order.items) {
        if (!item.product.tracksEmptyReturn) continue;
        const curr = eligibleByProduct.get(item.productId);
        if (curr) {
          curr.maxQuantity += item.quantity;
        } else {
          eligibleByProduct.set(item.productId, {
            productId: item.productId,
            sku: item.product.sku,
            productName: item.product.name,
            tracksEmptyReturn: item.product.tracksEmptyReturn,
            consumesMotoCapacity: item.product.consumesMotoCapacity,
            maxQuantity: item.quantity,
          });
        }
      }

      if (eligibleByProduct.size === 0) {
        throw new UnprocessableEntityException({
          errorCode: 'ORDER_HAS_NO_ELIGIBLE_CYLINDERS',
          message:
            'Este pedido no contiene cilindros elegibles para reposición por fuga o daño.',
        });
      }

      if (input.replacementItems && input.replacementItems.length > 0) {
        const seen = new Set<string>();
        for (const reqItem of input.replacementItems) {
          if (seen.has(reqItem.productId)) {
            throw new BadRequestException({
              errorCode: 'INVALID_REPLACEMENT_ITEM',
              message:
                'No puedes repetir el mismo producto dentro de replacementItems.',
            });
          }
          seen.add(reqItem.productId);
          const eligible = eligibleByProduct.get(reqItem.productId);
          if (!eligible) {
            throw new BadRequestException({
              errorCode: 'INVALID_REPLACEMENT_ITEM',
              message:
                'El producto seleccionado para reposición no corresponde a un cilindro entregado en este pedido.',
            });
          }
          if (reqItem.quantity > eligible.maxQuantity) {
            throw new BadRequestException({
              errorCode: 'INVALID_REPLACEMENT_ITEM',
              message: `No puedes reponer ${reqItem.quantity} unidad(es) de "${eligible.productName}" cuando el pedido original solo incluye ${eligible.maxQuantity}.`,
            });
          }
          resolvedReplacementItems.push({
            productId: eligible.productId,
            sku: eligible.sku,
            productName: eligible.productName,
            tracksEmptyReturn: eligible.tracksEmptyReturn,
            quantity: reqItem.quantity,
          });
          if (eligible.consumesMotoCapacity) {
            cylinderLoadToCheck += reqItem.quantity;
          }
        }
      } else {
        for (const eligible of eligibleByProduct.values()) {
          resolvedReplacementItems.push({
            productId: eligible.productId,
            sku: eligible.sku,
            productName: eligible.productName,
            tracksEmptyReturn: eligible.tracksEmptyReturn,
            quantity: eligible.maxQuantity,
          });
          if (eligible.consumesMotoCapacity) {
            cylinderLoadToCheck += eligible.maxQuantity;
          }
        }
      }
    } else {
      if (
        order.status !== OrderStatus.APPROVED &&
        order.status !== OrderStatus.FAILED
      ) {
        throw new UnprocessableEntityException({
          errorCode: 'ORDER_NOT_ASSIGNABLE',
          message:
            order.status === OrderStatus.PENDING_APPROVAL
              ? 'El pedido debe ser aprobado antes de asignarlo a un motorizado.'
              : `No es posible asignar una entrega a un pedido en estado ${order.status}.`,
        });
      }
      cylinderLoadToCheck = order.items.reduce(
        (sum, item) =>
          item.product.consumesMotoCapacity ? sum + item.quantity : sum,
        0,
      );
    }

    // 4. Validar motorizados activos del mismo establecimiento y capacidad real
    const capacityEvaluation = await this.validateDriversAndCapacity(
      tx,
      establishmentId,
      participants.map((p) => p.driverId),
      cylinderLoadToCheck,
      undefined,
      input.confirmCapacityOverride === true,
    );

    const now = new Date();

    // 5. Crear entrega + participantes
    const createdDelivery = await tx.delivery.create({
      data: {
        establishmentId,
        orderId: order.id,
        deliveryType,
        status: DeliveryStatus.ASSIGNED,
        assignedAt: now,
        createdByUserId: actor.id,
      },
      select: { id: true },
    });

    await tx.deliveryParticipant.createMany({
      data: participants.map((p) => ({
        establishmentId,
        deliveryId: createdDelivery.id,
        driverId: p.driverId,
        participantRole: p.participantRole,
        weight: p.weight,
      })),
    });

    let replacementKardexMeta: {
      warehouseMovements: Array<{
        id: string;
        productId: string;
        stockCondition: string;
        quantityDelta: number;
        balanceBefore: number;
        balanceAfter: number;
      }>;
      custodyMovements: Array<{
        id: string;
        driverId: string;
        productId: string;
        stockCondition: string;
        quantityDelta: number;
        balanceAfter: number;
      }>;
    } | null = null;

    if (isReplacement) {
      const replacementReason = input.reason!.trim();
      const principalPart =
        participants.find(
          (p) => p.participantRole === ParticipantRole.PRINCIPAL,
        ) ?? participants[0];
      const principalDriver = await tx.driver.findFirstOrThrow({
        where: { id: principalPart.driverId, establishmentId },
        select: { id: true, driverCode: true },
      });

      // Despachar cilindro(s) bueno(s) FULL desde almacén (DAMAGED_REPLACEMENT_OUT) a custodia (LOADED_FROM_STORE)
      const dispatched = await this.custodyService.dispatchDamagedReplacementTx(
        tx,
        establishmentId,
        actor.id,
        createdDelivery.id,
        principalDriver,
        resolvedReplacementItems,
        replacementReason,
      );

      replacementKardexMeta = {
        warehouseMovements: dispatched.warehouseMovements.map((w) => ({
          id: w.id,
          productId: w.productId,
          stockCondition: w.stockCondition,
          quantityDelta: w.quantityDelta,
          balanceBefore: w.balanceBefore,
          balanceAfter: w.balanceAfter,
        })),
        custodyMovements: dispatched.custodyMovements.map((c) => ({
          id: c.id,
          driverId: c.driverId,
          productId: c.productId,
          stockCondition: c.stockCondition,
          quantityDelta: c.quantityDelta,
          balanceAfter: c.balanceAfter,
        })),
      };

      // Conservar pedido DELIVERED y su totalNio/saleConfirmedAt intactos (DEC-007: sin duplicar venta ni comisión)
      await tx.orderStatusHistory.create({
        data: {
          establishmentId,
          orderId: order.id,
          fromStatus: OrderStatus.DELIVERED,
          toStatus: OrderStatus.DELIVERED,
          changedByUserId: actor.id,
          reason: `[Reposición por fuga/daño] ${replacementReason}`,
          changedAt: now,
        },
      });
    } else {
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: OrderStatus.ASSIGNED,
          assignedAt: now,
          inTransitAt: null,
          deliveredAt: null,
          totalDurationSeconds: null,
          transitDurationSeconds: null,
        },
      });

      await tx.orderStatusHistory.create({
        data: {
          establishmentId,
          orderId: order.id,
          fromStatus: order.status,
          toStatus: OrderStatus.ASSIGNED,
          changedByUserId: actor.id,
          reason:
            input.reason?.trim() ||
            `Asignado a ${participants.length} motorizado(s).`,
          changedAt: now,
        },
      });
    }

    const fullDelivery = await tx.delivery.findUniqueOrThrow({
      where: { id: createdDelivery.id },
      select: DELIVERY_SELECT,
    });

    const mapped = this.mapDelivery(fullDelivery);

    await this.audit.record(
      {
        establishmentId,
        actorUserId: actor.id,
        actorRole: actor.role,
        module: 'dispatch-commissions',
        entityType: 'delivery',
        entityId: mapped.id,
        action: isReplacement
          ? 'DAMAGED_REPLACEMENT_DISPATCHED'
          : 'DELIVERY_ASSIGNED',
        beforeData: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          orderStatus: order.status,
        },
        afterData: {
          deliveryId: mapped.id,
          deliveryType: mapped.deliveryType,
          orderId: order.id,
          orderNumber: order.orderNumber,
          status: mapped.status,
          participants: mapped.participants.map((p) => ({
            driverId: p.driverId,
            driverCode: p.driverCode,
            participantRole: p.participantRole,
            weight: p.weight,
          })),
          ...(isReplacement
            ? {
                reason: input.reason!.trim(),
                replacementItems: mapped.replacementItems,
                kardex: replacementKardexMeta,
              }
            : {}),
        },
        metadata: {
          orderCylinderLoad: capacityEvaluation.orderCylinderLoad,
          capacityOverride:
            capacityEvaluation.exceeded && input.confirmCapacityOverride === true,
          result: 'SUCCESS',
          ip: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        requestId: meta.requestId,
      },
      tx,
    );

    return mapped;
  }

  async reassign(
    actor: AuthenticatedUser,
    establishmentId: string,
    deliveryId: string,
    dto: ReassignDeliveryDto,
    rawIdempotencyKey: string | undefined,
    meta: DispatchRequestMeta,
  ) {
    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    return this.idempotency.execute<DeliveryView>({
      operationKey: `PATCH:/deliveries/${deliveryId}/reassign`,
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        deliveryId,
        participants: dto.participants
          ? dto.participants.map((p) => ({
              driverId: p.driverId,
              participantRole: p.participantRole ?? null,
              weight: p.weight ?? null,
            }))
          : null,
        driverIds: dto.driverIds ? [...dto.driverIds] : null,
        reason: dto.reason ?? null,
        confirmCapacityOverride: dto.confirmCapacityOverride === true,
      },
      responseStatus: 200,
      resourceType: 'delivery',
      resourceId: deliveryId,
      execute: async (tx) => {
        const lockedDel = await tx.$queryRaw<Array<{ id: string; order_id: string }>>`
          SELECT id, order_id
          FROM deliveries
          WHERE establishment_id = CAST(${establishmentId} AS uuid)
            AND id = CAST(${deliveryId} AS uuid)
          FOR UPDATE
        `;
        if (lockedDel.length === 0) {
          throw new NotFoundException({
            errorCode: 'DELIVERY_NOT_FOUND',
            message: 'La entrega solicitada no existe en este establecimiento.',
          });
        }

        const orderId = lockedDel[0].order_id;
        await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id
          FROM orders
          WHERE establishment_id = CAST(${establishmentId} AS uuid)
            AND id = CAST(${orderId} AS uuid)
          FOR UPDATE
        `;

        const activeRule = await tx.commissionRule.findFirst({
          where: { establishmentId, effectiveTo: null },
          select: { defaultTwoDriverWeights: true },
        });
        const defaultWeights =
          activeRule?.defaultTwoDriverWeights &&
          typeof activeRule.defaultTwoDriverWeights === 'object' &&
          !Array.isArray(activeRule.defaultTwoDriverWeights)
            ? (activeRule.defaultTwoDriverWeights as {
                PRINCIPAL?: number | string;
                SUPPORT?: number | string;
              })
            : null;

        const nextParticipants = normalizeDeliveryParticipants(
          { participants: dto.participants, driverIds: dto.driverIds },
          defaultWeights,
        );

        const sortedDriverIds = [...nextParticipants.map((p) => p.driverId)].sort();
        await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id
          FROM drivers
          WHERE establishment_id = CAST(${establishmentId} AS uuid)
            AND id = ANY(CAST(${sortedDriverIds} AS uuid[]))
          ORDER BY id ASC
          FOR UPDATE
        `;

        const existing = await tx.delivery.findFirst({
          where: { id: deliveryId, establishmentId },
          select: DELIVERY_SELECT,
        });
        if (!existing) {
          throw new NotFoundException({
            errorCode: 'DELIVERY_NOT_FOUND',
            message: 'La entrega solicitada no existe en este establecimiento.',
          });
        }

        if (
          existing.status !== DeliveryStatus.ASSIGNED &&
          existing.status !== DeliveryStatus.IN_TRANSIT
        ) {
          throw new UnprocessableEntityException({
            errorCode: 'DELIVERY_NOT_REASSIGNABLE',
            message: `No se puede reasignar una entrega en estado ${existing.status}.`,
          });
        }

        const isReplacement =
          existing.deliveryType === DeliveryType.DAMAGED_REPLACEMENT;
        const orderCylinderLoad =
          isReplacement && existing.custodyMovements.length > 0
            ? existing.custodyMovements.reduce(
                (sum, m) =>
                  m.product.consumesMotoCapacity
                    ? sum + Math.abs(m.quantityDelta)
                    : sum,
                0,
              )
            : existing.order.items.reduce(
                (sum, item) =>
                  item.product.consumesMotoCapacity ? sum + item.quantity : sum,
                0,
              );

        const capacityEvaluation = await this.validateDriversAndCapacity(
          tx,
          establishmentId,
          nextParticipants.map((p) => p.driverId),
          orderCylinderLoad,
          existing.id,
          dto.confirmCapacityOverride === true,
        );

        const prevDriverIdsSorted = existing.participants
          .map((p) => p.driverId)
          .sort()
          .join(',');
        const nextDriverIdsSorted = [...sortedDriverIds].join(',');
        const now = new Date();
        let activeDeliveryId = existing.id;

        if (prevDriverIdsSorted === nextDriverIdsSorted) {
          // Mismos motorizados: actualizar roles/pesos en sitio sin borrado físico
          for (const nextP of nextParticipants) {
            await tx.deliveryParticipant.update({
              where: {
                establishmentId_deliveryId_driverId: {
                  establishmentId,
                  deliveryId: existing.id,
                  driverId: nextP.driverId,
                },
              },
              data: {
                participantRole: nextP.participantRole,
                weight: nextP.weight,
              },
            });
          }
        } else {
          // Cambio de motorizado(s): cancelar entrega previa sin DELETE físico y crear nueva entrega trazable
          await tx.delivery.update({
            where: { id: existing.id },
            data: {
              status: DeliveryStatus.CANCELLED,
              failureReason:
                dto.reason?.trim() || 'Reasignado a otro motorizado.',
            },
          });

          const replacement = await tx.delivery.create({
            data: {
              establishmentId,
              orderId: existing.orderId,
              deliveryType: existing.deliveryType,
              status: DeliveryStatus.ASSIGNED,
              assignedAt: now,
              createdByUserId: actor.id,
            },
            select: { id: true },
          });

          await tx.deliveryParticipant.createMany({
            data: nextParticipants.map((p) => ({
              establishmentId,
              deliveryId: replacement.id,
              driverId: p.driverId,
              participantRole: p.participantRole,
              weight: p.weight,
            })),
          });
          activeDeliveryId = replacement.id;

          if (isReplacement) {
            const nextPrincipalPart =
              nextParticipants.find(
                (p) => p.participantRole === ParticipantRole.PRINCIPAL,
              ) ?? nextParticipants[0];
            const nextPrincipalDriver = await tx.driver.findFirstOrThrow({
              where: { id: nextPrincipalPart.driverId, establishmentId },
              select: { id: true, driverCode: true },
            });
            await this.custodyService.transferDamagedReplacementCustodyTx(
              tx,
              establishmentId,
              actor.id,
              existing.id,
              replacement.id,
              nextPrincipalDriver,
            );
          } else {
            await tx.order.update({
              where: { id: existing.orderId },
              data: {
                status: OrderStatus.ASSIGNED,
                assignedAt: now,
                inTransitAt: null,
                deliveredAt: null,
                totalDurationSeconds: null,
                transitDurationSeconds: null,
              },
            });
          }
        }

        await tx.orderStatusHistory.create({
          data: {
            establishmentId,
            orderId: existing.orderId,
            fromStatus: existing.order.status,
            toStatus:
              isReplacement || prevDriverIdsSorted === nextDriverIdsSorted
                ? existing.order.status
                : OrderStatus.ASSIGNED,
            changedByUserId: actor.id,
            reason:
              dto.reason?.trim() ||
              (isReplacement
                ? '[Reposición por fuga/daño] Reasignación operativa de motorizado(s).'
                : 'Reasignación operativa de motorizado(s).'),
            changedAt: now,
          },
        });

        const updatedDelivery = await tx.delivery.findUniqueOrThrow({
          where: { id: activeDeliveryId },
          select: DELIVERY_SELECT,
        });
        const mapped = this.mapDelivery(updatedDelivery);

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'dispatch-commissions',
            entityType: 'delivery',
            entityId: mapped.id,
            action: 'DELIVERY_REASSIGNED',
            beforeData: {
              previousDeliveryId: existing.id,
              previousStatus: existing.status,
              participants: existing.participants.map((p) => ({
                driverId: p.driverId,
                driverCode: p.driver.driverCode,
                participantRole: p.participantRole,
                weight: p.weight.toFixed(4),
              })),
            },
            afterData: {
              deliveryId: mapped.id,
              status: mapped.status,
              participants: mapped.participants.map((p) => ({
                driverId: p.driverId,
                driverCode: p.driverCode,
                participantRole: p.participantRole,
                weight: p.weight,
              })),
            },
            metadata: {
              reason: dto.reason ?? null,
              capacityOverride:
                capacityEvaluation.exceeded && dto.confirmCapacityOverride === true,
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

  async listMyDeliveries(
    actor: AuthenticatedUser,
    establishmentId: string,
    query: ListMyDeliveriesQueryDto,
  ) {
    const driver = await this.resolveAuthenticatedDriver(
      this.prisma,
      actor,
      establishmentId,
    );

    const scope = query.scope ?? 'active';
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const dateRange = parseOptionalDateRange(query.dateFrom, query.dateTo);

    const statusFilter: DeliveryStatus[] | undefined =
      scope === 'active'
        ? [DeliveryStatus.ASSIGNED, DeliveryStatus.IN_TRANSIT]
        : scope === 'completed'
          ? [DeliveryStatus.DELIVERED, DeliveryStatus.FAILED]
          : undefined;

    const where: Prisma.DeliveryWhereInput = {
      establishmentId,
      participants: {
        some: {
          establishmentId,
          driverId: driver.id,
        },
      },
      ...(statusFilter ? { status: { in: statusFilter } } : {}),
      ...(dateRange
        ? scope === 'completed'
          ? {
              OR: [
                { deliveredAt: dateRange },
                { deliveredAt: null, assignedAt: dateRange },
              ],
            }
          : { assignedAt: dateRange }
        : {}),
    };

    const [total, rows, summaryRows] = await Promise.all([
      this.prisma.delivery.count({ where }),
      this.prisma.delivery.findMany({
        where,
        select: DELIVERY_SELECT,
        orderBy:
          scope === 'completed'
            ? [{ deliveredAt: 'desc' }, { assignedAt: 'desc' }]
            : [{ status: 'desc' }, { assignedAt: 'asc' }],
        skip,
        take: limit,
      }),
      this.prisma.delivery.findMany({
        where: {
          establishmentId,
          participants: {
            some: { establishmentId, driverId: driver.id },
          },
          ...(dateRange
            ? {
                OR: [
                  { deliveredAt: dateRange },
                  { deliveredAt: null, assignedAt: dateRange },
                ],
              }
            : {}),
        },
        select: {
          status: true,
          assignedAt: true,
          inTransitAt: true,
          deliveredAt: true,
          order: {
            select: {
              totalDurationSeconds: true,
              transitDurationSeconds: true,
              items: {
                select: {
                  quantity: true,
                  product: { select: { consumesMotoCapacity: true } },
                },
              },
            },
          },
        },
      }),
    ]);

    let activeDeliveriesCount = 0;
    let completedDeliveriesCount = 0;
    let failedDeliveriesCount = 0;
    let deliveredCylindersCount = 0;
    let deliveredItemsCount = 0;
    let sumTotalSec = 0;
    let sumTransitSec = 0;
    let durationSamples = 0;

    for (const r of summaryRows) {
      if (
        r.status === DeliveryStatus.ASSIGNED ||
        r.status === DeliveryStatus.IN_TRANSIT
      ) {
        activeDeliveriesCount += 1;
      } else if (r.status === DeliveryStatus.FAILED) {
        failedDeliveriesCount += 1;
      } else if (r.status === DeliveryStatus.DELIVERED) {
        completedDeliveriesCount += 1;
        for (const item of r.order.items) {
          deliveredItemsCount += item.quantity;
          if (item.product.consumesMotoCapacity) {
            deliveredCylindersCount += item.quantity;
          }
        }
        if (r.assignedAt && r.inTransitAt && r.deliveredAt) {
          const durations = computeDualDeliveryDurations(
            r.assignedAt,
            r.inTransitAt,
            r.deliveredAt,
          );
          sumTotalSec += durations.totalDurationSeconds;
          sumTransitSec += durations.transitDurationSeconds;
          durationSamples += 1;
        }
      }
    }

    const [pendingCommAgg, settledCommAgg] = await Promise.all([
      this.prisma.commissionEntry.aggregate({
        where: {
          establishmentId,
          driverId: driver.id,
          status: {
            in: [CommissionEntryStatus.ACCRUED, CommissionEntryStatus.PENDING],
          },
          ...(dateRange ? { accruedAt: dateRange } : {}),
        },
        _sum: { amountNio: true },
      }),
      this.prisma.commissionEntry.aggregate({
        where: {
          establishmentId,
          driverId: driver.id,
          status: CommissionEntryStatus.SETTLED,
          ...(dateRange ? { accruedAt: dateRange } : {}),
        },
        _sum: { amountNio: true },
      }),
    ]);

    const pendingCommNio = (
      pendingCommAgg._sum.amountNio ?? new Prisma.Decimal('0.00')
    ).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const settledCommNio = (
      settledCommAgg._sum.amountNio ?? new Prisma.Decimal('0.00')
    ).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const totalCommNio = pendingCommNio
      .plus(settledCommNio)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    return {
      data: rows.map((row) => this.mapDelivery(row, driver.id)),
      summary: {
        driverId: driver.id,
        driverCode: driver.driverCode,
        motoCylinderCapacity: driver.motoCylinderCapacity,
        activeDeliveriesCount,
        completedDeliveriesCount,
        failedDeliveriesCount,
        deliveredCylindersCount,
        deliveredItemsCount,
        avgTotalDurationSeconds:
          durationSamples > 0 ? Math.round(sumTotalSec / durationSamples) : null,
        avgTransitDurationSeconds:
          durationSamples > 0 ? Math.round(sumTransitSec / durationSamples) : null,
        pendingCommissionNio: pendingCommNio.toFixed(2),
        settledCommissionNio: settledCommNio.toFixed(2),
        totalCommissionNio: totalCommNio.toFixed(2),
      },
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getById(
    actor: AuthenticatedUser,
    establishmentId: string,
    deliveryId: string,
  ): Promise<{ data: DeliveryView }> {
    const row = await this.prisma.delivery.findFirst({
      where: { id: deliveryId, establishmentId },
      select: DELIVERY_SELECT,
    });

    if (!row) {
      throw new NotFoundException({
        errorCode: 'DELIVERY_NOT_FOUND',
        message: 'La entrega solicitada no existe en este establecimiento.',
      });
    }

    let viewerDriverId: string | undefined;
    if (actor.role === UserRole.DRIVER) {
      const driver = await this.resolveAuthenticatedDriver(
        this.prisma,
        actor,
        establishmentId,
      );
      const isParticipant = row.participants.some((p) => p.driverId === driver.id);
      if (!isParticipant) {
        throw new ForbiddenException({
          errorCode: 'DELIVERY_ACCESS_DENIED',
          message: 'Solo puedes consultar entregas en las que estás asignado.',
        });
      }
      viewerDriverId = driver.id;
    }

    return { data: this.mapDelivery(row, viewerDriverId) };
  }

  async transition(
    actor: AuthenticatedUser,
    establishmentId: string,
    deliveryId: string,
    dto: TransitionDeliveryDto,
    rawIdempotencyKey: string | undefined,
    meta: DispatchRequestMeta,
  ) {
    if (
      dto.toStatus === DeliveryStatus.FAILED &&
      (!dto.failureReason || dto.failureReason.trim().length < 5)
    ) {
      throw new BadRequestException({
        errorCode: 'FAILURE_REASON_REQUIRED',
        message:
          'Debes indicar un motivo de incidencia de al menos 5 caracteres al reportar una entrega fallida.',
      });
    }

    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    return this.idempotency.execute<DeliveryView>({
      operationKey: `POST:/deliveries/${deliveryId}/transition`,
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        deliveryId,
        toStatus: dto.toStatus,
        failureReason: dto.failureReason ?? null,
        notes: dto.notes ?? null,
      },
      responseStatus: 200,
      resourceType: 'delivery',
      resourceId: deliveryId,
      execute: async (tx) => {
        const lockedDel = await tx.$queryRaw<Array<{ id: string; order_id: string }>>`
          SELECT id, order_id
          FROM deliveries
          WHERE establishment_id = CAST(${establishmentId} AS uuid)
            AND id = CAST(${deliveryId} AS uuid)
          FOR UPDATE
        `;
        if (lockedDel.length === 0) {
          throw new NotFoundException({
            errorCode: 'DELIVERY_NOT_FOUND',
            message: 'La entrega solicitada no existe en este establecimiento.',
          });
        }

        await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id
          FROM orders
          WHERE establishment_id = CAST(${establishmentId} AS uuid)
            AND id = CAST(${lockedDel[0].order_id} AS uuid)
          FOR UPDATE
        `;

        const existing = await tx.delivery.findFirst({
          where: { id: deliveryId, establishmentId },
          select: DELIVERY_SELECT,
        });
        if (!existing) {
          throw new NotFoundException({
            errorCode: 'DELIVERY_NOT_FOUND',
            message: 'La entrega solicitada no existe en este establecimiento.',
          });
        }

        let viewerDriverId: string | undefined;
        if (actor.role === UserRole.DRIVER) {
          const driver = await this.resolveAuthenticatedDriver(
            tx,
            actor,
            establishmentId,
          );
          const isParticipant = existing.participants.some(
            (p) => p.driverId === driver.id,
          );
          if (!isParticipant) {
            throw new ForbiddenException({
              errorCode: 'DELIVERY_ACCESS_DENIED',
              message:
                'No tienes autorización para actualizar una entrega asignada a otro motorizado.',
            });
          }
          viewerDriverId = driver.id;
        }

        // Máquina de estados estricta
        const fromStatus = existing.status;
        const toStatus = dto.toStatus;
        const isValidTransition =
          (fromStatus === DeliveryStatus.ASSIGNED &&
            toStatus === DeliveryStatus.IN_TRANSIT) ||
          (fromStatus === DeliveryStatus.IN_TRANSIT &&
            toStatus === DeliveryStatus.DELIVERED) ||
          ((fromStatus === DeliveryStatus.ASSIGNED ||
            fromStatus === DeliveryStatus.IN_TRANSIT) &&
            toStatus === DeliveryStatus.FAILED);

        if (!isValidTransition) {
          throw new ConflictException({
            errorCode: 'INVALID_DELIVERY_TRANSITION',
            message: `Transición de entrega no permitida: ${fromStatus} → ${toStatus}.`,
          });
        }

        const now = new Date();
        const isReplacement =
          existing.deliveryType === DeliveryType.DAMAGED_REPLACEMENT;
        let nextOrderStatus: OrderStatus = existing.order.status;
        let deliveryUpdate: Prisma.DeliveryUpdateInput;
        let orderUpdate: Prisma.OrderUpdateInput | null = null;
        let historyReason: string | null = dto.notes ?? null;
        let computedDurations:
          | {
              totalDurationSeconds: number;
              transitDurationSeconds: number;
            }
          | null = null;
        let appliedCustodyMovements: Array<{
          id: string;
          driverId: string;
          productId: string;
          stockCondition: string;
          movementType: string;
          quantityDelta: number;
          balanceBefore: number;
          balanceAfter: number;
        }> = [];
        let accruedCommission: AccruedDeliveryCommissionSummary | null = null;

        if (toStatus === DeliveryStatus.IN_TRANSIT) {
          deliveryUpdate = {
            status: DeliveryStatus.IN_TRANSIT,
            inTransitAt: now,
          };
          if (isReplacement) {
            nextOrderStatus = existing.order.status;
            historyReason =
              historyReason ??
              '[Reposición por fuga/daño] Motorizado inició el recorrido (En camino).';
          } else {
            nextOrderStatus = OrderStatus.IN_TRANSIT;
            orderUpdate = {
              status: OrderStatus.IN_TRANSIT,
              inTransitAt: now,
            };
            historyReason =
              historyReason ?? 'Motorizado inició el recorrido (En camino).';
          }
        } else if (toStatus === DeliveryStatus.DELIVERED) {
          const inTransitStart = existing.inTransitAt ?? existing.assignedAt;
          const durations = computeDualDeliveryDurations(
            existing.assignedAt,
            inTransitStart,
            now,
          );
          computedDurations = {
            totalDurationSeconds: durations.totalDurationSeconds,
            transitDurationSeconds: durations.transitDurationSeconds,
          };
          deliveryUpdate = {
            status: DeliveryStatus.DELIVERED,
            deliveredAt: now,
          };

          const participantInputs = existing.participants.map((p) => ({
            driverId: p.driverId,
            driverCode: p.driver.driverCode,
            participantRole: p.participantRole,
          }));

          // Impacto atómico de Custodia / Kardex (Ola 3A) y devengo atómico de Comisiones (Ola 3B).
          // DAMAGED_REPLACEMENT jamás genera venta ni comisión (PROP-OQ-004 P-05 / DEC-007).
          if (isReplacement) {
            const custodyApplied =
              await this.custodyService.completeDamagedReplacementTx(
                tx,
                establishmentId,
                actor.id,
                existing.id,
                participantInputs,
              );
            appliedCustodyMovements = custodyApplied.map((c) => ({
              id: c.id,
              driverId: c.driverId,
              productId: c.productId,
              stockCondition: c.stockCondition,
              movementType: c.movementType,
              quantityDelta: c.quantityDelta,
              balanceBefore: c.balanceBefore,
              balanceAfter: c.balanceAfter,
            }));
            // Pedido original permanece DELIVERED con sus totales y fechas comerciales intactas
            nextOrderStatus = existing.order.status;
            historyReason =
              historyReason ??
              '[Reposición por fuga/daño] Cilindro de reposición entregado y cilindro defectuoso retirado en custodia.';
          } else {
            const custodyApplied =
              await this.custodyService.liquidateStandardDeliveryCustodyTx(
                tx,
                establishmentId,
                actor.id,
                existing.id,
                participantInputs,
                existing.order.items.map((item) => ({
                  productId: item.productId,
                  sku: item.product.sku,
                  productName: item.product.name,
                  tracksEmptyReturn: item.product.tracksEmptyReturn,
                  fulfillmentMode: item.fulfillmentMode,
                  quantity: item.quantity,
                })),
              );
            appliedCustodyMovements = custodyApplied.map((c) => ({
              id: c.id,
              driverId: c.driverId,
              productId: c.productId,
              stockCondition: c.stockCondition,
              movementType: c.movementType,
              quantityDelta: c.quantityDelta,
              balanceBefore: c.balanceBefore,
              balanceAfter: c.balanceAfter,
            }));
            nextOrderStatus = OrderStatus.DELIVERED;
            orderUpdate = {
              status: OrderStatus.DELIVERED,
              deliveredAt: now,
              saleConfirmedAt: now,
              totalDurationSeconds: durations.totalDurationSeconds,
              transitDurationSeconds: durations.transitDurationSeconds,
            };
            historyReason = historyReason ?? 'Entrega confirmada en domicilio.';
          }
        } else {
          const failureReason = dto.failureReason!.trim();
          deliveryUpdate = {
            status: DeliveryStatus.FAILED,
            failureReason,
          };
          if (isReplacement) {
            nextOrderStatus = existing.order.status;
            historyReason = `[Reposición fallida] ${failureReason}`;
          } else {
            nextOrderStatus = OrderStatus.FAILED;
            orderUpdate = {
              status: OrderStatus.FAILED,
            };
            historyReason = failureReason;
          }
        }

        await tx.delivery.update({
          where: { id: existing.id },
          data: deliveryUpdate,
        });

        if (orderUpdate) {
          await tx.order.update({
            where: { id: existing.orderId },
            data: orderUpdate,
          });
        }

        // Devengo atómico e idempotente de comisiones únicamente en entregas STANDARD_ORDER -> DELIVERED
        if (toStatus === DeliveryStatus.DELIVERED && !isReplacement) {
          accruedCommission =
            await this.commissionsService.accrueForDeliveredStandardOrderTx(tx, {
              establishmentId,
              actor,
              deliveryId: existing.id,
              deliveryType: existing.deliveryType,
              orderId: existing.orderId,
              orderNumber: existing.order.orderNumber,
              items: existing.order.items.map((item) => ({
                lineTotalNio: item.lineTotalNio,
                isCommissionableSnapshot: item.isCommissionableSnapshot,
              })),
              participants: existing.participants.map((p) => ({
                id: p.id,
                driverId: p.driverId,
                participantRole: p.participantRole,
                weight: p.weight,
              })),
              now,
              meta,
            });
        }

        await tx.orderStatusHistory.create({
          data: {
            establishmentId,
            orderId: existing.orderId,
            fromStatus: existing.order.status,
            toStatus: nextOrderStatus,
            changedByUserId: actor.id,
            reason: historyReason,
            changedAt: now,
          },
        });

        const updated = await tx.delivery.findUniqueOrThrow({
          where: { id: existing.id },
          select: DELIVERY_SELECT,
        });
        const mapped = this.mapDelivery(updated, viewerDriverId);

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'dispatch-commissions',
            entityType: 'delivery',
            entityId: mapped.id,
            action: 'DELIVERY_TRANSITIONED',
            beforeData: {
              deliveryType: existing.deliveryType,
              deliveryStatus: fromStatus,
              orderStatus: existing.order.status,
            },
            afterData: {
              deliveryType: mapped.deliveryType,
              deliveryStatus: mapped.status,
              orderStatus: mapped.orderStatus,
              inTransitAt: mapped.inTransitAt,
              deliveredAt: mapped.deliveredAt,
              failureReason: mapped.failureReason,
              ...(computedDurations ?? {}),
              ...(appliedCustodyMovements.length > 0
                ? { custodyMovements: appliedCustodyMovements }
                : {}),
              ...(accruedCommission?.accrued
                ? {
                    commissionAccrual: {
                      commissionRuleId: accruedCommission.commissionRuleId,
                      rateSnapshot: accruedCommission.rateSnapshot,
                      commissionableBaseNio:
                        accruedCommission.commissionableBaseNio,
                      poolAmountNio: accruedCommission.poolAmountNio,
                      entriesCount: accruedCommission.entries.length,
                    },
                  }
                : {}),
            },
            metadata: {
              assistedByBackoffice: actor.role !== UserRole.DRIVER,
              notes: dto.notes ?? null,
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

  private async validateDriversAndCapacity(
    tx: Prisma.TransactionClient,
    establishmentId: string,
    driverIds: string[],
    orderCylinderLoad: number,
    excludeDeliveryId: string | undefined,
    confirmCapacityOverride: boolean,
  ) {
    const driverRows = await tx.driver.findMany({
      where: {
        establishmentId,
        id: { in: driverIds },
      },
      select: {
        id: true,
        driverCode: true,
        motoCylinderCapacity: true,
        isActive: true,
        user: {
          select: { fullName: true, isActive: true },
        },
      },
    });

    if (driverRows.length !== driverIds.length) {
      throw new BadRequestException({
        errorCode: 'DRIVER_NOT_FOUND',
        message:
          'Uno o más motorizados seleccionados no existen en este establecimiento.',
      });
    }

    const inactiveDriver = driverRows.find((d) => !d.isActive || !d.user.isActive);
    if (inactiveDriver) {
      throw new ConflictException({
        errorCode: 'DRIVER_INACTIVE',
        message: `El motorizado ${inactiveDriver.driverCode} (${inactiveDriver.user.fullName}) no se encuentra activo para asignaciones.`,
      });
    }

    const loadMap = await this.driversService.computeActiveLoadMap(
      tx,
      establishmentId,
      driverIds,
      excludeDeliveryId,
    );

    const byId = new Map(driverRows.map((d) => [d.id, d]));
    const snapshots: DriverCapacitySnapshot[] = driverIds.map((id) => {
      const d = byId.get(id)!;
      const activeCylinderLoad = loadMap.get(id)?.activeCylinderLoad ?? 0;
      const availableCapacity =
        d.motoCylinderCapacity !== null
          ? Math.max(0, d.motoCylinderCapacity - activeCylinderLoad)
          : null;
      return {
        driverId: d.id,
        driverCode: d.driverCode,
        fullName: d.user.fullName,
        motoCylinderCapacity: d.motoCylinderCapacity,
        activeCylinderLoad,
        availableCapacity,
      };
    });

    const evaluation = evaluateDriversCapacity(orderCylinderLoad, snapshots);
    if (evaluation.exceeded && !confirmCapacityOverride) {
      throw new ConflictException({
        errorCode: 'DRIVER_CAPACITY_EXCEEDED',
        message:
          'La carga de cilindros supera la capacidad disponible del motorizado seleccionado. Asigna un segundo motorizado o confirma explícitamente la sobrecarga.',
        details: [evaluation],
      });
    }

    return evaluation;
  }

  private async resolveAuthenticatedDriver(
    db: Prisma.TransactionClient | PrismaService,
    actor: AuthenticatedUser,
    establishmentId: string,
  ) {
    const driver = await db.driver.findFirst({
      where: {
        establishmentId,
        userId: actor.id,
      },
      select: {
        id: true,
        driverCode: true,
        motoCylinderCapacity: true,
        isActive: true,
      },
    });

    if (!driver) {
      throw new ForbiddenException({
        errorCode: 'DRIVER_PROFILE_NOT_FOUND',
        message:
          'Tu usuario no cuenta con un perfil de motorizado asignado en este establecimiento.',
      });
    }

    return driver;
  }

  private mapDelivery(
    row: SelectedDelivery,
    viewerDriverId?: string,
  ): DeliveryView {
    let totalDurationSeconds: number | null = null;
    let transitDurationSeconds: number | null = null;

    if (row.status === DeliveryStatus.DELIVERED && row.deliveredAt) {
      const durations = computeDualDeliveryDurations(
        row.assignedAt,
        row.inTransitAt ?? row.assignedAt,
        row.deliveredAt,
      );
      totalDurationSeconds = durations.totalDurationSeconds;
      transitDurationSeconds = durations.transitDurationSeconds;
    }

    const isReplacement = row.deliveryType === DeliveryType.DAMAGED_REPLACEMENT;
    const replacementItems = isReplacement
      ? row.custodyMovements.map((m) => ({
          productId: m.productId,
          sku: m.product.sku,
          productName: m.product.name,
          brandName: m.product.brand?.name ?? null,
          brandColorHex:
            m.product.colorOverride ?? m.product.brand?.defaultColorHex ?? null,
          sizeLabel: m.product.size?.label ?? null,
          quantity: Math.abs(m.quantityDelta),
        }))
      : null;

    const cylinderLoad =
      isReplacement && row.custodyMovements.length > 0
        ? row.custodyMovements.reduce(
            (sum, m) =>
              m.product.consumesMotoCapacity
                ? sum + Math.abs(m.quantityDelta)
                : sum,
            0,
          )
        : row.order.items.reduce(
            (sum, item) =>
              item.product.consumesMotoCapacity ? sum + item.quantity : sum,
            0,
          );

    return {
      id: row.id,
      deliveryId: row.id,
      orderId: row.orderId,
      orderNumber: row.order.orderNumber,
      orderStatus: row.order.status,
      deliveryType: row.deliveryType,
      status: row.status,
      assignedAt: row.assignedAt,
      inTransitAt: row.inTransitAt,
      deliveredAt: row.deliveredAt,
      failureReason: row.failureReason,
      totalDurationSeconds,
      transitDurationSeconds,
      assignedToDeliveredSeconds: totalDurationSeconds,
      inTransitToDeliveredSeconds: transitDurationSeconds,
      customer: {
        id: row.order.customer.id,
        customerCode: row.order.customer.customerCode,
        fullName: row.order.snapshotCustomerName,
        primaryPhone: row.order.customer.phones[0]?.normalizedPhone ?? null,
      },
      location: {
        neighborhoodName: row.order.snapshotNeighborhoodName,
        primaryAddress: row.order.snapshotPrimaryAddress,
        additionalReferences: row.order.snapshotAdditionalReferences,
      },
      totalNio: row.order.totalNio.toFixed(2),
      expectedPaymentMethod: row.order.expectedPaymentMethod,
      expectedTenderAmount: row.order.expectedTenderAmount
        ? row.order.expectedTenderAmount.toFixed(2)
        : null,
      expectedExchangeRateSnapshot: row.order.expectedExchangeRateSnapshot
        ? row.order.expectedExchangeRateSnapshot.toFixed(4)
        : null,
      expectedChangeNio: row.order.expectedChangeNio
        ? row.order.expectedChangeNio.toFixed(2)
        : null,
      cylinderLoad,
      items: row.order.items.map((item) => ({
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
        fulfillmentMode: item.fulfillmentMode,
        quantity: item.quantity,
        consumesMotoCapacity: item.product.consumesMotoCapacity,
        unitPriceNioSnapshot: item.unitPriceNioSnapshot.toFixed(2),
        lineTotalNio: item.lineTotalNio.toFixed(2),
      })),
      participants: row.participants.map((p) => ({
        id: p.id,
        driverId: p.driverId,
        driverCode: p.driver.driverCode,
        fullName: p.driver.user.fullName,
        vehiclePlate: p.driver.vehiclePlate,
        participantRole: p.participantRole,
        weight: p.weight.toFixed(4),
      })),
      replacementItems,
      ...(viewerDriverId
        ? {
            myCommission: (() => {
              const entry = row.commissionEntries.find(
                (c) => c.driverId === viewerDriverId,
              );
              return entry
                ? {
                    id: entry.id,
                    amountNio: entry.amountNio.toFixed(2),
                    status: entry.status,
                    rateSnapshot: entry.rateSnapshot.toFixed(4),
                    weightSnapshot: entry.weightSnapshot.toFixed(4),
                  }
                : null;
            })(),
          }
        : {}),
      updatedAt: row.updatedAt,
    };
  }
}
