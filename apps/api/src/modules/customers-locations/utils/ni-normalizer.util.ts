import { BadRequestException } from '@nestjs/common';

/**
 * Normalizador determinista para Nicaragua (PROP-OQ-006 §6.1.3).
 * - Teléfonos: 8 dígitos exactos (acepta espacios, guiones, paréntesis y prefijo +505 / 505).
 * - Direcciones: minúsculas, sin tildes, expansión de abreviaturas locales y
 *   diccionario cardinal (abajo <-> oeste, arriba <-> este) únicamente para
 *   campos normalizados e índices de búsqueda; jamás altera el texto original.
 */

const ALLOWED_RAW_PHONE_CHARS = /^[+\d\s().-]+$/;
const NI_PHONE_EXTRACTOR = /^(?:\+?505)?(\d{8})$/;

const ABBREVIATION_RULES: ReadonlyArray<readonly [RegExp, string]> = [
  // Fracción habitual "1/2" -> "media"
  [/\b1\s*\/\s*2\b/g, 'media'],
  // "media c" / "media v" habituales en direcciones nicaragüenses
  [/\bmedia\s+(?:cdras?|cdas?|cuadras|cs|c)\b/g, 'media cuadra'],
  [/\bmedia\s+(?:vrs?|varas|v)\b/g, 'media vara'],
  // Unidades pegadas o precedidas por dígitos (ej. "2c", "2 c", "50vrs", "100 v")
  [/\b(\d+)\s*(?:cdras?|cdas?|cuadras|cs|c)\b/g, '$1 cuadra'],
  [/\b(\d+)\s*(?:vrs?|varas|v)\b/g, '$1 vara'],
  [/\b(\d+)\s*(?:kms?|kilometros)\b/g, '$1 kilometro'],
  // Abreviaturas generales independientes
  [/\b(?:cdras?|cdas?|cuadras)\b/g, 'cuadra'],
  [/\b(?:vrs?|varas)\b/g, 'vara'],
  [/\b(?:kms?|kilometros)\b/g, 'kilometro'],
  [/\b(?:fte|fnt)\b/g, 'frente'],
  [/\besq\b/g, 'esquina'],
  [/\b(?:avda|av)\b/g, 'avenida'],
  [/\b(?:cll|calle)\b/g, 'calle'],
  [/\b(?:bo|bro|brio)\b/g, 'barrio'],
  [/\b(?:rpto|rep)\b/g, 'reparto'],
  [/\b(?:mza|mz)\b/g, 'manzana'],
  [/\b(?:ptn|pto)\b/g, 'porton'],
  [/\b(?:ig|igl)\b/g, 'iglesia'],
  [/\b(?:esq\.?)\b/g, 'esquina'],
  // Diccionario cardinal aprobado de Nicaragua (abajo <-> oeste, arriba <-> este)
  [/\babajo\b/g, 'oeste'],
  [/\barriba\b/g, 'este'],
  // Normalizar "al oeste/este/norte/sur" -> "oeste/este/norte/sur" para equivalencia exacta
  [/\bal\s+(norte|sur|este|oeste)\b/g, '$1'],
];

