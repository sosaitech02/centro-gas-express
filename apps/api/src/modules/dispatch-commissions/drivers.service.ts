import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DeliveryStatus,
  DeliveryType,
  DriverCustodyMovementType,
  Prisma,
  UserRole,
} from '@prisma/client';
import type { AuthenticatedUser } from '../../common/types/auth.types';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { ListDriversQueryDto, UpdateDriverDto } from './dto/driver.dto';
import { computePerDriverActiveShare } from './utils/dispatch.util';

export interface DispatchRequestMeta {
  requestId: string;
  ipAddress?: string;
  userAgent?: string;
}

export type DriverAvailabilityStatus =
  | 'AVAILABLE'
  | 'PARTIAL'
  | 'AT_CAPACITY'
  | 'INACTIVE';

export interface DriverListItemView {
  id: string;
  userId: string;
  driverCode: string;
  fullName: string;
  username: string;
  vehiclePlate: string | null;
  motoCylinderCapacity: number | null;
  maxCylinderCapacity: number | null;
  isActive: boolean;
  userIsActive: boolean;
  activeDeliveriesCount: number;
  activeCylinderLoad: number;
  availableCapacity: number | null;
  availabilityStatus: DriverAvailabilityStatus;
  createdAt: Date;
  updatedAt: Date;
}

const DRIVER_SELECT = {
  id: true,
  userId: true,
  driverCode: true,
  vehiclePlate: true,
  motoCylinderCapacity: true,
  isActive: true,
  deactivatedAt: true,
  createdAt: true,
  updatedAt: true,
  user: {
    select: {
      id: true,
      fullName: true,
      username: true,
      isActive: true,
    },
  },
} satisfies Prisma.DriverSelect;

