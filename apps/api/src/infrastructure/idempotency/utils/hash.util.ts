import { createHash } from 'node:crypto';
import { canonicalize, isCanonicalizationError } from './canonicalize.util';
import { BadRequestException } from '@nestjs/common';

/** SHA-256 hexadecimal de 64 caracteres en minúsculas. */
export function sha256Hex(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

/**
 * Hash determinista sobre payload + parámetros de ruta + parámetros de consulta
 * relevantes para la operación. El ámbito sede/actor vive además en la clave única.
 */
export function hashRequestPayload(parts: {
  payload: unknown;
  routeParams?: unknown;
  queryParams?: unknown;
}): string {
  try {
    const canonical = canonicalize({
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