/** Elimina diacríticos de forma determinista equivalente a PostgreSQL unaccent(). */
export function stripDiacritics(input: string): string {
  return input.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Normaliza un teléfono nicaragüense a 8 dígitos exactos.
 * Lanza BadRequestException(INVALID_PHONE_FORMAT) ante cualquier formato inválido.
 */
export function normalizeNiPhone(rawPhone: string): string {
  const trimmed = rawPhone.trim();
  if (!trimmed || !ALLOWED_RAW_PHONE_CHARS.test(trimmed)) {
    throw new BadRequestException({
      errorCode: 'INVALID_PHONE_FORMAT',
      message:
        'El teléfono debe ser un número nicaragüense válido de 8 dígitos (puede incluir espacios, guiones o prefijo +505).',
    });
  }

  const compact = trimmed.replace(/[\s().-]/g, '');
  // Rechazar '+' fuera del inicio o múltiples '+'
  if (compact.lastIndexOf('+') > 0) {
    throw new BadRequestException({
      errorCode: 'INVALID_PHONE_FORMAT',
      message:
        'El teléfono contiene un prefijo internacional inválido. Usa 8 dígitos o +505 seguido de 8 dígitos.',
    });
  }

  const match = NI_PHONE_EXTRACTOR.exec(compact);
  if (!match) {
    throw new BadRequestException({
      errorCode: 'INVALID_PHONE_FORMAT',
      message:
        'El teléfono nicaragüense debe contener exactamente 8 dígitos (opcionalmente precedido por +505 o 505).',
    });
  }

  return match[1];
}

/**
 * Intenta normalizar un texto libre de búsqueda como teléfono nicaragüense de 8 dígitos.
 * Devuelve null si el texto no corresponde a un teléfono completo de 8 dígitos.
 */
export function tryNormalizeNiPhone(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || !ALLOWED_RAW_PHONE_CHARS.test(trimmed)) return null;
  const compact = trimmed.replace(/[\s().-]/g, '');
  if (compact.lastIndexOf('+') > 0) return null;
  const match = NI_PHONE_EXTRACTOR.exec(compact);
  return match ? match[1] : null;
}

/** Extrae solo dígitos de un término de búsqueda si parece búsqueda parcial de teléfono. */
export function extractSearchPhoneDigits(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || !ALLOWED_RAW_PHONE_CHARS.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 4) return null;
  if (digits.length === 11 && digits.startsWith('505')) {
    return digits.slice(3);
  }
  return digits.length <= 8 ? digits : null;
}

/** Normaliza nombre o alias de barrio/sector en formato canónico determinista. */
export function normalizeNeighborhoodName(input: string): string {
  return stripDiacritics(input)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normaliza texto de dirección o referencias para búsqueda difusa en Nicaragua.
 * Conserva el orden semántico, elimina acentos/signos, expande abreviaturas y
 * aplica el diccionario cardinal (abajo -> oeste, arriba -> este).
 */
export function normalizeNiAddressText(input: string): string {
  const base = stripDiacritics(input)
    .toLowerCase()
    // Mantener "1/2" antes de limpiar puntuación
    .replace(/\b1\s*\/\s*2\b/g, ' media ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!base) return '';

  let normalized = base;
  for (const [pattern, replacement] of ABBREVIATION_RULES) {
    normalized = normalized.replace(pattern, replacement);
  }

  return normalized.replace(/\s+/g, ' ').trim();
}

export interface LocationCanonicalFields {
  normalizedPrimaryAddress: string;
  normalizedReferences: string | null;
  searchTextCanonical: string;
}

/**
 * Genera los 3 campos normalizados de la tabla `locations` manteniendo separados
 * `normalizedPrimaryAddress` y `normalizedReferences` y ensamblando `searchTextCanonical`.
 */
export function buildLocationCanonicalFields(parts: {
  neighborhoodName?: string | null;
  primaryAddress: string;
  additionalReferences?: string | null;
}): LocationCanonicalFields {
  const normalizedPrimaryAddress = normalizeNiAddressText(parts.primaryAddress);
  const normalizedReferencesRaw = parts.additionalReferences
    ? normalizeNiAddressText(parts.additionalReferences)
    : '';
  const normalizedReferences = normalizedReferencesRaw || null;

  const normalizedNeighborhood = parts.neighborhoodName
    ? normalizeNeighborhoodName(parts.neighborhoodName)
    : '';

  const searchTextCanonical = [
    normalizedNeighborhood,
    normalizedPrimaryAddress,
    normalizedReferences ?? '',
  ]
    .filter((segment) => segment.length > 0)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    normalizedPrimaryAddress,
    normalizedReferences,
    searchTextCanonical,
  };
}
