import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LocationStatus, PhoneType, Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../../common/types/auth.types';
import { IdempotencyService } from '../../infrastructure/idempotency/idempotency.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type {
  CreateCustomerDto,
  CustomerLocationLinkInputDto,
  CustomerPhoneInputDto,
  ListCustomersQueryDto,
  UpdateCustomerDto,
} from './dto/customer.dto';
import type { CustomersLocationsRequestMeta } from './neighborhoods.service';
import {
  extractSearchPhoneDigits,
  normalizeNiPhone,
  tryNormalizeNiPhone,
} from './utils/ni-normalizer.util';

const CUSTOMER_SELECT = {
  id: true,
  customerCode: true,
  fullName: true,
  notes: true,
  isActive: true,
  deactivatedAt: true,
  createdAt: true,
  updatedAt: true,
  phones: {
    where: { isActive: true },
    orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
    select: {
      id: true,
      rawPhone: true,
      normalizedPhone: true,
      phoneType: true,
      isPrimary: true,
      isActive: true,
      createdAt: true,
    },
  },
  customerLocations: {
    where: { isActive: true },
    orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
    select: {
      id: true,
      locationId: true,
      roleInLocation: true,
      operationalAlias: true,
      isPrimary: true,
      isActive: true,
      location: {
        select: {
          id: true,
          locationCode: true,
          primaryAddress: true,
          additionalReferences: true,
          status: true,
          neighborhood: {
            select: { id: true, name: true, municipality: true },
          },
        },
      },
    },
  },
} satisfies Prisma.CustomerSelect;

type SelectedCustomer = Prisma.CustomerGetPayload<{
  select: typeof CUSTOMER_SELECT;
}>;

export interface SharedPhoneMatchView {
  normalizedPhone: string;
  otherCustomers: Array<{
    customerId: string;
    customerCode: string;
    fullName: string;
  }>;
}

export interface CustomerView {
  id: string;
  customerCode: string;
  fullName: string;
  notes: string | null;
  isActive: boolean;
  deactivatedAt: Date | null;
  phones: Array<{
    id: string;
    rawPhone: string;
    normalizedPhone: string;
    phoneType: PhoneType;
    isPrimary: boolean;
  }>;
  locations: Array<{
    linkId: string;
    locationId: string;
    locationCode: string;
    neighborhood: { id: string; name: string; municipality: string } | null;
    primaryAddress: string;
    additionalReferences: string | null;
    locationStatus: LocationStatus;
    roleInLocation: string;
    operationalAlias: string | null;
    isPrimary: boolean;
  }>;
  sharedPhoneWarning: boolean;
  sharedPhoneMatches: SharedPhoneMatchView[];
  createdAt: Date;
  updatedAt: Date;
}

interface NormalizedPhoneEntry {
  rawPhone: string;
  normalizedPhone: string;
  phoneType: PhoneType;
  isPrimary: boolean;
}

