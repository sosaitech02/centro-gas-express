import { SetMetadata } from '@nestjs/common';
import { IDEMPOTENCY_REQUIRED_METADATA_KEY } from './idempotency.constants';

/**
 * Declara explícitamente que un endpoint requiere la cabecera Idempotency-Key.
 * Los endpoints existentes de IAM conservan su comportamiento contractual.
 */
export const RequireIdempotencyKey = () =>
  SetMetadata(IDEMPOTENCY_REQUIRED_METADATA_KEY, true);