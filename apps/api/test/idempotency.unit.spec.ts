import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  DEFAULT_IDEMPOTENCY_LOCK_TTL_MS,
  DEFAULT_IDEMPOTENCY_TTL_HOURS,
  IDEMPOTENCY_HASH_VERSION,
  parseIdempotencyLockTtlMs,
  parseIdempotencyTtlHours,
  parsePurgeBatchLimit,
} from '../src/infrastructure/idempotency/idempotency.constants';
import {
  IdempotencyInProgressException,
  IdempotencyLockLostException,
  idempotencyConcurrencyException,
  idempotencyPayloadConflictException,
  invalidIdempotencyKeyException,
} from '../src/infrastructure/idempotency/idempotency.errors';
import { IdempotencyService } from '../src/infrastructure/idempotency/idempotency.service';
import {
  canonicalize,
  CanonicalizationError,
} from '../src/infrastructure/idempotency/utils/canonicalize.util';
import { hashRequestPayload, sha256Hex } from '../src/infrastructure/idempotency/utils/hash.util';
import {
  pickAllowedFields,
  SanitizationError,
  toJsonSafe,
} from '../src/infrastructure/idempotency/utils/sanitize.util';

function validateWithService(raw: string | undefined | null): string | null {
  const svc = new IdempotencyService({} as never);
  return svc.normalizeKey(raw);
}

