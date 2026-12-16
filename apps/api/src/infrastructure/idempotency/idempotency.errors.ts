import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { IN_PROGRESS_RETRY_AFTER_SECONDS } from './idempotency.constants';

export const IDEMPOTENCY_ERROR_CODES = {
  INVALID_KEY: 'INVALID_IDEMPOTENCY_KEY',
  KEY_REQUIRED: 'IDEMPOTENCY_KEY_REQUIRED',
  REUSED_DIFFERENT_PAYLOAD: 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD',
  IN_PROGRESS: 'IDEMPOTENCY_IN_PROGRESS',
  LOCK_LOST: 'IDEMPOTENCY_LOCK_LOST',
  CONCURRENCY_CONFLICT: 'IDEMPOTENCY_CONCURRENCY_CONFLICT',
  ESTABLISHMENT_ACCESS_DENIED: 'ESTABLISHMENT_ACCESS_DENIED',
} as const;

export class IdempotencyInProgressException extends ConflictException {
  readonly retryAfterSeconds = IN_PROGRESS_RETRY_AFTER_SECONDS;

  constructor() {
    super({
      errorCode: IDEMPOTENCY_ERROR_CODES.IN_PROGRESS,
      message:
        'Otra solicitud con la misma clave de idempotencia está en ejecución. Reintenta en un momento.',
    });
  }
}

export class IdempotencyLockLostException extends ConflictException {
  constructor() {
    super({
      errorCode: IDEMPOTENCY_ERROR_CODES.LOCK_LOST,
      message:
        'La reserva de idempotencia fue recuperada por otra ejecución. Esta operación no se confirmó.',
    });
  }
}

export function invalidIdempotencyKeyException(): BadRequestException {
  return new BadRequestException({
    errorCode: IDEMPOTENCY_ERROR_CODES.INVALID_KEY,
    message:
      'La cabecera Idempotency-Key debe tener entre 8 y 128 caracteres alfanuméricos o separadores (., _, :, -).',
  });
}

export function idempotencyKeyRequiredException(): BadRequestException {
  return new BadRequestException({
    errorCode: IDEMPOTENCY_ERROR_CODES.KEY_REQUIRED,
    message: 'La cabecera Idempotency-Key es obligatoria para esta operación.',
  });
}

export function idempotencyPayloadConflictException(): ConflictException {
  return new ConflictException({
    errorCode: IDEMPOTENCY_ERROR_CODES.REUSED_DIFFERENT_PAYLOAD,
    message:
      'La clave Idempotency-Key ya fue utilizada previamente con datos diferentes.',
  });
}

export function idempotencyConcurrencyException(): ConflictException {
  return new ConflictException({
    errorCode: IDEMPOTENCY_ERROR_CODES.CONCURRENCY_CONFLICT,
    message:
      'La reserva de idempotencia colisionó con otra operación concurrente. Reintenta.',
  });
}

export function idempotencyEstablishmentAccessDeniedException(): ForbiddenException {
  return new ForbiddenException({
    errorCode: IDEMPOTENCY_ERROR_CODES.ESTABLISHMENT_ACCESS_DENIED,
    message: 'No tienes acceso autorizado al establecimiento especificado.',
  });
}