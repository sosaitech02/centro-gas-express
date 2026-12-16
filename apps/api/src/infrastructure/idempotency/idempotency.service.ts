import { Injectable } from '@nestjs/common';
import { IdempotencyStatus, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import {
  IDEMPOTENCY_KEY_PATTERN,
  getIdempotencyLockTtlMs,
  getIdempotencyTtlMs,
  parsePurgeBatchLimit,
} from './idempotency.constants';
import {
  IdempotencyInProgressException,
  IdempotencyLockLostException,
  idempotencyConcurrencyException,
  idempotencyEstablishmentAccessDeniedException,
  idempotencyPayloadConflictException,
  invalidIdempotencyKeyException,
} from './idempotency.errors';
import type {
  IdempotencyExecutionOptions,
  IdempotencyExecutionResult,
  ReservationOutcome,
} from './idempotency.types';
import { hashRequestPayload, sha256Hex } from './utils/hash.util';
import { toJsonSafe } from './utils/sanitize.util';

interface LockedIdempotencyRow {
  id: string;
  establishment_id: string;
  actor_user_id: string;
  operation_key: string;
  idempotency_key: string;
  request_hash: string;
  status: IdempotencyStatus;
  response_status: number | null;
  response_body: unknown;
  lock_token: string;
  locked_until: Date | string;
  expires_at: Date | string;
}

const MAX_ACQUIRE_ATTEMPTS = 5;
const TX_OPTIONS = { maxWait: 10_000, timeout: 20_000 };

/**
 * Idempotencia persistente y transaccional en PostgreSQL (DEC-013).
 * - Sin estado en memoria: PostgreSQL es la única fuente de verdad.
 * - Reserva atómica con lockToken UUID único por ejecución.
 * - Ejecución de negocio + auditoría + COMPLETED en una sola transacción con
 *   bloqueo FOR UPDATE y verificación estricta de lockToken.
 */
@Injectable()
export class IdempotencyService {
  constructor(private readonly prisma: PrismaService) {}

  normalizeKey(rawHeader: string | undefined | null): string | null {
    if (rawHeader === undefined || rawHeader === null || rawHeader === '') {
      return null;
    }
    if (!IDEMPOTENCY_KEY_PATTERN.test(rawHeader)) {
      throw invalidIdempotencyKeyException();
    }
    return rawHeader;
  }

  validateKey(key: string): string {
    if (!IDEMPOTENCY_KEY_PATTERN.test(key)) {
      throw invalidIdempotencyKeyException();
    }
    return key;
  }

  hashPayload(payload: unknown): string {
    return sha256Hex(
      hashRequestPayload({ payload, routeParams: null, queryParams: null }),
    );
  }

  computeRequestHash(parts: {
    operationKey?: string;
    httpMethod?: string;
    payload: unknown;
    routeParams?: unknown;
    queryParams?: unknown;
  }): string {
    return hashRequestPayload(parts);
  }

  async execute<T>(
    options: IdempotencyExecutionOptions<T>,
  ): Promise<IdempotencyExecutionResult<T>> {
    if (!options.operationKey || options.operationKey.trim() === '') {
      throw new Error('operationKey es obligatorio para idempotencia.');
    }
    if (options.operationKey.length > 120) {
      throw new Error('operationKey no puede exceder 120 caracteres.');
    }

    const responseStatus = options.responseStatus ?? 200;
    const key = options.idempotencyKey;

    // Sin clave: la operación sigue siendo transaccional (negocio + auditoría)
    if (key === null) {
      await this.assertActorMembership(options.establishmentId, options.actorUserId);
      try {
        const data = await this.prisma.$transaction(
          (tx) => options.execute(tx),
          TX_OPTIONS,
        );
        return { data, replayed: false, responseStatus };
      } catch (error) {
        if (this.isTransactionConflictError(error)) {
          throw idempotencyConcurrencyException();
        }
        throw error;
      }
    }

    this.validateKey(key);
    await this.assertActorMembership(options.establishmentId, options.actorUserId);

    const requestHash = this.computeRequestHash({
      operationKey: options.operationKey,
      httpMethod: options.httpMethod,
      payload: options.requestPayload,
      routeParams: options.routeParams,
      queryParams: options.queryParams,
    });

    const outcome = await this.acquireReservation({
      establishmentId: options.establishmentId,
      actorUserId: options.actorUserId,
      operationKey: options.operationKey,
      idempotencyKey: key,
      requestHash,
    });

    if (outcome.kind === 'replay') {
      return {
        data: outcome.responseBody as T,
        replayed: true,
        responseStatus: outcome.responseStatus,
      };
    }
    if (outcome.kind !== 'acquired') {
      throw idempotencyConcurrencyException();
    }

    const { recordId, lockToken } = outcome.reservation;

    try {
      const data = await this.prisma.$transaction(async (tx) => {
        // 1. Bloqueo de fila y verificación de propiedad (lockToken)
        const rows = await tx.$queryRaw<LockedIdempotencyRow[]>`
          SELECT id, establishment_id, actor_user_id, operation_key, idempotency_key,
                 request_hash, status, response_status, response_body,
                 lock_token, locked_until, expires_at
          FROM idempotency_keys
          WHERE id = CAST(${recordId} AS uuid)
          FOR UPDATE
        `;
        const row = rows[0];
        if (!row) throw new IdempotencyLockLostException();

        if (
          row.status !== IdempotencyStatus.IN_PROGRESS ||
          row.lock_token !== lockToken ||
          row.establishment_id !== options.establishmentId ||
          row.actor_user_id !== options.actorUserId ||
          row.operation_key !== options.operationKey ||
          row.idempotency_key !== key
        ) {
          throw new IdempotencyLockLostException();
        }

        // 2. Negocio + auditoría usando obligatoriamente el cliente transaccional
        const result = await options.execute(tx);

        // 3. Sanitización explícita por operación antes de persistir
        const sanitized = options.sanitizeForReplay(result);
        const jsonSafe = toJsonSafe(sanitized);
        const responseBody: Prisma.InputJsonValue | typeof Prisma.JsonNull =
          jsonSafe === null ? Prisma.JsonNull : jsonSafe;

        // 4. Confirmación de COMPLETED dentro de la misma transacción
        const now = new Date();
        const updated = await tx.idempotencyKey.updateMany({
          where: {
            id: recordId,
            lockToken,
            status: IdempotencyStatus.IN_PROGRESS,
          },
          data: {
            status: IdempotencyStatus.COMPLETED,
            responseStatus,
            responseBody,
            resourceType: options.resourceType ?? null,
            resourceId: options.resourceId ?? null,
            completedAt: now,
            updatedAt: now,
          },
        });
        if (updated.count !== 1) {
          throw new IdempotencyLockLostException();
        }

        return result;
      }, TX_OPTIONS);

      return { data, replayed: false, responseStatus };
    } catch (error) {
      // Limpieza condicional: SOLO libera si la fila sigue IN_PROGRESS y con nuestro lockToken.
      // Si el commit sí ocurrió, el estado es COMPLETED y no se elimina (la siguiente
      // solicitud recibirá replay). Si el rollback ocurrió, la reserva queda disponible.
      try {
        await this.prisma.idempotencyKey.deleteMany({
          where: {
            id: recordId,
            lockToken,
            status: IdempotencyStatus.IN_PROGRESS,
          },
        });
      } catch {
        // La limpieza no debe sustituir la excepción original.
      }
      // P2034 (conflicto transaccional PostgreSQL) se traduce a un conflicto
      // idempotente controlado; no se reintenta automáticamente el callback.
      if (this.isTransactionConflictError(error)) {
        throw idempotencyConcurrencyException();
      }
      throw error;
    }
  }

  /**
   * Purga técnica por lotes con SKIP LOCKED: nunca elimina filas bloqueadas por una
   * transacción activa ni reservas IN_PROGRESS con bloqueo vigente.
   */
  async purgeExpired(batchLimit?: number): Promise<number> {
    const limit = parsePurgeBatchLimit(batchLimit);
    const now = new Date();

    const deleted = await this.prisma.$queryRaw<Array<{ id: string }>>`
      WITH candidates AS (
        SELECT id
        FROM idempotency_keys
        WHERE (status = 'COMPLETED' AND expires_at <= ${now})
           OR (status = 'IN_PROGRESS' AND locked_until <= ${now})
        ORDER BY expires_at ASC
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      )
      DELETE FROM idempotency_keys AS k
      USING candidates AS c
      WHERE k.id = c.id
      RETURNING k.id
    `;
    return deleted.length;
  }

  private async assertActorMembership(
    establishmentId: string,
    actorUserId: string,
  ): Promise<void> {
    const membership = await this.prisma.userEstablishment.findUnique({
      where: {
        userId_establishmentId: { userId: actorUserId, establishmentId },
      },
      select: { isActive: true },
    });
    if (!membership || !membership.isActive) {
      throw idempotencyEstablishmentAccessDeniedException();
    }
  }

  private async acquireReservation(scope: {
    establishmentId: string;
    actorUserId: string;
    operationKey: string;
    idempotencyKey: string;
    requestHash: string;
  }): Promise<ReservationOutcome> {
    const lockTtlMs = getIdempotencyLockTtlMs();
    const retentionTtlMs = getIdempotencyTtlMs();

    for (let attempt = 0; attempt < MAX_ACQUIRE_ATTEMPTS; attempt += 1) {
      const existing = await this.prisma.idempotencyKey.findUnique({
        where: {
          establishmentId_actorUserId_operationKey_idempotencyKey: {
            establishmentId: scope.establishmentId,
            actorUserId: scope.actorUserId,
            operationKey: scope.operationKey,
            idempotencyKey: scope.idempotencyKey,
          },
        },
      });

      if (!existing) {
        const now = new Date();
        const lockToken = randomUUID();
        try {
          const created = await this.prisma.idempotencyKey.create({
            data: {
              establishmentId: scope.establishmentId,
              actorUserId: scope.actorUserId,
              operationKey: scope.operationKey,
              idempotencyKey: scope.idempotencyKey,
              requestHash: scope.requestHash,
              status: IdempotencyStatus.IN_PROGRESS,
              lockToken,
              lockedUntil: new Date(now.getTime() + lockTtlMs),
              expiresAt: new Date(now.getTime() + retentionTtlMs),
            },
            select: { id: true, lockToken: true },
          });
          return {
            kind: 'acquired',
            reservation: { recordId: created.id, lockToken: created.lockToken },
          };
        } catch (error) {
          if (this.isRetryableConcurrencyError(error)) {
            continue;
          }
          throw error;
        }
      }

      const now = new Date();
      const isExpired = existing.expiresAt.getTime() <= now.getTime();

      // Dentro del TTL de retención la clave está vinculada a su payload original.
      // Una vez expirada (retención vencida) se trata como nueva reserva reutilizable.
      if (!isExpired && existing.requestHash !== scope.requestHash) {
        throw idempotencyPayloadConflictException();
      }

      if (existing.status === IdempotencyStatus.COMPLETED && !isExpired) {
        return {
          kind: 'replay',
          responseStatus: existing.responseStatus ?? 200,
          responseBody: existing.responseBody,
        };
      }

      const activeLock =
        existing.status === IdempotencyStatus.IN_PROGRESS &&
        existing.lockedUntil.getTime() > now.getTime() &&
        !isExpired;
      if (activeLock) {
        throw new IdempotencyInProgressException();
      }

      const recovered = await this.tryRecoverStale(scope, lockTtlMs, retentionTtlMs);
      if (recovered.kind !== 'released') {
        return recovered;
      }
    }

    throw idempotencyConcurrencyException();
  }

  private async tryRecoverStale(
    scope: {
      establishmentId: string;
      actorUserId: string;
      operationKey: string;
      idempotencyKey: string;
      requestHash: string;
    },
    lockTtlMs: number,
    retentionTtlMs: number,
  ): Promise<ReservationOutcome> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        // La recuperación también bloquea y relee antes de cambiar propietario.
        const rows = await tx.$queryRaw<LockedIdempotencyRow[]>`
          SELECT id, establishment_id, actor_user_id, operation_key, idempotency_key,
                 request_hash, status, response_status, response_body,
                 lock_token, locked_until, expires_at
          FROM idempotency_keys
          WHERE establishment_id = CAST(${scope.establishmentId} AS uuid)
            AND actor_user_id = CAST(${scope.actorUserId} AS uuid)
            AND operation_key = ${scope.operationKey}
            AND idempotency_key = ${scope.idempotencyKey}
          FOR UPDATE
        `;
        const row = rows[0];
        if (!row) return { kind: 'released' } as ReservationOutcome;

        const now = new Date();
        const lockedUntil = this.asDate(row.locked_until);
        const expiresAt = this.asDate(row.expires_at);
        const isExpired = expiresAt.getTime() <= now.getTime();

        // Dentro de la retención, la recuperación exige el mismo payload.
        // Si la retención expiró, la fila puede reutilizarse con un nuevo payload.
        if (!isExpired && row.request_hash !== scope.requestHash) {
          throw idempotencyPayloadConflictException();
        }

        if (
          row.status === IdempotencyStatus.COMPLETED &&
          !isExpired
        ) {
          return {
            kind: 'replay',
            responseStatus: row.response_status ?? 200,
            responseBody: row.response_body,
          } as ReservationOutcome;
        }

        if (
          row.status === IdempotencyStatus.IN_PROGRESS &&
          lockedUntil.getTime() > now.getTime() &&
          !isExpired
        ) {
          throw new IdempotencyInProgressException();
        }

        const newLockToken = randomUUID();
        const updated = await tx.idempotencyKey.updateMany({
          where: {
            id: row.id,
            status: row.status,
            lockToken: row.lock_token,
          },
          data: {
            status: IdempotencyStatus.IN_PROGRESS,
            requestHash: scope.requestHash,
            lockToken: newLockToken,
            lockedUntil: new Date(now.getTime() + lockTtlMs),
            expiresAt: new Date(now.getTime() + retentionTtlMs),
            responseStatus: null,
            responseBody: Prisma.DbNull,
            resourceType: null,
            resourceId: null,
            completedAt: null,
            updatedAt: now,
          },
        });
        if (updated.count !== 1) {
          return { kind: 'released' } as ReservationOutcome;
        }
        return {
          kind: 'acquired',
          reservation: { recordId: row.id, lockToken: newLockToken },
        } as ReservationOutcome;
      }, TX_OPTIONS);
    } catch (error) {
      if (error instanceof IdempotencyInProgressException) throw error;
      if (this.isRetryableConcurrencyError(error)) {
        return { kind: 'released' };
      }
      throw error;
    }
  }

  private asDate(value: Date | string): Date {
    return value instanceof Date ? value : new Date(value);
  }

  private isTransactionConflictError(error: unknown): boolean {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2034'
    );
  }

  private isRetryableConcurrencyError(error: unknown): boolean {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
    return (
      error.code === 'P2002' ||
      error.code === 'P2034' ||
      error.code === 'P2028'
    );
  }
}