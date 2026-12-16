import { Module } from '@nestjs/common';
import { OrganizationSettingsController } from './organization-settings.controller';
import { OrganizationSettingsService } from './organization-settings.service';

/**
 * Ola 1B.1 — Configuraciones globales del establecimiento (RF-CFG-01..02).
 *
 * NOTA DE ALCANCE (decisiones pendientes):
 * - `PATCH /settings/general` (umbrales PROP-OQ-006) NO se implementa: la definición
 *   funcional de umbrales de coincidencia sigue pendiente de decisión formal.
 * - El reparto multi-motorizado NO se acepta ni se expone; solo se versiona la tasa
 *   confirmada (10 % inicial) conservando la política de reparto existente.
 */
@Module({
  controllers: [OrganizationSettingsController],
  providers: [OrganizationSettingsService],
})
export class OrganizationSettingsModule {}