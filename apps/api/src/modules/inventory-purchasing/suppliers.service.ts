import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../../common/types/auth.types';
import { IdempotencyService } from '../../infrastructure/idempotency/idempotency.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type {
  CreateSupplierDto,
  ListSuppliersQueryDto,
  UpdateSupplierDto,
} from './dto/purchasing.dto';
import type { InventoryRequestMeta } from './utils/inventory-purchasing.util';

const SUPPLIER_SELECT = {
  id: true,
  name: true,
  brandId: true,
  phone: true,
  notes: true,
  isActive: true,
  deactivatedAt: true,
  createdAt: true,
  updatedAt: true,
  brand: {
    select: {
      id: true,
      code: true,
      name: true,
      defaultColorHex: true,
    },
  },
} satisfies Prisma.SupplierSelect;

type SelectedSupplier = Prisma.SupplierGetPayload<{
  select: typeof SUPPLIER_SELECT;
}>;

export interface SupplierView {
  id: string;
  name: string;
  brandId: string | null;
  brandName: string | null;
  brandColorHex: string | null;
  phone: string | null;
  notes: string | null;
  isActive: boolean;
  deactivatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class SuppliersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
    private readonly audit: AuditService,
  ) {}

  async list(establishmentId: string, query: ListSuppliersQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;

    const where: Prisma.SupplierWhereInput = {
      establishmentId,
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.brandId ? { brandId: query.brandId } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { phone: { contains: query.search, mode: 'insensitive' } },
              {
                brand: {
                  name: { contains: query.search, mode: 'insensitive' },
                },
              },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.supplier.count({ where }),
      this.prisma.supplier.findMany({
        where,
        select: SUPPLIER_SELECT,
        orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
        skip,
        take: limit,
      }),
    ]);

    return {
      data: rows.map((r) => this.mapSupplier(r)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async create(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: CreateSupplierDto,
    rawIdempotencyKey: string | undefined,
    meta: InventoryRequestMeta,
  ) {
    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    return this.idempotency.execute<SupplierView>({
      operationKey: 'POST:/purchasing/suppliers',
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        name: dto.name,
        brandId: dto.brandId ?? null,
        phone: dto.phone ?? null,
        notes: dto.notes ?? null,
      },
      responseStatus: 201,
      resourceType: 'supplier',
      execute: async (tx) => {
        await this.assertUniqueSupplierName(tx, establishmentId, dto.name);

        if (dto.brandId) {
          await this.assertBrandExistsInEstablishment(
            tx,
            establishmentId,
            dto.brandId,
          );
        }

        const created = await tx.supplier.create({
          data: {
            establishmentId,
            name: dto.name,
            brandId: dto.brandId ?? null,
            phone: dto.phone ?? null,
            notes: dto.notes ?? null,
            isActive: true,
          },
          select: SUPPLIER_SELECT,
        });

        const mapped = this.mapSupplier(created);

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'inventory-purchasing',
            entityType: 'supplier',
            entityId: mapped.id,
            action: 'SUPPLIER_CREATED',
            afterData: {
              id: mapped.id,
              name: mapped.name,
              brandId: mapped.brandId,
              phone: mapped.phone,
              isActive: mapped.isActive,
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

  async update(
    actor: AuthenticatedUser,
    establishmentId: string,
    supplierId: string,
    dto: UpdateSupplierDto,
    meta: InventoryRequestMeta,
  ): Promise<{ data: SupplierView }> {
    if (
      dto.name === undefined &&
      dto.brandId === undefined &&
      dto.phone === undefined &&
      dto.notes === undefined &&
      dto.isActive === undefined
    ) {
      throw new BadRequestException({
        errorCode: 'EMPTY_UPDATE_PAYLOAD',
        message: 'Debes indicar al menos un campo para actualizar el proveedor.',
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.supplier.findFirst({
        where: { id: supplierId, establishmentId },
        select: SUPPLIER_SELECT,
      });

      if (!existing) {
        throw new NotFoundException({
          errorCode: 'SUPPLIER_NOT_FOUND',
          message: 'El proveedor solicitado no existe en este establecimiento.',
        });
      }

      if (
        dto.name !== undefined &&
        dto.name.toLowerCase() !== existing.name.toLowerCase()
      ) {
        await this.assertUniqueSupplierName(
          tx,
          establishmentId,
          dto.name,
          existing.id,
        );
      }

      if (dto.brandId !== undefined && dto.brandId !== null) {
        await this.assertBrandExistsInEstablishment(
          tx,
          establishmentId,
          dto.brandId,
        );
      }

      const nextIsActive = dto.isActive ?? existing.isActive;
      const row = await tx.supplier.update({
        where: { id: existing.id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.brandId !== undefined ? { brandId: dto.brandId } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
          ...(dto.isActive !== undefined
            ? {
                isActive: nextIsActive,
                deactivatedAt: nextIsActive ? null : new Date(),
              }
            : {}),
        },
        select: SUPPLIER_SELECT,
      });

      const mapped = this.mapSupplier(row);

      await this.audit.record(
        {
          establishmentId,
          actorUserId: actor.id,
          actorRole: actor.role,
          module: 'inventory-purchasing',
          entityType: 'supplier',
          entityId: mapped.id,
          action: 'SUPPLIER_UPDATED',
          beforeData: {
            name: existing.name,
            brandId: existing.brandId,
            phone: existing.phone,
            notes: existing.notes,
            isActive: existing.isActive,
          },
          afterData: {
            name: mapped.name,
            brandId: mapped.brandId,
            phone: mapped.phone,
            notes: mapped.notes,
            isActive: mapped.isActive,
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
    });

    return { data: updated };
  }

  async deactivate(
    actor: AuthenticatedUser,
    establishmentId: string,
    supplierId: string,
    meta: InventoryRequestMeta,
  ): Promise<{ data: SupplierView }> {
    const deactivated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.supplier.findFirst({
        where: { id: supplierId, establishmentId },
        select: SUPPLIER_SELECT,
      });

      if (!existing) {
        throw new NotFoundException({
          errorCode: 'SUPPLIER_NOT_FOUND',
          message: 'El proveedor solicitado no existe en este establecimiento.',
        });
      }

      if (!existing.isActive) {
        return this.mapSupplier(existing);
      }

      const row = await tx.supplier.update({
        where: { id: existing.id },
        data: {
          isActive: false,
          deactivatedAt: new Date(),
        },
        select: SUPPLIER_SELECT,
      });

      const mapped = this.mapSupplier(row);

      await this.audit.record(
        {
          establishmentId,
          actorUserId: actor.id,
          actorRole: actor.role,
          module: 'inventory-purchasing',
          entityType: 'supplier',
          entityId: mapped.id,
          action: 'SUPPLIER_DEACTIVATED',
          beforeData: { isActive: true },
          afterData: { isActive: false, deactivatedAt: mapped.deactivatedAt },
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
    });

    return { data: deactivated };
  }

  private async assertUniqueSupplierName(
    tx: Prisma.TransactionClient,
    establishmentId: string,
    name: string,
    excludeId?: string,
  ): Promise<void> {
    const duplicate = await tx.supplier.findFirst({
      where: {
        establishmentId,
        name: { equals: name, mode: 'insensitive' },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true, name: true },
    });

    if (duplicate) {
      throw new ConflictException({
        errorCode: 'SUPPLIER_ALREADY_EXISTS',
        message: `Ya existe un proveedor registrado con el nombre "${duplicate.name}" en este establecimiento.`,
      });
    }
  }

  private async assertBrandExistsInEstablishment(
    tx: Prisma.TransactionClient,
    establishmentId: string,
    brandId: string,
  ): Promise<void> {
    const brand = await tx.brand.findFirst({
      where: { id: brandId, establishmentId, isActive: true },
      select: { id: true },
    });
    if (!brand) {
      throw new BadRequestException({
        errorCode: 'BRAND_NOT_FOUND',
        message: 'La marca seleccionada no existe o está inactiva en este establecimiento.',
      });
    }
  }

  private mapSupplier(row: SelectedSupplier): SupplierView {
    return {
      id: row.id,
      name: row.name,
      brandId: row.brandId,
      brandName: row.brand?.name ?? null,
      brandColorHex: row.brand?.defaultColorHex ?? null,
      phone: row.phone,
      notes: row.notes,
      isActive: row.isActive,
      deactivatedAt: row.deactivatedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
