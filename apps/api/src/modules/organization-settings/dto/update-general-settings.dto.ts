import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches } from 'class-validator';

const DECIMAL_4 = /^\d+(\.\d{1,4})?$/;
const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/**
 * PROP-OQ-006 — Umbrales de coincidencia de ubicaciones.
 * Solo existen 2 columnas en `establishment_settings`:
 * `location_suggested_threshold` y `location_probable_threshold`.
 */
export class UpdateGeneralSettingsDto {
  @IsOptional()
  @IsString({ message: 'locationProbableThreshold debe ser un string decimal.' })
  @Matches(DECIMAL_4, {
    message: 'locationProbableThreshold debe tener hasta 4 decimales (ej. "0.8500").',
  })
  @Transform(trim)
  locationProbableThreshold?: string;

  @IsOptional()
  @IsString({ message: 'locationSuggestedThreshold debe ser un string decimal.' })
  @Matches(DECIMAL_4, {
    message: 'locationSuggestedThreshold debe tener hasta 4 decimales (ej. "0.6000").',
  })
  @Transform(trim)
  locationSuggestedThreshold?: string;
}