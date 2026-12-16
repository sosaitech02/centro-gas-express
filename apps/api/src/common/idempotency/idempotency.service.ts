import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { createHash } from 'node:crypto';

const IDEMPOTENCY_KEY_PATTERN = /^[a-zA-Z0-9._:-]{8,128}$/;
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas
const MAX_CACHE_ENTRIES = 5_000;

interface CompletedEntry<T> {
  status: 'COMPLETED';
  payloadHash: string;
  replayedPayload: T;
  createdAt: number;
}

interface InProgressEntry<T> {
  status: 'IN_PROGRESS';
  payloadHash: string;
  promise: Promise<T>;
  createdAt: number;
}

type IdempotencyRecord<T> = CompletedEntry<T> | InProgressEntry<T>;

export interface IdempotentExecutionResult<T> {
  data: T;
  replayed: boolean;
}

/**
 * Servicio de idempotencia en memoria acotada al proceso (sin alterar schema.prisma).
 * - Vincula la clave a: operación + establecimiento + actor + clave enviada.
 * - Reserva IN_PROGRESS síncronamente antes de cualquier await para serializar
 *   solicitudes concurrentes idénticas sin condición de carrera.
 * - Detecta reutilización con payload distinto (HTTP 409).
 * - Nunca almacena contraseñas temporales: el caller provee sanitizeForReplay(result)
 *   para garantizar que ningún replay revele secretos emitidos una sola vez.
 */
@Injectable()
export class IdempotencyService {
  private readonly store = new Map<string, IdempotencyRecord<unknown>>();

  normalizeKey(rawHeader: string | undefined): string | null {
    if (!rawHeader) return null;
    const trimmed = rawHeader.trim();
    if (!trimmed) return null;
    if (!IDEMPOTENCY_KEY_PATTERN.test(trimmed)) {
      throw new BadRequestException({
        errorCode: 'INVALID_IDEMPOTENCY_KEY',
        message:
          'La cabecera Idempotency-Key debe tener entre 8 y 128 caracteres alfanuméricos o separadores (., _, :, -).',
      });
    }
    return trimmed;
  }

  hashPayload(payload: unknown): string {
    const canonical = this.canonicalize(payload);
    return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
  }

  async execute<TInitial, TReplay>(params: {
    scope: string;
    establishmentId: string;
    actorUserId: string;
    key: string | null;
    payloadHash: string;
    fallbackLookup?: () => Promise<{ payloadHash: string; replayedPayload: TReplay } | null>;
    operation: () => Promise<TInitial>;
    sanitizeForReplay: (initial: TInitial) => TReplay;
  }): Promise<IdempotentExecutionResult<TInitial | TReplay>> {
    if (!params.key) {
      const data = await params.operation();
      return { data, replayed: false };
    }

    this.evictExpired();
    const compositeKey = `${params.scope}:${params.establishmentId}:${params.actorUserId}:${params.key}`;
    const existing = this.store.get(compositeKey) as IdempotencyRecord<TReplay> | undefined;

    if (existing) {
      if (existing.payloadHash !== params.payloadHash) {
        throw new ConflictException({
          errorCode: 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD',
          message:
            'La clave Idempotency-Key ya fue utilizada previamente con datos diferentes.',
        });
      }

      if (existing.status === 'COMPLETED') {
        return { data: existing.replayedPayload, replayed: true };
      }

      // Solicitud concurrente con misma clave y mismo payload: esperar resultado sanitizado
      const replayedPayload = await existing.promise;
      return { data: replayedPayload, replayed: true };
    }

    // Reserva síncrona ANTES de cualquier await (incluyendo fallbackLookup)
    // para evitar condiciones de carrera entre dos solicitudes simultáneas.
    let resolveInFlight!: (value: TReplay) => void;
    let rejectInFlight!: (reason?: unknown) => void;
    const inFlightPromise = new Promise<TReplay>((resolve, reject) => {
      resolveInFlight = resolve;
      rejectInFlight = reject;
    });
    inFlightPromise.catch(() => undefined);

    this.setRecord(compositeKey, {
      status: 'IN_PROGRESS',
      payloadHash: params.payloadHash,
      promise: inFlightPromise,
      createdAt: Date.now(),
    });

    try {
      // Fallback persistente en audit_logs (protege incluso tras reinicio del proceso)
      if (params.fallbackLookup) {
        const persisted = await params.fallbackLookup();
        if (persisted) {
          this.setRecord(compositeKey, {
            status: 'COMPLETED',
            payloadHash: persisted.payloadHash,
            replayedPayload: persisted.replayedPayload,
            createdAt: Date.now(),
          });
          if (persisted.payloadHash !== params.payloadHash) {
            const err = new ConflictException({
              errorCode: 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD',
              message:
                'La clave Idempotency-Key ya fue utilizada previamente con datos diferentes.',
            });
            rejectInFlight(err);
            throw err;
          }
          resolveInFlight(persisted.replayedPayload);
          return { data: persisted.replayedPayload, replayed: true };
        }
      }

      const initialResult = await params.operation();
      const sanitized = params.sanitizeForReplay(initialResult);
      this.setRecord(compositeKey, {
        status: 'COMPLETED',
        payloadHash: params.payloadHash,
        replayedPayload: sanitized,
        createdAt: Date.now(),
      });
      resolveInFlight(sanitized);
      return { data: initialResult, replayed: false };
    } catch (error) {
      const current = this.store.get(compositeKey);
      if (current && current.status === 'IN_PROGRESS') {
        this.store.delete(compositeKey);
      }
      rejectInFlight(error);
      throw error;
    }
  }

  private setRecord<T>(key: string, record: IdempotencyRecord<T>): void {
    if (this.store.size >= MAX_CACHE_ENTRIES && !this.store.has(key)) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, record);
  }

  private evictExpired(): void {
    const cutoff = Date.now() - DEFAULT_TTL_MS;
    for (const [k, record] of this.store.entries()) {
      if (record.status === 'COMPLETED' && record.createdAt < cutoff) {
        this.store.delete(k);
      }
    }
  }

  private canonicalize(value: unknown): unknown {
    if (value === null || typeof value !== 'object') {
      return value;
    }
    if (Array.isArray(value)) {
      return value.map((item) => this.canonicalize(item));
    }
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) {
        sorted[key] = this.canonicalize(v);
      }
    }
    return sorted;
  }
}
