import { Module } from '@nestjs/common';
import { CashController } from './cash.controller';
import { CashPaymentsService } from './cash-payments.service';
import { PaymentsController } from './payments.controller';

/**
 * Ola 3B.1 — Caja Multimoneda, Pagos, Movimientos de Efectivo, Rendiciones de Motorizado
 * y Cierre Físico Separado (DEC-010, DEC-013, DEC-014).
 */
@Module({
  controllers: [CashController, PaymentsController],
  providers: [CashPaymentsService],
  exports: [CashPaymentsService],
})
export class CashPaymentsModule {}
