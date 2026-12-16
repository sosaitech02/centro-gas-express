import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../../common/types/auth.types';
import { parseExactDecimal } from '../../common/utils/decimal.util';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { ListVersionsQueryDto } from './dto/list-versions-query.dto';
import type { UpdateEstablishmentLogoDto } from './dto/update-establishment-logo.dto';
import type { VersionCommissionRuleDto } from './dto/version-commission-rule.dto';
import type { VersionExchangeRateDto } from './dto/version-exchange-rate.dto';

export interface SettingsRequestMeta {
  requestId: string;
  ipAddress?: string;
  userAgent?: string;
}

const ESTABLISHMENT_SELECT = {
  id: true,
  code: true,
  name: true,
  slug: true,
  logoAssetPath: true,
  isActive: true,
} satisfies Prisma.EstablishmentSelect;

const SETTINGS_BLOCK_SELECT = {
  defaultCurrency: true,
  updatedAt: true,
  updatedByUser: { select: { id: true, username: true, fullName: true } },
} satisfies Prisma.EstablishmentSettingSelect;

/**
 * Selección pública de la regla de comisión.
 * Deliberadamente NO incluye splitPolicy ni defaultTwoDriverWeights: el reparto
 * multi-motorizado permanece pendiente de decisión formal y no se expone.
 */
const COMMISSION_RULE_SELECT = {
  id: true,
  rate: true,
  effectiveFrom: true,
  effectiveTo: true,
  createdAt: true,
  createdByUser: { select: { id: true, username: true, fullName: true } },
} satisfies Prisma.CommissionRuleSelect;

const EXCHANGE_RATE_SELECT = {
  id: true,
  fromCurrency: true,
  toCurrency: true,
  rate: true,
  effectiveFrom: true,
  effectiveTo: true,
  createdAt: true,
  createdByUser: { select: { id: true, username: true, fullName: true } },
} satisfies Prisma.ExchangeRateSelect;

const DEFAULT_SPLIT_POLICY = 'EQUAL_50_50';
const DEFAULT_TWO_DRIVER_WEIGHTS = { PRINCIPAL: 0.5, SUPPORT: 0.5 };

