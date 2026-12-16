import { Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';

/**
 * Ola 1B.1 — Catálogo maestro por establecimiento (RF-CAT-01..02, DEC-006/007).
 * Sin borrado físico: toda baja es lógica (`isActive` / `deactivatedAt`).
 */
@Module({
  controllers: [CatalogController],
  providers: [CatalogService],
})
export class CatalogModule {}