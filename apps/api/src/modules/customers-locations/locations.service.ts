import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LocationStatus, Prisma, UserRole } from '@prisma/client';
import type { AuthenticatedUser } from '../../common/types/auth.types';
import { IdempotencyService } from '../../infrastructure/idempotency/idempotency.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type {
  CreateLocationDto,
  ListLocationsQueryDto,
  MatchSearchLocationsDto,
  MergeLocationsDto,
  UpdateLocationDto,
} from './dto/location.dto';
import type { CustomersLocationsRequestMeta } from './neighborhoods.service';
import {
  buildLocationCanonicalFields,
  normalizeNiAddressText,
  normalizeNiPhone,
} from './utils/ni-normalizer.util';

export type LocationMatchLevel =
  | 'EXACTA'
  | 'PROBABLE'
  | 'SUGERIDA'
  | 'POSIBLE_DUPLICADO'
  | 'SIN_COINCIDENCIA';

const LOCATION_SELECT = {
  id: true,
  locationCode: true,
  neighborhoodId: true,
  primaryAddress: true,
  additionalReferences: true,
  normalizedPrimaryAddress: true,
  normalizedReferences: true,
  searchTextCanonical: true,
  latitude: true,
  longitude: true,
  contactName: true,
  contactPhone: true,
  contactRole: true,
  status: true,
  mergedIntoLocationId: true,
  mergedByUserId: true,
  mergedAt: true,
  createdAt: true,
  updatedAt: true,
  neighborhood: {
    select: {
      id: true,
      name: true,
      municipality: true,
    },
  },
  mergedIntoLocation: {
    select: {
      id: true,
      locationCode: true,
      primaryAddress: true,
    },
  },
  mergedByUser: {
    select: {
      id: true,
      username: true,
      fullName: true,
    },
  },
  customerLocations: {
    where: {
      isActive: true,
      customer: { isActive: true },
    },
    select: {
      id: true,
      customerId: true,
      roleInLocation: true,
      operationalAlias: true,
      isPrimary: true,
      customer: {
        select: {
          id: true,
          customerCode: true,
          fullName: true,
          phones: {
            where: { isActive: true },
            orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
            take: 1,
            select: { normalizedPhone: true, rawPhone: true },
          },
        },
      },
    },
    orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
  },
} satisfies Prisma.LocationSelect;

type SelectedLocation = Prisma.LocationGetPayload<{
  select: typeof LOCATION_SELECT;
}>;

export interface LocationCustomerAssociationView {
  customerId: string;
  customerCode: string;
  fullName: string;
  primaryPhone: string | null;
  roleInLocation: string;
  operationalAlias: string | null;
  isPrimary: boolean;
}

export interface LocationView {
  id: string;
  locationCode: string;
  neighborhoodId: string | null;
  neighborhood: { id: string; name: string; municipality: string } | null;
  primaryAddress: string;
  additionalReferences: string | null;
  normalizedPrimaryAddress: string;
  normalizedReferences: string | null;
  searchTextCanonical: string;
  latitude: string | null;
  longitude: string | null;
  contactName: string | null;
  contactPhone: string | null;
  contactRole: string | null;
  status: LocationStatus;
  mergedIntoLocationId: string | null;
  mergedIntoLocation: {
    id: string;
    locationCode: string;
    primaryAddress: string;
  } | null;
  mergedByUser: { id: string; username: string; fullName: string } | null;
  mergedAt: Date | null;
  associatedCustomers: LocationCustomerAssociationView[];
  createdAt: Date;
  updatedAt: Date;
}

export interface MatchCandidateView {
  locationId: string;
  locationCode: string;
  neighborhoodId: string | null;
  neighborhoodName: string | null;
  primaryAddress: string;
  additionalReferences: string | null;
  latitude: string | null;
  longitude: string | null;
  score: number;
  matchLevel: Exclude<LocationMatchLevel, 'SIN_COINCIDENCIA'>;
  requiresExplicitConfirmation: boolean;
  matchedByPhone: boolean;
  associatedCustomers: LocationCustomerAssociationView[];
}

export interface MatchSearchResponseData {
  sharedPhoneWarning: boolean;
  matchedCustomers: Array<{
    customerId: string;
    customerCode: string;
    fullName: string;
    phone: string;
  }>;
  thresholdsApplied: {
    probable: string;
    suggested: string;
  };
  overallMatchLevel: LocationMatchLevel;
  candidates: MatchCandidateView[];
}

export interface MergeLocationsResult {
  sourceLocation: LocationView;
  targetLocation: LocationView;
  reason: string;
  transferredLinksCount: number;
  deduplicatedLinksCount: number;
  affectedOrdersCount: number;
}

interface RawCandidateRow {
  id: string;
  neighborhood_id: string | null;
  latitude: Prisma.Decimal | null;
  longitude: Prisma.Decimal | null;
  canonical_sim: number;
  primary_sim: number;
  exact_primary: boolean;
}

const DEFAULT_PROBABLE_THRESHOLD = 0.85;
const DEFAULT_SUGGESTED_THRESHOLD = 0.6;

