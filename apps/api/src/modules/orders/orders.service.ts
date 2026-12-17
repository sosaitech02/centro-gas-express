import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  Currency,
  DeliveryStatus,
  DeliveryType,
  DriverCustodyMovementType,
  LocationStatus,
  OrderSourceChannel,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  SaleMode,
  UserRole,
} from '@prisma/client';
import { PERMISSIONS } from '../../common/constants/permissions';
import type { AuthenticatedUser } from '../../common/types/auth.types';
import { IdempotencyService } from '../../infrastructure/idempotency/idempotency.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  CustomersService,
  type SharedPhoneMatchView,
} from '../customers-locations/customers.service';
import { LocationsService } from '../customers-locations/locations.service';
import { extractSearchPhoneDigits } from '../customers-locations/utils/ni-normalizer.util';
import { DeliveriesService } from '../dispatch-commissions/deliveries.service';
import { parseOptionalDateRange } from '../dispatch-commissions/utils/dispatch.util';
import type {
  ApproveOrderDto,
  CancelOrderDto,
  CreateOrderDto,
  ListOrdersQueryDto,
  UpdateDraftOrderDto,
} from './dto/order.dto';
import { computeExpectedPayment } from './utils/expected-payment.util';

export interface OrdersRequestMeta {
  requestId: string;
  ipAddress?: string;
  userAgent?: string;
}

const ORDER_DETAIL_SELECT = {
  id: true,
  orderNumber: true,
  customerId: true,
  locationId: true,
  snapshotCustomerName: true,
  snapshotPrimaryAddress: true,
  snapshotAdditionalReferences: true,
  snapshotNeighborhoodName: true,
  sourceChannel: true,
  status: true,
  saleConfirmedAt: true,
  totalNio: true,
  expectedPaymentMethod: true,
  expectedTenderAmount: true,
  expectedExchangeRateSnapshot: true,
  expectedChangeNio: true,
  approvedByUserId: true,
  approvedAt: true,
  assignedAt: true,
  inTransitAt: true,
  deliveredAt: true,
  totalDurationSeconds: true,
  transitDurationSeconds: true,
  createdByUserId: true,
  createdAt: true,
  updatedAt: true,
  customer: {
    select: {
      id: true,
      customerCode: true,
      fullName: true,
      phones: {
        where: { isActive: true },
        orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
        select: {
          id: true,
          normalizedPhone: true,
          rawPhone: true,
          phoneType: true,
          isPrimary: true,
        },
      },
    },
  },
  location: {
    select: {
      id: true,
      locationCode: true,
      status: true,
      neighborhoodId: true,
    },
  },
  createdByUser: {
    select: { id: true, fullName: true, role: true },
  },
  approvedByUser: {
    select: { id: true, fullName: true, role: true },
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
          category: { select: { id: true, name: true, code: true } },
          brand: {
            select: {
              id: true,
              name: true,
              code: true,
              defaultColorName: true,
              defaultColorHex: true,
            },
          },
          size: { select: { id: true, label: true } },
        },
      },
    },
    orderBy: { createdAt: 'asc' },
  },
  deliveries: {
    select: {
      id: true,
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
              user: { select: { id: true, fullName: true } },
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
              brand: { select: { name: true, defaultColorHex: true } },
              size: { select: { label: true } },
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      },
    },
    orderBy: { assignedAt: 'desc' },
  },
  statusHistory: {
    select: {
      id: true,
      fromStatus: true,
      toStatus: true,
      reason: true,
      changedAt: true,
      changedByUser: {
        select: { id: true, fullName: true, role: true },
      },
    },
    orderBy: { changedAt: 'asc' },
  },
  payments: {
    where: { status: PaymentStatus.RECORDED },
    orderBy: { recordedAt: 'desc' },
    take: 1,
    select: {
      id: true,
      cashSessionId: true,
      paymentMethod: true,
      currency: true,
      amountOriginal: true,
      exchangeRateApplied: true,
      amountNio: true,
      changeNio: true,
      posReference: true,
      status: true,
      recordedAt: true,
      recordedByUser: {
        select: { id: true, fullName: true, role: true },
      },
    },
  },
} satisfies Prisma.OrderSelect;

type SelectedOrder = Prisma.OrderGetPayload<{
  select: typeof ORDER_DETAIL_SELECT;
}>;

