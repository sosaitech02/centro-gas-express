import { BadRequestException, ConflictException } from '@nestjs/common';
import { PaymentMethod, Prisma } from '@prisma/client';

const TENDER_DECIMAL_REGEX = /^\d{1,10}(\.\d{1,2})?$/;

export interface ExpectedPaymentComputationInput {
  orderTotalNio: Prisma.Decimal;
  expectedPaymentMethod?: PaymentMethod | null;
  expectedTenderAmount?: string | number | null;
  activeUsdToNioRate?: Prisma.Decimal | null;
}

export interface ComputedExpectedPayment {
  expectedPaymentMethod: PaymentMethod | null;
  expectedTenderAmount: Prisma.Decimal | null;
  expectedExchangeRateSnapshot: Prisma.Decimal | null;
  expectedChangeNio: Prisma.Decimal | null;
}

function normalizeRawTender(
  raw: string | number | null | undefined,
): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      throw new BadRequestException({
        errorCode: 'INVALID_EXPECTED_TENDER_AMOUNT',
        message: 'El monto con el que paga el cliente debe ser un número decimal válido.',
      });
    }
    return String(raw);
  }
  const trimmed = raw.trim();
  return trimmed.length === 0 ? null : trimmed;
}

export function parseExpectedTenderAmount(
  raw: string | number | null | undefined,
): Prisma.Decimal | null {
  const normalized = normalizeRawTender(raw);
  if (normalized === null) return null;

  if (!TENDER_DECIMAL_REGEX.test(normalized)) {
    throw new BadRequestException({
      errorCode: 'INVALID_EXPECTED_TENDER_AMOUNT',
      message:
        'El monto con el que paga el cliente debe ser un decimal positivo con hasta 2 decimales.',
    });
  }

  const parsed = new Prisma.Decimal(normalized).toDecimalPlaces(
    2,
    Prisma.Decimal.ROUND_HALF_UP,
  );
  if (parsed.lte(0)) {
    throw new BadRequestException({
      errorCode: 'INVALID_EXPECTED_TENDER_AMOUNT',
      message: 'El monto con el que paga el cliente debe ser mayor a 0.',
    });
  }

  return parsed;
}

/**
 * Calcula en precisión exacta (Prisma.Decimal, ROUND_HALF_UP) el pago previsto
 * y el cambio en córdobas (C$) que debe llevar el motorizado (DEC-014, DEC-010).
 */
export function computeExpectedPayment(
  input: ExpectedPaymentComputationInput,
): ComputedExpectedPayment {
  const method = input.expectedPaymentMethod ?? null;
  const rawTender = normalizeRawTender(input.expectedTenderAmount);
  const orderTotal = new Prisma.Decimal(input.orderTotalNio).toDecimalPlaces(
    2,
    Prisma.Decimal.ROUND_HALF_UP,
  );

  // 1. Sin método previsto
  if (method === null) {
    if (rawTender !== null) {
      throw new BadRequestException({
        errorCode: 'EXPECTED_PAYMENT_METHOD_REQUIRED',
        message:
          'Debes indicar la forma de pago prevista antes de registrar el monto con el que paga el cliente.',
      });
    }
    return {
      expectedPaymentMethod: null,
      expectedTenderAmount: null,
      expectedExchangeRateSnapshot: null,
      expectedChangeNio: null,
    };
  }

  // 2. Tarjeta POS (débito C$ o USD): no admite monto de billete ni cambio
  if (
    method === PaymentMethod.DEBIT_POS_NIO ||
    method === PaymentMethod.DEBIT_POS_USD
  ) {
    if (rawTender !== null) {
      throw new BadRequestException({
        errorCode: 'TENDER_AMOUNT_NOT_APPLICABLE_FOR_POS',
        message:
          'El monto de billete solo aplica para pagos en efectivo, no para pagos con tarjeta POS.',
      });
    }
    return {
      expectedPaymentMethod: method,
      expectedTenderAmount: null,
      expectedExchangeRateSnapshot: null,
      expectedChangeNio: null,
    };
  }

  // 3. Efectivo C$ (CASH_NIO)
  if (method === PaymentMethod.CASH_NIO) {
    const tender = parseExpectedTenderAmount(rawTender);
    if (tender === null) {
      return {
        expectedPaymentMethod: method,
        expectedTenderAmount: null,
        expectedExchangeRateSnapshot: null,
        expectedChangeNio: null,
      };
    }

    if (tender.lt(orderTotal)) {
      throw new BadRequestException({
        errorCode: 'EXPECTED_TENDER_INSUFFICIENT',
        message: `El monto ingresado (C$ ${tender.toFixed(2)}) es menor al total del pedido (C$ ${orderTotal.toFixed(2)}).`,
        details: [
          {
            currency: 'NIO',
            orderTotalNio: orderTotal.toFixed(2),
            expectedTenderAmount: tender.toFixed(2),
          },
        ],
      });
    }

    const changeNio = tender
      .minus(orderTotal)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    return {
      expectedPaymentMethod: method,
      expectedTenderAmount: tender,
      expectedExchangeRateSnapshot: null,
      expectedChangeNio: changeNio,
    };
  }

  // 4. Efectivo USD (CASH_USD — cambio siempre en C$ con snapshot de tipo de cambio, DEC-010)
  const tenderUsd = parseExpectedTenderAmount(rawTender);
  if (tenderUsd === null) {
    return {
      expectedPaymentMethod: method,
      expectedTenderAmount: null,
      expectedExchangeRateSnapshot: null,
      expectedChangeNio: null,
    };
  }

  if (!input.activeUsdToNioRate || input.activeUsdToNioRate.lte(0)) {
    throw new ConflictException({
      errorCode: 'ACTIVE_EXCHANGE_RATE_REQUIRED',
      message:
        'No existe un tipo de cambio USD→NIO vigente configurado para calcular el cambio en córdobas.',
    });
  }

  const rateSnapshot = new Prisma.Decimal(
    input.activeUsdToNioRate,
  ).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
  const tenderNioEquivalent = tenderUsd
    .mul(rateSnapshot)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

  if (tenderNioEquivalent.lt(orderTotal)) {
    throw new BadRequestException({
      errorCode: 'EXPECTED_TENDER_INSUFFICIENT',
      message: `El monto ingresado ($${tenderUsd.toFixed(2)} USD ≈ C$ ${tenderNioEquivalent.toFixed(2)}) es menor al total del pedido (C$ ${orderTotal.toFixed(2)}).`,
      details: [
        {
          currency: 'USD',
          orderTotalNio: orderTotal.toFixed(2),
          expectedTenderAmount: tenderUsd.toFixed(2),
          exchangeRate: rateSnapshot.toFixed(4),
          tenderNioEquivalent: tenderNioEquivalent.toFixed(2),
        },
      ],
    });
  }

  const changeNio = tenderNioEquivalent
    .minus(orderTotal)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

  return {
    expectedPaymentMethod: method,
    expectedTenderAmount: tenderUsd,
    expectedExchangeRateSnapshot: rateSnapshot,
    expectedChangeNio: changeNio,
  };
}
