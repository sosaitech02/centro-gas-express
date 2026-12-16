import { Prisma } from '@prisma/client';

export class SanitizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SanitizationError';
  }
}

/** Toma únicamente las claves permitidas de un objeto plano (lista blanca explícita). */
export function pickAllowedFields<T extends Record<string, unknown>>(
  source: T,
  allowedKeys: readonly string[],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of allowedKeys) {
    if (Object.prototype.hasOwnProperty.call(source, key)) {
      out[key] = source[key];
    }
  }
  return out;
}

/**
 * Convierte un resultado sanitizado a un JSON seguro para PostgreSQL JSONB.
 * - Date → ISO string; Prisma.Decimal → string decimal.
 * - Rechaza undefined, funciones, símbolos, bigint, NaN/Infinity y ciclos.
 */
export function toJsonSafe(value: unknown, path = '$'): Prisma.InputJsonValue | null {
  return toJsonSafeInner(value, path, new WeakSet<object>());
}

function toJsonSafeInner(
  value: unknown,
  path: string,
  seen: WeakSet<object>,
): Prisma.InputJsonValue | null {
  if (value === null) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new SanitizationError(`Fecha inválida en ${path}.`);
    }
    return value.toISOString();
  }
  if (Prisma.Decimal.isDecimal(value)) {
    return (value as Prisma.Decimal).toFixed();
  }

  const type = typeof value;
  if (type === 'string' || type === 'boolean') return value as Prisma.InputJsonValue;
  if (type === 'number') {
    if (!Number.isFinite(value as number)) {
      throw new SanitizationError(`Número no finito en ${path}.`);
    }
    return value as Prisma.InputJsonValue;
  }
  if (type === 'undefined' || type === 'function' || type === 'symbol' || type === 'bigint') {
    throw new SanitizationError(`Valor no serializable (${type}) en ${path}.`);
  }

  if (Array.isArray(value)) {
    if (seen.has(value)) {
      throw new SanitizationError(`Estructura cíclica en ${path}.`);
    }
    seen.add(value);
    const mapped = value.map((item, idx) =>
      toJsonSafeInner(item, `${path}[${idx}]`, seen),
    );
    seen.delete(value);
    return mapped as Prisma.InputJsonValue;
  }

  if (type === 'object') {
    const obj = value as Record<string, unknown>;
    const proto = Object.getPrototypeOf(obj);
    if (proto !== Object.prototype && proto !== null) {
      throw new SanitizationError(`Instancia no serializable en ${path}.`);
    }
    if (seen.has(obj)) {
      throw new SanitizationError(`Estructura cíclica en ${path}.`);
    }
    seen.add(obj);
    const out: Record<string, Prisma.InputJsonValue> = {};
    for (const [key, child] of Object.entries(obj)) {
      if (child === undefined) continue;
      out[key] = toJsonSafeInner(
        child,
        `${path}.${key}`,
        seen,
      ) as Prisma.InputJsonValue;
    }
    seen.delete(obj);
    return out;
  }

  throw new SanitizationError(`Tipo no serializable en ${path}.`);
}