import { BadRequestException, ConflictException } from '@nestjs/common';
import { ParticipantRole, PaymentMethod, Prisma } from '@prisma/client';
import {
  computeDualDeliveryDurations,
  computePerDriverActiveShare,
  evaluateDriversCapacity,
  normalizeDeliveryParticipants,
  parseOptionalDateRange,
  type DriverCapacitySnapshot,
} from '../src/modules/dispatch-commissions/utils/dispatch.util';
import {
  computeExpectedPayment,
  parseExpectedTenderAmount,
} from '../src/modules/orders/utils/expected-payment.util';

describe('Ola 2B.1 — Utilidades puras de Despacho y Motorizados (unit)', () => {
  describe('computeDualDeliveryDurations (DEC-008)', () => {
    it('calcula exactamente totalDurationSeconds (Asignado->Entregado) y transitDurationSeconds (En camino->Entregado)', () => {
      const assignedAt = new Date('2026-12-16T15:00:00.000Z');
      const inTransitAt = new Date('2026-12-16T15:08:00.000Z');
      const deliveredAt = new Date('2026-12-16T15:23:00.000Z');

      const res = computeDualDeliveryDurations(assignedAt, inTransitAt, deliveredAt);

      expect(res.totalDurationSeconds).toBe(1380);
      expect(res.assignedToDeliveredSeconds).toBe(1380);
      expect(res.transitDurationSeconds).toBe(900);
      expect(res.inTransitToDeliveredSeconds).toBe(900);
    });

    it('nunca retorna segundos negativos ante desfases mínimos de reloj', () => {
      const t = new Date('2026-12-16T15:10:00.000Z');
      const earlier = new Date('2026-12-16T15:09:59.000Z');
      const res = computeDualDeliveryDurations(t, t, earlier);
      expect(res.totalDurationSeconds).toBe(0);
      expect(res.transitDurationSeconds).toBe(0);
    });
  });

  describe('computePerDriverActiveShare y evaluateDriversCapacity', () => {
    const driverA: DriverCapacitySnapshot = {
      driverId: '11111111-1111-4111-8111-111111111111',
      driverCode: 'MOT-001',
      fullName: 'Carlos Ruiz',
      motoCylinderCapacity: 2,
      activeCylinderLoad: 1,
      availableCapacity: 1,
    };
    const driverB: DriverCapacitySnapshot = {
      driverId: '22222222-2222-4222-8222-222222222222',
      driverCode: 'MOT-002',
      fullName: 'Luis Gómez',
      motoCylinderCapacity: 2,
      activeCylinderLoad: 0,
      availableCapacity: 2,
    };

    it('calcula reparto de carga activa con techo entero', () => {
      expect(computePerDriverActiveShare(0, 1)).toBe(0);
      expect(computePerDriverActiveShare(2, 1)).toBe(2);
      expect(computePerDriverActiveShare(3, 2)).toBe(2);
      expect(computePerDriverActiveShare(4, 2)).toBe(2);
    });

    it('detecta exceso cuando 1 motorizado supera su capacidad disponible', () => {
      const ok = evaluateDriversCapacity(1, [driverA]);
      expect(ok.exceeded).toBe(false);
      expect(ok.driverBreakdown[0].projectedLoad).toBe(2);

      const exceeded = evaluateDriversCapacity(2, [driverA]);
      expect(exceeded.exceeded).toBe(true);
      expect(exceeded.driverBreakdown[0].projectedLoad).toBe(3);
      expect(exceeded.driverBreakdown[0].exceedsIndividual).toBe(true);
    });

    it('permite 2 motorizados cuando su capacidad combinada cubre la carga y bloquea si no alcanza', () => {
      const fits = evaluateDriversCapacity(3, [driverA, driverB]);
      expect(fits.exceeded).toBe(false);
      expect(fits.combinedAvailableCapacity).toBe(3);

      const tooHeavy = evaluateDriversCapacity(4, [driverA, driverB]);
      expect(tooHeavy.exceeded).toBe(true);
      expect(tooHeavy.combinedAvailableCapacity).toBe(3);
    });

    it('permite pedidos sin cilindros que consuman capacidad (ej. accesorios) aunque el motorizado esté lleno', () => {
      const fullDriver: DriverCapacitySnapshot = {
        ...driverA,
        activeCylinderLoad: 2,
        availableCapacity: 0,
      };
      const res = evaluateDriversCapacity(0, [fullDriver]);
      expect(res.exceeded).toBe(false);
    });
  });

  describe('normalizeDeliveryParticipants', () => {
    const id1 = '11111111-1111-4111-8111-111111111111';
    const id2 = '22222222-2222-4222-8222-222222222222';
    const id3 = '33333333-3333-4333-8333-333333333333';

    it('asigna 1.0000 a 1 motorizado y 0.5000/0.5000 por defecto a 2 motorizados desde la regla vigente', () => {
      const single = normalizeDeliveryParticipants({ driverIds: [id1] });
      expect(single).toHaveLength(1);
      expect(single[0].participantRole).toBe(ParticipantRole.PRINCIPAL);
      expect(single[0].weight.toFixed(4)).toBe('1.0000');

      const pair = normalizeDeliveryParticipants(
        { driverIds: [id1, id2] },
        { PRINCIPAL: 0.6, SUPPORT: 0.4 },
      );
      expect(pair).toHaveLength(2);
      expect(pair[0].participantRole).toBe(ParticipantRole.PRINCIPAL);
      expect(pair[0].weight.toFixed(4)).toBe('0.6000');
      expect(pair[1].participantRole).toBe(ParticipantRole.SUPPORT);
      expect(pair[1].weight.toFixed(4)).toBe('0.4000');
    });

    it('acepta pesos exactos personalizados que sumen 1.0000 y rechaza sumas inválidas o duplicados', () => {
      const custom = normalizeDeliveryParticipants({
        participants: [
          { driverId: id1, participantRole: ParticipantRole.PRINCIPAL, weight: '0.7000' },
          { driverId: id2, participantRole: ParticipantRole.SUPPORT, weight: '0.3000' },
        ],
      });
      expect(custom[0].weight.toFixed(4)).toBe('0.7000');
      expect(custom[1].weight.toFixed(4)).toBe('0.3000');

      expect(() =>
        normalizeDeliveryParticipants({
          participants: [
            { driverId: id1, weight: '0.6000' },
            { driverId: id2, weight: '0.3000' },
          ],
        }),
      ).toThrow(BadRequestException);

      expect(() =>
        normalizeDeliveryParticipants({ driverIds: [id1, id1] }),
      ).toThrow(BadRequestException);

      expect(() =>
        normalizeDeliveryParticipants({ driverIds: [id1, id2, id3] }),
      ).toThrow(BadRequestException);
    });
  });

  describe('parseOptionalDateRange', () => {
    it('valida fechas calendario ISO y rechaza rangos invertidos', () => {
      const valid = parseOptionalDateRange('2026-12-01', '2026-12-16');
      expect(valid?.gte?.toISOString()).toBe('2026-12-01T00:00:00.000Z');
      expect(valid?.lte?.toISOString()).toBe('2026-12-16T23:59:59.999Z');

      expect(() => parseOptionalDateRange('2026-02-31', '2026-03-01')).toThrow(
        BadRequestException,
      );
      expect(() => parseOptionalDateRange('2026-12-20', '2026-12-10')).toThrow(
        BadRequestException,
      );
    });
  });

  describe('computeExpectedPayment (DEC-014 / DEC-010)', () => {
    it('calcula cambio exacto en CASH_NIO (C$ 550.00 con C$ 1,000.00 -> C$ 450.00) y pago exacto (C$ 0.00)', () => {
      const res = computeExpectedPayment({
        orderTotalNio: new Prisma.Decimal('550.00'),
        expectedPaymentMethod: PaymentMethod.CASH_NIO,
        expectedTenderAmount: '1000.00',
      });
      expect(res.expectedPaymentMethod).toBe(PaymentMethod.CASH_NIO);
      expect(res.expectedTenderAmount?.toFixed(2)).toBe('1000.00');
      expect(res.expectedExchangeRateSnapshot).toBeNull();
      expect(res.expectedChangeNio?.toFixed(2)).toBe('450.00');

      const exact = computeExpectedPayment({
        orderTotalNio: new Prisma.Decimal('550.00'),
        expectedPaymentMethod: PaymentMethod.CASH_NIO,
        expectedTenderAmount: '550',
      });
      expect(exact.expectedTenderAmount?.toFixed(2)).toBe('550.00');
      expect(exact.expectedChangeNio?.toFixed(2)).toBe('0.00');
    });

    it('calcula cambio en C$ para CASH_USD con snapshot de TC ($20.00 a 36.6200 = C$ 732.40 -> cambio C$ 182.40)', () => {
      const res = computeExpectedPayment({
        orderTotalNio: new Prisma.Decimal('550.00'),
        expectedPaymentMethod: PaymentMethod.CASH_USD,
        expectedTenderAmount: '20.00',
        activeUsdToNioRate: new Prisma.Decimal('36.6200'),
      });
      expect(res.expectedPaymentMethod).toBe(PaymentMethod.CASH_USD);
      expect(res.expectedTenderAmount?.toFixed(2)).toBe('20.00');
      expect(res.expectedExchangeRateSnapshot?.toFixed(4)).toBe('36.6200');
      expect(res.expectedChangeNio?.toFixed(2)).toBe('182.40');
    });

    it('permite omitir pago previsto o enviar CASH_NIO/CASH_USD sin billete y POS sin billete', () => {
      const none = computeExpectedPayment({
        orderTotalNio: new Prisma.Decimal('500.00'),
      });
      expect(none).toEqual({
        expectedPaymentMethod: null,
        expectedTenderAmount: null,
        expectedExchangeRateSnapshot: null,
        expectedChangeNio: null,
      });

      const cashNoBill = computeExpectedPayment({
        orderTotalNio: new Prisma.Decimal('500.00'),
        expectedPaymentMethod: PaymentMethod.CASH_USD,
        expectedTenderAmount: null,
      });
      expect(cashNoBill.expectedPaymentMethod).toBe(PaymentMethod.CASH_USD);
      expect(cashNoBill.expectedTenderAmount).toBeNull();
      expect(cashNoBill.expectedExchangeRateSnapshot).toBeNull();
      expect(cashNoBill.expectedChangeNio).toBeNull();

      const pos = computeExpectedPayment({
        orderTotalNio: new Prisma.Decimal('500.00'),
        expectedPaymentMethod: PaymentMethod.DEBIT_POS_NIO,
      });
      expect(pos.expectedPaymentMethod).toBe(PaymentMethod.DEBIT_POS_NIO);
      expect(pos.expectedTenderAmount).toBeNull();
      expect(pos.expectedChangeNio).toBeNull();
    });

    it('rechaza monto insuficiente (EXPECTED_TENDER_INSUFFICIENT), POS con monto, monto sin método y USD sin TC activo', () => {
      try {
        computeExpectedPayment({
          orderTotalNio: new Prisma.Decimal('550.00'),
          expectedPaymentMethod: PaymentMethod.CASH_NIO,
          expectedTenderAmount: '500.00',
        });
        fail('Debió rechazar monto insuficiente en NIO');
      } catch (err) {
        expect(err).toBeInstanceOf(BadRequestException);
        expect((err as BadRequestException).getResponse()).toMatchObject({
          errorCode: 'EXPECTED_TENDER_INSUFFICIENT',
        });
      }

      try {
        computeExpectedPayment({
          orderTotalNio: new Prisma.Decimal('550.00'),
          expectedPaymentMethod: PaymentMethod.CASH_USD,
          expectedTenderAmount: '10.00',
          activeUsdToNioRate: new Prisma.Decimal('36.6200'),
        });
        fail('Debió rechazar monto insuficiente en USD');
      } catch (err) {
        expect(err).toBeInstanceOf(BadRequestException);
        expect((err as BadRequestException).getResponse()).toMatchObject({
          errorCode: 'EXPECTED_TENDER_INSUFFICIENT',
        });
      }

      try {
        computeExpectedPayment({
          orderTotalNio: new Prisma.Decimal('500.00'),
          expectedPaymentMethod: PaymentMethod.DEBIT_POS_NIO,
          expectedTenderAmount: '500.00',
        });
        fail('Debió rechazar POS con monto');
      } catch (err) {
        expect(err).toBeInstanceOf(BadRequestException);
        expect((err as BadRequestException).getResponse()).toMatchObject({
          errorCode: 'TENDER_AMOUNT_NOT_APPLICABLE_FOR_POS',
        });
      }

      try {
        computeExpectedPayment({
          orderTotalNio: new Prisma.Decimal('500.00'),
          expectedPaymentMethod: null,
          expectedTenderAmount: '500.00',
        });
        fail('Debió rechazar monto sin método');
      } catch (err) {
        expect(err).toBeInstanceOf(BadRequestException);
        expect((err as BadRequestException).getResponse()).toMatchObject({
          errorCode: 'EXPECTED_PAYMENT_METHOD_REQUIRED',
        });
      }

      try {
        computeExpectedPayment({
          orderTotalNio: new Prisma.Decimal('500.00'),
          expectedPaymentMethod: PaymentMethod.CASH_USD,
          expectedTenderAmount: '20.00',
          activeUsdToNioRate: null,
        });
        fail('Debió rechazar CASH_USD sin TC activo');
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as ConflictException).getResponse()).toMatchObject({
          errorCode: 'ACTIVE_EXCHANGE_RATE_REQUIRED',
        });
      }

      expect(() => parseExpectedTenderAmount('0')).toThrow(BadRequestException);
      expect(() => parseExpectedTenderAmount('-50')).toThrow(BadRequestException);
    });
  });
});