@Injectable()
export class OrganizationSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listEstablishments(actor: AuthenticatedUser) {
    const rows = await this.prisma.establishment.findMany({
      where: { id: { in: actor.establishmentIds } },
      select: {
        ...ESTABLISHMENT_SELECT,
        organization: { select: { id: true, name: true } },
      },
      orderBy: { name: 'asc' },
    });
    return { data: rows };
  }

  async getSettings(establishmentId: string) {
    const [establishment, commissionRule, exchangeRate] = await this.prisma.$transaction([
      this.prisma.establishment.findUnique({
        where: { id: establishmentId },
        select: {
          ...ESTABLISHMENT_SELECT,
          settings: { select: SETTINGS_BLOCK_SELECT },
        },
      }),
      this.prisma.commissionRule.findFirst({
        where: { establishmentId, effectiveTo: null },
        select: COMMISSION_RULE_SELECT,
        orderBy: { effectiveFrom: 'desc' },
      }),
      this.prisma.exchangeRate.findFirst({
        where: {
          establishmentId,
          fromCurrency: 'USD',
          toCurrency: 'NIO',
          effectiveTo: null,
        },
        select: EXCHANGE_RATE_SELECT,
        orderBy: { effectiveFrom: 'desc' },
      }),
    ]);

    if (!establishment) {
      throw new NotFoundException({
        errorCode: 'ESTABLISHMENT_NOT_FOUND',
        message: 'El establecimiento solicitado no existe.',
      });
    }

    return {
      data: {
        establishment: {
          id: establishment.id,
          code: establishment.code,
          name: establishment.name,
          slug: establishment.slug,
          logoAssetPath: establishment.logoAssetPath,
          isActive: establishment.isActive,
        },
        general: establishment.settings
          ? {
              defaultCurrency: establishment.settings.defaultCurrency,
              updatedAt: establishment.settings.updatedAt,
              updatedBy: establishment.settings.updatedByUser,
            }
          : null,
        commissionRule,
        exchangeRate,
      },
    };
  }

  async listCommissionRules(establishmentId: string, query: ListVersionsQueryDto) {
    const where: Prisma.CommissionRuleWhereInput = { establishmentId };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.commissionRule.count({ where }),
      this.prisma.commissionRule.findMany({
        where,
        select: COMMISSION_RULE_SELECT,
        orderBy: [{ effectiveFrom: query.sortOrder }, { id: query.sortOrder }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);

    return {
      data: rows,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async versionCommissionRule(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: VersionCommissionRuleDto,
    meta: SettingsRequestMeta,
  ) {
    const rate = parseExactDecimal(dto.rate, {
      field: 'rate',
      errorCode: 'INVALID_COMMISSION_RATE',
      maxScale: 4,
      min: '0',
      max: '1',
    });

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        // Bloqueo determinista sobre una fila padre que SIEMPRE existe.
        // Protege la creación concurrente incluso cuando todavía no hay regla activa.
        await this.lockEstablishment(tx, establishmentId);

        const active = await tx.commissionRule.findFirst({
          where: { establishmentId, effectiveTo: null },
          orderBy: { effectiveFrom: 'desc' },
        });

        const now = new Date();
        if (active) {
          await tx.commissionRule.update({
            where: { id: active.id },
            data: { effectiveTo: now },
          });
        }

        const row = await tx.commissionRule.create({
          data: {
            establishmentId,
            rate,
            // DECISIÓN PENDIENTE: el reparto multi-motorizado no está aprobado.
            // El endpoint no lo acepta ni lo expone; se conserva la política vigente
            // sin alterarla para satisfacer las columnas obligatorias del esquema.
            splitPolicy: active?.splitPolicy ?? DEFAULT_SPLIT_POLICY,
            defaultTwoDriverWeights: (active?.defaultTwoDriverWeights ??
              DEFAULT_TWO_DRIVER_WEIGHTS) as Prisma.InputJsonValue,
            createdByUserId: actor.id,
          },
          select: COMMISSION_RULE_SELECT,
        });

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'organization-settings',
            entityType: 'commission_rule',
            entityId: row.id,
            action: 'COMMISSION_RULE_VERSIONED',
            beforeData: active
              ? {
                  rate: active.rate.toString(),
                  effectiveFrom: active.effectiveFrom.toISOString(),
                  effectiveTo: null,
                }
              : undefined,
            afterData: {
              rate: row.rate.toString(),
              effectiveFrom: row.effectiveFrom.toISOString(),
              effectiveTo: null,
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

      return { data: created };
    } catch (error) {
      this.rethrowVersionConflict(
        error,
        'COMMISSION_RULE_CONFLICT',
        'Otra vigencia de comisión fue registrada simultáneamente. Recarga e intenta de nuevo.',
      );
    }
  }

  async listExchangeRates(establishmentId: string, query: ListVersionsQueryDto) {
    const where: Prisma.ExchangeRateWhereInput = {
      establishmentId,
      fromCurrency: 'USD',
      toCurrency: 'NIO',
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.exchangeRate.count({ where }),
      this.prisma.exchangeRate.findMany({
        where,
        select: EXCHANGE_RATE_SELECT,
        orderBy: [{ effectiveFrom: query.sortOrder }, { id: query.sortOrder }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);

    return {
      data: rows,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async versionExchangeRate(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: VersionExchangeRateDto,
    meta: SettingsRequestMeta,
  ) {
    const rate = parseExactDecimal(dto.rate, {
      field: 'rate',
      errorCode: 'INVALID_EXCHANGE_RATE',
      maxScale: 4,
      min: '0.0001',
      max: '999999.9999',
    });

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        await this.lockEstablishment(tx, establishmentId);

        const active = await tx.exchangeRate.findFirst({
          where: {
            establishmentId,
            fromCurrency: 'USD',
            toCurrency: 'NIO',
            effectiveTo: null,
          },
          orderBy: { effectiveFrom: 'desc' },
        });

        const now = new Date();
        if (active) {
          await tx.exchangeRate.update({
            where: { id: active.id },
            data: { effectiveTo: now },
          });
        }

        const row = await tx.exchangeRate.create({
          data: {
            establishmentId,
            fromCurrency: 'USD',
            toCurrency: 'NIO',
            rate,
            createdByUserId: actor.id,
          },
          select: EXCHANGE_RATE_SELECT,
        });

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'organization-settings',
            entityType: 'exchange_rate',
            entityId: row.id,
            action: 'EXCHANGE_RATE_VERSIONED',
            beforeData: active
              ? {
                  fromCurrency: active.fromCurrency,
                  toCurrency: active.toCurrency,
                  rate: active.rate.toString(),
                  effectiveFrom: active.effectiveFrom.toISOString(),
                  effectiveTo: null,
                }
              : undefined,
            afterData: {
              fromCurrency: row.fromCurrency,
              toCurrency: row.toCurrency,
              rate: row.rate.toString(),
              effectiveFrom: row.effectiveFrom.toISOString(),
              effectiveTo: null,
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

      return { data: created };
    } catch (error) {
      this.rethrowVersionConflict(
        error,
        'EXCHANGE_RATE_CONFLICT',
        'Otra tasa de cambio fue registrada simultáneamente. Recarga e intenta de nuevo.',
      );
    }
  }

  async updateEstablishmentLogo(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: UpdateEstablishmentLogoDto,
    meta: SettingsRequestMeta,
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const current = await tx.establishment.findUnique({
        where: { id: establishmentId },
        select: { id: true, logoAssetPath: true },
      });
      if (!current) {
        throw new NotFoundException({
          errorCode: 'ESTABLISHMENT_NOT_FOUND',
          message: 'El establecimiento solicitado no existe.',
        });
      }

      const row = await tx.establishment.update({
        where: { id: establishmentId },
        data: { logoAssetPath: dto.logoAssetPath },
        select: ESTABLISHMENT_SELECT,
      });

      await this.audit.record(
        {
          establishmentId,
          actorUserId: actor.id,
          actorRole: actor.role,
          module: 'organization-settings',
          entityType: 'establishment',
          entityId: establishmentId,
          action: 'SETTINGS_UPDATED',
          beforeData: { logoAssetPath: current.logoAssetPath },
          afterData: { logoAssetPath: row.logoAssetPath },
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

    return { data: updated };
  }

  private async lockEstablishment(
    tx: Prisma.TransactionClient,
    establishmentId: string,
  ): Promise<void> {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM establishments WHERE id = CAST(${establishmentId} AS uuid) FOR UPDATE
    `;
    if (rows.length === 0) {
      throw new NotFoundException({
        errorCode: 'ESTABLISHMENT_NOT_FOUND',
        message: 'El establecimiento solicitado no existe.',
      });
    }
  }

  private rethrowVersionConflict(
    error: unknown,
    errorCode: string,
    message: string,
  ): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === 'P2002' || error.code === 'P2034')
    ) {
      throw new ConflictException({ errorCode, message });
    }
    throw error;
  }
}