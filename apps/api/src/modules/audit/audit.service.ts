import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import type {
  AuditEventCategory,
  ListAuditLogsQueryDto,
} from './dto/list-audit-logs-query.dto';

export interface AuditRecordInput {
  establishmentId?: string | null;
  actorUserId?: string | null;
  actorRole: string;
  module: string;
  entityType: string;
  entityId?: string | null;
  action: string;
  beforeData?: Prisma.InputJsonValue;
  afterData?: Prisma.InputJsonValue;
  metadata?: Prisma.InputJsonValue;
  requestId: string;
}

export const SECURITY_AUDIT_ACTIONS: readonly string[] = [
  'SECURITY_PRIVILEGE_ESCALATION_BLOCKED',
  'LOGIN_FAILED',
  'REFRESH_TOKEN_REUSE_DETECTED',
  'USER_DEACTIVATED',
  'USER_PASSWORD_RESET',
  'PASSWORD_CHANGED',
];

const SENSITIVE_KEY_PATTERN =
  /(password|passwd|pwd|secret|token|hash|cvv|cvc|pan|authorization|cookie)/i;

const AUDIT_LOG_SELECT = {
  id: true,
  establishmentId: true,
  actorUserId: true,
  actorRole: true,
  module: true,
  entityType: true,
  entityId: true,
  action: true,
  beforeData: true,
  afterData: true,
  metadata: true,
  requestId: true,
  createdAt: true,
  actorUser: {
    select: {
      id: true,
      username: true,
      fullName: true,
      role: true,
    },
  },
  establishment: {
    select: {
      id: true,
      code: true,
      name: true,
    },
  },
} satisfies Prisma.AuditLogSelect;

/**
 * Servicio transversal append-only sobre audit_logs (RNF-AUD-01, RNF-DAT-03).
 * - Nunca expone operaciones de edición ni eliminación física.
 * - Sanitiza recursivamente claves sensibles antes de persistir o devolver JSON.
 * - Aísla estrictamente las consultas por establishmentId.
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(
    input: AuditRecordInput,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    await db.auditLog.create({
      data: {
        establishmentId: input.establishmentId ?? null,
        actorUserId: input.actorUserId ?? null,
        actorRole: input.actorRole,
        module: input.module,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        action: input.action,
        beforeData: this.sanitizeJson(input.beforeData),
        afterData: this.sanitizeJson(input.afterData),
        metadata: this.sanitizeJson(input.metadata),
        requestId: input.requestId.slice(0, 64),
      },
    });
  }

  async listLogs(establishmentId: string, query: ListAuditLogsQueryDto) {
    const andConditions: Prisma.AuditLogWhereInput[] = [
      // Aislamiento estricto por establecimiento
      { establishmentId },
    ];

    if (query.module) {
      andConditions.push({ module: query.module });
    }
    if (query.action) {
      andConditions.push({ action: query.action });
    }
    if (query.entityType) {
      andConditions.push({ entityType: query.entityType });
    }
    if (query.entityId) {
      andConditions.push({ entityId: query.entityId });
    }
    if (query.actorUserId) {
      andConditions.push({ actorUserId: query.actorUserId });
    }
    if (query.actorRole) {
      andConditions.push({ actorRole: query.actorRole });
    }

    if (query.category === 'SECURITY') {
      andConditions.push({ action: { in: [...SECURITY_AUDIT_ACTIONS] } });
    } else if (query.category === 'OPERATIONAL') {
      andConditions.push({ action: { notIn: [...SECURITY_AUDIT_ACTIONS] } });
    }

    const createdAtFilter: Prisma.DateTimeFilter = {};
    if (query.dateFrom) {
      createdAtFilter.gte = this.parseDateBoundary(query.dateFrom, 'start');
    }
    if (query.dateTo) {
      createdAtFilter.lte = this.parseDateBoundary(query.dateTo, 'end');
    }
    if (
      createdAtFilter.gte &&
      createdAtFilter.lte &&
      (createdAtFilter.gte as Date).getTime() > (createdAtFilter.lte as Date).getTime()
    ) {
      throw new BadRequestException({
        errorCode: 'INVALID_DATE_RANGE',
        message: 'dateFrom no puede ser posterior a dateTo.',
      });
    }
    if (createdAtFilter.gte || createdAtFilter.lte) {
      andConditions.push({ createdAt: createdAtFilter });
    }

    if (query.search) {
      const term = query.search;
      andConditions.push({
        OR: [
          { action: { contains: term, mode: 'insensitive' } },
          { module: { contains: term, mode: 'insensitive' } },
          { entityType: { contains: term, mode: 'insensitive' } },
          { requestId: { contains: term, mode: 'insensitive' } },
          {
            actorUser: {
              is: {
                OR: [
                  { username: { contains: term, mode: 'insensitive' } },
                  { fullName: { contains: term, mode: 'insensitive' } },
                ],
              },
            },
          },
        ],
      });
    }

    const where: Prisma.AuditLogWhereInput = { AND: andConditions };
    const skip = (query.page - 1) * query.limit;

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        select: AUDIT_LOG_SELECT,
        orderBy: [{ createdAt: query.sortOrder }, { id: query.sortOrder }],
        skip,
        take: query.limit,
      }),
    ]);

    return {
      data: rows.map((row) => {
        const category: AuditEventCategory = SECURITY_AUDIT_ACTIONS.includes(row.action)
          ? 'SECURITY'
          : 'OPERATIONAL';
        const metadataObj =
          row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
            ? (row.metadata as Record<string, unknown>)
            : null;
        const result =
          metadataObj && typeof metadataObj.result === 'string'
            ? metadataObj.result
            : null;

        return {
          id: row.id,
          createdAt: row.createdAt,
          category,
          module: row.module,
          action: row.action,
          entityType: row.entityType,
          entityId: row.entityId,
          actorUserId: row.actorUserId,
          actorRole: row.actorRole,
          actor: row.actorUser,
          establishmentId: row.establishmentId,
          establishment: row.establishment,
          result,
          requestId: row.requestId,
          beforeData: this.sanitizeOutputJson(row.beforeData),
          afterData: this.sanitizeOutputJson(row.afterData),
          metadata: this.sanitizeOutputJson(row.metadata),
        };
      }),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  private parseDateBoundary(raw: string, bound: 'start' | 'end'): Date {
    const trimmed = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return new Date(
        bound === 'start'
          ? `${trimmed}T00:00:00.000Z`
          : `${trimmed}T23:59:59.999Z`,
      );
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException({
        errorCode: 'INVALID_DATE_FORMAT',
        message: `Fecha inválida: '${raw}'.`,
      });
    }
    return parsed;
  }

  private sanitizeJson(
    value: Prisma.InputJsonValue | undefined,
  ): Prisma.InputJsonValue | undefined {
    if (value === undefined) return undefined;
    return this.stripSensitiveKeys(value) as Prisma.InputJsonValue;
  }

  private sanitizeOutputJson(value: Prisma.JsonValue | null): Prisma.JsonValue | null {
    if (value === null) return null;
    return this.stripSensitiveKeys(value) as Prisma.JsonValue;
  }

  private stripSensitiveKeys(value: unknown): unknown {
    if (value === null || typeof value !== 'object') {
      return value;
    }
    if (Array.isArray(value)) {
      return value.map((item) => this.stripSensitiveKeys(item));
    }
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      // payloadHash es un hash SHA-256 de control de idempotencia (nunca una credencial)
      if (k === 'payloadHash') {
        clean[k] = v;
        continue;
      }
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        continue;
      }
      clean[k] = this.stripSensitiveKeys(v);
    }
    return clean;
  }
}
