import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { IDEMPOTENCY_HASH_VERSION } from '../idempotency.constants';
import { canonicalize, isCanonicalizationError } from './canonicalize.util';

/** SHA-256 hexadecimal de 64 caracteres en minúsculas. */
export function sha256Hex(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

/** Obtiene el método HTTP desde una operationKey con convención `METHOD:/ruta`. */
export function deriveHttpMethodFromOperationKey(
  operationKey: string | undefined,
): string | null {
  if (!operationKey) return null;
  const match = /^([A-Z]+):/.exec(operationKey);
  return match ? match[1] : null;
}

/**
 * Hash determinista sobre el contexto semántico completo de la solicitud:
 * versión de contrato de hash + operationKey + método HTTP + payload canónico +
 * parámetros de ruta + parámetros de consulta relevantes.
 * El ámbito sede/actor vive además en la clave única de PostgreSQL.
 */
export function hashRequestPayload(parts: {
  operationKey?: string;
  httpMethod?: string;
  payload: unknown;
  routeParams?: unknown;
  queryParams?: unknown;
}): string {
  try {
    const httpMethod =
      parts.httpMethod ?? deriveHttpMethodFromOperationKey(parts.operationKey);
    const canonical = canonicalize({
      hashVersion: IDEMPOTENCY_HASH_VERSION,
      operationKey: parts.operationKey ?? null,
      httpMethod,
      payload: parts.payload,
      queryParams: parts.queryParams ?? null,
      routeParams: parts.routeParams ?? null,
    });
    return sha256Hex(canonical);
  } catch (error) {
    if (isCanonicalizationError(error)) {
      throw new BadRequestException({
        errorCode: 'INVALID_IDEMPOTENCY_PAYLOAD',
        message: 'Los datos de la solicitud no son serializables para idempotencia.',
      });
    }
    throw error;
  }
}
