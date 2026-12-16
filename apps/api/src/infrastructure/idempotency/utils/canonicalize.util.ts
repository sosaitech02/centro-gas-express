import { Prisma } from '@prisma/client';

const MAX_DEPTH = 64;

export class CanonicalizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CanonicalizationError';
  }
}

/**
 * Serialización canónica determinista y sin ambigüedad de tipos:
 * - Codificación etiquetada por tipo (`s` string, `n` número, `d` fecha, `m` decimal,
 *   `i` bigint, objetos `{...}` con claves ordenadas, arrays `[...]` en orden), de modo
 *   que valores tipados nunca colisionan con objetos planos equivalentes.
 * - Propiedades de objeto ordenadas alfabéticamente y `undefined` omitidas.
 * - `null` se conserva y se distingue de propiedad ausente.
 * - Arrays conservan su orden; elementos `undefined` se rechazan.
 * - Fechas válidas → ISO-8601; Decimal de Prisma → representación decimal normalizada.
 * - Instancias no planas (DTOs, Map, Set, clases) se rechazan explícitamente.
 * - Valores no serializables, no finitos o cíclicos se rechazan.
 */
export function canonicalize(value: unknown): string {
  return encode(value, new WeakSet<object>(), 0);
}

function encode(value: unknown, seen: WeakSet<object>, depth: number): string {
  if (depth > MAX_DEPTH) {
    throw new CanonicalizationError('El valor excede la profundidad máxima de canonización.');
  }

  if (value === null) return 'N';

  const type = typeof value;
  if (type === 'boolean') return value ? 'T' : 'F';
  if (type === 'string') return `s${JSON.stringify(value)}`;
  if (type === 'number') {
    if (!Number.isFinite(value as number)) {
      throw new CanonicalizationError('Los números no finitos no son serializables.');
    }
    return `n${JSON.stringify(Object.is(value, -0) ? 0 : (value as number))}`;
  }
  if (type === 'bigint') return `i${JSON.stringify((value as bigint).toString())}`;
  if (type === 'undefined') {
    throw new CanonicalizationError('El valor undefined no es serializable en esta posición.');
  }
  if (type === 'function' || type === 'symbol') {
    throw new CanonicalizationError(`El tipo ${type} no es serializable.`);
  }

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new CanonicalizationError('Fecha inválida no serializable.');
    }
    return `d${JSON.stringify(value.toISOString())}`;
  }

  if (Prisma.Decimal.isDecimal(value)) {
    const decimal = value as Prisma.Decimal;
    if (!decimal.isFinite()) {
      throw new CanonicalizationError('Decimal no finito no serializable.');
    }
    const normalized = decimal.isZero() ? '0' : decimal.toFixed();
    return `m${JSON.stringify(normalized)}`;
  }

  if (Array.isArray(value)) {
    if (seen.has(value)) {
      throw new CanonicalizationError('Estructura cíclica detectada.');
    }
    seen.add(value);
    const items: string[] = [];
    for (let i = 0; i < value.length; i += 1) {
      items.push(encode(value[i], seen, depth + 1));
    }
    seen.delete(value);
    return `[${items.join(',')}]`;
  }

  if (type === 'object') {
    const obj = value as Record<string, unknown>;
    const proto = Object.getPrototypeOf(obj);
    if (proto !== Object.prototype && proto !== null) {
      throw new CanonicalizationError('Instancia no serializable en la canonización.');
    }
    if (seen.has(obj)) {
      throw new CanonicalizationError('Estructura cíclica detectada.');
    }
    seen.add(obj);
    const keys = Object.keys(obj).sort();
    const parts: string[] = [];
    for (const key of keys) {
      const child = obj[key];
      if (child === undefined) continue;
      parts.push(`${JSON.stringify(key)}:${encode(child, seen, depth + 1)}`);
    }
    seen.delete(obj);
    return `{${parts.join(',')}}`;
  }

  throw new CanonicalizationError(`Tipo no soportado: ${type}`);
}

export function isCanonicalizationError(error: unknown): error is CanonicalizationError {
  return error instanceof CanonicalizationError;
}
