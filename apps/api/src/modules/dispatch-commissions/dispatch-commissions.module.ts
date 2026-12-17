import { Module } from '@nestjs/common';
import { InventoryPurchasingModule } from '../inventory-purchasing/inventory-purchasing.module';
import { CommissionsController } from './commissions.controller';
import { CommissionsService } from './commissions.service';
import { DeliveriesController } from './deliveries.controller';
import { DeliveriesService } from './deliveries.service';
import { DriversController } from './drivers.controller';
import { DriversService } from './drivers.service';

/**
 * Ola 2B + Ola 3A.1 + Ola 3B.1 (Despacho, Motorizados, Custodia y Comisiones/Liquidaciones):
 * - Padrón y carga viva de motorizados (GET /drivers, PATCH /drivers/:id).
 * - Asignación / reasignación de 1–2 motorizados con control de capacidad e idempotencia DEC-013.
 * - Despacho y cierre de reposiciones DAMAGED_REPLACEMENT con impacto atómico en Kardex/Custodia (DEC-007).
 * - Operación móvil del Motorizado (GET /deliveries/my, GET /deliveries/:id, POST /deliveries/:id/transition)
 *   con liquidación atómica de custodia, devengo atómico de comisiones (PROP-OQ-004) y duración dual (DEC-008).
 * - Comisiones, pre-liquidación DRAFT, liquidación inmutable SETTLED y notas de ajuste auditadas (DEC-012).
 */
@Module({
  imports: [InventoryPurchasingModule],
  controllers: [DriversController, DeliveriesController, CommissionsController],
  providers: [DriversService, CommissionsService, DeliveriesService],
  exports: [DriversService, CommissionsService, DeliveriesService],
})
export class DispatchCommissionsModule {}
