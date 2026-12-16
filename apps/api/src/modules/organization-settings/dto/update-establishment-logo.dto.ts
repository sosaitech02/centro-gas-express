import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class UpdateEstablishmentLogoDto {
  /** Ruta/asset del logotipo institucional para PDFs (OQ-008 / DEC-011). */
  @IsString({ message: 'logoAssetPath debe ser un string.' })
  @MinLength(1, { message: 'logoAssetPath no puede estar vacío.' })
  @MaxLength(255, { message: 'logoAssetPath no puede exceder 255 caracteres.' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  logoAssetPath!: string;
}