export interface OrderDetailView {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  sourceChannel: OrderSourceChannel;
  totalNio: string;
  expectedPaymentMethod: PaymentMethod | null;
  expectedTenderAmount: string | null;
  expectedExchangeRateSnapshot: string | null;
  expectedChangeNio: string | null;
  isPaid: boolean;
  payment: {
    id: string;
    cashSessionId: string | null;
    paymentMethod: PaymentMethod;
    currency: Currency;
    amountOriginal: string;
    exchangeRateApplied: string | null;
    amountNio: string;
    changeNio: string;
    posReference: string | null;
    status: PaymentStatus;
    recordedAt: Date;
    recordedByUser: { id: string; fullName: string; role: UserRole };
  } | null;
  cylinderLoad: number;
  customerId: string;
  locationId: string;
  customer: {
    id: string;
    customerCode: string;
    fullName: string;
    snapshotName: string;
    phones: Array<{
      id: string;
      normalizedPhone: string;
      rawPhone: string;
      phoneType: string;
      isPrimary: boolean;
    }>;
  };
  location: {
    id: string;
    locationCode: string;
    status: LocationStatus;
    neighborhoodId: string | null;
    neighborhoodName: string | null;
    primaryAddress: string;
    additionalReferences: string | null;
  };
  items: Array<{
    id: string;
    productId: string;
    sku: string;
    productName: string;
    categoryName: string;
    brandName: string | null;
    brandColorName: string | null;
    brandColorHex: string | null;
    sizeLabel: string | null;
    fulfillmentMode: SaleMode;
    quantity: number;
    consumesMotoCapacity: boolean;
    tracksEmptyReturn: boolean;
    unitPriceNioSnapshot: string;
    lineTotalNio: string;
    isCommissionableSnapshot: boolean;
  }>;
  activeDelivery: {
    id: string;
    deliveryType: string;
    status: DeliveryStatus;
    assignedAt: Date;
    inTransitAt: Date | null;
    deliveredAt: Date | null;
    failureReason: string | null;
    participants: Array<{
      id: string;
      driverId: string;
      driverCode: string;
      fullName: string;
      vehiclePlate: string | null;
      participantRole: string;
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
  } | null;
  deliveries: Array<{
    id: string;
    deliveryType: string;
    status: DeliveryStatus;
    assignedAt: Date;
    inTransitAt: Date | null;
    deliveredAt: Date | null;
    failureReason: string | null;
    participants: Array<{
      id: string;
      driverId: string;
      driverCode: string;
      fullName: string;
      vehiclePlate: string | null;
      participantRole: string;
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
  }>;
  statusHistory: Array<{
    id: string;
    fromStatus: string | null;
    toStatus: string;
    reason: string | null;
    changedAt: Date;
    changedByUser: { id: string; fullName: string; role: UserRole };
  }>;
  approvedAt: Date | null;
  approvedByUser: { id: string; fullName: string; role: UserRole } | null;
  assignedAt: Date | null;
  inTransitAt: Date | null;
  deliveredAt: Date | null;
  saleConfirmedAt: Date | null;
  totalDurationSeconds: number | null;
  transitDurationSeconds: number | null;
  assignedToDeliveredSeconds: number | null;
  inTransitToDeliveredSeconds: number | null;
  createdByUser: { id: string; fullName: string; role: UserRole };
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateOrderResultView extends OrderDetailView {
  sharedPhoneWarning: boolean;
  sharedPhoneMatches: SharedPhoneMatchView[];
  createdCustomerInline: boolean;
  createdLocationInline: boolean;
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
    private readonly audit: AuditService,
    private readonly customersService: CustomersService,
    private readonly locationsService: LocationsService,
    private readonly deliveriesService: DeliveriesService,
  ) {}

  async list(
    actor: AuthenticatedUser,
    establishmentId: string,
    query: ListOrdersQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const dateRange = parseOptionalDateRange(query.dateFrom, query.dateTo);

    const where: Prisma.OrderWhereInput = {
      establishmentId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.sourceChannel ? { sourceChannel: query.sourceChannel } : {}),
      ...(dateRange ? { createdAt: dateRange } : {}),
      ...(query.paymentStatus === 'PAID'
        ? {
            payments: {
              some: {
                establishmentId,
                status: PaymentStatus.RECORDED,
              },
            },
          }
        : query.paymentStatus === 'UNPAID'
          ? {
              payments: {
                none: {
                  establishmentId,
                  status: PaymentStatus.RECORDED,
                },
              },
            }
          : {}),
    };

    if (actor.role === UserRole.DRIVER) {
      const driver = await this.prisma.driver.findFirst({
        where: { establishmentId, userId: actor.id },
        select: { id: true },
      });
      if (!driver) {
        return {
          data: [],
          statusCounts: this.emptyStatusCounts(),
          meta: { page, limit, total: 0, totalPages: 1 },
        };
      }
      where.deliveries = {
        some: {
          establishmentId,
          participants: {
            some: { establishmentId, driverId: driver.id },
          },
        },
      };
    } else if (query.driverId) {
      where.deliveries = {
        some: {
          establishmentId,
          status: { not: DeliveryStatus.CANCELLED },
          participants: {
            some: { establishmentId, driverId: query.driverId },
          },
        },
      };
    }

    if (query.search) {
      const phoneDigits = extractSearchPhoneDigits(query.search);
      const searchOr: Prisma.OrderWhereInput[] = [
        { orderNumber: { contains: query.search, mode: 'insensitive' } },
        { snapshotCustomerName: { contains: query.search, mode: 'insensitive' } },
        { snapshotPrimaryAddress: { contains: query.search, mode: 'insensitive' } },
        {
          snapshotAdditionalReferences: {
            contains: query.search,
            mode: 'insensitive',
          },
        },
        {
          snapshotNeighborhoodName: {
            contains: query.search,
            mode: 'insensitive',
          },
        },
      ];
      if (phoneDigits) {
        searchOr.push({
          customer: {
            phones: {
              some: {
                establishmentId,
                isActive: true,
                normalizedPhone: { contains: phoneDigits },
              },
            },
          },
        });
      }
      where.AND = [{ OR: searchOr }];
    }

    const baseCountsWhere: Prisma.OrderWhereInput = { ...where };
    delete baseCountsWhere.status;

    const [total, rows, groupedCounts] = await Promise.all([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({
        where,
        select: ORDER_DETAIL_SELECT,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.order.groupBy({
        by: ['status'],
        where: baseCountsWhere,
        _count: { _all: true },
      }),
    ]);

    const statusCounts = this.emptyStatusCounts();
    for (const g of groupedCounts) {
      statusCounts[g.status] = g._count._all;
    }

    return {
      data: rows.map((row) => this.mapOrder(row)),
      statusCounts,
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
    orderId: string,
  ): Promise<{ data: OrderDetailView }> {
    const row = await this.prisma.order.findFirst({
      where: { id: orderId, establishmentId },
      select: ORDER_DETAIL_SELECT,
    });

    if (!row) {
      throw new NotFoundException({
        errorCode: 'ORDER_NOT_FOUND',
        message: 'El pedido solicitado no existe en este establecimiento.',
      });
    }

    await this.assertDriverAccessIfNeeded(actor, establishmentId, row);

    return { data: this.mapOrder(row) };
  }

  async getHistory(
    actor: AuthenticatedUser,
    establishmentId: string,
    orderId: string,
  ) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, establishmentId },
      select: {
        id: true,
        orderNumber: true,
        deliveries: {
          select: {
            participants: { select: { driverId: true } },
          },
        },
        statusHistory: {
          select: {
            id: true,
            fromStatus: true,
            toStatus: true,
            reason: true,
            changedAt: true,
            changedByUser: {
              select: { id: true, fullName: true, role: true },
            },
          },
          orderBy: { changedAt: 'asc' },
        },
      },
    });

    if (!order) {
      throw new NotFoundException({
        errorCode: 'ORDER_NOT_FOUND',
        message: 'El pedido solicitado no existe en este establecimiento.',
      });
    }

    await this.assertDriverAccessIfNeeded(actor, establishmentId, order);

    return {
      data: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        history: order.statusHistory,
      },
    };
  }

  async create(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: CreateOrderDto,
    rawIdempotencyKey: string | undefined,
    meta: OrdersRequestMeta,
  ) {
    // Validar XOR cliente y XOR ubicación antes de abrir transacción
    const hasCustomerId = Boolean(dto.customerId);
    const hasInlineCustomer = Boolean(dto.inlineCustomer);
    if (hasCustomerId === hasInlineCustomer) {
      throw new BadRequestException({
        errorCode: 'INVALID_CUSTOMER_SELECTION',
        message:
          'Debes indicar exactamente un cliente existente (customerId) o un cliente nuevo en línea (inlineCustomer).',
      });
    }

    const hasLocationId = Boolean(dto.locationId);
    const hasInlineLocation = Boolean(dto.inlineLocation);
    if (hasLocationId === hasInlineLocation) {
      throw new BadRequestException({
        errorCode: 'INVALID_LOCATION_SELECTION',
        message:
          'Debes indicar exactamente una ubicación existente (locationId) o una ubicación nueva en línea (inlineLocation).',
      });
    }

    const hasAssignDriverIds =
      Array.isArray(dto.assignDriverIds) && dto.assignDriverIds.length > 0;
    const hasAssignParticipants =
      Array.isArray(dto.assignParticipants) && dto.assignParticipants.length > 0;
    if (hasAssignDriverIds && hasAssignParticipants) {
      throw new BadRequestException({
        errorCode: 'INVALID_ASSIGNMENT_INPUT',
        message:
          'Envía assignDriverIds o assignParticipants, no ambos simultáneamente.',
      });
    }

    const hasImmediateAssign = hasAssignDriverIds || hasAssignParticipants;
    const shouldAutoApprove = dto.autoApprove === true || hasImmediateAssign;

    if (shouldAutoApprove && !actor.permissions.includes(PERMISSIONS.ORDERS_APPROVE)) {
      throw new ForbiddenException({
        errorCode: 'INSUFFICIENT_PERMISSIONS',
        message: 'No tienes permiso para aprobar pedidos.',
      });
    }
    if (
      hasImmediateAssign &&
      !actor.permissions.includes(PERMISSIONS.DELIVERIES_ASSIGN)
    ) {
      throw new ForbiddenException({
        errorCode: 'INSUFFICIENT_PERMISSIONS',
        message: 'No tienes permiso para asignar motorizados.',
      });
    }

    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    return this.idempotency.execute<CreateOrderResultView>({
      operationKey: 'POST:/orders',
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        customerId: dto.customerId ?? null,
        inlineCustomer: dto.inlineCustomer
          ? {
              fullName: dto.inlineCustomer.fullName,
              phone: dto.inlineCustomer.phone ?? null,
              phoneType: dto.inlineCustomer.phoneType ?? null,
              notes: dto.inlineCustomer.notes ?? null,
            }
          : null,
        locationId: dto.locationId ?? null,
        inlineLocation: dto.inlineLocation
          ? {
              neighborhoodId: dto.inlineLocation.neighborhoodId ?? null,
              primaryAddress: dto.inlineLocation.primaryAddress,
              additionalReferences: dto.inlineLocation.additionalReferences ?? null,
              latitude: dto.inlineLocation.latitude ?? null,
              longitude: dto.inlineLocation.longitude ?? null,
              contactName: dto.inlineLocation.contactName ?? null,
              contactPhone: dto.inlineLocation.contactPhone ?? null,
              contactRole: dto.inlineLocation.contactRole ?? null,
              confirmDuplicate: dto.inlineLocation.confirmDuplicate === true,
              confirmCreateDespiteDuplicate:
                dto.inlineLocation.confirmCreateDespiteDuplicate === true,
            }
          : null,
        sourceChannel: dto.sourceChannel ?? OrderSourceChannel.PHONE,
        items: dto.items.map((i) => ({
          productId: i.productId,
          fulfillmentMode: i.fulfillmentMode,
          quantity: i.quantity,
        })),
        autoApprove: shouldAutoApprove,
        assignDriverIds: dto.assignDriverIds ? [...dto.assignDriverIds] : null,
        assignParticipants: dto.assignParticipants
          ? dto.assignParticipants.map((p) => ({
              driverId: p.driverId,
              participantRole: p.participantRole ?? null,
              weight: p.weight ?? null,
            }))
          : null,
        confirmCapacityOverride: dto.confirmCapacityOverride === true,
        locationRole: dto.locationRole ?? null,
        locationAlias: dto.locationAlias ?? null,
        expectedPaymentMethod: dto.expectedPaymentMethod ?? null,
        expectedTenderAmount: dto.expectedTenderAmount ?? null,
      },
      responseStatus: 201,
      resourceType: 'order',
      execute: async (tx) => {
        // 1. Resolver o crear cliente dentro de la misma transacción
        let customerId: string;
        let snapshotCustomerName: string;
        let sharedPhoneWarning = false;
        let sharedPhoneMatches: SharedPhoneMatchView[] = [];
        let createdCustomerInline = false;

        if (dto.customerId) {
          const existingCust = await tx.customer.findFirst({
            where: { id: dto.customerId, establishmentId, isActive: true },
            select: { id: true, fullName: true },
          });
          if (!existingCust) {
            throw new NotFoundException({
              errorCode: 'CUSTOMER_NOT_FOUND',
              message:
                'El cliente seleccionado no existe o está inactivo en este establecimiento.',
            });
          }
          customerId = existingCust.id;
          snapshotCustomerName = existingCust.fullName;
        } else {
          const inlineCust = await this.customersService.createInlineInTransaction(
            tx,
            actor,
            establishmentId,
            {
              fullName: dto.inlineCustomer!.fullName,
              phone: dto.inlineCustomer!.phone ?? null,
              phoneType: dto.inlineCustomer!.phoneType,
              notes: dto.inlineCustomer!.notes ?? null,
            },
            meta,
          );
          customerId = inlineCust.id;
          snapshotCustomerName = inlineCust.fullName;
          sharedPhoneWarning = inlineCust.sharedPhoneWarning;
          sharedPhoneMatches = inlineCust.sharedPhoneMatches;
          createdCustomerInline = true;
        }

        // 2. Resolver o crear ubicación dentro de la misma transacción (bloqueo FOR SHARE si existe)
        let locationId: string;
        let snapshotPrimaryAddress: string;
        let snapshotAdditionalReferences: string | null;
        let snapshotNeighborhoodName: string | null;
        let createdLocationInline = false;

        if (dto.locationId) {
          const lockedLoc = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id
            FROM locations
            WHERE establishment_id = CAST(${establishmentId} AS uuid)
              AND id = CAST(${dto.locationId} AS uuid)
            FOR SHARE
          `;
          if (lockedLoc.length === 0) {
            throw new NotFoundException({
              errorCode: 'LOCATION_NOT_FOUND',
              message: 'La ubicación seleccionada no existe en este establecimiento.',
            });
          }
          const existingLoc = await tx.location.findFirst({
            where: { id: dto.locationId, establishmentId },
            select: {
              id: true,
              status: true,
              primaryAddress: true,
              additionalReferences: true,
              neighborhood: { select: { name: true } },
            },
          });
          if (!existingLoc) {
            throw new NotFoundException({
              errorCode: 'LOCATION_NOT_FOUND',
              message: 'La ubicación seleccionada no existe en este establecimiento.',
            });
          }
          if (existingLoc.status !== LocationStatus.ACTIVE) {
            throw new ConflictException({
              errorCode: 'LOCATION_NOT_ACTIVE',
              message:
                existingLoc.status === LocationStatus.MERGED
                  ? 'La ubicación seleccionada ya fue fusionada; elige la ubicación destino activa.'
                  : 'La ubicación seleccionada se encuentra inactiva.',
            });
          }
          locationId = existingLoc.id;
          snapshotPrimaryAddress = existingLoc.primaryAddress;
          snapshotAdditionalReferences = existingLoc.additionalReferences;
          snapshotNeighborhoodName = existingLoc.neighborhood?.name ?? null;
        } else {
          const inlineLocInput = dto.inlineLocation!;
          const inlineLoc = await this.locationsService.createInlineInTransaction(
            tx,
            actor,
            establishmentId,
            {
              neighborhoodId: inlineLocInput.neighborhoodId ?? null,
              primaryAddress: inlineLocInput.primaryAddress,
              additionalReferences: inlineLocInput.additionalReferences ?? null,
              latitude: inlineLocInput.latitude ?? null,
              longitude: inlineLocInput.longitude ?? null,
              contactName: inlineLocInput.contactName ?? null,
              contactPhone: inlineLocInput.contactPhone ?? null,
              contactRole: inlineLocInput.contactRole ?? null,
              confirmDuplicate:
                inlineLocInput.confirmDuplicate === true ||
                inlineLocInput.confirmCreateDespiteDuplicate === true,
            },
            meta,
            { createdInlineFromOrder: true },
          );
          locationId = inlineLoc.id;
          snapshotPrimaryAddress = inlineLoc.primaryAddress;
          snapshotAdditionalReferences = inlineLoc.additionalReferences;
          snapshotNeighborhoodName = inlineLoc.neighborhood?.name ?? null;
          createdLocationInline = true;
        }

        // 3. Asegurar asociación N:M en customer_locations sin duplicar ni romper isPrimary
        await this.customersService.ensureCustomerLocationLinkInTransaction(
          tx,
          establishmentId,
          customerId,
          locationId,
          {
            roleInLocation: dto.locationRole,
            operationalAlias: dto.locationAlias,
          },
        );

        // 4. Validar productos, guard EXCHANGE y congelar snapshots Decimal de precios vigentes
        const distinctProductIds = Array.from(
          new Set(dto.items.map((i) => i.productId)),
        );
        const products = await tx.product.findMany({
          where: {
            establishmentId,
            id: { in: distinctProductIds },
            isActive: true,
          },
          select: {
            id: true,
            sku: true,
            name: true,
            isCommissionable: true,
            tracksEmptyReturn: true,
            consumesMotoCapacity: true,
            prices: {
              where: { effectiveTo: null },
              select: {
                saleMode: true,
                unitPriceNio: true,
              },
            },
          },
        });

        const productMap = new Map(products.map((p) => [p.id, p]));

        let orderTotal = new Prisma.Decimal('0.00');
        const preparedItems: Array<{
          establishmentId: string;
          productId: string;
          fulfillmentMode: SaleMode;
          quantity: number;
          unitPriceNioSnapshot: Prisma.Decimal;
          lineTotalNio: Prisma.Decimal;
          isCommissionableSnapshot: boolean;
        }> = [];

        for (const item of dto.items) {
          const product = productMap.get(item.productId);
          if (!product) {
            throw new BadRequestException({
              errorCode: 'PRODUCT_NOT_FOUND_OR_INACTIVE',
              message:
                'Uno de los productos seleccionados no existe o está inactivo en este establecimiento.',
            });
          }

          if (
            item.fulfillmentMode === SaleMode.EXCHANGE &&
            !product.tracksEmptyReturn
          ) {
            throw new BadRequestException({
              errorCode: 'EXCHANGE_REQUIRES_EMPTY_RETURN',
              message: `El producto "${product.name}" no rastrea retorno de envase vacío y no admite la modalidad Intercambio (EXCHANGE).`,
            });
          }

          const activePrice = product.prices.find(
            (pr) => pr.saleMode === item.fulfillmentMode,
          );
          if (!activePrice) {
            throw new UnprocessableEntityException({
              errorCode: 'PRODUCT_PRICE_NOT_CONFIGURED',
              message: `El producto "${product.name}" no tiene un precio vigente configurado para la modalidad ${item.fulfillmentMode}.`,
            });
          }

          const unitPrice = new Prisma.Decimal(activePrice.unitPriceNio.toFixed(2));
          const lineTotal = new Prisma.Decimal(
            unitPrice.mul(item.quantity).toFixed(2),
          );
          orderTotal = new Prisma.Decimal(orderTotal.plus(lineTotal).toFixed(2));

          preparedItems.push({
            establishmentId,
            productId: product.id,
            fulfillmentMode: item.fulfillmentMode,
            quantity: item.quantity,
            unitPriceNioSnapshot: unitPrice,
            lineTotalNio: lineTotal,
            isCommissionableSnapshot: product.isCommissionable,
          });
        }

        // 4.1 Calcular y validar pago previsto y cambio exacto en servidor (DEC-014)
        let activeUsdToNioRate: Prisma.Decimal | null = null;
        if (
          dto.expectedPaymentMethod === PaymentMethod.CASH_USD &&
          dto.expectedTenderAmount !== undefined &&
          dto.expectedTenderAmount !== null
        ) {
          const activeRate = await tx.exchangeRate.findFirst({
            where: {
              establishmentId,
              fromCurrency: 'USD',
              toCurrency: 'NIO',
              effectiveTo: null,
            },
            orderBy: { effectiveFrom: 'desc' },
            select: { rate: true },
          });
          activeUsdToNioRate = activeRate?.rate ?? null;
        }

        const expectedPayment = computeExpectedPayment({
          orderTotalNio: orderTotal,
          expectedPaymentMethod: dto.expectedPaymentMethod ?? null,
          expectedTenderAmount: dto.expectedTenderAmount ?? null,
          activeUsdToNioRate,
        });

        // 5. Numeración secuencial libre de carreras por establecimiento
        const orderNumber = await this.generateNextOrderNumber(tx, establishmentId);
        const now = new Date();
        const initialStatus = shouldAutoApprove
          ? OrderStatus.APPROVED
          : OrderStatus.PENDING_APPROVAL;

        // 6. Persistir pedido, ítems e historial inicial
        const createdOrder = await tx.order.create({
          data: {
            establishmentId,
            orderNumber,
            customerId,
            locationId,
            snapshotCustomerName,
            snapshotPrimaryAddress,
            snapshotAdditionalReferences,
            snapshotNeighborhoodName,
            sourceChannel: dto.sourceChannel ?? OrderSourceChannel.PHONE,
            status: initialStatus,
            totalNio: orderTotal,
            expectedPaymentMethod: expectedPayment.expectedPaymentMethod,
            expectedTenderAmount: expectedPayment.expectedTenderAmount,
            expectedExchangeRateSnapshot:
              expectedPayment.expectedExchangeRateSnapshot,
            expectedChangeNio: expectedPayment.expectedChangeNio,
            approvedByUserId: shouldAutoApprove ? actor.id : null,
            approvedAt: shouldAutoApprove ? now : null,
            createdByUserId: actor.id,
          },
          select: { id: true, orderNumber: true },
        });

        await tx.orderItem.createMany({
          data: preparedItems.map((item) => ({
            ...item,
            orderId: createdOrder.id,
          })),
        });

        await tx.orderStatusHistory.create({
          data: {
            establishmentId,
            orderId: createdOrder.id,
            fromStatus: null,
            toStatus: OrderStatus.PENDING_APPROVAL,
            changedByUserId: actor.id,
            reason: 'Pedido registrado.',
            changedAt: now,
          },
        });

        if (shouldAutoApprove) {
          await tx.orderStatusHistory.create({
            data: {
              establishmentId,
              orderId: createdOrder.id,
              fromStatus: OrderStatus.PENDING_APPROVAL,
              toStatus: OrderStatus.APPROVED,
              changedByUserId: actor.id,
              reason: hasImmediateAssign
                ? 'Aprobado automáticamente para asignación inmediata.'
                : 'Aprobado al registrar el pedido.',
              changedAt: now,
            },
          });
        }

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'orders',
            entityType: 'order',
            entityId: createdOrder.id,
            action: 'ORDER_CREATED',
            afterData: {
              orderNumber: createdOrder.orderNumber,
              customerId,
              locationId,
              sourceChannel: dto.sourceChannel ?? OrderSourceChannel.PHONE,
              initialStatus,
              totalNio: orderTotal.toFixed(2),
              expectedPaymentMethod: expectedPayment.expectedPaymentMethod,
              expectedTenderAmount: expectedPayment.expectedTenderAmount
                ? expectedPayment.expectedTenderAmount.toFixed(2)
                : null,
              expectedExchangeRateSnapshot:
                expectedPayment.expectedExchangeRateSnapshot
                  ? expectedPayment.expectedExchangeRateSnapshot.toFixed(4)
                  : null,
              expectedChangeNio: expectedPayment.expectedChangeNio
                ? expectedPayment.expectedChangeNio.toFixed(2)
                : null,
              itemsCount: preparedItems.length,
            },
            metadata: {
              createdCustomerInline,
              createdLocationInline,
              sharedPhoneWarning,
              immediateAssignmentRequested: hasImmediateAssign,
              result: 'SUCCESS',
              ip: meta.ipAddress,
              userAgent: meta.userAgent,
            },
            requestId: meta.requestId,
          },
          tx,
        );

        // 7. Asignación inmediata opcional dentro de la MISMA transacción
        if (hasImmediateAssign) {
          await this.deliveriesService.assignInTransaction(
            tx,
            actor,
            establishmentId,
            {
              orderId: createdOrder.id,
              driverIds: dto.assignDriverIds,
              participants: dto.assignParticipants,
              confirmCapacityOverride: dto.confirmCapacityOverride,
              reason: 'Asignación inmediata desde recepción de pedido.',
            },
            meta,
          );
        }

        const fullRow = await tx.order.findUniqueOrThrow({
          where: { id: createdOrder.id },
          select: ORDER_DETAIL_SELECT,
        });

        return {
          ...this.mapOrder(fullRow),
          sharedPhoneWarning,
          sharedPhoneMatches,
          createdCustomerInline,
          createdLocationInline,
        };
      },
      sanitizeForReplay: (result) => result,
    });
  }

  async updateDraft(
    actor: AuthenticatedUser,
    establishmentId: string,
    orderId: string,
    dto: UpdateDraftOrderDto,
    meta: OrdersRequestMeta,
  ): Promise<{ data: OrderDetailView }> {
    if (
      dto.locationId === undefined &&
      dto.sourceChannel === undefined &&
      dto.expectedPaymentMethod === undefined &&
      dto.expectedTenderAmount === undefined
    ) {
      throw new BadRequestException({
        errorCode: 'EMPTY_UPDATE_PAYLOAD',
        message: 'Debes enviar al menos un campo válido para actualizar el borrador.',
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM orders
        WHERE establishment_id = CAST(${establishmentId} AS uuid)
          AND id = CAST(${orderId} AS uuid)
        FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundException({
          errorCode: 'ORDER_NOT_FOUND',
          message: 'El pedido solicitado no existe en este establecimiento.',
        });
      }

      const existing = await tx.order.findFirst({
        where: { id: orderId, establishmentId },
        select: {
          id: true,
          orderNumber: true,
          customerId: true,
          locationId: true,
          sourceChannel: true,
          status: true,
          totalNio: true,
          expectedPaymentMethod: true,
          expectedTenderAmount: true,
          expectedExchangeRateSnapshot: true,
          expectedChangeNio: true,
          snapshotPrimaryAddress: true,
          snapshotAdditionalReferences: true,
          snapshotNeighborhoodName: true,
        },
      });
      if (!existing) {
        throw new NotFoundException({
          errorCode: 'ORDER_NOT_FOUND',
          message: 'El pedido solicitado no existe en este establecimiento.',
        });
      }

      if (existing.status !== OrderStatus.PENDING_APPROVAL) {
        throw new UnprocessableEntityException({
          errorCode: 'ORDER_NOT_EDITABLE',
          message:
            'Solo se pueden editar pedidos que aún se encuentren en estado pendiente de aprobación.',
        });
      }

      const updateData: Prisma.OrderUpdateInput = {};
      if (dto.sourceChannel !== undefined) {
        updateData.sourceChannel = dto.sourceChannel;
      }

      if (dto.locationId !== undefined && dto.locationId !== existing.locationId) {
        const nextLoc = await tx.location.findFirst({
          where: {
            id: dto.locationId,
            establishmentId,
            status: LocationStatus.ACTIVE,
          },
          select: {
            id: true,
            primaryAddress: true,
            additionalReferences: true,
            neighborhood: { select: { name: true } },
          },
        });
        if (!nextLoc) {
          throw new NotFoundException({
            errorCode: 'LOCATION_NOT_FOUND',
            message:
              'La ubicación seleccionada no existe o no está activa en este establecimiento.',
          });
        }

        await this.customersService.ensureCustomerLocationLinkInTransaction(
          tx,
          establishmentId,
          existing.customerId,
          nextLoc.id,
        );

        updateData.location = { connect: { id: nextLoc.id } };
        updateData.snapshotPrimaryAddress = nextLoc.primaryAddress;
        updateData.snapshotAdditionalReferences = nextLoc.additionalReferences;
        updateData.snapshotNeighborhoodName = nextLoc.neighborhood?.name ?? null;
      }

      if (
        dto.expectedPaymentMethod !== undefined ||
        dto.expectedTenderAmount !== undefined
      ) {
        const nextMethod =
          dto.expectedPaymentMethod !== undefined
            ? dto.expectedPaymentMethod
            : existing.expectedPaymentMethod;
        const methodChanged =
          dto.expectedPaymentMethod !== undefined &&
          dto.expectedPaymentMethod !== existing.expectedPaymentMethod;
        const nextTender =
          dto.expectedTenderAmount !== undefined
            ? dto.expectedTenderAmount
            : methodChanged
              ? null
              : (existing.expectedTenderAmount?.toFixed(2) ?? null);

        let activeUsdToNioRate: Prisma.Decimal | null = null;
        if (nextMethod === PaymentMethod.CASH_USD && nextTender !== null) {
          const activeRate = await tx.exchangeRate.findFirst({
            where: {
              establishmentId,
              fromCurrency: 'USD',
              toCurrency: 'NIO',
              effectiveTo: null,
            },
            orderBy: { effectiveFrom: 'desc' },
            select: { rate: true },
          });
          activeUsdToNioRate = activeRate?.rate ?? null;
        }

        const expectedPayment = computeExpectedPayment({
          orderTotalNio: existing.totalNio,
          expectedPaymentMethod: nextMethod,
          expectedTenderAmount: nextTender,
          activeUsdToNioRate,
        });

        updateData.expectedPaymentMethod =
          expectedPayment.expectedPaymentMethod;
        updateData.expectedTenderAmount = expectedPayment.expectedTenderAmount;
        updateData.expectedExchangeRateSnapshot =
          expectedPayment.expectedExchangeRateSnapshot;
        updateData.expectedChangeNio = expectedPayment.expectedChangeNio;
      }

      await tx.order.update({
        where: { id: existing.id },
        data: updateData,
      });

      const fullRow = await tx.order.findUniqueOrThrow({
        where: { id: existing.id },
        select: ORDER_DETAIL_SELECT,
      });

      await this.audit.record(
        {
          establishmentId,
          actorUserId: actor.id,
          actorRole: actor.role,
          module: 'orders',
          entityType: 'order',
          entityId: existing.id,
          action: 'ORDER_DRAFT_UPDATED',
          beforeData: {
            locationId: existing.locationId,
            sourceChannel: existing.sourceChannel,
            snapshotPrimaryAddress: existing.snapshotPrimaryAddress,
            expectedPaymentMethod: existing.expectedPaymentMethod,
            expectedTenderAmount: existing.expectedTenderAmount
              ? existing.expectedTenderAmount.toFixed(2)
              : null,
            expectedExchangeRateSnapshot: existing.expectedExchangeRateSnapshot
              ? existing.expectedExchangeRateSnapshot.toFixed(4)
              : null,
            expectedChangeNio: existing.expectedChangeNio
              ? existing.expectedChangeNio.toFixed(2)
              : null,
          },
          afterData: {
            locationId: fullRow.locationId,
            sourceChannel: fullRow.sourceChannel,
            snapshotPrimaryAddress: fullRow.snapshotPrimaryAddress,
            expectedPaymentMethod: fullRow.expectedPaymentMethod,
            expectedTenderAmount: fullRow.expectedTenderAmount
              ? fullRow.expectedTenderAmount.toFixed(2)
              : null,
            expectedExchangeRateSnapshot: fullRow.expectedExchangeRateSnapshot
              ? fullRow.expectedExchangeRateSnapshot.toFixed(4)
              : null,
            expectedChangeNio: fullRow.expectedChangeNio
              ? fullRow.expectedChangeNio.toFixed(2)
              : null,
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

      return fullRow;
    });

    return { data: this.mapOrder(updated) };
  }

  async approve(
    actor: AuthenticatedUser,
    establishmentId: string,
    orderId: string,
    dto: ApproveOrderDto,
    rawIdempotencyKey: string | undefined,
    meta: OrdersRequestMeta,
  ) {
    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    return this.idempotency.execute<OrderDetailView>({
      operationKey: `POST:/orders/${orderId}/approve`,
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        orderId,
        notes: dto.notes ?? null,
      },
      responseStatus: 200,
      resourceType: 'order',
      resourceId: orderId,
      execute: async (tx) => {
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id
          FROM orders
          WHERE establishment_id = CAST(${establishmentId} AS uuid)
            AND id = CAST(${orderId} AS uuid)
          FOR UPDATE
        `;
        if (locked.length === 0) {
          throw new NotFoundException({
            errorCode: 'ORDER_NOT_FOUND',
            message: 'El pedido solicitado no existe en este establecimiento.',
          });
        }

        const existing = await tx.order.findFirst({
          where: { id: orderId, establishmentId },
          select: { id: true, orderNumber: true, status: true },
        });
        if (!existing) {
          throw new NotFoundException({
            errorCode: 'ORDER_NOT_FOUND',
            message: 'El pedido solicitado no existe en este establecimiento.',
          });
        }

        if (existing.status !== OrderStatus.PENDING_APPROVAL) {
          throw new UnprocessableEntityException({
            errorCode: 'ORDER_INVALID_STATUS_FOR_APPROVAL',
            message: `Solo se pueden aprobar pedidos en estado PENDING_APPROVAL (estado actual: ${existing.status}).`,
          });
        }

        const now = new Date();
        await tx.order.update({
          where: { id: existing.id },
          data: {
            status: OrderStatus.APPROVED,
            approvedByUserId: actor.id,
            approvedAt: now,
          },
        });

        await tx.orderStatusHistory.create({
          data: {
            establishmentId,
            orderId: existing.id,
            fromStatus: OrderStatus.PENDING_APPROVAL,
            toStatus: OrderStatus.APPROVED,
            changedByUserId: actor.id,
            reason: dto.notes?.trim() || 'Pedido aprobado para despacho.',
            changedAt: now,
          },
        });

        const fullRow = await tx.order.findUniqueOrThrow({
          where: { id: existing.id },
          select: ORDER_DETAIL_SELECT,
        });

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'orders',
            entityType: 'order',
            entityId: existing.id,
            action: 'ORDER_APPROVED',
            beforeData: { status: OrderStatus.PENDING_APPROVAL },
            afterData: { status: OrderStatus.APPROVED, approvedAt: now },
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

        return this.mapOrder(fullRow);
      },
      sanitizeForReplay: (result) => result,
    });
  }

  async cancel(
    actor: AuthenticatedUser,
    establishmentId: string,
    orderId: string,
    dto: CancelOrderDto,
    rawIdempotencyKey: string | undefined,
    meta: OrdersRequestMeta,
  ) {
    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    return this.idempotency.execute<OrderDetailView>({
      operationKey: `POST:/orders/${orderId}/cancel`,
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        orderId,
        reason: dto.reason,
      },
      responseStatus: 200,
      resourceType: 'order',
      resourceId: orderId,
      execute: async (tx) => {
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id
          FROM orders
          WHERE establishment_id = CAST(${establishmentId} AS uuid)
            AND id = CAST(${orderId} AS uuid)
          FOR UPDATE
        `;
        if (locked.length === 0) {
          throw new NotFoundException({
            errorCode: 'ORDER_NOT_FOUND',
            message: 'El pedido solicitado no existe en este establecimiento.',
          });
        }

        const existing = await tx.order.findFirst({
          where: { id: orderId, establishmentId },
          select: { id: true, orderNumber: true, status: true },
        });
        if (!existing) {
          throw new NotFoundException({
            errorCode: 'ORDER_NOT_FOUND',
            message: 'El pedido solicitado no existe en este establecimiento.',
          });
        }

        if (existing.status === OrderStatus.DELIVERED) {
          throw new UnprocessableEntityException({
            errorCode: 'ORDER_ALREADY_DELIVERED',
            message: 'No es posible cancelar un pedido que ya fue entregado.',
          });
        }

        if (existing.status === OrderStatus.CANCELLED) {
          throw new ConflictException({
            errorCode: 'ORDER_ALREADY_CANCELLED',
            message: 'Este pedido ya se encuentra cancelado.',
          });
        }

        const now = new Date();
        // Cancelar entregas activas (sin borrado físico)
        const cancelledDeliveries = await tx.delivery.updateMany({
          where: {
            establishmentId,
            orderId: existing.id,
            status: { in: [DeliveryStatus.ASSIGNED, DeliveryStatus.IN_TRANSIT] },
          },
          data: {
            status: DeliveryStatus.CANCELLED,
            failureReason: dto.reason,
          },
        });

        await tx.order.update({
          where: { id: existing.id },
          data: {
            status: OrderStatus.CANCELLED,
          },
        });

        await tx.orderStatusHistory.create({
          data: {
            establishmentId,
            orderId: existing.id,
            fromStatus: existing.status,
            toStatus: OrderStatus.CANCELLED,
            changedByUserId: actor.id,
            reason: dto.reason,
            changedAt: now,
          },
        });

        const fullRow = await tx.order.findUniqueOrThrow({
          where: { id: existing.id },
          select: ORDER_DETAIL_SELECT,
        });

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'orders',
            entityType: 'order',
            entityId: existing.id,
            action: 'ORDER_CANCELLED',
            beforeData: {
              orderNumber: existing.orderNumber,
              status: existing.status,
            },
            afterData: {
              orderNumber: existing.orderNumber,
              status: OrderStatus.CANCELLED,
              cancelledDeliveriesCount: cancelledDeliveries.count,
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

        return this.mapOrder(fullRow);
      },
      sanitizeForReplay: (result) => result,
    });
  }

  private async assertDriverAccessIfNeeded(
    actor: AuthenticatedUser,
    establishmentId: string,
    order: { deliveries: Array<{ participants: Array<{ driverId: string }> }> },
  ): Promise<void> {
    if (actor.role !== UserRole.DRIVER) return;
    const driver = await this.prisma.driver.findFirst({
      where: { establishmentId, userId: actor.id },
      select: { id: true },
    });
    if (!driver) {
      throw new ForbiddenException({
        errorCode: 'DRIVER_PROFILE_NOT_FOUND',
        message: 'No cuentas con perfil de motorizado en este establecimiento.',
      });
    }
    const participates = order.deliveries.some((d) =>
      d.participants.some((p) => p.driverId === driver.id),
    );
    if (!participates) {
      throw new ForbiddenException({
        errorCode: 'ORDER_ACCESS_DENIED',
        message: 'Solo puedes consultar pedidos en los que participas como motorizado.',
      });
    }
  }

  private async generateNextOrderNumber(
    tx: Prisma.TransactionClient,
    establishmentId: string,
  ): Promise<string> {
    await tx.$executeRaw`
      SELECT pg_advisory_xact_lock(
        hashtext('cge_order_number_seq'),
        hashtext(${establishmentId})
      )
    `;

    const existing = await tx.order.findMany({
      where: { establishmentId },
      select: { orderNumber: true },
    });

    let maxNum = 0;
    for (const row of existing) {
      const m = /^ORD-(\d+)$/i.exec(row.orderNumber);
      if (m) {
        const n = Number(m[1]);
        if (n > maxNum) maxNum = n;
      }
    }

    return `ORD-${String(maxNum + 1).padStart(6, '0')}`;
  }

  private emptyStatusCounts(): Record<OrderStatus, number> {
    return {
      [OrderStatus.PENDING_APPROVAL]: 0,
      [OrderStatus.APPROVED]: 0,
      [OrderStatus.ASSIGNED]: 0,
      [OrderStatus.IN_TRANSIT]: 0,
      [OrderStatus.DELIVERED]: 0,
      [OrderStatus.FAILED]: 0,
      [OrderStatus.CANCELLED]: 0,
    };
  }

  private mapOrder(row: SelectedOrder): OrderDetailView {
    const cylinderLoad = row.items.reduce(
      (sum, item) =>
        item.product.consumesMotoCapacity ? sum + item.quantity : sum,
      0,
    );

    const mappedDeliveries = row.deliveries.map((d) => ({
      id: d.id,
      deliveryType: d.deliveryType,
      status: d.status,
      assignedAt: d.assignedAt,
      inTransitAt: d.inTransitAt,
      deliveredAt: d.deliveredAt,
      failureReason: d.failureReason,
      participants: d.participants.map((p) => ({
        id: p.id,
        driverId: p.driverId,
        driverCode: p.driver.driverCode,
        fullName: p.driver.user.fullName,
        vehiclePlate: p.driver.vehiclePlate,
        participantRole: p.participantRole,
        weight: p.weight.toFixed(4),
      })),
      replacementItems:
        d.deliveryType === DeliveryType.DAMAGED_REPLACEMENT
          ? d.custodyMovements.map((m) => ({
              productId: m.productId,
              sku: m.product.sku,
              productName: m.product.name,
              brandName: m.product.brand?.name ?? null,
              brandColorHex:
                m.product.colorOverride ??
                m.product.brand?.defaultColorHex ??
                null,
              sizeLabel: m.product.size?.label ?? null,
              quantity: Math.abs(m.quantityDelta),
            }))
          : null,
    }));

    const activeDelivery =
      mappedDeliveries.find(
        (d) =>
          d.status === DeliveryStatus.ASSIGNED ||
          d.status === DeliveryStatus.IN_TRANSIT,
      ) ?? null;

    const recordedPayment = row.payments[0] ?? null;

    return {
      id: row.id,
      orderNumber: row.orderNumber,
      status: row.status,
      sourceChannel: row.sourceChannel,
      totalNio: row.totalNio.toFixed(2),
      expectedPaymentMethod: row.expectedPaymentMethod,
      expectedTenderAmount: row.expectedTenderAmount
        ? row.expectedTenderAmount.toFixed(2)
        : null,
      expectedExchangeRateSnapshot: row.expectedExchangeRateSnapshot
        ? row.expectedExchangeRateSnapshot.toFixed(4)
        : null,
      expectedChangeNio: row.expectedChangeNio
        ? row.expectedChangeNio.toFixed(2)
        : null,
      isPaid: recordedPayment !== null,
      payment: recordedPayment
        ? {
            id: recordedPayment.id,
            cashSessionId: recordedPayment.cashSessionId,
            paymentMethod: recordedPayment.paymentMethod,
            currency: recordedPayment.currency,
            amountOriginal: recordedPayment.amountOriginal.toFixed(2),
            exchangeRateApplied: recordedPayment.exchangeRateApplied
              ? recordedPayment.exchangeRateApplied.toFixed(4)
              : null,
            amountNio: recordedPayment.amountNio.toFixed(2),
            changeNio: recordedPayment.changeNio.toFixed(2),
            posReference: recordedPayment.posReference,
            status: recordedPayment.status,
            recordedAt: recordedPayment.recordedAt,
            recordedByUser: recordedPayment.recordedByUser,
          }
        : null,
      cylinderLoad,
      customerId: row.customerId,
      locationId: row.locationId,
      customer: {
        id: row.customer.id,
        customerCode: row.customer.customerCode,
        fullName: row.customer.fullName,
        snapshotName: row.snapshotCustomerName,
        phones: row.customer.phones.map((p) => ({
          id: p.id,
          normalizedPhone: p.normalizedPhone,
          rawPhone: p.rawPhone,
          phoneType: p.phoneType,
          isPrimary: p.isPrimary,
        })),
      },
      location: {
        id: row.location.id,
        locationCode: row.location.locationCode,
        status: row.location.status,
        neighborhoodId: row.location.neighborhoodId,
        neighborhoodName: row.snapshotNeighborhoodName,
        primaryAddress: row.snapshotPrimaryAddress,
        additionalReferences: row.snapshotAdditionalReferences,
      },
      items: row.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        sku: item.product.sku,
        productName: item.product.name,
        categoryName: item.product.category.name,
        brandName: item.product.brand?.name ?? null,
        brandColorName: item.product.brand?.defaultColorName ?? null,
        brandColorHex:
          item.product.colorOverride ??
          item.product.brand?.defaultColorHex ??
          null,
        sizeLabel: item.product.size?.label ?? null,
        fulfillmentMode: item.fulfillmentMode,
        quantity: item.quantity,
        consumesMotoCapacity: item.product.consumesMotoCapacity,
        tracksEmptyReturn: item.product.tracksEmptyReturn,
        unitPriceNioSnapshot: item.unitPriceNioSnapshot.toFixed(2),
        lineTotalNio: item.lineTotalNio.toFixed(2),
        isCommissionableSnapshot: item.isCommissionableSnapshot,
      })),
      activeDelivery,
      deliveries: mappedDeliveries,
      statusHistory: row.statusHistory,
      approvedAt: row.approvedAt,
      approvedByUser: row.approvedByUser,
      assignedAt: row.assignedAt,
      inTransitAt: row.inTransitAt,
      deliveredAt: row.deliveredAt,
      saleConfirmedAt: row.saleConfirmedAt,
      totalDurationSeconds: row.totalDurationSeconds,
      transitDurationSeconds: row.transitDurationSeconds,
      assignedToDeliveredSeconds: row.totalDurationSeconds,
      inTransitToDeliveredSeconds: row.transitDurationSeconds,
      createdByUser: row.createdByUser,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
