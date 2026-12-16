import { Module } from '@nestjs/common';
import { DeliveriesController } from './deliveries.controller';
import { DeliveriesService } from './deliveries.service';
import { DriversController } from './drivers.controller';
import { DriversService } from './drivers.service';

/**
 * Ola 2B (Subconjunto operativo de Despacho y Motorizado):
 * - Padrón y carga viva de motorizados (GET /drivers, PATCH /drivers/:id).
 * - Asignación / reasignación de 1–2 motorizados con control de capacidad e idempotencia DEC-013.
 * - Operación móvil del Motorizado (GET /deliveries/my, GET /deliveries/:id, POST /deliveries/:id/transition)
 *   con aislamiento estricto por driverId y duración dual (DEC-008).
 * - Frontera estricta: comisiones, liquidaciones y Kardex permanecen diferidos a Ola 3.
 */
@Module({
  controllers: [DriversController, DeliveriesController],
  providers: [DriversService, DeliveriesService],
  exports: [DriversService, DeliveriesService],
})
export class DispatchCommissionsModule {}
