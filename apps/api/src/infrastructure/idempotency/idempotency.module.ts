import { Global, Module } from '@nestjs/common';
import { IdempotencyKeyGuard } from './idempotency.guard';
import { IdempotencyService } from './idempotency.service';

@Global()
@Module({
  providers: [IdempotencyService, IdempotencyKeyGuard],
  exports: [IdempotencyService, IdempotencyKeyGuard],
})
export class IdempotencyModule {}