import type { Prisma } from '@prisma/client';

export interface IdempotencyExecutionOptions<T> {
  establishmentId: string;
  actorUserId: string;
  operationKey: string;
  /** Clave ya normalizada o null cuando el endpoint no utiliza idempotencia. */
  idempotencyKey: string | null;
  requestPayload: unknown;
  routeParams?: unknown;
  queryParams?: unknown;
  /** Método HTTP semántico; si se omite se deriva del prefijo de operationKey. */
  httpMethod?: string;
  responseStatus?: number;
  resourceType?: string;
  resourceId?: string;
  execute: (tx: Prisma.TransactionClient) => Promise<T>;
  sanitizeForReplay: (result: T) => T;
}

export interface IdempotencyExecutionResult<T> {
  data: T;
  replayed: boolean;
  responseStatus: number;
}

export interface ReservationRecord {
  recordId: string;
  lockToken: string;
}

export type ReservationOutcome =
  | { kind: 'acquired'; reservation: ReservationRecord }
  | { kind: 'replay'; responseStatus: number; responseBody: unknown }
  | { kind: 'released' };