describe('DEC-013 — Canonización, hash, claves, TTL, sanitización y errores', () => {
  describe('Canonización determinista y hash SHA-256', () => {
    it('objetos con distinto orden de propiedades producen el mismo hash', () => {
      const h1 = hashRequestPayload({ payload: { a: 1, b: { y: 2, x: 1 } } });
      const h2 = hashRequestPayload({ payload: { b: { x: 1, y: 2 }, a: 1 } });
      expect(h1).toBe(h2);
      expect(h1).toMatch(/^[0-9a-f]{64}$/);
    });

    it('arrays con distinto orden producen hashes diferentes (se conserva orden)', () => {
      const h1 = hashRequestPayload({ payload: [1, 2, 3] });
      const h2 = hashRequestPayload({ payload: [3, 2, 1] });
      expect(h1).not.toBe(h2);
    });

    it('distingue null de propiedad ausente y omite undefined', () => {
      expect(canonicalize({ a: null })).toBe('{"a":N}');
      expect(canonicalize({})).toBe('{}');
      expect(canonicalize({ a: undefined, b: 1 })).toBe('{"b":n1}');
      expect(hashRequestPayload({ payload: { a: null } })).not.toBe(
        hashRequestPayload({ payload: {} }),
      );
    });

    it('fechas equivalentes producen el mismo hash; fechas inválidas se rechazan', () => {
      const h1 = hashRequestPayload({ payload: { at: new Date('2026-12-16T10:00:00.000Z') } });
      const h2 = hashRequestPayload({ payload: { at: new Date('2026-12-16T10:00:00.000Z') } });
      expect(h1).toBe(h2);
      expect(() => canonicalize(new Date('invalid'))).toThrow(CanonicalizationError);
    });

    it('decimales equivalentes (0.5000 vs 0.5) producen el mismo hash', () => {
      const h1 = hashRequestPayload({ payload: { amount: new Prisma.Decimal('0.5000') } });
      const h2 = hashRequestPayload({ payload: { amount: new Prisma.Decimal('0.5') } });
      expect(h1).toBe(h2);
      expect(canonicalize(new Prisma.Decimal('0.5000'))).toBe('m"0.5"');
      expect(canonicalize(new Prisma.Decimal('-0.000'))).toBe('m"0"');
    });

    it('la codificación etiquetada evita colisiones entre valores tipados y objetos planos', () => {
      const iso = '2026-12-16T10:00:00.000Z';
      expect(canonicalize(new Date(iso))).not.toBe(canonicalize({ $date: iso }));
      expect(
        hashRequestPayload({ payload: { at: new Date(iso) } }),
      ).not.toBe(hashRequestPayload({ payload: { at: { $date: iso } } }));

      expect(canonicalize(new Prisma.Decimal('0.5'))).not.toBe(
        canonicalize({ $decimal: '0.5' }),
      );
      expect(
        hashRequestPayload({ payload: { amount: new Prisma.Decimal('0.5') } }),
      ).not.toBe(
        hashRequestPayload({ payload: { amount: { $decimal: '0.5' } } }),
      );

      const big = BigInt('9007199254740993');
      expect(canonicalize(big)).not.toBe(
        canonicalize({ $bigint: big.toString() }),
      );
    });

    it('incluye operationKey, método HTTP y versión del contrato de hash', () => {
      expect(IDEMPOTENCY_HASH_VERSION).toBe(1);
      const base = hashRequestPayload({
        operationKey: 'POST:/orders',
        payload: { a: 1 },
      });
      const otherOperation = hashRequestPayload({
        operationKey: 'POST:/orders/:id/confirm',
        payload: { a: 1 },
      });
      const otherMethod = hashRequestPayload({
        operationKey: 'POST:/orders',
        httpMethod: 'PUT',
        payload: { a: 1 },
      });
      const explicitPost = hashRequestPayload({
        operationKey: 'POST:/orders',
        httpMethod: 'POST',
        payload: { a: 1 },
      });
      expect(explicitPost).toBe(base);
      expect(
        new Set([base, otherOperation, otherMethod]).size,
      ).toBe(3);
    });

    it('rechaza instancias no planas (DTOs/clases) en la canonización', () => {
      class SampleDto {
        constructor(readonly id = '1') {}
      }
      expect(() => canonicalize(new SampleDto())).toThrow(CanonicalizationError);
      expect(() =>
        hashRequestPayload({ payload: { dto: new SampleDto() } }),
      ).toThrow(BadRequestException);
    });

    it('parámetros de ruta y consulta relevantes cambian el hash', () => {
      const base = hashRequestPayload({ payload: {} });
      const routeA = hashRequestPayload({ payload: {}, routeParams: { id: 'a' } });
      const routeB = hashRequestPayload({ payload: {}, routeParams: { id: 'b' } });
      const queryA = hashRequestPayload({ payload: {}, queryParams: { mode: 'EXCHANGE' } });
      expect(new Set([base, routeA, routeB, queryA]).size).toBe(4);
    });

    it('rechaza valores no serializables y estructuras cíclicas', () => {
      expect(() => canonicalize({ fn: () => 1 })).toThrow(CanonicalizationError);
      expect(() => canonicalize({ sym: Symbol('x') })).toThrow(CanonicalizationError);
      expect(() => canonicalize({ n: Number.NaN })).toThrow(CanonicalizationError);
      expect(() => canonicalize({ n: Infinity })).toThrow(CanonicalizationError);
      expect(() => canonicalize([undefined])).toThrow(CanonicalizationError);
      expect(() => canonicalize(undefined)).toThrow(CanonicalizationError);
      const cyclic: Record<string, unknown> = {};
      cyclic.self = cyclic;
      expect(() => canonicalize(cyclic)).toThrow(CanonicalizationError);
      expect(() => hashRequestPayload({ payload: { fn: () => 1 } })).toThrow(
        BadRequestException,
      );
    });

    it('sha256Hex es determinista y produce 64 hex', () => {
      expect(sha256Hex('abc')).toBe(
        'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      );
    });
  });

  describe('Validación exacta de Idempotency-Key', () => {
    it('acepta claves válidas de 8 a 128 caracteres y conserva identidad exacta', () => {
      const key = 'AbC-1234._:xyz';
      expect(validateWithService(key)).toBe(key);
      expect(validateWithService('a'.repeat(8))).toBe('a'.repeat(8));
      expect(validateWithService('a'.repeat(128))).toBe('a'.repeat(128));
    });

    it('trata cabecera ausente o vacía como null (sin idempotencia)', () => {
      expect(validateWithService(undefined)).toBeNull();
      expect(validateWithService(null)).toBeNull();
      expect(validateWithService('')).toBeNull();
    });

    it('rechaza claves malformadas sin normalizarlas silenciosamente', () => {
      const invalid = [
        'short',
        'a'.repeat(129),
        ' has-leading-space',
        'trailing-space ',
        '   ',
        'key with spaces',
        'key/slash',
        'ñandú12345',
      ];
      for (const key of invalid) {
        expect(() => validateWithService(key)).toThrow(BadRequestException);
      }
    });
  });

  describe('TTL de bloqueo y retención', () => {
    it('aplica valores predeterminados 60000 ms y 24 horas', () => {
      expect(parseIdempotencyLockTtlMs(undefined)).toBe(DEFAULT_IDEMPOTENCY_LOCK_TTL_MS);
      expect(parseIdempotencyTtlHours(undefined)).toBe(DEFAULT_IDEMPOTENCY_TTL_HOURS);
    });

    it('acepta valores válidos y rechaza negativos, cero o fuera de rango', () => {
      expect(parseIdempotencyLockTtlMs('5000')).toBe(5000);
      expect(parseIdempotencyTtlHours('2')).toBe(2);
      for (const bad of ['0', '-1', '999', 'abc', '1.5']) {
        expect(() => parseIdempotencyLockTtlMs(bad)).toThrow();
      }
      for (const bad of ['0', '-3', '721', 'x']) {
        expect(() => parseIdempotencyTtlHours(bad)).toThrow();
      }
    });

    it('valida batchLimit de purga', () => {
      expect(parsePurgeBatchLimit(undefined)).toBe(100);
      expect(parsePurgeBatchLimit(50)).toBe(50);
      expect(() => parsePurgeBatchLimit(0)).toThrow();
      expect(() => parsePurgeBatchLimit(1001)).toThrow();
    });
  });

  describe('Sanitización por lista blanca y JSON seguro', () => {
    it('pickAllowedFields excluye cualquier propiedad no permitida', () => {
      const picked = pickAllowedFields(
        { id: '1', username: 'u', passwordHash: 'secret', token: 'jwt', extra: 1 },
        ['id', 'username'],
      );
      expect(picked).toEqual({ id: '1', username: 'u' });
      expect(JSON.stringify(picked)).not.toContain('secret');
    });

    it('toJsonSafe convierte Date y Decimal y rechaza valores no serializables o cíclicos', () => {
      const date = new Date('2026-12-16T12:00:00.000Z');
      expect(
        toJsonSafe({
          date,
          amount: new Prisma.Decimal('10.50'),
          nested: [null, true, 'x'],
        }),
      ).toEqual({
        date: '2026-12-16T12:00:00.000Z',
        amount: '10.5',
        nested: [null, true, 'x'],
      });

      expect(() => toJsonSafe({ a: undefined })).not.toThrow(); // se omite
      expect(() => toJsonSafe({ a: Number.NaN })).toThrow(SanitizationError);
      expect(() => toJsonSafe({ a: () => 1 })).toThrow(SanitizationError);
      const cyclic: Record<string, unknown> = {};
      cyclic.self = cyclic;
      expect(() => toJsonSafe(cyclic)).toThrow(SanitizationError);
    });
  });

  describe('Errores contractuales', () => {
    it('construye respuestas con códigos HTTP/errorCode correctos', () => {
      const invalid = invalidIdempotencyKeyException();
      expect(invalid.getStatus()).toBe(400);
      expect(invalid.getResponse()).toEqual(
        expect.objectContaining({ errorCode: 'INVALID_IDEMPOTENCY_KEY' }),
      );

      const conflict = idempotencyPayloadConflictException();
      expect(conflict.getStatus()).toBe(409);
      expect(conflict.getResponse()).toEqual(
        expect.objectContaining({
          errorCode: 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD',
        }),
      );

      const inProgress = new IdempotencyInProgressException();
      expect(inProgress.getStatus()).toBe(409);
      expect(inProgress.retryAfterSeconds).toBe(1);
      expect(inProgress.getResponse()).toEqual(
        expect.objectContaining({ errorCode: 'IDEMPOTENCY_IN_PROGRESS' }),
      );

      const lost = new IdempotencyLockLostException();
      expect(lost.getStatus()).toBe(409);
      expect(lost.getResponse()).toEqual(
        expect.objectContaining({ errorCode: 'IDEMPOTENCY_LOCK_LOST' }),
      );

      const concurrency = idempotencyConcurrencyException();
      expect(concurrency.getStatus()).toBe(409);
      expect(concurrency.getResponse()).toEqual(
        expect.objectContaining({ errorCode: 'IDEMPOTENCY_CONCURRENCY_CONFLICT' }),
      );
    });
  });
});