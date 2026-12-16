import { Module } from '@nestjs/common';
import { CustomersLocationsModule } from '../customers-locations/customers-locations.module';
import { DispatchCommissionsModule } from '../dispatch-commissions/dispatch-commissions.module';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

/**
 * Ola 2B — Pedidos, Recepción Rápida (SCR-04) y Ciclo de Vida (SCR-05, SCR-06):
 * - Alta atómica en 1 transacción con cliente/ubicación existentes o en línea (teléfono opcional),
 *   asociación N:M, snapshots inmutables en Decimal y asignación opcional de 1–2 motorizados.
 * - Numeración secuencial libre de carreras (pg_advisory_xact_lock) e idempotencia DEC-013.
 * - Aprobación, cancelación con motivo obligatorio, historial inmutable y aislamiento RBAC.
 */
@Module({
  imports: [CustomersLocationsModule, DispatchCommissionsModule],
  controllers: [OrdersController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
