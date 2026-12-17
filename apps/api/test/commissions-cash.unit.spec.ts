import {
  CashDirection,
  CashMovementType,
  Currency,
  ParticipantRole,
  PaymentMethod,
  PaymentStatus,
  Prisma,
} from '@prisma/client';
import {
  computeCashSessionClose,
  computePaymentAmounts,
  computeSessionExpectedBalances,
  sanitizeAndValidatePosReference,
} from '../src/modules/cash-payments/utils/cash-payments.util';
import {
  calculateDeliveryCommissions,
  computeCommissionableBaseNio,
  parseSettlementPeriodDates,
  parseSignedNonZeroNioDecimal,
} from '../src/modules/dispatch-commissions/utils/commissions.util';

describe('Ola 3B.1 — Cálculos puros en Prisma.Decimal (Comisiones y Caja Multimoneda)', () => {
  describe('Motor de Comisiones (PROP-OQ-004 / DEC-009)', () => {
    it('calcula bolsa única 10 % para 1 motorizado excluyendo ítems no comisionables', () => {
      const result = calculateDeliveryCommissions({
        items: [
          {
            lineTotalNio: new Prisma.Decimal('480.00'),
            isCommissionableSnapshot: true,
          },
          {
            lineTotalNio: new Prisma.Decimal('65.00'),
            isCommissionableSnapshot: false, // Garrafón de agua
          },
          {
            lineTotalNio: new Prisma.Decimal('150.00'),
            isCommissionableSnapshot: false, // Válvula / accesorio
          },
        ],
        participants: [
          {
            id: 'part-1',
            driverId: 'drv-1',
            participantRole: ParticipantRole.PRINCIPAL,
            weight: new Prisma.Decimal('1.0000'),
          },
        ],
        ruleRate: new Prisma.Decimal('0.1000'),
      });

      expect(result.commissionableBaseNio.toFixed(2)).toBe('480.00');
      expect(result.rateSnapshot.toFixed(4)).toBe('0.1000');
      expect(result.poolAmountNio.toFixed(2)).toBe('48.00');
      expect(result.shares).toHaveLength(1);
      expect(result.shares[0].amountNio.toFixed(2)).toBe('48.00');
      expect(result.shares[0].weightSnapshot.toFixed(4)).toBe('1.0000');
    });

    it('retorna 0 shares cuando ningún ítem del pedido es comisionable', () => {
      const base = computeCommissionableBaseNio([
        {
          lineTotalNio: new Prisma.Decimal('65.00'),
          isCommissionableSnapshot: false,
        },
      ]);
      expect(base.toFixed(2)).toBe('0.00');

      const result = calculateDeliveryCommissions({
        items: [
          {
            lineTotalNio: new Prisma.Decimal('65.00'),
            isCommissionableSnapshot: false,
          },
        ],
        participants: [
          {
            id: 'part-1',
            driverId: 'drv-1',
            participantRole: ParticipantRole.PRINCIPAL,
            weight: new Prisma.Decimal('1.0000'),
          },
        ],
        ruleRate: new Prisma.Decimal('0.1000'),
      });

      expect(result.poolAmountNio.toFixed(2)).toBe('0.00');
      expect(result.shares).toHaveLength(0);
    });

    it('reparte 50/50 con cuadre exacto de centavos en montos impares (C$ 333.33 -> pool C$ 33.33 -> 16.67 + 16.66 = 33.33)', () => {
      const result = calculateDeliveryCommissions({
        items: [
          {
            lineTotalNio: new Prisma.Decimal('333.33'),
            isCommissionableSnapshot: true,
          },
        ],
        participants: [
          // Desordenados a propósito para verificar orden determinista PRINCIPAL -> SUPPORT
          {
            id: 'part-b',
            driverId: 'drv-support',
            participantRole: ParticipantRole.SUPPORT,
            weight: new Prisma.Decimal('0.5000'),
          },
          {
            id: 'part-a',
            driverId: 'drv-principal',
            participantRole: ParticipantRole.PRINCIPAL,
            weight: new Prisma.Decimal('0.5000'),
          },
        ],
        ruleRate: new Prisma.Decimal('0.1000'),
      });

      expect(result.poolAmountNio.toFixed(2)).toBe('33.33');
      expect(result.shares).toHaveLength(2);
      expect(result.shares[0].driverId).toBe('drv-principal');
      expect(result.shares[0].amountNio.toFixed(2)).toBe('16.67');
      expect(result.shares[1].driverId).toBe('drv-support');
      expect(result.shares[1].amountNio.toFixed(2)).toBe('16.66');

      const sumShares = result.shares.reduce(
        (acc, s) => acc.plus(s.amountNio),
        new Prisma.Decimal('0.00'),
      );
      expect(sumShares.toFixed(2)).toBe(result.poolAmountNio.toFixed(2));
    });

    it('reparte 70/30 con monto impar y cuadra exacto sin pérdida de centavos', () => {
      // Base 999.95 * 0.1000 = 99.995 -> ROUND_HALF_UP = 100.00; probemos base 333.35 * 0.1000 = 33.335 -> 33.34
      // 33.34 * 0.7000 = 23.338 -> 23.34; último = 33.34 - 23.34 = 10.00
      const r1 = calculateDeliveryCommissions({
        items: [
          {
            lineTotalNio: new Prisma.Decimal('333.35'),
            isCommissionableSnapshot: true,
          },
        ],
        participants: [
          {
            id: 'p1',
            driverId: 'd1',
            participantRole: ParticipantRole.PRINCIPAL,
            weight: new Prisma.Decimal('0.7000'),
          },
          {
            id: 'p2',
            driverId: 'd2',
            participantRole: ParticipantRole.SUPPORT,
            weight: new Prisma.Decimal('0.3000'),
          },
        ],
        ruleRate: new Prisma.Decimal('0.1000'),
      });
      expect(r1.poolAmountNio.toFixed(2)).toBe('33.34');
      expect(r1.shares[0].amountNio.toFixed(2)).toBe('23.34');
      expect(r1.shares[1].amountNio.toFixed(2)).toBe('10.00');
      expect(
        r1.shares[0].amountNio.plus(r1.shares[1].amountNio).toFixed(2),
      ).toBe('33.34');

      // Caso con tasa 3 decimales (0.1250) sobre 101.00 = 12.625 -> ROUND_HALF_UP = 12.63; 70/30: 8.841 -> 8.84 + 3.79 = 12.63
      const r2 = calculateDeliveryCommissions({
        items: [
          {
            lineTotalNio: new Prisma.Decimal('101.00'),
            isCommissionableSnapshot: true,
          },
        ],
        participants: [
          {
            id: 'p1',
            driverId: 'd1',
            participantRole: ParticipantRole.PRINCIPAL,
            weight: new Prisma.Decimal('0.7000'),
          },
          {
            id: 'p2',
            driverId: 'd2',
            participantRole: ParticipantRole.SUPPORT,
            weight: new Prisma.Decimal('0.3000'),
          },
        ],
        ruleRate: new Prisma.Decimal('0.1250'),
      });
      expect(r2.poolAmountNio.toFixed(2)).toBe('12.63');
      expect(r2.shares[0].amountNio.toFixed(2)).toBe('8.84');
      expect(r2.shares[1].amountNio.toFixed(2)).toBe('3.79');
      expect(
        r2.shares[0].amountNio.plus(r2.shares[1].amountNio).toFixed(2),
      ).toBe('12.63');
    });

    it('parsea ajustes con signo no cero y rechaza 0.00 o rangos de fechas invertidos', () => {
      expect(parseSignedNonZeroNioDecimal('-25.50').toFixed(2)).toBe('-25.50');
      expect(parseSignedNonZeroNioDecimal('40.00').toFixed(2)).toBe('40.00');
      expect(() => parseSignedNonZeroNioDecimal('0')).toThrow();
      expect(() => parseSignedNonZeroNioDecimal('-0.00')).toThrow();
      expect(() =>
        parseSettlementPeriodDates('2026-12-20', '2026-12-10'),
      ).toThrow();
    });
  });

  describe('Motor Monetario de Caja y Pagos (DEC-010 / RNF-PCI-01)', () => {
    it('calcula CASH_NIO con vuelto exacto y rechaza monto insuficiente', () => {
      const res = computePaymentAmounts({
        orderTotalNio: new Prisma.Decimal('480.00'),
        paymentMethod: PaymentMethod.CASH_NIO,
        currency: Currency.NIO,
        amountOriginal: '1000.00',
      });

      expect(res.currency).toBe(Currency.NIO);
      expect(res.amountOriginal.toFixed(2)).toBe('1000.00');
      expect(res.amountNio.toFixed(2)).toBe('1000.00');
      expect(res.changeNio.toFixed(2)).toBe('520.00');
      expect(res.exchangeRateApplied).toBeNull();

      expect(() =>
        computePaymentAmounts({
          orderTotalNio: new Prisma.Decimal('480.00'),
          paymentMethod: PaymentMethod.CASH_NIO,
          amountOriginal: '400.00',
        }),
      ).toThrow(/menor al total/);
    });

    it('calcula CASH_USD con snapshot TC vigente y vuelto SIEMPRE en C$ (ROUND_HALF_UP — Flujo 5 API-CONTRACTS)', () => {
      const res = computePaymentAmounts({
        orderTotalNio: new Prisma.Decimal('500.00'),
        paymentMethod: PaymentMethod.CASH_USD,
        currency: Currency.USD,
        amountOriginal: '20.00',
        activeUsdToNioRate: new Prisma.Decimal('36.6243'),
        activeExchangeRateId: 'rate-1',
      });

      // 20.00 * 36.6243 = 732.486 -> ROUND_HALF_UP = 732.49; vuelto = 232.49
      expect(res.currency).toBe(Currency.USD);
      expect(res.exchangeRateId).toBe('rate-1');
      expect(res.exchangeRateApplied?.toFixed(4)).toBe('36.6243');
      expect(res.amountNio.toFixed(2)).toBe('732.49');
      expect(res.changeNio.toFixed(2)).toBe('232.49');

      // Rechaza USD insuficiente
      expect(() =>
        computePaymentAmounts({
          orderTotalNio: new Prisma.Decimal('500.00'),
          paymentMethod: PaymentMethod.CASH_USD,
          amountOriginal: '10.00',
          activeUsdToNioRate: new Prisma.Decimal('36.6243'),
        }),
      ).toThrow(/menor al total/);
    });

    it('calcula DEBIT_POS_NIO y DEBIT_POS_USD con cambio 0.00 y rechaza PAN en posReference (RNF-PCI-01)', () => {
      const posNio = computePaymentAmounts({
        orderTotalNio: new Prisma.Decimal('480.00'),
        paymentMethod: PaymentMethod.DEBIT_POS_NIO,
        amountOriginal: '480.00',
        posReference: 'AUT-982341',
      });
      expect(posNio.changeNio.toFixed(2)).toBe('0.00');
      expect(posNio.posReference).toBe('AUT-982341');

      const posUsd = computePaymentAmounts({
        orderTotalNio: new Prisma.Decimal('500.00'),
        paymentMethod: PaymentMethod.DEBIT_POS_USD,
        activeUsdToNioRate: new Prisma.Decimal('36.6200'),
        posReference: 'VCH-7712',
      });
      // 500.00 / 36.6200 = 13.6537 -> 13.65 USD
      expect(posUsd.amountOriginal.toFixed(2)).toBe('13.65');
      expect(posUsd.changeNio.toFixed(2)).toBe('0.00');
      expect(posUsd.exchangeRateApplied?.toFixed(4)).toBe('36.6200');

      // Rechaza números de tarjeta PAN (16 dígitos con o sin espacios/guiones)
      expect(() =>
        sanitizeAndValidatePosReference(
          PaymentMethod.DEBIT_POS_NIO,
          '4532 1122 3344 5566',
        ),
      ).toThrow(/números de tarjeta/);
      expect(() =>
        sanitizeAndValidatePosReference(
          PaymentMethod.DEBIT_POS_USD,
          '4532112233445566',
        ),
      ).toThrow(/números de tarjeta/);

      // Rechaza desajuste método/moneda
      expect(() =>
        computePaymentAmounts({
          orderTotalNio: new Prisma.Decimal('480.00'),
          paymentMethod: PaymentMethod.CASH_NIO,
          currency: Currency.USD,
          amountOriginal: '480.00',
        }),
      ).toThrow(/exige moneda NIO/);
    });

    it('calcula arqueo esperado y cierre físico separado sin doble conteo de PAYMENT_IN y descontando vueltos C$ de pagos USD', () => {
      const rate = new Prisma.Decimal('36.6200');
      const expected = computeSessionExpectedBalances({
        openingCashNio: new Prisma.Decimal('1000.00'),
        openingCashUsd: new Prisma.Decimal('0.00'),
        payments: [
          // Pedido 1: C$ 500 pagado con C$ 1000 (vuelto C$ 500) -> +500 NIO neto
          {
            paymentMethod: PaymentMethod.CASH_NIO,
            currency: Currency.NIO,
            status: PaymentStatus.RECORDED,
            amountOriginal: new Prisma.Decimal('1000.00'),
            amountNio: new Prisma.Decimal('1000.00'),
            changeNio: new Prisma.Decimal('500.00'),
          },
          // Pedido 2: C$ 500 pagado con USD 20 a 36.6200 = C$ 732.40 (vuelto C$ 232.40) -> +20 USD, -232.40 NIO
          {
            paymentMethod: PaymentMethod.CASH_USD,
            currency: Currency.USD,
            status: PaymentStatus.RECORDED,
            amountOriginal: new Prisma.Decimal('20.00'),
            amountNio: new Prisma.Decimal('732.40'),
            changeNio: new Prisma.Decimal('232.40'),
          },
          // Pedido 3: C$ 480 POS NIO -> solo POS NIO
          {
            paymentMethod: PaymentMethod.DEBIT_POS_NIO,
            currency: Currency.NIO,
            status: PaymentStatus.RECORDED,
            amountOriginal: new Prisma.Decimal('480.00'),
            amountNio: new Prisma.Decimal('480.00'),
            changeNio: new Prisma.Decimal('0.00'),
          },
          // Pago anulado: NO debe sumar
          {
            paymentMethod: PaymentMethod.CASH_NIO,
            currency: Currency.NIO,
            status: PaymentStatus.VOIDED,
            amountOriginal: new Prisma.Decimal('999.00'),
            amountNio: new Prisma.Decimal('999.00'),
            changeNio: new Prisma.Decimal('0.00'),
          },
        ],
        movements: [
          // PAYMENT_IN de respaldo NO debe duplicarse
          {
            movementType: CashMovementType.PAYMENT_IN,
            currency: Currency.NIO,
            direction: CashDirection.IN,
            amountOriginal: new Prisma.Decimal('500.00'),
          },
          // Gasto operativo sí descuenta de Efectivo C$
          {
            movementType: CashMovementType.EXPENSE_OUT,
            currency: Currency.NIO,
            direction: CashDirection.OUT,
            amountOriginal: new Prisma.Decimal('100.00'),
          },
        ],
        activeUsdToNioRate: rate,
      });

      // Efectivo C$ = 1000 + 500 - 232.40 - 100 = 1167.60
      expect(expected.expectedCashNio.toFixed(2)).toBe('1167.60');
      expect(expected.expectedCashUsd.toFixed(2)).toBe('20.00');
      expect(expected.expectedDebitPosNio.toFixed(2)).toBe('480.00');
      expect(expected.expectedDebitPosUsd.toFixed(2)).toBe('0.00');
      // Consolidado = 1167.60 + (20 * 36.62 = 732.40) + 480.00 = 2380.00
      expect(expected.expectedConsolidatedNio?.toFixed(2)).toBe('2380.00');

      // Cierre con faltante de C$ 17.60 en efectivo C$
      const close = computeCashSessionClose({
        expected,
        countedCashNio: new Prisma.Decimal('1150.00'),
        countedCashUsd: new Prisma.Decimal('20.00'),
        countedDebitPosNio: new Prisma.Decimal('480.00'),
        countedDebitPosUsd: new Prisma.Decimal('0.00'),
        closingExchangeRateSnapshot: rate,
      });

      expect(close.consolidatedTotalNio.toFixed(2)).toBe('2362.40');
      expect(close.differenceNio.toFixed(2)).toBe('-17.60');
      expect(close.differenceCashNio.toFixed(2)).toBe('-17.60');
      expect(close.differenceCashUsd.toFixed(2)).toBe('0.00');
      expect(close.differenceDebitPosNio.toFixed(2)).toBe('0.00');
    });
  });
});
