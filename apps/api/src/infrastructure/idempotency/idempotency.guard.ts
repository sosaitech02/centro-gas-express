import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  IDEMPOTENCY_KEY_HEADER,
  IDEMPOTENCY_KEY_PATTERN,
  IDEMPOTENCY_REQUIRED_METADATA_KEY,
} from './idempotency.constants';
import {
  idempotencyKeyRequiredException,
  invalidIdempotencyKeyException,
} from './idempotency.errors';

/**
 * Guard reutilizable para endpoints futuros que declaren @RequireIdempotencyKey().
 * No aplica ninguna regla a endpoints sin la metadata.
 */
@Injectable()
export class IdempotencyKeyGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<boolean>(
      IDEMPOTENCY_REQUIRED_METADATA_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required) return true;

    const req = context.switchToHttp().getRequest<{
      header: (name: string) => string | undefined;
    }>();
    const raw = req.header(IDEMPOTENCY_KEY_HEADER) ?? req.header('idempotency-key');
    if (!raw) {
      throw idempotencyKeyRequiredException();
    }
    if (!IDEMPOTENCY_KEY_PATTERN.test(raw)) {
      throw invalidIdempotencyKeyException();
    }
    return true;
  }
}