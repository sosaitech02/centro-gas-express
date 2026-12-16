export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';
export const IDEMPOTENCY_REPLAYED_HEADER = 'Idempotency-Replayed';
export const IDEMPOTENCY_REQUIRED_METADATA_KEY = 'cge:idempotency:required';

export const IDEMPOTENCY_KEY_MIN_LENGTH = 8;
export const IDEMPOTENCY_KEY_MAX_LENGTH = 128;
export const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;

export const DEFAULT_IDEMPOTENCY_LOCK_TTL_MS = 60_000;
export const MIN_IDEMPOTENCY_LOCK_TTL_MS = 1_000;
export const MAX_IDEMPOTENCY_LOCK_TTL_MS = 3_600_000;

export const DEFAULT_IDEMPOTENCY_TTL_HOURS = 24;
export const MIN_IDEMPOTENCY_TTL_HOURS = 1;
export const MAX_IDEMPOTENCY_TTL_HOURS = 720;

export const DEFAULT_PURGE_BATCH_LIMIT = 100;
export const MAX_PURGE_BATCH_LIMIT = 1_000;

export const IN_PROGRESS_RETRY_AFTER_SECONDS = 1;

/**
 * Versión del contrato de canonización/hash del request (DEC-013).
 * Cualquier cambio en el algoritmo de canonización o en el sobre del hash debe
 * incrementar esta versión para no invalidar silenciosamente claves existentes.
 */
export const IDEMPOTENCY_HASH_VERSION = 1;

function parseBoundedInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
  variableName: string,
): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(
      `Configuración inválida: ${variableName} debe ser un entero entre ${min} y ${max}.`,
    );
  }
  const value = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(
      `Configuración inválida: ${variableName} debe estar entre ${min} y ${max} (recibido: '${raw}').`,
    );
  }
  return value;
}

export function parseIdempotencyLockTtlMs(raw: string | undefined): number {
  return parseBoundedInt(
    raw,
    DEFAULT_IDEMPOTENCY_LOCK_TTL_MS,
    MIN_IDEMPOTENCY_LOCK_TTL_MS,
    MAX_IDEMPOTENCY_LOCK_TTL_MS,
    'IDEMPOTENCY_LOCK_TTL_MS',
  );
}

export function parseIdempotencyTtlHours(raw: string | undefined): number {
  return parseBoundedInt(
    raw,
    DEFAULT_IDEMPOTENCY_TTL_HOURS,
    MIN_IDEMPOTENCY_TTL_HOURS,
    MAX_IDEMPOTENCY_TTL_HOURS,
    'IDEMPOTENCY_TTL_HOURS',
  );
}

export function getIdempotencyLockTtlMs(): number {
  return parseIdempotencyLockTtlMs(process.env.IDEMPOTENCY_LOCK_TTL_MS);
}

export function getIdempotencyTtlMs(): number {
  return parseIdempotencyTtlHours(process.env.IDEMPOTENCY_TTL_HOURS) * 60 * 60 * 1000;
}

export function parsePurgeBatchLimit(raw: number | undefined): number {
  if (raw === undefined) return DEFAULT_PURGE_BATCH_LIMIT;
  if (!Number.isInteger(raw) || raw < 1 || raw > MAX_PURGE_BATCH_LIMIT) {
    throw new Error(
      `batchLimit debe ser un entero entre 1 y ${MAX_PURGE_BATCH_LIMIT}.`,
    );
  }
  return raw;
}