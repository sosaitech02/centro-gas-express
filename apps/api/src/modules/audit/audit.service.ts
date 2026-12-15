import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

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

/**
 * Servicio transversal append-only sobre audit_logs (RNF-AUD-01, RNF-DAT-03).
 * No expone operaciones de edición ni eliminación física.
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(input: AuditRecordInput): Promise<void> {
    await this.prisma.auditLog.create({
      data: {
        establishmentId: input.establishmentId ?? null,
        actorUserId: input.actorUserId ?? null,
        actorRole: input.actorRole,
        module: input.module,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        action: input.action,
        beforeData: input.beforeData,
        afterData: input.afterData,
        metadata: input.metadata,
        requestId: input.requestId,
      },
    });
  }
}