@Injectable()
export class LocationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
  ) {}

  async list(establishmentId: string, query: ListLocationsQueryDto) {
    const andConditions: Prisma.LocationWhereInput[] = [{ establishmentId }];

    if (query.status !== undefined) {
      andConditions.push({ status: query.status });
    }
    if (query.neighborhoodId !== undefined) {
      andConditions.push({ neighborhoodId: query.neighborhoodId });
    }
    if (query.search) {
      const normalizedQuery = normalizeNiAddressText(query.search);
      const searchOr: Prisma.LocationWhereInput[] = [
        { locationCode: { contains: query.search, mode: 'insensitive' } },
        { primaryAddress: { contains: query.search, mode: 'insensitive' } },
        { additionalReferences: { contains: query.search, mode: 'insensitive' } },
        { contactName: { contains: query.search, mode: 'insensitive' } },
        { neighborhood: { is: { name: { contains: query.search, mode: 'insensitive' } } } },
      ];
      if (normalizedQuery) {
        searchOr.push({ searchTextCanonical: { contains: normalizedQuery } });
      }
      andConditions.push({ OR: searchOr });
    }

    const where: Prisma.LocationWhereInput = { AND: andConditions };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.location.count({ where }),
      this.prisma.location.findMany({
        where,
        select: LOCATION_SELECT,
        orderBy: [{ createdAt: query.sortOrder }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);

    return {
      data: rows.map((row) => this.mapLocation(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async getById(establishmentId: string, locationId: string) {
    const row = await this.prisma.location.findFirst({
      where: { id: locationId, establishmentId },
      select: {
        ...LOCATION_SELECT,
        mergedFromLocations: {
          select: {
            id: true,
            locationCode: true,
            primaryAddress: true,
            mergedAt: true,
          },
          orderBy: { mergedAt: 'desc' },
        },
      },
    });

    if (!row) {
      throw new NotFoundException({
        errorCode: 'LOCATION_NOT_FOUND',
        message: 'La ubicación solicitada no existe en este establecimiento.',
      });
    }

    return {
      data: {
        ...this.mapLocation(row),
        mergedFromLocations: row.mergedFromLocations,
      },
    };
  }

  async matchSearch(
    establishmentId: string,
    dto: MatchSearchLocationsDto,
  ): Promise<{ data: MatchSearchResponseData }> {
    const hasPhone = Boolean(dto.phone && dto.phone.trim().length > 0);
    const hasPrimary = Boolean(dto.primaryAddress && dto.primaryAddress.trim().length > 0);
    const hasRefs = Boolean(
      dto.additionalReferences && dto.additionalReferences.trim().length > 0,
    );

    if (!hasPhone && !hasPrimary && !hasRefs) {
      throw new BadRequestException({
        errorCode: 'EMPTY_MATCH_SEARCH',
        message:
          'Debes proporcionar al menos un teléfono, dirección principal o referencia para buscar coincidencias.',
      });
    }

    const normalizedPhone = hasPhone ? normalizeNiPhone(dto.phone!) : null;
    const coords = this.parseOptionalCoordinates(dto.latitude, dto.longitude);

    const data = await this.prisma.$transaction((tx) =>
      this.evaluateMatchCandidates(tx, establishmentId, {
        normalizedPhone,
        neighborhoodId: dto.neighborhoodId ?? null,
        primaryAddress: dto.primaryAddress ?? null,
        additionalReferences: dto.additionalReferences ?? null,
        latitude: coords.latitude,
        longitude: coords.longitude,
        limit: dto.limit ?? 10,
      }),
    );

    return { data };
  }

  async create(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: CreateLocationDto,
    rawIdempotencyKey: string | undefined,
    meta: CustomersLocationsRequestMeta,
  ) {
    const coords = this.parseOptionalCoordinates(dto.latitude, dto.longitude);
    const contactPhone =
      dto.contactPhone !== undefined && dto.contactPhone !== null
        ? normalizeNiPhone(dto.contactPhone)
        : null;

    const canonicalProbe = buildLocationCanonicalFields({
      primaryAddress: dto.primaryAddress,
      additionalReferences: dto.additionalReferences,
    });
    if (!canonicalProbe.normalizedPrimaryAddress) {
      throw new BadRequestException({
        errorCode: 'INVALID_PRIMARY_ADDRESS',
        message: 'La dirección principal debe contener texto válido.',
      });
    }

    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);
    const confirmDuplicate = dto.confirmCreateDespiteDuplicate === true;

    return this.idempotency.execute<LocationView>({
      operationKey: 'POST:/locations',
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        neighborhoodId: dto.neighborhoodId ?? null,
        primaryAddress: dto.primaryAddress,
        additionalReferences: dto.additionalReferences ?? null,
        latitude: coords.latitude ? coords.latitude.toFixed(6) : null,
        longitude: coords.longitude ? coords.longitude.toFixed(6) : null,
        contactName: dto.contactName ?? null,
        contactPhone,
        contactRole: dto.contactRole ?? null,
        confirmCreateDespiteDuplicate: confirmDuplicate,
      },
      responseStatus: 201,
      resourceType: 'location',
      execute: async (tx) =>
        this.createInlineInTransaction(
          tx,
          actor,
          establishmentId,
          {
            neighborhoodId: dto.neighborhoodId ?? null,
            primaryAddress: dto.primaryAddress,
            additionalReferences: dto.additionalReferences ?? null,
            latitude: dto.latitude ?? null,
            longitude: dto.longitude ?? null,
            contactName: dto.contactName ?? null,
            contactPhone: dto.contactPhone ?? null,
            contactRole: dto.contactRole ?? null,
            confirmDuplicate,
          },
          meta,
          { createdInlineFromOrder: false },
        ),
      sanitizeForReplay: (result) => result,
    });
  }

  /**
   * Alta transaccional de ubicación reutilizada por POST /locations y POST /orders (SCR-04).
   * Evalúa duplicados contra umbrales dinámicos de sede, aplica diccionario cardinal sin mutar texto
   * original, lanza 409 POSSIBLE_DUPLICATE sin confirmación manual y registra LOCATION_CREATED +
   * LOCATION_MATCH_DECISION dentro de la transacción activa.
   */
  async createInlineInTransaction(
    tx: Prisma.TransactionClient,
    actor: AuthenticatedUser,
    establishmentId: string,
    input: {
      neighborhoodId?: string | null;
      primaryAddress: string;
      additionalReferences?: string | null;
      latitude?: string | null;
      longitude?: string | null;
      contactName?: string | null;
      contactPhone?: string | null;
      contactRole?: string | null;
      confirmDuplicate?: boolean;
    },
    meta: CustomersLocationsRequestMeta,
    options?: { createdInlineFromOrder?: boolean },
  ): Promise<LocationView> {
    const coords = this.parseOptionalCoordinates(input.latitude, input.longitude);
    const contactPhone =
      input.contactPhone !== undefined &&
      input.contactPhone !== null &&
      input.contactPhone.trim().length > 0
        ? normalizeNiPhone(input.contactPhone)
        : null;

    const canonicalProbe = buildLocationCanonicalFields({
      primaryAddress: input.primaryAddress,
      additionalReferences: input.additionalReferences,
    });
    if (!canonicalProbe.normalizedPrimaryAddress) {
      throw new BadRequestException({
        errorCode: 'INVALID_PRIMARY_ADDRESS',
        message: 'La dirección principal debe contener texto válido.',
      });
    }

    const confirmDuplicate = input.confirmDuplicate === true;

    let neighborhoodName: string | null = null;
    if (input.neighborhoodId) {
      const nb = await tx.neighborhood.findFirst({
        where: { id: input.neighborhoodId, establishmentId, isActive: true },
        select: { id: true, name: true },
      });
      if (!nb) {
        throw new BadRequestException({
          errorCode: 'NEIGHBORHOOD_NOT_FOUND',
          message:
            'El barrio seleccionado no existe o está inactivo en este establecimiento.',
        });
      }
      neighborhoodName = nb.name;
    }

    // PROP-OQ-006 / CA-LOC-04: evaluar posibles duplicados contra umbrales dinámicos
    const matchResult = await this.evaluateMatchCandidates(tx, establishmentId, {
      normalizedPhone: null,
      neighborhoodId: input.neighborhoodId ?? null,
      primaryAddress: input.primaryAddress,
      additionalReferences: input.additionalReferences ?? null,
      latitude: coords.latitude,
      longitude: coords.longitude,
      limit: 5,
    });

    const probableThreshold = Number(matchResult.thresholdsApplied.probable);
    const highRiskCandidates = matchResult.candidates.filter(
      (c) =>
        c.matchLevel === 'EXACTA' ||
        c.matchLevel === 'PROBABLE' ||
        c.score >= probableThreshold,
    );

    if (highRiskCandidates.length > 0 && !confirmDuplicate) {
      throw new ConflictException({
        errorCode: 'POSSIBLE_DUPLICATE',
        message:
          'Se detectaron ubicaciones muy similares en este establecimiento. Verifica los candidatos o confirma explícitamente la creación.',
        details: [
          {
            matchLevel: 'POSIBLE_DUPLICADO',
            thresholdsApplied: matchResult.thresholdsApplied,
            candidates: highRiskCandidates.map((c) => ({
              locationId: c.locationId,
              locationCode: c.locationCode,
              neighborhoodName: c.neighborhoodName,
              primaryAddress: c.primaryAddress,
              additionalReferences: c.additionalReferences,
              score: c.score,
              matchLevel: 'POSIBLE_DUPLICADO' as const,
            })),
          },
        ],
      });
    }

    const canonical = buildLocationCanonicalFields({
      neighborhoodName,
      primaryAddress: input.primaryAddress,
      additionalReferences: input.additionalReferences,
    });

    const locationCode = await this.generateNextLocationCode(tx, establishmentId);

    const created = await tx.location.create({
      data: {
        establishmentId,
        locationCode,
        neighborhoodId: input.neighborhoodId ?? null,
        primaryAddress: input.primaryAddress,
        additionalReferences: input.additionalReferences ?? null,
        normalizedPrimaryAddress: canonical.normalizedPrimaryAddress,
        normalizedReferences: canonical.normalizedReferences,
        searchTextCanonical: canonical.searchTextCanonical,
        latitude: coords.latitude,
        longitude: coords.longitude,
        contactName: input.contactName ?? null,
        contactPhone,
        contactRole: input.contactRole ?? null,
        status: LocationStatus.ACTIVE,
      },
      select: LOCATION_SELECT,
    });

    const mapped = this.mapLocation(created);

    await this.audit.record(
      {
        establishmentId,
        actorUserId: actor.id,
        actorRole: actor.role,
        module: 'customers-locations',
        entityType: 'location',
        entityId: mapped.id,
        action: 'LOCATION_CREATED',
        afterData: this.toAuditSnapshot(mapped),
        metadata: {
          createdInlineFromOrder: options?.createdInlineFromOrder === true,
          confirmCreateDespiteDuplicate: confirmDuplicate,
          highRiskCandidatesCount: highRiskCandidates.length,
          result: 'SUCCESS',
          ip: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        requestId: meta.requestId,
      },
      tx,
    );

    if (matchResult.candidates.length > 0) {
      await this.audit.record(
        {
          establishmentId,
          actorUserId: actor.id,
          actorRole: actor.role,
          module: 'customers-locations',
          entityType: 'location',
          entityId: mapped.id,
          action: 'LOCATION_MATCH_DECISION',
          afterData: {
            decision: confirmDuplicate
              ? 'CREATE_CONFIRMED_DESPITE_DUPLICATE'
              : 'CREATE_NEW_WITH_SUGGESTIONS',
            createdLocationId: mapped.id,
            createdLocationCode: mapped.locationCode,
            thresholdsApplied: matchResult.thresholdsApplied,
            candidates: matchResult.candidates.map((c) => ({
              locationId: c.locationId,
              locationCode: c.locationCode,
              score: c.score,
              matchLevel: c.matchLevel,
            })),
          },
          metadata: {
            createdInlineFromOrder: options?.createdInlineFromOrder === true,
            result: 'SUCCESS',
            ip: meta.ipAddress,
            userAgent: meta.userAgent,
          },
          requestId: meta.requestId,
        },
        tx,
      );
    }

    return mapped;
  }

  async update(
    actor: AuthenticatedUser,
    establishmentId: string,
    locationId: string,
    dto: UpdateLocationDto,
    meta: CustomersLocationsRequestMeta,
  ) {
    if (
      dto.neighborhoodId === undefined &&
      dto.primaryAddress === undefined &&
      dto.additionalReferences === undefined &&
      dto.latitude === undefined &&
      dto.longitude === undefined &&
      dto.contactName === undefined &&
      dto.contactPhone === undefined &&
      dto.contactRole === undefined &&
      dto.status === undefined
    ) {
      throw new BadRequestException({
        errorCode: 'EMPTY_UPDATE_PAYLOAD',
        message: 'Debes enviar al menos un campo válido para actualizar la ubicación.',
      });
    }

    // Solo GENERAL_ADMIN puede desactivar/reactivar lógicamente una ubicación
    if (dto.status !== undefined && actor.role !== UserRole.GENERAL_ADMIN) {
      throw new ForbiddenException({
        errorCode: 'FORBIDDEN_STATUS_CHANGE',
        message:
          'Únicamente el Administrador General puede cambiar el estado operativo de una ubicación.',
      });
    }

    const contactPhone =
      dto.contactPhone === undefined
        ? undefined
        : dto.contactPhone === null
          ? null
          : normalizeNiPhone(dto.contactPhone);

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.location.findFirst({
        where: { id: locationId, establishmentId },
        select: LOCATION_SELECT,
      });
      if (!existing) {
        throw new NotFoundException({
          errorCode: 'LOCATION_NOT_FOUND',
          message: 'La ubicación solicitada no existe en este establecimiento.',
        });
      }

      if (existing.status === LocationStatus.MERGED) {
        throw new ConflictException({
          errorCode: 'LOCATION_ALREADY_MERGED',
          message:
            'No se puede editar una ubicación que ya fue fusionada en otra ubicación destino.',
        });
      }

      const nextLatRaw =
        dto.latitude !== undefined
          ? dto.latitude
          : existing.latitude?.toFixed(6) ?? null;
      const nextLonRaw =
        dto.longitude !== undefined
          ? dto.longitude
          : existing.longitude?.toFixed(6) ?? null;
      const coords = this.parseOptionalCoordinates(nextLatRaw, nextLonRaw);

      let nextNeighborhoodId = existing.neighborhoodId;
      let nextNeighborhoodName = existing.neighborhood?.name ?? null;
      if (dto.neighborhoodId !== undefined) {
        if (dto.neighborhoodId === null) {
          nextNeighborhoodId = null;
          nextNeighborhoodName = null;
        } else {
          const nb = await tx.neighborhood.findFirst({
            where: { id: dto.neighborhoodId, establishmentId, isActive: true },
            select: { id: true, name: true },
          });
          if (!nb) {
            throw new BadRequestException({
              errorCode: 'NEIGHBORHOOD_NOT_FOUND',
              message:
                'El barrio seleccionado no existe o está inactivo en este establecimiento.',
            });
          }
          nextNeighborhoodId = nb.id;
          nextNeighborhoodName = nb.name;
        }
      }

      const nextPrimaryAddress = dto.primaryAddress ?? existing.primaryAddress;
      const nextAdditionalReferences =
        dto.additionalReferences !== undefined
          ? dto.additionalReferences
          : existing.additionalReferences;

      const canonical = buildLocationCanonicalFields({
        neighborhoodName: nextNeighborhoodName,
        primaryAddress: nextPrimaryAddress,
        additionalReferences: nextAdditionalReferences,
      });
      if (!canonical.normalizedPrimaryAddress) {
        throw new BadRequestException({
          errorCode: 'INVALID_PRIMARY_ADDRESS',
          message: 'La dirección principal debe contener texto válido.',
        });
      }

      const row = await tx.location.update({
        where: { id: existing.id },
        data: {
          neighborhoodId: nextNeighborhoodId,
          primaryAddress: nextPrimaryAddress,
          additionalReferences: nextAdditionalReferences,
          normalizedPrimaryAddress: canonical.normalizedPrimaryAddress,
          normalizedReferences: canonical.normalizedReferences,
          searchTextCanonical: canonical.searchTextCanonical,
          latitude: coords.latitude,
          longitude: coords.longitude,
          ...(dto.contactName !== undefined ? { contactName: dto.contactName } : {}),
          ...(contactPhone !== undefined ? { contactPhone } : {}),
          ...(dto.contactRole !== undefined ? { contactRole: dto.contactRole } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
        },
        select: LOCATION_SELECT,
      });

      const beforeView = this.mapLocation(existing);
      const afterView = this.mapLocation(row);

      await this.audit.record(
        {
          establishmentId,
          actorUserId: actor.id,
          actorRole: actor.role,
          module: 'customers-locations',
          entityType: 'location',
          entityId: afterView.id,
          action: 'LOCATION_UPDATED',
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

    return { data: updated };
  }

  async merge(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: MergeLocationsDto,
    rawIdempotencyKey: string | undefined,
    meta: CustomersLocationsRequestMeta,
  ) {
    if (dto.sourceLocationId === dto.targetLocationId) {
      throw new BadRequestException({
        errorCode: 'SAME_LOCATION_MERGE',
        message: 'La ubicación origen y la ubicación destino deben ser distintas.',
      });
    }

    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    return this.idempotency.execute<MergeLocationsResult>({
      operationKey: 'POST:/locations/merge',
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        sourceLocationId: dto.sourceLocationId,
        targetLocationId: dto.targetLocationId,
        reason: dto.reason,
      },
      responseStatus: 200,
      resourceType: 'location',
      resourceId: dto.sourceLocationId,
      execute: async (tx) => {
        // Bloqueo determinista ordenado por UUID para evitar deadlocks en fusiones concurrentes
        const sortedIds = [dto.sourceLocationId, dto.targetLocationId].sort();
        await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id
          FROM locations
          WHERE establishment_id = CAST(${establishmentId} AS uuid)
            AND id IN (CAST(${sortedIds[0]} AS uuid), CAST(${sortedIds[1]} AS uuid))
          ORDER BY id ASC
          FOR UPDATE
        `;

        const [sourceBefore, targetBefore] = await Promise.all([
          tx.location.findFirst({
            where: { id: dto.sourceLocationId, establishmentId },
            select: LOCATION_SELECT,
          }),
          tx.location.findFirst({
            where: { id: dto.targetLocationId, establishmentId },
            select: LOCATION_SELECT,
          }),
        ]);

        if (!sourceBefore || !targetBefore) {
          throw new NotFoundException({
            errorCode: 'LOCATION_NOT_FOUND',
            message:
              'Una o ambas ubicaciones no existen dentro de este establecimiento.',
          });
        }

        if (
          sourceBefore.status === LocationStatus.MERGED ||
          targetBefore.status === LocationStatus.MERGED
        ) {
          throw new ConflictException({
            errorCode: 'LOCATION_ALREADY_MERGED',
            message:
              'No se puede ejecutar la fusión porque la ubicación origen o destino ya fue fusionada previamente.',
          });
        }

        if (targetBefore.status !== LocationStatus.ACTIVE) {
          throw new ConflictException({
            errorCode: 'TARGET_LOCATION_INACTIVE',
            message: 'La ubicación destino debe encontrarse en estado ACTIVE.',
          });
        }

        // Trasladar asociaciones N:M sin borrado físico ni duplicados, respetando uq_customer_locations_primary_per_customer
        const sourceLinks = await tx.customerLocation.findMany({
          where: { establishmentId, locationId: sourceBefore.id },
          orderBy: { createdAt: 'asc' },
        });

        let transferredLinksCount = 0;
        let deduplicatedLinksCount = 0;

        for (const srcLink of sourceLinks) {
          if (!srcLink.isActive) {
            continue;
          }

          const existingTargetLink = await tx.customerLocation.findUnique({
            where: {
              establishmentId_customerId_locationId: {
                establishmentId,
                customerId: srcLink.customerId,
                locationId: targetBefore.id,
              },
            },
          });

          if (!existingTargetLink) {
            // Mover el vínculo directamente hacia targetLocation sin tocar su isPrimary
            await tx.customerLocation.update({
              where: { id: srcLink.id },
              data: { locationId: targetBefore.id },
            });
            transferredLinksCount += 1;
          } else {
            // Desactivar primero el vínculo en origen (sin borrado físico) para liberar restricción de principal
            await tx.customerLocation.update({
              where: { id: srcLink.id },
              data: { isActive: false, isPrimary: false },
            });

            const otherPrimary = await tx.customerLocation.findFirst({
              where: {
                establishmentId,
                customerId: srcLink.customerId,
                isActive: true,
                isPrimary: true,
                locationId: { not: targetBefore.id },
              },
              select: { id: true },
            });

            const shouldBePrimary =
              (srcLink.isPrimary || existingTargetLink.isPrimary) &&
              !otherPrimary;

            await tx.customerLocation.update({
              where: { id: existingTargetLink.id },
              data: {
                isActive: true,
                isPrimary: shouldBePrimary,
                operationalAlias:
                  existingTargetLink.operationalAlias ?? srcLink.operationalAlias,
              },
            });
            deduplicatedLinksCount += 1;
          }
        }

        const affectedOrdersCount = await tx.order.count({
          where: { establishmentId, locationId: sourceBefore.id },
        });

        const mergedAt = new Date();
        const sourceAfter = await tx.location.update({
          where: { id: sourceBefore.id },
          data: {
            status: LocationStatus.MERGED,
            mergedIntoLocationId: targetBefore.id,
            mergedByUserId: actor.id,
            mergedAt,
          },
          select: LOCATION_SELECT,
        });

        const targetAfter = await tx.location.findUniqueOrThrow({
          where: { id: targetBefore.id },
          select: LOCATION_SELECT,
        });

        const sourceAfterView = this.mapLocation(sourceAfter);
        const targetAfterView = this.mapLocation(targetAfter);

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'customers-locations',
            entityType: 'location',
            entityId: sourceAfterView.id,
            action: 'LOCATION_MERGED',
            beforeData: {
              source: this.toAuditSnapshot(this.mapLocation(sourceBefore)),
              target: this.toAuditSnapshot(this.mapLocation(targetBefore)),
            },
            afterData: {
              source: this.toAuditSnapshot(sourceAfterView),
              target: this.toAuditSnapshot(targetAfterView),
            },
            metadata: {
              sourceLocationId: sourceAfterView.id,
              targetLocationId: targetAfterView.id,
              reason: dto.reason,
              transferredLinksCount,
              deduplicatedLinksCount,
              affectedOrdersCount,
              result: 'SUCCESS',
              ip: meta.ipAddress,
              userAgent: meta.userAgent,
            },
            requestId: meta.requestId,
          },
          tx,
        );

        return {
          sourceLocation: sourceAfterView,
          targetLocation: targetAfterView,
          reason: dto.reason,
          transferredLinksCount,
          deduplicatedLinksCount,
          affectedOrdersCount,
        };
      },
      sanitizeForReplay: (result) => result,
    });
  }

  private async evaluateMatchCandidates(
    tx: Prisma.TransactionClient,
    establishmentId: string,
    input: {
      normalizedPhone: string | null;
      neighborhoodId: string | null;
      primaryAddress: string | null;
      additionalReferences: string | null;
      latitude: Prisma.Decimal | null;
      longitude: Prisma.Decimal | null;
      limit: number;
    },
  ): Promise<MatchSearchResponseData> {
    const settings = await tx.establishmentSetting.findUnique({
      where: { establishmentId },
      select: {
        locationProbableThreshold: true,
        locationSuggestedThreshold: true,
      },
    });

    const probableThreshold = settings
      ? Number(settings.locationProbableThreshold.toFixed(4))
      : DEFAULT_PROBABLE_THRESHOLD;
    const suggestedThreshold = settings
      ? Number(settings.locationSuggestedThreshold.toFixed(4))
      : DEFAULT_SUGGESTED_THRESHOLD;

    let neighborhoodName: string | null = null;
    if (input.neighborhoodId) {
      const nb = await tx.neighborhood.findFirst({
        where: { id: input.neighborhoodId, establishmentId },
        select: { id: true, name: true },
      });
      if (!nb) {
        throw new NotFoundException({
          errorCode: 'NEIGHBORHOOD_NOT_FOUND',
          message: 'El barrio indicado no existe en este establecimiento.',
        });
      }
      neighborhoodName = nb.name;
    }

    // Señal 1: Teléfono normalizado
    const matchedCustomers: MatchSearchResponseData['matchedCustomers'] = [];
    const phoneLocationIdSet = new Set<string>();

    if (input.normalizedPhone) {
      const phoneRows = await tx.customerPhone.findMany({
        where: {
          establishmentId,
          normalizedPhone: input.normalizedPhone,
          isActive: true,
          customer: { isActive: true },
        },
        select: {
          normalizedPhone: true,
          customer: {
            select: {
              id: true,
              customerCode: true,
              fullName: true,
              customerLocations: {
                where: {
                  isActive: true,
                  location: { status: LocationStatus.ACTIVE },
                },
                select: { locationId: true },
              },
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      });

      const seenCustomerIds = new Set<string>();
      for (const row of phoneRows) {
        if (!seenCustomerIds.has(row.customer.id)) {
          seenCustomerIds.add(row.customer.id);
          matchedCustomers.push({
            customerId: row.customer.id,
            customerCode: row.customer.customerCode,
            fullName: row.customer.fullName,
            phone: row.normalizedPhone,
          });
        }
        for (const cl of row.customer.customerLocations) {
          phoneLocationIdSet.add(cl.locationId);
        }
      }
    }

    const phoneLocationIds = Array.from(phoneLocationIdSet);
    const sharedPhoneWarning = matchedCustomers.length > 1;

    // Señal 2 y 3: Normalización + diccionario cardinal + pg_trgm + unaccent (parametrizado)
    const canonical = buildLocationCanonicalFields({
      neighborhoodName,
      primaryAddress: input.primaryAddress ?? '',
      additionalReferences: input.additionalReferences,
    });
    const queryPrimary = canonical.normalizedPrimaryAddress;
    const queryCanonical = canonical.searchTextCanonical;
    const hasTextQuery = queryCanonical.length > 0 || queryPrimary.length > 0;

    let rawCandidates: RawCandidateRow[] = [];

    if (hasTextQuery) {
      // Ajustar pg_trgm.similarity_threshold de forma local a la transacción para que el índice GIN recupere candidatos
      const pgTrgmFloor = Math.max(
        0.15,
        Math.min(suggestedThreshold - 0.15, 0.3),
      ).toFixed(4);
      await tx.$executeRaw`
        SELECT set_config('pg_trgm.similarity_threshold', ${pgTrgmFloor}, true)
      `;

      const minSimilarityFloor = Math.max(0.15, suggestedThreshold - 0.15);

      if (phoneLocationIds.length > 0) {
        rawCandidates = await tx.$queryRaw<RawCandidateRow[]>`
          SELECT
            l.id,
            l.neighborhood_id,
            l.latitude,
            l.longitude,
            similarity(unaccent(l.search_text_canonical), unaccent(${queryCanonical}))::float8 AS canonical_sim,
            CASE
              WHEN ${queryPrimary} <> '' THEN similarity(unaccent(l.normalized_primary_address), unaccent(${queryPrimary}))::float8
              ELSE 0::float8
            END AS primary_sim,
            CASE
              WHEN ${queryPrimary} <> '' AND unaccent(l.normalized_primary_address) = unaccent(${queryPrimary}) THEN true
              ELSE false
            END AS exact_primary
          FROM locations l
          WHERE l.establishment_id = CAST(${establishmentId} AS uuid)
            AND l.status = 'ACTIVE'::"LocationStatus"
            AND (
              l.id = ANY(CAST(${phoneLocationIds} AS uuid[]))
              OR l.search_text_canonical % unaccent(${queryCanonical})
              OR similarity(unaccent(l.search_text_canonical), unaccent(${queryCanonical})) >= ${minSimilarityFloor}
              OR (
                ${queryPrimary} <> ''
                AND (
                  similarity(unaccent(l.normalized_primary_address), unaccent(${queryPrimary})) >= ${minSimilarityFloor}
                  OR unaccent(l.normalized_primary_address) = unaccent(${queryPrimary})
                )
              )
            )
          ORDER BY GREATEST(
            similarity(unaccent(l.search_text_canonical), unaccent(${queryCanonical})),
            CASE
              WHEN ${queryPrimary} <> '' THEN similarity(unaccent(l.normalized_primary_address), unaccent(${queryPrimary}))
              ELSE 0
            END
          ) DESC
          LIMIT 50
        `;
      } else {
        rawCandidates = await tx.$queryRaw<RawCandidateRow[]>`
          SELECT
            l.id,
            l.neighborhood_id,
            l.latitude,
            l.longitude,
            similarity(unaccent(l.search_text_canonical), unaccent(${queryCanonical}))::float8 AS canonical_sim,
            CASE
              WHEN ${queryPrimary} <> '' THEN similarity(unaccent(l.normalized_primary_address), unaccent(${queryPrimary}))::float8
              ELSE 0::float8
            END AS primary_sim,
            CASE
              WHEN ${queryPrimary} <> '' AND unaccent(l.normalized_primary_address) = unaccent(${queryPrimary}) THEN true
              ELSE false
            END AS exact_primary
          FROM locations l
          WHERE l.establishment_id = CAST(${establishmentId} AS uuid)
            AND l.status = 'ACTIVE'::"LocationStatus"
            AND (
              l.search_text_canonical % unaccent(${queryCanonical})
              OR similarity(unaccent(l.search_text_canonical), unaccent(${queryCanonical})) >= ${minSimilarityFloor}
              OR (
                ${queryPrimary} <> ''
                AND (
                  similarity(unaccent(l.normalized_primary_address), unaccent(${queryPrimary})) >= ${minSimilarityFloor}
                  OR unaccent(l.normalized_primary_address) = unaccent(${queryPrimary})
                )
              )
            )
          ORDER BY GREATEST(
            similarity(unaccent(l.search_text_canonical), unaccent(${queryCanonical})),
            CASE
              WHEN ${queryPrimary} <> '' THEN similarity(unaccent(l.normalized_primary_address), unaccent(${queryPrimary}))
              ELSE 0
            END
          ) DESC
          LIMIT 50
        `;
      }
    } else if (phoneLocationIds.length > 0) {
      rawCandidates = await tx.$queryRaw<RawCandidateRow[]>`
        SELECT
          l.id,
          l.neighborhood_id,
          l.latitude,
          l.longitude,
          1::float8 AS canonical_sim,
          1::float8 AS primary_sim,
          true AS exact_primary
        FROM locations l
        WHERE l.establishment_id = CAST(${establishmentId} AS uuid)
          AND l.status = 'ACTIVE'::"LocationStatus"
          AND l.id = ANY(CAST(${phoneLocationIds} AS uuid[]))
        LIMIT 50
      `;
    }

    const scoredList: Array<{
      id: string;
      score: number;
      matchLevel: Exclude<LocationMatchLevel, 'SIN_COINCIDENCIA'>;
      matchedByPhone: boolean;
    }> = [];

    for (const row of rawCandidates) {
      const matchedByPhone = phoneLocationIdSet.has(row.id);

      if (!hasTextQuery) {
        scoredList.push({
          id: row.id,
          score: 1,
          matchLevel: 'EXACTA',
          matchedByPhone: true,
        });
        continue;
      }

      const sameNeighborhood =
        input.neighborhoodId !== null &&
        row.neighborhood_id !== null &&
        row.neighborhood_id === input.neighborhoodId;
      const differentNeighborhood =
        input.neighborhoodId !== null &&
        row.neighborhood_id !== null &&
        row.neighborhood_id !== input.neighborhoodId;

      if (row.exact_primary && !differentNeighborhood) {
        scoredList.push({
          id: row.id,
          score: 1,
          matchLevel: 'EXACTA',
          matchedByPhone,
        });
        continue;
      }

      const textScore = Math.max(row.primary_sim, row.canonical_sim);
      let adjusted = textScore;
      if (sameNeighborhood) adjusted += 0.05;
      if (differentNeighborhood) adjusted -= 0.08;
      if (matchedByPhone) adjusted += 0.08;

      if (
        input.latitude !== null &&
        input.longitude !== null &&
        row.latitude !== null &&
        row.longitude !== null
      ) {
        const distMeters = this.haversineMeters(
          Number(input.latitude),
          Number(input.longitude),
          Number(row.latitude),
          Number(row.longitude),
        );
        if (distMeters <= 150) {
          adjusted += 0.05;
        }
      }

      const clamped = Math.max(0, Math.min(0.9999, adjusted));
      const score = Number(clamped.toFixed(4));

      if (score >= probableThreshold) {
        scoredList.push({
          id: row.id,
          score,
          matchLevel: 'PROBABLE',
          matchedByPhone,
        });
      } else if (score >= suggestedThreshold || matchedByPhone) {
        scoredList.push({
          id: row.id,
          score,
          matchLevel: 'SUGERIDA',
          matchedByPhone,
        });
      }
    }

    scoredList.sort((a, b) => b.score - a.score);
    const topScored = scoredList.slice(0, input.limit);

    if (topScored.length === 0) {
      return {
        sharedPhoneWarning,
        matchedCustomers,
        thresholdsApplied: {
          probable: probableThreshold.toFixed(4),
          suggested: suggestedThreshold.toFixed(4),
        },
        overallMatchLevel: 'SIN_COINCIDENCIA',
        candidates: [],
      };
    }

    const hydratedRows = await tx.location.findMany({
      where: {
        establishmentId,
        id: { in: topScored.map((item) => item.id) },
      },
      select: LOCATION_SELECT,
    });
    const byId = new Map(hydratedRows.map((loc) => [loc.id, loc]));

    const candidates: MatchCandidateView[] = [];
    for (const item of topScored) {
      const loc = byId.get(item.id);
      if (!loc) continue;
      const mapped = this.mapLocation(loc);
      candidates.push({
        locationId: mapped.id,
        locationCode: mapped.locationCode,
        neighborhoodId: mapped.neighborhoodId,
        neighborhoodName: mapped.neighborhood?.name ?? null,
        primaryAddress: mapped.primaryAddress,
        additionalReferences: mapped.additionalReferences,
        latitude: mapped.latitude,
        longitude: mapped.longitude,
        score: item.score,
        matchLevel: item.matchLevel,
        requiresExplicitConfirmation: true,
        matchedByPhone: item.matchedByPhone,
        associatedCustomers: mapped.associatedCustomers,
      });
    }

    let overallMatchLevel: LocationMatchLevel = 'SIN_COINCIDENCIA';
    if (candidates.some((c) => c.matchLevel === 'EXACTA')) {
      overallMatchLevel = 'EXACTA';
    } else if (candidates.some((c) => c.matchLevel === 'PROBABLE')) {
      overallMatchLevel = 'PROBABLE';
    } else if (candidates.length > 0) {
      overallMatchLevel = 'SUGERIDA';
    }

    return {
      sharedPhoneWarning,
      matchedCustomers,
      thresholdsApplied: {
        probable: probableThreshold.toFixed(4),
        suggested: suggestedThreshold.toFixed(4),
      },
      overallMatchLevel,
      candidates,
    };
  }

  private parseOptionalCoordinates(
    rawLat?: string | null,
    rawLon?: string | null,
  ): { latitude: Prisma.Decimal | null; longitude: Prisma.Decimal | null } {
    const hasLat = rawLat !== undefined && rawLat !== null && rawLat !== '';
    const hasLon = rawLon !== undefined && rawLon !== null && rawLon !== '';

    if (hasLat !== hasLon) {
      throw new BadRequestException({
        errorCode: 'INVALID_COORDINATES',
        message: 'Debes proporcionar tanto latitud como longitud juntas, o dejar ambas vacías.',
      });
    }

    if (!hasLat || !hasLon) {
      return { latitude: null, longitude: null };
    }

    const latitude = new Prisma.Decimal(rawLat!);
    const longitude = new Prisma.Decimal(rawLon!);

    if (latitude.lt(-90) || latitude.gt(90) || longitude.lt(-180) || longitude.gt(180)) {
      throw new BadRequestException({
        errorCode: 'INVALID_COORDINATES',
        message: 'Las coordenadas GPS están fuera de rango válido (latitud -90..90, longitud -180..180).',
      });
    }

    return { latitude, longitude };
  }

  private haversineMeters(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number,
  ): number {
    const R = 6_371_000;
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  private async generateNextLocationCode(
    tx: Prisma.TransactionClient,
    establishmentId: string,
  ): Promise<string> {
    await tx.$executeRaw`
      SELECT pg_advisory_xact_lock(
        hashtext('cge_location_code_seq'),
        hashtext(${establishmentId})
      )
    `;

    const existing = await tx.location.findMany({
      where: { establishmentId },
      select: { locationCode: true },
    });

    let maxNum = 0;
    for (const row of existing) {
      const m = /^LOC-(\d+)$/i.exec(row.locationCode);
      if (m) {
        const n = Number(m[1]);
        if (n > maxNum) maxNum = n;
      }
    }
    return `LOC-${String(maxNum + 1).padStart(4, '0')}`;
  }

  private mapLocation(row: SelectedLocation): LocationView {
    return {
      id: row.id,
      locationCode: row.locationCode,
      neighborhoodId: row.neighborhoodId,
      neighborhood: row.neighborhood,
      primaryAddress: row.primaryAddress,
      additionalReferences: row.additionalReferences,
      normalizedPrimaryAddress: row.normalizedPrimaryAddress,
      normalizedReferences: row.normalizedReferences,
      searchTextCanonical: row.searchTextCanonical,
      latitude: row.latitude ? row.latitude.toFixed(6) : null,
      longitude: row.longitude ? row.longitude.toFixed(6) : null,
      contactName: row.contactName,
      contactPhone: row.contactPhone,
      contactRole: row.contactRole,
      status: row.status,
      mergedIntoLocationId: row.mergedIntoLocationId,
      mergedIntoLocation: row.mergedIntoLocation,
      mergedByUser: row.mergedByUser,
      mergedAt: row.mergedAt,
      associatedCustomers: row.customerLocations.map((cl) => ({
        customerId: cl.customer.id,
        customerCode: cl.customer.customerCode,
        fullName: cl.customer.fullName,
        primaryPhone: cl.customer.phones[0]?.normalizedPhone ?? null,
        roleInLocation: cl.roleInLocation,
        operationalAlias: cl.operationalAlias,
        isPrimary: cl.isPrimary,
      })),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private toAuditSnapshot(loc: LocationView): Prisma.InputJsonValue {
    return {
      id: loc.id,
      locationCode: loc.locationCode,
      neighborhoodId: loc.neighborhoodId,
      primaryAddress: loc.primaryAddress,
      additionalReferences: loc.additionalReferences,
      normalizedPrimaryAddress: loc.normalizedPrimaryAddress,
      normalizedReferences: loc.normalizedReferences,
      latitude: loc.latitude,
      longitude: loc.longitude,
      contactName: loc.contactName,
      contactPhone: loc.contactPhone,
      contactRole: loc.contactRole,
      status: loc.status,
      mergedIntoLocationId: loc.mergedIntoLocationId,
    };
  }
}