interface NormalizedLocationLinkEntry {
  locationId: string;
  roleInLocation: string;
  operationalAlias: string | null;
  isPrimary: boolean;
}

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
  ) {}

  async list(establishmentId: string, query: ListCustomersQueryDto) {
    const andConditions: Prisma.CustomerWhereInput[] = [{ establishmentId }];

    if (query.isActive !== undefined) {
      andConditions.push({ isActive: query.isActive });
    }

    if (query.search) {
      const exactPhone = tryNormalizeNiPhone(query.search);
      const partialDigits = extractSearchPhoneDigits(query.search);

      const searchOr: Prisma.CustomerWhereInput[] = [
        { fullName: { contains: query.search, mode: 'insensitive' } },
        { customerCode: { contains: query.search, mode: 'insensitive' } },
      ];

      if (exactPhone) {
        searchOr.push({
          phones: {
            some: {
              establishmentId,
              isActive: true,
              normalizedPhone: exactPhone,
            },
          },
        });
      } else if (partialDigits) {
        searchOr.push({
          phones: {
            some: {
              establishmentId,
              isActive: true,
              normalizedPhone: { contains: partialDigits },
            },
          },
        });
      }

      andConditions.push({ OR: searchOr });
    }

    const where: Prisma.CustomerWhereInput = { AND: andConditions };
    const orderBy: Prisma.CustomerOrderByWithRelationInput = {
      [query.sortBy]: query.sortOrder,
    };

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.customer.count({ where }),
      this.prisma.customer.findMany({
        where,
        select: CUSTOMER_SELECT,
        orderBy: [orderBy, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);

    const sharedMap = await this.buildSharedPhoneMapForBatch(
      this.prisma,
      establishmentId,
      rows,
    );

    return {
      data: rows.map((row) =>
        this.mapCustomer(row, sharedMap.get(row.id) ?? []),
      ),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async getById(establishmentId: string, customerId: string) {
    const row = await this.prisma.customer.findFirst({
      where: { id: customerId, establishmentId },
      select: {
        ...CUSTOMER_SELECT,
        orders: {
          orderBy: { createdAt: 'desc' },
          take: 10,
          select: {
            id: true,
            orderNumber: true,
            status: true,
            totalNio: true,
            snapshotPrimaryAddress: true,
            createdAt: true,
          },
        },
      },
    });

    if (!row) {
      throw new NotFoundException({
        errorCode: 'CUSTOMER_NOT_FOUND',
        message: 'El cliente solicitado no existe en este establecimiento.',
      });
    }

    const sharedMatches = await this.findSharedPhoneMatches(
      this.prisma,
      establishmentId,
      row.id,
      row.phones.map((p) => p.normalizedPhone),
    );

    return {
      data: {
        ...this.mapCustomer(row, sharedMatches),
        recentOrders: row.orders.map((o) => ({
          id: o.id,
          orderNumber: o.orderNumber,
          status: o.status,
          totalNio: o.totalNio.toFixed(2),
          snapshotPrimaryAddress: o.snapshotPrimaryAddress,
          createdAt: o.createdAt,
        })),
      },
    };
  }

  async create(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: CreateCustomerDto,
    rawIdempotencyKey: string | undefined,
    meta: CustomersLocationsRequestMeta,
  ) {
    const normalizedPhones = this.normalizePhoneInputs(dto.phones);
    const normalizedLinks = this.normalizeLocationLinkInputs(dto.locations);
    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    return this.idempotency.execute<CustomerView>({
      operationKey: 'POST:/customers',
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        fullName: dto.fullName,
        notes: dto.notes ?? null,
        phones: normalizedPhones,
        locations: normalizedLinks,
      },
      responseStatus: 201,
      resourceType: 'customer',
      execute: async (tx) => {
        if (normalizedLinks.length > 0) {
          await this.assertValidActiveLocations(
            tx,
            establishmentId,
            normalizedLinks.map((l) => l.locationId),
          );
        }

        const customerCode = await this.generateNextCustomerCode(
          tx,
          establishmentId,
        );

        const created = await tx.customer.create({
          data: {
            establishmentId,
            customerCode,
            fullName: dto.fullName,
            notes: dto.notes ?? null,
            isActive: true,
            createdByUserId: actor.id,
          },
          select: { id: true },
        });

        if (normalizedPhones.length > 0) {
          await tx.customerPhone.createMany({
            data: normalizedPhones.map((p) => ({
              establishmentId,
              customerId: created.id,
              rawPhone: p.rawPhone,
              normalizedPhone: p.normalizedPhone,
              phoneType: p.phoneType,
              isPrimary: p.isPrimary,
              isActive: true,
            })),
          });
        }

        if (normalizedLinks.length > 0) {
          await tx.customerLocation.createMany({
            data: normalizedLinks.map((l) => ({
              establishmentId,
              customerId: created.id,
              locationId: l.locationId,
              roleInLocation: l.roleInLocation,
              operationalAlias: l.operationalAlias,
              isPrimary: l.isPrimary,
              isActive: true,
            })),
          });
        }

        const fullRow = await tx.customer.findUniqueOrThrow({
          where: { id: created.id },
          select: CUSTOMER_SELECT,
        });

        const sharedMatches = await this.findSharedPhoneMatches(
          tx,
          establishmentId,
          fullRow.id,
          normalizedPhones.map((p) => p.normalizedPhone),
        );

        const mapped = this.mapCustomer(fullRow, sharedMatches);

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'customers-locations',
            entityType: 'customer',
            entityId: mapped.id,
            action: 'CUSTOMER_CREATED',
            afterData: this.toAuditSnapshot(mapped),
            metadata: {
              sharedPhoneWarning: mapped.sharedPhoneWarning,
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

  /**
   * Alta transaccional en línea reutilizada por OrdersModule (SCR-04).
   * Permite crear un cliente dentro de una transacción existente con teléfono estrictamente opcional,
   * detectando teléfonos compartidos (sin bloquear ni fusionar) y auditando CUSTOMER_CREATED.
   */
  async createInlineInTransaction(
    tx: Prisma.TransactionClient,
    actor: AuthenticatedUser,
    establishmentId: string,
    input: {
      fullName: string;
      phone?: string | null;
      phoneType?: PhoneType;
      notes?: string | null;
    },
    meta: CustomersLocationsRequestMeta,
  ): Promise<CustomerView> {
    const phonesInput =
      input.phone && input.phone.trim().length > 0
        ? [
            {
              rawPhone: input.phone.trim(),
              phoneType: input.phoneType ?? PhoneType.MOBILE,
              isPrimary: true,
            },
          ]
        : [];
    const normalizedPhones = this.normalizePhoneInputs(phonesInput);
    const customerCode = await this.generateNextCustomerCode(tx, establishmentId);

    const created = await tx.customer.create({
      data: {
        establishmentId,
        customerCode,
        fullName: input.fullName,
        notes: input.notes ?? null,
        isActive: true,
        createdByUserId: actor.id,
      },
      select: { id: true },
    });

    if (normalizedPhones.length > 0) {
      await tx.customerPhone.createMany({
        data: normalizedPhones.map((p) => ({
          establishmentId,
          customerId: created.id,
          rawPhone: p.rawPhone,
          normalizedPhone: p.normalizedPhone,
          phoneType: p.phoneType,
          isPrimary: p.isPrimary,
          isActive: true,
        })),
      });
    }

    const fullRow = await tx.customer.findUniqueOrThrow({
      where: { id: created.id },
      select: CUSTOMER_SELECT,
    });

    const sharedMatches = await this.findSharedPhoneMatches(
      tx,
      establishmentId,
      fullRow.id,
      normalizedPhones.map((p) => p.normalizedPhone),
    );

    const mapped = this.mapCustomer(fullRow, sharedMatches);

    await this.audit.record(
      {
        establishmentId,
        actorUserId: actor.id,
        actorRole: actor.role,
        module: 'customers-locations',
        entityType: 'customer',
        entityId: mapped.id,
        action: 'CUSTOMER_CREATED',
        afterData: this.toAuditSnapshot(mapped),
        metadata: {
          createdInlineFromOrder: true,
          sharedPhoneWarning: mapped.sharedPhoneWarning,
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

  /**
   * Garantiza el vínculo N:M activo en customer_locations sin duplicar la terna única
   * ni violar uq_customer_locations_primary_per_customer.
   */
  async ensureCustomerLocationLinkInTransaction(
    tx: Prisma.TransactionClient,
    establishmentId: string,
    customerId: string,
    locationId: string,
    options?: {
      roleInLocation?: string | null;
      operationalAlias?: string | null;
    },
  ): Promise<void> {
    const existing = await tx.customerLocation.findUnique({
      where: {
        establishmentId_customerId_locationId: {
          establishmentId,
          customerId,
          locationId,
        },
      },
      select: { id: true, isActive: true, isPrimary: true },
    });

    if (existing?.isActive) {
      return;
    }

    const hasActivePrimary = await tx.customerLocation.findFirst({
      where: {
        establishmentId,
        customerId,
        isActive: true,
        isPrimary: true,
      },
      select: { id: true },
    });

    const shouldBePrimary = !hasActivePrimary;
    const roleInLocation = options?.roleInLocation?.trim() || 'TITULAR';
    const operationalAlias = options?.operationalAlias?.trim() || null;

    if (existing) {
      await tx.customerLocation.update({
        where: { id: existing.id },
        data: {
          isActive: true,
          isPrimary: shouldBePrimary,
          ...(options?.roleInLocation ? { roleInLocation } : {}),
          ...(options?.operationalAlias !== undefined ? { operationalAlias } : {}),
        },
      });
    } else {
      await tx.customerLocation.create({
        data: {
          establishmentId,
          customerId,
          locationId,
          roleInLocation,
          operationalAlias,
          isPrimary: shouldBePrimary,
          isActive: true,
        },
      });
    }
  }

  async update(
    actor: AuthenticatedUser,
    establishmentId: string,
    customerId: string,
    dto: UpdateCustomerDto,
    meta: CustomersLocationsRequestMeta,
  ) {
    if (
      dto.fullName === undefined &&
      dto.notes === undefined &&
      dto.phones === undefined &&
      dto.locations === undefined
    ) {
      throw new BadRequestException({
        errorCode: 'EMPTY_UPDATE_PAYLOAD',
        message: 'Debes enviar al menos un campo válido para actualizar el cliente.',
      });
    }

    const normalizedPhones =
      dto.phones !== undefined
        ? this.normalizePhoneInputs(dto.phones)
        : undefined;
    const normalizedLinks =
      dto.locations !== undefined
        ? this.normalizeLocationLinkInputs(dto.locations)
        : undefined;

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.customer.findFirst({
        where: { id: customerId, establishmentId },
        select: CUSTOMER_SELECT,
      });

      if (!existing) {
        throw new NotFoundException({
          errorCode: 'CUSTOMER_NOT_FOUND',
          message: 'El cliente solicitado no existe en este establecimiento.',
        });
      }

      if (normalizedLinks && normalizedLinks.length > 0) {
        await this.assertValidActiveLocations(
          tx,
          establishmentId,
          normalizedLinks.map((l) => l.locationId),
        );
      }

      if (dto.fullName !== undefined || dto.notes !== undefined) {
        await tx.customer.update({
          where: { id: existing.id },
          data: {
            ...(dto.fullName !== undefined ? { fullName: dto.fullName } : {}),
            ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
          },
        });
      }

      // Sincronización de teléfonos sin borrado físico destructivo (RNF-DAT-03)
      if (normalizedPhones !== undefined) {
        const incomingSet = new Set(
          normalizedPhones.map((p) => p.normalizedPhone),
        );
        await tx.customerPhone.updateMany({
          where: {
            establishmentId,
            customerId: existing.id,
            normalizedPhone: { notIn: Array.from(incomingSet) },
            isActive: true,
          },
          data: { isActive: false, isPrimary: false },
        });

        for (const p of normalizedPhones) {
          await tx.customerPhone.upsert({
            where: {
              establishmentId_customerId_normalizedPhone: {
                establishmentId,
                customerId: existing.id,
                normalizedPhone: p.normalizedPhone,
              },
            },
            update: {
              rawPhone: p.rawPhone,
              phoneType: p.phoneType,
              isPrimary: p.isPrimary,
              isActive: true,
            },
            create: {
              establishmentId,
              customerId: existing.id,
              rawPhone: p.rawPhone,
              normalizedPhone: p.normalizedPhone,
              phoneType: p.phoneType,
              isPrimary: p.isPrimary,
              isActive: true,
            },
          });
        }
      }

      // Sincronización de asociaciones N:M cliente-ubicación sin borrado físico
      if (normalizedLinks !== undefined) {
        // Primero desactivar isPrimary en todos los vínculos para evitar colisión en uq_customer_locations_primary_per_customer
        await tx.customerLocation.updateMany({
          where: { establishmentId, customerId: existing.id, isPrimary: true },
          data: { isPrimary: false },
        });

        const incomingLocationIds = normalizedLinks.map((l) => l.locationId);
        await tx.customerLocation.updateMany({
          where: {
            establishmentId,
            customerId: existing.id,
            locationId: { notIn: incomingLocationIds },
            isActive: true,
          },
          data: { isActive: false, isPrimary: false },
        });

        for (const link of normalizedLinks) {
          await tx.customerLocation.upsert({
            where: {
              establishmentId_customerId_locationId: {
                establishmentId,
                customerId: existing.id,
                locationId: link.locationId,
              },
            },
            update: {
              roleInLocation: link.roleInLocation,
              operationalAlias: link.operationalAlias,
              isPrimary: link.isPrimary,
              isActive: true,
            },
            create: {
              establishmentId,
              customerId: existing.id,
              locationId: link.locationId,
              roleInLocation: link.roleInLocation,
              operationalAlias: link.operationalAlias,
              isPrimary: link.isPrimary,
              isActive: true,
            },
          });
        }
      }

      const fullRow = await tx.customer.findUniqueOrThrow({
        where: { id: existing.id },
        select: CUSTOMER_SELECT,
      });

      const sharedMatches = await this.findSharedPhoneMatches(
        tx,
        establishmentId,
        fullRow.id,
        fullRow.phones.map((p) => p.normalizedPhone),
      );

      const beforeView = this.mapCustomer(existing, []);
      const afterView = this.mapCustomer(fullRow, sharedMatches);

      await this.audit.record(
        {
          establishmentId,
          actorUserId: actor.id,
          actorRole: actor.role,
          module: 'customers-locations',
          entityType: 'customer',
          entityId: afterView.id,
          action: 'CUSTOMER_UPDATED',
          beforeData: this.toAuditSnapshot(beforeView),
          afterData: this.toAuditSnapshot(afterView),
          metadata: {
            sharedPhoneWarning: afterView.sharedPhoneWarning,
            result: 'SUCCESS',
            ip: meta.ipAddress,
            userAgent: meta.userAgent,
          },
          requestId: meta.requestId,
        },
        tx,
      );

      return afterView;
    });

    return { data: updated };
  }

  async deactivate(
    actor: AuthenticatedUser,
    establishmentId: string,
    customerId: string,
    meta: CustomersLocationsRequestMeta,
  ) {
    const deactivated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.customer.findFirst({
        where: { id: customerId, establishmentId },
        select: CUSTOMER_SELECT,
      });

      if (!existing) {
        throw new NotFoundException({
          errorCode: 'CUSTOMER_NOT_FOUND',
          message: 'El cliente solicitado no existe en este establecimiento.',
        });
      }

      if (!existing.isActive) {
        throw new ConflictException({
          errorCode: 'CUSTOMER_ALREADY_INACTIVE',
          message: 'El cliente ya se encuentra desactivado.',
        });
      }

      const row = await tx.customer.update({
        where: { id: existing.id },
        data: {
          isActive: false,
          deactivatedAt: new Date(),
        },
        select: CUSTOMER_SELECT,
      });

      const beforeView = this.mapCustomer(existing, []);
      const afterView = this.mapCustomer(row, []);

      await this.audit.record(
        {
          establishmentId,
          actorUserId: actor.id,
          actorRole: actor.role,
          module: 'customers-locations',
          entityType: 'customer',
          entityId: afterView.id,
          action: 'CUSTOMER_DEACTIVATED',
          beforeData: this.toAuditSnapshot(beforeView),
          afterData: this.toAuditSnapshot(afterView),
          metadata: {
            result: 'SUCCESS',
            ip: meta.ipAddress,
            userAgent: meta.userAgent,
          },
          requestId: meta.requestId,
        },
        tx,
      );

      return afterView;
    });

    return { data: deactivated };
  }

  private normalizePhoneInputs(
    phones?: CustomerPhoneInputDto[],
  ): NormalizedPhoneEntry[] {
    if (!phones || phones.length === 0) return [];

    const seen = new Set<string>();
    const entries: NormalizedPhoneEntry[] = [];

    for (const phone of phones) {
      const normalized = normalizeNiPhone(phone.rawPhone);
      if (seen.has(normalized)) {
        throw new BadRequestException({
          errorCode: 'DUPLICATE_CUSTOMER_PHONE',
          message: `El teléfono ${normalized} está repetido en el mismo cliente.`,
        });
      }
      seen.add(normalized);
      entries.push({
        rawPhone: phone.rawPhone.trim(),
        normalizedPhone: normalized,
        phoneType: phone.phoneType ?? PhoneType.MOBILE,
        isPrimary: phone.isPrimary === true,
      });
    }

    const primaryCount = entries.filter((p) => p.isPrimary).length;
    if (primaryCount > 1) {
      throw new BadRequestException({
        errorCode: 'MULTIPLE_PRIMARY_PHONES',
        message: 'Solo un teléfono puede marcarse como principal por cliente.',
      });
    }
    if (primaryCount === 0 && entries.length > 0) {
      entries[0].isPrimary = true;
    }

    return entries;
  }

  private normalizeLocationLinkInputs(
    links?: CustomerLocationLinkInputDto[],
  ): NormalizedLocationLinkEntry[] {
    if (!links || links.length === 0) return [];

    const seen = new Set<string>();
    const entries: NormalizedLocationLinkEntry[] = [];

    for (const link of links) {
      if (seen.has(link.locationId)) {
        throw new BadRequestException({
          errorCode: 'DUPLICATE_CUSTOMER_LOCATION',
          message: 'No puedes asociar la misma ubicación dos veces al mismo cliente.',
        });
      }
      seen.add(link.locationId);
      entries.push({
        locationId: link.locationId,
        roleInLocation:
          link.roleInLocation && link.roleInLocation.length > 0
            ? link.roleInLocation
            : 'TITULAR',
        operationalAlias: link.operationalAlias ?? null,
        isPrimary: link.isPrimary === true,
      });
    }

    const primaryCount = entries.filter((l) => l.isPrimary).length;
    if (primaryCount > 1) {
      throw new BadRequestException({
        errorCode: 'MULTIPLE_PRIMARY_LOCATIONS',
        message: 'Solo una ubicación activa puede marcarse como principal por cliente.',
      });
    }
    if (primaryCount === 0 && entries.length > 0) {
      entries[0].isPrimary = true;
    }

    return entries;
  }

  private async assertValidActiveLocations(
    tx: Prisma.TransactionClient,
    establishmentId: string,
    locationIds: string[],
  ): Promise<void> {
    const validLocations = await tx.location.findMany({
      where: {
        establishmentId,
        id: { in: locationIds },
        status: LocationStatus.ACTIVE,
      },
      select: { id: true },
    });

    if (validLocations.length !== locationIds.length) {
      throw new BadRequestException({
        errorCode: 'INVALID_LOCATION_REFERENCE',
        message:
          'Una o más ubicaciones indicadas no existen, están inactivas/fusionadas o pertenecen a otro establecimiento.',
      });
    }
  }

  private async findSharedPhoneMatches(
    db: Prisma.TransactionClient | PrismaService,
    establishmentId: string,
    customerId: string,
    normalizedPhones: string[],
  ): Promise<SharedPhoneMatchView[]> {
    if (normalizedPhones.length === 0) return [];

    const otherRows = await db.customerPhone.findMany({
      where: {
        establishmentId,
        normalizedPhone: { in: normalizedPhones },
        isActive: true,
        customerId: { not: customerId },
        customer: { isActive: true },
      },
      select: {
        normalizedPhone: true,
        customer: {
          select: {
            id: true,
            customerCode: true,
            fullName: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    const grouped = new Map<
      string,
      Array<{ customerId: string; customerCode: string; fullName: string }>
    >();

    for (const row of otherRows) {
      const list = grouped.get(row.normalizedPhone) ?? [];
      list.push({
        customerId: row.customer.id,
        customerCode: row.customer.customerCode,
        fullName: row.customer.fullName,
      });
      grouped.set(row.normalizedPhone, list);
    }

    return Array.from(grouped.entries()).map(([normalizedPhone, otherCustomers]) => ({
      normalizedPhone,
      otherCustomers,
    }));
  }

  private async buildSharedPhoneMapForBatch(
    db: PrismaService,
    establishmentId: string,
    customers: SelectedCustomer[],
  ): Promise<Map<string, SharedPhoneMatchView[]>> {
    const allPhones = Array.from(
      new Set(
        customers.flatMap((c) => c.phones.map((p) => p.normalizedPhone)),
      ),
    );
    const result = new Map<string, SharedPhoneMatchView[]>();
    if (allPhones.length === 0) return result;

    const allMatches = await db.customerPhone.findMany({
      where: {
        establishmentId,
        normalizedPhone: { in: allPhones },
        isActive: true,
        customer: { isActive: true },
      },
      select: {
        normalizedPhone: true,
        customerId: true,
        customer: {
          select: {
            id: true,
            customerCode: true,
            fullName: true,
          },
        },
      },
    });

    const byPhone = new Map<
      string,
      Array<{ customerId: string; customerCode: string; fullName: string }>
    >();
    for (const row of allMatches) {
      const list = byPhone.get(row.normalizedPhone) ?? [];
      list.push({
        customerId: row.customer.id,
        customerCode: row.customer.customerCode,
        fullName: row.customer.fullName,
      });
      byPhone.set(row.normalizedPhone, list);
    }

    for (const customer of customers) {
      const matches: SharedPhoneMatchView[] = [];
      for (const phone of customer.phones) {
        const peers = (byPhone.get(phone.normalizedPhone) ?? []).filter(
          (entry) => entry.customerId !== customer.id,
        );
        if (peers.length > 0) {
          matches.push({
            normalizedPhone: phone.normalizedPhone,
            otherCustomers: peers,
          });
        }
      }
      result.set(customer.id, matches);
    }

    return result;
  }

  private async generateNextCustomerCode(
    tx: Prisma.TransactionClient,
    establishmentId: string,
  ): Promise<string> {
    await tx.$executeRaw`
      SELECT pg_advisory_xact_lock(
        hashtext('cge_customer_code_seq'),
        hashtext(${establishmentId})
      )
    `;

    const existing = await tx.customer.findMany({
      where: { establishmentId },
      select: { customerCode: true },
    });

    let maxNum = 0;
    for (const row of existing) {
      const m = /^CLI-(\d+)$/i.exec(row.customerCode);
      if (m) {
        const n = Number(m[1]);
        if (n > maxNum) maxNum = n;
      }
    }
    return `CLI-${String(maxNum + 1).padStart(4, '0')}`;
  }

  private mapCustomer(
    row: SelectedCustomer,
    sharedMatches: SharedPhoneMatchView[],
  ): CustomerView {
    return {
      id: row.id,
      customerCode: row.customerCode,
      fullName: row.fullName,
      notes: row.notes,
      isActive: row.isActive,
      deactivatedAt: row.deactivatedAt,
      phones: row.phones.map((p) => ({
        id: p.id,
        rawPhone: p.rawPhone,
        normalizedPhone: p.normalizedPhone,
        phoneType: p.phoneType,
        isPrimary: p.isPrimary,
      })),
      locations: row.customerLocations.map((cl) => ({
        linkId: cl.id,
        locationId: cl.location.id,
        locationCode: cl.location.locationCode,
        neighborhood: cl.location.neighborhood,
        primaryAddress: cl.location.primaryAddress,
        additionalReferences: cl.location.additionalReferences,
        locationStatus: cl.location.status,
        roleInLocation: cl.roleInLocation,
        operationalAlias: cl.operationalAlias,
        isPrimary: cl.isPrimary,
      })),
      sharedPhoneWarning: sharedMatches.length > 0,
      sharedPhoneMatches: sharedMatches,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private toAuditSnapshot(c: CustomerView): Prisma.InputJsonValue {
    return {
      id: c.id,
      customerCode: c.customerCode,
      fullName: c.fullName,
      notes: c.notes,
      isActive: c.isActive,
      phones: c.phones.map((p) => ({
        normalizedPhone: p.normalizedPhone,
        phoneType: p.phoneType,
        isPrimary: p.isPrimary,
      })),
      locationIds: c.locations.map((l) => ({
        locationId: l.locationId,
        roleInLocation: l.roleInLocation,
        operationalAlias: l.operationalAlias,
        isPrimary: l.isPrimary,
      })),
    };
  }
}
