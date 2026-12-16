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
  CreateNeighborhoodDto,
  ListNeighborhoodsQueryDto,
  UpdateNeighborhoodDto,
} from './dto/neighborhood.dto';
import {
  buildLocationCanonicalFields,
  normalizeNeighborhoodName,
} from './utils/ni-normalizer.util';

export interface CustomersLocationsRequestMeta {
  requestId: string;
  ipAddress?: string;
  userAgent?: string;
}

const NEIGHBORHOOD_SELECT = {
  id: true,
  name: true,
  normalizedName: true,
  municipality: true,
  aliases: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  _count: {
    select: {
      locations: {
        where: { status: 'ACTIVE' },
      },
    },
  },
} satisfies Prisma.NeighborhoodSelect;

type SelectedNeighborhood = Prisma.NeighborhoodGetPayload<{
  select: typeof NEIGHBORHOOD_SELECT;
}>;

export interface NeighborhoodView {
  id: string;
  name: string;
  normalizedName: string;
  municipality: string;
  aliases: string[];
  isActive: boolean;
  activeLocationsCount: number;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class NeighborhoodsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
  ) {}

  async list(establishmentId: string, query: ListNeighborhoodsQueryDto) {
    const andConditions: Prisma.NeighborhoodWhereInput[] = [{ establishmentId }];

    if (query.isActive !== undefined) {
      andConditions.push({ isActive: query.isActive });
    }

    if (query.search) {
      const normalized = normalizeNeighborhoodName(query.search);
      const searchOr: Prisma.NeighborhoodWhereInput[] = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { municipality: { contains: query.search, mode: 'insensitive' } },
      ];
      if (normalized) {
        searchOr.push({ normalizedName: { contains: normalized } });
      }
      // También buscar en aliases[] mediante consulta auxiliar parametrizada
      const aliasMatchedIds = await this.findNeighborhoodIdsByAlias(
        establishmentId,
        query.search,
      );
      if (aliasMatchedIds.length > 0) {
        searchOr.push({ id: { in: aliasMatchedIds } });
      }
      andConditions.push({ OR: searchOr });
    }

    const where: Prisma.NeighborhoodWhereInput = { AND: andConditions };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.neighborhood.count({ where }),
      this.prisma.neighborhood.findMany({
        where,
        select: NEIGHBORHOOD_SELECT,
        orderBy: [{ name: query.sortOrder }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);

    return {
      data: rows.map((row) => this.mapNeighborhood(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async create(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: CreateNeighborhoodDto,
    rawIdempotencyKey: string | undefined,
    meta: CustomersLocationsRequestMeta,
  ) {
    const normalizedName = normalizeNeighborhoodName(dto.name);
    if (!normalizedName) {
      throw new BadRequestException({
        errorCode: 'INVALID_NEIGHBORHOOD_NAME',
        message: 'El nombre del barrio debe contener caracteres válidos.',
      });
    }

    const aliases = this.cleanAliases(dto.aliases);
    const municipality = dto.municipality ?? 'León';
    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    try {
      const execution = await this.idempotency.execute<NeighborhoodView>({
        operationKey: 'POST:/neighborhoods',
        establishmentId,
        actorUserId: actor.id,
        idempotencyKey,
        requestPayload: {
          name: dto.name,
          municipality,
          aliases,
        },
        responseStatus: 201,
        resourceType: 'neighborhood',
        execute: async (tx) => {
          const existing = await tx.neighborhood.findUnique({
            where: {
              establishmentId_normalizedName: {
                establishmentId,
                normalizedName,
              },
            },
            select: { id: true },
          });
          if (existing) {
            throw new ConflictException({
              errorCode: 'NEIGHBORHOOD_ALREADY_EXISTS',
              message: `Ya existe un barrio equivalente a "${dto.name}" en este establecimiento.`,
            });
          }

          const created = await tx.neighborhood.create({
            data: {
              establishmentId,
              name: dto.name,
              normalizedName,
              municipality,
              aliases,
              isActive: true,
            },
            select: NEIGHBORHOOD_SELECT,
          });
          const mapped = this.mapNeighborhood(created);

          await this.audit.record(
            {
              establishmentId,
              actorUserId: actor.id,
              actorRole: actor.role,
              module: 'customers-locations',
              entityType: 'neighborhood',
              entityId: mapped.id,
              action: 'NEIGHBORHOOD_CREATED',
              afterData: this.toAuditSnapshot(mapped),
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

      return execution;
    } catch (error) {
      this.rethrowUniqueConflict(error, dto.name);
    }
  }

  async update(
    actor: AuthenticatedUser,
    establishmentId: string,
    neighborhoodId: string,
    dto: UpdateNeighborhoodDto,
    meta: CustomersLocationsRequestMeta,
  ) {
    if (
      dto.name === undefined &&
      dto.municipality === undefined &&
      dto.aliases === undefined &&
      dto.isActive === undefined
    ) {
      throw new BadRequestException({
        errorCode: 'EMPTY_UPDATE_PAYLOAD',
        message: 'Debes enviar al menos un campo válido para actualizar el barrio.',
      });
    }

    const nextNormalizedName =
      dto.name !== undefined ? normalizeNeighborhoodName(dto.name) : undefined;
    if (dto.name !== undefined && !nextNormalizedName) {
      throw new BadRequestException({
        errorCode: 'INVALID_NEIGHBORHOOD_NAME',
        message: 'El nombre del barrio debe contener caracteres válidos.',
      });
    }
    const cleanedAliases =
      dto.aliases !== undefined ? this.cleanAliases(dto.aliases) : undefined;

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const existing = await tx.neighborhood.findFirst({
          where: { id: neighborhoodId, establishmentId },
          select: NEIGHBORHOOD_SELECT,
        });
        if (!existing) {
          throw new NotFoundException({
            errorCode: 'NEIGHBORHOOD_NOT_FOUND',
            message: 'El barrio solicitado no existe en este establecimiento.',
          });
        }

        if (
          nextNormalizedName &&
          nextNormalizedName !== existing.normalizedName
        ) {
          const duplicate = await tx.neighborhood.findUnique({
            where: {
              establishmentId_normalizedName: {
                establishmentId,
                normalizedName: nextNormalizedName,
              },
            },
            select: { id: true },
          });
          if (duplicate && duplicate.id !== existing.id) {
            throw new ConflictException({
              errorCode: 'NEIGHBORHOOD_ALREADY_EXISTS',
              message: `Ya existe un barrio equivalente a "${dto.name}" en este establecimiento.`,
            });
          }
        }

        const row = await tx.neighborhood.update({
          where: { id: existing.id },
          data: {
            ...(dto.name !== undefined
              ? { name: dto.name, normalizedName: nextNormalizedName }
              : {}),
            ...(dto.municipality !== undefined
              ? { municipality: dto.municipality }
              : {}),
            ...(cleanedAliases !== undefined ? { aliases: cleanedAliases } : {}),
            ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          },
          select: NEIGHBORHOOD_SELECT,
        });

        // Si cambió el nombre normalizado del barrio, sincronizar search_text_canonical en ubicaciones vinculadas
        if (
          nextNormalizedName &&
          nextNormalizedName !== existing.normalizedName
        ) {
          const linkedLocations = await tx.location.findMany({
            where: { establishmentId, neighborhoodId: existing.id },
            select: {
              id: true,
              primaryAddress: true,
              additionalReferences: true,
            },
          });
          for (const loc of linkedLocations) {
            const canonical = buildLocationCanonicalFields({
              neighborhoodName: row.name,
              primaryAddress: loc.primaryAddress,
              additionalReferences: loc.additionalReferences,
            });
            await tx.location.update({
              where: { id: loc.id },
              data: {
                searchTextCanonical: canonical.searchTextCanonical,
              },
            });
          }
        }

        const beforeView = this.mapNeighborhood(existing);
        const afterView = this.mapNeighborhood(row);

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'customers-locations',
            entityType: 'neighborhood',
            entityId: afterView.id,
            action: 'NEIGHBORHOOD_UPDATED',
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
    } catch (error) {
      this.rethrowUniqueConflict(error, dto.name ?? '');
    }
  }

  private async findNeighborhoodIdsByAlias(
    establishmentId: string,
    search: string,
  ): Promise<string[]> {
    const pattern = `%${normalizeNeighborhoodName(search)}%`;
    if (pattern === '%%') return [];
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
      SELECT n.id
      FROM neighborhoods n
      WHERE n.establishment_id = CAST(${establishmentId} AS uuid)
        AND EXISTS (
          SELECT 1
          FROM unnest(n.aliases) AS a
          WHERE lower(unaccent(a)) LIKE ${pattern}
        )
    `;
    return rows.map((r) => r.id);
  }

  private cleanAliases(raw?: string[]): string[] {
    if (!raw || raw.length === 0) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of raw) {
      const trimmed = item.trim();
      if (!trimmed) continue;
      const key = normalizeNeighborhoodName(trimmed);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      result.push(trimmed);
    }
    return result;
  }

  private mapNeighborhood(row: SelectedNeighborhood): NeighborhoodView {
    return {
      id: row.id,
      name: row.name,
      normalizedName: row.normalizedName,
      municipality: row.municipality,
      aliases: row.aliases,
      isActive: row.isActive,
      activeLocationsCount: row._count.locations,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private toAuditSnapshot(n: NeighborhoodView): Prisma.InputJsonValue {
    return {
      id: n.id,
      name: n.name,
      normalizedName: n.normalizedName,
      municipality: n.municipality,
      aliases: n.aliases,
      isActive: n.isActive,
    };
  }

  private rethrowUniqueConflict(error: unknown, name: string): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictException({
        errorCode: 'NEIGHBORHOOD_ALREADY_EXISTS',
        message: `Ya existe un barrio equivalente a "${name}" en este establecimiento.`,
      });
    }
    throw error;
  }
}
