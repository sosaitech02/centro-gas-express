import type { CookieOptions } from 'express';
import {
  parseIdempotencyLockTtlMs,
  parseIdempotencyTtlHours,
} from '../../infrastructure/idempotency/idempotency.constants';

const MIN_JWT_SECRET_LENGTH = 32;
const ALLOWED_SAME_SITE = new Set(['lax', 'strict', 'none']);
const WEAK_SECRET_MARKERS = ['change_me', 'replace_me', 'default_secret', 'example_secret'];

export type RefreshCookieSameSite = 'lax' | 'strict' | 'none';

export function validateEnvConfig(
  config: Record<string, unknown>,
): Record<string, unknown> {
  const nodeEnv = String(config.NODE_ENV ?? 'development').trim().toLowerCase();
  const accessSecret =
    typeof config.JWT_ACCESS_SECRET === 'string' ? config.JWT_ACCESS_SECRET.trim() : '';
  const refreshSecret =
    typeof config.JWT_REFRESH_SECRET === 'string' ? config.JWT_REFRESH_SECRET.trim() : '';

  if (!accessSecret) {
    throw new Error('Configuración inválida: JWT_ACCESS_SECRET es obligatorio.');
  }
  if (!refreshSecret) {
    throw new Error('Configuración inválida: JWT_REFRESH_SECRET es obligatorio.');
  }
  if (accessSecret.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(
      `Configuración inválida: JWT_ACCESS_SECRET debe tener al menos ${MIN_JWT_SECRET_LENGTH} caracteres.`,
    );
  }
  if (refreshSecret.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(
      `Configuración inválida: JWT_REFRESH_SECRET debe tener al menos ${MIN_JWT_SECRET_LENGTH} caracteres.`,
    );
  }
  if (accessSecret === refreshSecret) {
    throw new Error(
      'Configuración inválida: JWT_ACCESS_SECRET y JWT_REFRESH_SECRET deben ser secretos distintos.',
    );
  }

  if (nodeEnv === 'production') {
    const lowerAccess = accessSecret.toLowerCase();
    const lowerRefresh = refreshSecret.toLowerCase();
    for (const marker of WEAK_SECRET_MARKERS) {
      if (lowerAccess.includes(marker) || lowerRefresh.includes(marker)) {
        throw new Error(
          'Configuración inválida en producción: los secretos JWT no pueden usar valores de ejemplo o débiles.',
        );
      }
    }
    if (lowerAccess.includes('local_dev') || lowerRefresh.includes('local_dev')) {
      throw new Error(
        'Configuración inválida en producción: reemplace los secretos JWT de desarrollo local.',
      );
    }
  }

  const rawSameSite = config.COOKIE_SAME_SITE;
  if (rawSameSite !== undefined && rawSameSite !== '') {
    const normalized = String(rawSameSite).trim().toLowerCase();
    if (!ALLOWED_SAME_SITE.has(normalized)) {
      throw new Error(
        `Configuración inválida: COOKIE_SAME_SITE debe ser 'lax', 'strict' o 'none' (recibido: '${rawSameSite}').`,
      );
    }
  }

  // DEC-013: validar configuración de idempotencia persistente al iniciar
  parseIdempotencyLockTtlMs(
    config.IDEMPOTENCY_LOCK_TTL_MS === undefined
      ? undefined
      : String(config.IDEMPOTENCY_LOCK_TTL_MS),
  );
  parseIdempotencyTtlHours(
    config.IDEMPOTENCY_TTL_HOURS === undefined
      ? undefined
      : String(config.IDEMPOTENCY_TTL_HOURS),
  );

  return config;
}

export function resolveRefreshCookieOptions(options?: {
  sameSiteEnv?: string;
  secureEnv?: string;
  nodeEnv?: string;
  maxAgeMs?: number;
}): CookieOptions {
  const rawSameSite = (options?.sameSiteEnv ?? 'lax').trim().toLowerCase();
  const sameSite: RefreshCookieSameSite = ALLOWED_SAME_SITE.has(rawSameSite)
    ? (rawSameSite as RefreshCookieSameSite)
    : 'lax';

  const isProduction = (options?.nodeEnv ?? 'development').trim().toLowerCase() === 'production';
  const explicitSecure = options?.secureEnv?.trim().toLowerCase() === 'true';
  // SameSite=None exige Secure=true en navegadores modernos
  const secure = sameSite === 'none' || explicitSecure || isProduction;

  const base: CookieOptions = {
    httpOnly: true,
    sameSite,
    secure,
    path: '/api/v1/auth',
  };

  if (options?.maxAgeMs !== undefined) {
    base.maxAge = options.maxAgeMs;
  }

  return base;
}
