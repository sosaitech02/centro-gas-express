import { Module } from '@nestjs/common';
import { InventoryPurchasingModule } from '../inventory-purchasing/inventory-purchasing.module';
import { DeliveriesController } from './deliveries.controller';
import { DeliveriesService } from './deliveries.service';
import { DriversController } from './drivers.controller';
import { DriversService } from './drivers.service';

/**
 * Ola 2B + enlace transaccional Ola 3A.1 (Despacho, Motorizados, Custodia y DAMAGED_REPLACEMENT):
 * - Padrón y carga viva de motorizados (GET /drivers, PATCH /drivers/:id).
 * - Asignación / reasignación de 1–2 motorizados con control de capacidad e idempotencia DEC-013.
 * - Despacho y cierre de reposiciones DAMAGED_REPLACEMENT con impacto atómico en Kardex/Custodia (DEC-007).
 * - Operación móvil del Motorizado (GET /deliveries/my, GET /deliveries/:id, POST /deliveries/:id/transition)
 *   con liquidación atómica de custodia, aislamiento estricto por driverId y duración dual (DEC-008).
 * - Frontera estricta: comisiones y liquidaciones permanecen diferidos a Ola 3B.
 */
@Module({
  imports: [InventoryPurchasingModule],
  controllers: [DriversController, DeliveriesController],
  providers: [DriversService, DeliveriesService],
  exports: [DriversService, DeliveriesService],
})
export class DispatchCommissionsModule {}
