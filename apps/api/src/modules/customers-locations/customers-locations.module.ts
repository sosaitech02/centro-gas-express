import { Module } from '@nestjs/common';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';
import { LocationsController } from './locations.controller';
import { LocationsService } from './locations.service';
import { NeighborhoodsController } from './neighborhoods.controller';
import { NeighborhoodsService } from './neighborhoods.service';

/**
 * Ola 2A — Gestión de Clientes, Teléfonos, Barrios y Ubicaciones (PROP-OQ-006, DEC-006/008/013).
 * - Separación estricta cliente vs. ubicación (relación N:M).
 * - Dirección principal y referencias adicionales siempre separadas.
 * - Normalización nicaragüense con diccionario cardinal y búsqueda pg_trgm/unaccent.
 * - Fusión controlada exclusiva de GENERAL_ADMIN con idempotencia DEC-013 y auditoría.
 * - Cero borrado físico destructivo (RNF-DAT-03).
 */
@Module({
  controllers: [
    CustomersController,
    NeighborhoodsController,
    LocationsController,
  ],
  providers: [
    CustomersService,
    NeighborhoodsService,
    LocationsService,
  ],
  exports: [
    CustomersService,
    NeighborhoodsService,
    LocationsService,
  ],
})
export class CustomersLocationsModule {}