@Injectable()
export class DriversService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(
    actor: AuthenticatedUser,
    establishmentId: string,
    query: ListDriversQueryDto,
  ): Promise<{ data: DriverListItemView[] }> {
    const where: Prisma.DriverWhereInput = { establishmentId };

    if (actor.role === UserRole.DRIVER) {
      where.userId = actor.id;
    } else {
      if (query.isActive !== undefined) {
        where.isActive = query.isActive;
        if (query.isActive) {
          where.user = { isActive: true };
        }
      }
      if (query.search) {
        where.OR = [
          { driverCode: { contains: query.search, mode: 'insensitive' } },
          { vehiclePlate: { contains: query.search, mode: 'insensitive' } },
          { user: { fullName: { contains: query.search, mode: 'insensitive' } } },
          { user: { username: { contains: query.search, mode: 'insensitive' } } },
        ];
      }
    }

    const drivers = await this.prisma.driver.findMany({
      where,
      select: DRIVER_SELECT,
      orderBy: [{ isActive: 'desc' }, { driverCode: 'asc' }],
    });

    if (drivers.length === 0) {
      return { data: [] };
    }

    const driverIds = drivers.map((d) => d.id);
    const loadMap = await this.computeActiveLoadMap(
      this.prisma,
      establishmentId,
      driverIds,
    );

    return {
      data: drivers.map((d) => {
        const stats = loadMap.get(d.id) ?? {
          activeDeliveriesCount: 0,
          activeCylinderLoad: 0,
        };
        const effectiveActive = d.isActive && d.user.isActive;
        const availableCapacity =
          d.motoCylinderCapacity !== null
            ? Math.max(0, d.motoCylinderCapacity - stats.activeCylinderLoad)
            : null;

        let availabilityStatus: DriverAvailabilityStatus;
        if (!effectiveActive) {
          availabilityStatus = 'INACTIVE';
        } else if (
          d.motoCylinderCapacity !== null &&
          stats.activeCylinderLoad >= d.motoCylinderCapacity
        ) {
          availabilityStatus = 'AT_CAPACITY';
        } else if (stats.activeDeliveriesCount > 0 || stats.activeCylinderLoad > 0) {
          availabilityStatus = 'PARTIAL';
        } else {
          availabilityStatus = 'AVAILABLE';
        }

        return {
          id: d.id,
          userId: d.userId,
          driverCode: d.driverCode,
          fullName: d.user.fullName,
          username: d.user.username,
          vehiclePlate: d.vehiclePlate,
          motoCylinderCapacity: d.motoCylinderCapacity,
          maxCylinderCapacity: d.motoCylinderCapacity,
          isActive: d.isActive,
          userIsActive: d.user.isActive,
          activeDeliveriesCount: stats.activeDeliveriesCount,
          activeCylinderLoad: stats.activeCylinderLoad,
          availableCapacity,
          availabilityStatus,
          createdAt: d.createdAt,
          updatedAt: d.updatedAt,
        };
      }),
    };
  }

  async update(
    actor: AuthenticatedUser,
    establishmentId: string,
    driverId: string,
    dto: UpdateDriverDto,
    meta: DispatchRequestMeta,
  ) {
    if (
      dto.vehiclePlate === undefined &&
      dto.motoCylinderCapacity === undefined &&
      dto.isActive === undefined
    ) {
      throw new BadRequestException({
        errorCode: 'EMPTY_UPDATE_PAYLOAD',
        message: 'Debes enviar al menos un campo válido para actualizar el motorizado.',
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.driver.findFirst({
        where: { id: driverId, establishmentId },
        select: DRIVER_SELECT,
      });

      if (!existing) {
        throw new NotFoundException({
          errorCode: 'DRIVER_NOT_FOUND',
          message: 'El motorizado solicitado no existe en este establecimiento.',
        });
      }

      const nextIsActive = dto.isActive ?? existing.isActive;
      const row = await tx.driver.update({
        where: { id: existing.id },
        data: {
          ...(dto.vehiclePlate !== undefined
            ? { vehiclePlate: dto.vehiclePlate }
            : {}),
          ...(dto.motoCylinderCapacity !== undefined
            ? { motoCylinderCapacity: dto.motoCylinderCapacity }
            : {}),
          ...(dto.isActive !== undefined
            ? {
                isActive: nextIsActive,
                deactivatedAt: nextIsActive ? null : new Date(),
              }
            : {}),
        },
        select: DRIVER_SELECT,
      });

      await this.audit.record(
        {
          establishmentId,
          actorUserId: actor.id,
          actorRole: actor.role,
          module: 'dispatch-commissions',
          entityType: 'driver',
          entityId: row.id,
          action: 'DRIVER_UPDATED',
          beforeData: {
            vehiclePlate: existing.vehiclePlate,
            motoCylinderCapacity: existing.motoCylinderCapacity,
            isActive: existing.isActive,
          },
          afterData: {
            vehiclePlate: row.vehiclePlate,
            motoCylinderCapacity: row.motoCylinderCapacity,
            isActive: row.isActive,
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

      return row;
    });

    const loadMap = await this.computeActiveLoadMap(
      this.prisma,
      establishmentId,
      [updated.id],
    );
    const stats = loadMap.get(updated.id) ?? {
      activeDeliveriesCount: 0,
      activeCylinderLoad: 0,
    };
    const availableCapacity =
      updated.motoCylinderCapacity !== null
        ? Math.max(0, updated.motoCylinderCapacity - stats.activeCylinderLoad)
        : null;

    return {
      data: {
        id: updated.id,
        userId: updated.userId,
        driverCode: updated.driverCode,
        fullName: updated.user.fullName,
        username: updated.user.username,
        vehiclePlate: updated.vehiclePlate,
        motoCylinderCapacity: updated.motoCylinderCapacity,
        maxCylinderCapacity: updated.motoCylinderCapacity,
        isActive: updated.isActive,
        userIsActive: updated.user.isActive,
        activeDeliveriesCount: stats.activeDeliveriesCount,
        activeCylinderLoad: stats.activeCylinderLoad,
        availableCapacity,
        availabilityStatus:
          !updated.isActive || !updated.user.isActive
            ? ('INACTIVE' as const)
            : updated.motoCylinderCapacity !== null &&
                stats.activeCylinderLoad >= updated.motoCylinderCapacity
              ? ('AT_CAPACITY' as const)
              : stats.activeDeliveriesCount > 0 || stats.activeCylinderLoad > 0
                ? ('PARTIAL' as const)
                : ('AVAILABLE' as const),
        createdAt: updated.createdAt,
        updatedAt: updated.updatedAt,
      },
    };
  }

  /**
   * Calcula en una sola consulta la carga activa (entregas ASSIGNED/IN_TRANSIT y cilindros que
   * consumen capacidad de moto) para un conjunto de motorizados dentro del establecimiento.
   * Permite excluir una entrega (ej. durante reassign) para no duplicar su propia carga.
   */
  async computeActiveLoadMap(
    db: Prisma.TransactionClient | PrismaService,
    establishmentId: string,
    driverIds: string[],
    excludeDeliveryId?: string,
  ): Promise<Map<string, { activeDeliveriesCount: number; activeCylinderLoad: number }>> {
    const result = new Map<
      string,
      { activeDeliveriesCount: number; activeCylinderLoad: number }
    >();
    if (driverIds.length === 0) return result;

    const activeDeliveries = await db.delivery.findMany({
      where: {
        establishmentId,
        status: { in: [DeliveryStatus.ASSIGNED, DeliveryStatus.IN_TRANSIT] },
        ...(excludeDeliveryId ? { id: { not: excludeDeliveryId } } : {}),
        participants: {
          some: {
            establishmentId,
            driverId: { in: driverIds },
          },
        },
      },
      select: {
        id: true,
        deliveryType: true,
        participants: {
          select: { driverId: true },
        },
        custodyMovements: {
          where: {
            movementType: DriverCustodyMovementType.LOADED_FROM_STORE,
          },
          select: {
            quantityDelta: true,
            product: {
              select: { consumesMotoCapacity: true },
            },
          },
        },
        order: {
          select: {
            items: {
              select: {
                quantity: true,
                product: {
                  select: { consumesMotoCapacity: true },
                },
              },
            },
          },
        },
      },
    });

    const targetSet = new Set(driverIds);
    for (const del of activeDeliveries) {
      const totalCylinders =
        del.deliveryType === DeliveryType.DAMAGED_REPLACEMENT &&
        del.custodyMovements.length > 0
          ? del.custodyMovements.reduce(
              (sum, m) =>
                m.product.consumesMotoCapacity
                  ? sum + Math.abs(m.quantityDelta)
                  : sum,
              0,
            )
          : del.order.items.reduce(
              (sum, item) =>
                item.product.consumesMotoCapacity ? sum + item.quantity : sum,
              0,
            );
      const share = computePerDriverActiveShare(
        totalCylinders,
        del.participants.length,
      );
      for (const p of del.participants) {
        if (!targetSet.has(p.driverId)) continue;
        const curr = result.get(p.driverId) ?? {
          activeDeliveriesCount: 0,
          activeCylinderLoad: 0,
        };
        curr.activeDeliveriesCount += 1;
        curr.activeCylinderLoad += share;
        result.set(p.driverId, curr);
      }
    }

    return result;
  }
}
