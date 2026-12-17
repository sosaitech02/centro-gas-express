import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  CashDirection,
  CashMovementType,
  Currency,
  PaymentMethod,
  PaymentStatus,
  Prisma,
} from '@prisma/client';
import { parseExactDecimal } from '../../../common/utils/decimal.util';

const PAYMENT_METHOD_CURRENCY_MAP: Record<PaymentMethod, Currency> = {
  [PaymentMethod.CASH_NIO]: Currency.NIO,
  [PaymentMethod.CASH_USD]: Currency.USD,
  [PaymentMethod.DEBIT_POS_NIO]: Currency.NIO,
  [PaymentMethod.DEBIT_POS_USD]: Currency.USD,
};

export interface ComputePaymentInput {
  orderTotalNio: Prisma.Decimal;
  paymentMethod: PaymentMethod;
  currency?: Currency;
  amountOriginal?: string | number | null;
  posReference?: string | null;
  activeUsdToNioRate?: Prisma.Decimal | null;
  activeExchangeRateId?: string | null;
}

export interface ComputedPaymentResult {
  paymentMethod: PaymentMethod;
  currency: Currency;
  amountOriginal: Prisma.Decimal;
  exchangeRateId: string | null;
  exchangeRateApplied: Prisma.Decimal | null;
  amountNio: Prisma.Decimal;
  orderTotalNio: Prisma.Decimal;
  changeNio: Prisma.Decimal;
  posReference: string | null;
}

export interface SessionPaymentEntry {
  paymentMethod: PaymentMethod;
  currency: Currency;
  status: PaymentStatus;
  amountOriginal: Prisma.Decimal;
  amountNio: Prisma.Decimal;
  changeNio: Prisma.Decimal;
}

export interface SessionCashMovementEntry {
  movementType: CashMovementType;
  currency: Currency;
  direction: CashDirection;
  amountOriginal: Prisma.Decimal;
}

export interface SessionExpectedBalances {
  expectedCashNio: Prisma.Decimal;
  expectedCashUsd: Prisma.Decimal;
  expectedDebitPosNio: Prisma.Decimal;
  expectedDebitPosUsd: Prisma.Decimal;
  expectedConsolidatedNio: Prisma.Decimal | null;
}

export interface SessionCloseCalculation {
  expectedCashNio: Prisma.Decimal;
  expectedCashUsd: Prisma.Decimal;
  expectedDebitPosNio: Prisma.Decimal;
  expectedDebitPosUsd: Prisma.Decimal;
  countedCashNio: Prisma.Decimal;
  countedCashUsd: Prisma.Decimal;
  countedDebitPosNio: Prisma.Decimal;
  countedDebitPosUsd: Prisma.Decimal;
  closingExchangeRateSnapshot: Prisma.Decimal;
  expectedConsolidatedNio: Prisma.Decimal;
  consolidatedTotalNio: Prisma.Decimal;
  differenceNio: Prisma.Decimal;
  differenceCashNio: Prisma.Decimal;
  differenceCashUsd: Prisma.Decimal;
  differenceDebitPosNio: Prisma.Decimal;
  differenceDebitPosUsd: Prisma.Decimal;
}

export function resolveCurrencyForPaymentMethod(method: PaymentMethod): Currency {
  return PAYMENT_METHOD_CURRENCY_MAP[method];
}

/**
 * Guardia PCI-DSS MVP (RNF-PCI-01):
 * Impide almacenar posibles números de tarjeta (PAN de 13-19 dígitos) en posReference.
 */
export function sanitizeAndValidatePosReference(
  paymentMethod: PaymentMethod,
  rawPosReference: string | null | undefined,
): string | null {
  if (rawPosReference === undefined || rawPosReference === null) {
    return null;
  }
  const trimmed = rawPosReference.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const isPosMethod =
    paymentMethod === PaymentMethod.DEBIT_POS_NIO ||
    paymentMethod === PaymentMethod.DEBIT_POS_USD;
  if (!isPosMethod) {
    throw new BadRequestException({
      errorCode: 'POS_REFERENCE_NOT_APPLICABLE',
      message:
        'La referencia de comprobante POS solo aplica para cobros con tarjeta de débito POS.',
    });
  }

  // Detecta secuencias de 13 a 19 dígitos (incluso con espacios o guiones típicos de PAN)
  const digitsOnly = trimmed.replace(/[\s-]/g, '');
  if (/^\d{13,19}$/.test(digitsOnly) || /\d{13,19}/.test(digitsOnly)) {
    throw new BadRequestException({
      errorCode: 'INVALID_POS_REFERENCE_PAN_DETECTED',
      message:
        'No ingreses números de tarjeta ni códigos de seguridad. Registra únicamente el número de autorización o comprobante del datáfono POS.',
    });
  }

  return trimmed;
}

/**
 * Calcula un cobro real en Prisma.Decimal exacto (cero float, ROUND_HALF_UP)
 * respetando DEC-010 (solo efectivo C$/USD y tarjeta débito POS C$/USD;
 * vuelto en USD siempre en C$ con snapshot de tipo de cambio vigente).
 */
export function computePaymentAmounts(
  input: ComputePaymentInput,
): ComputedPaymentResult {
  const expectedCurrency = resolveCurrencyForPaymentMethod(input.paymentMethod);
  if (input.currency && input.currency !== expectedCurrency) {
    throw new BadRequestException({
      errorCode: 'PAYMENT_METHOD_CURRENCY_MISMATCH',
      message: `El método ${input.paymentMethod} exige moneda ${expectedCurrency}, no ${input.currency}.`,
    });
  }

  const orderTotalNio = new Prisma.Decimal(input.orderTotalNio).toDecimalPlaces(
    2,
    Prisma.Decimal.ROUND_HALF_UP,
  );
  if (orderTotalNio.lte(0)) {
    throw new BadRequestException({
      errorCode: 'INVALID_ORDER_TOTAL',
      message: 'El total del pedido debe ser mayor a C$ 0.00 para registrar un cobro.',
    });
  }

  const posReference = sanitizeAndValidatePosReference(
    input.paymentMethod,
    input.posReference,
  );

  const rawAmountString =
    input.amountOriginal === undefined || input.amountOriginal === null
      ? null
      : typeof input.amountOriginal === 'number'
        ? Number.isFinite(input.amountOriginal)
          ? String(input.amountOriginal)
          : null
        : input.amountOriginal.trim() || null;

  // 1. Efectivo C$ (CASH_NIO)
  if (input.paymentMethod === PaymentMethod.CASH_NIO) {
    if (!rawAmountString) {
      throw new BadRequestException({
        errorCode: 'INVALID_PAYMENT_AMOUNT',
        message: 'Debes indicar el monto recibido en córdobas (C$).',
      });
    }
    const amountOriginal = parseExactDecimal(rawAmountString, {
      field: 'amountOriginal',
      errorCode: 'INVALID_PAYMENT_AMOUNT',
      maxScale: 2,
      min: '0.01',
    }).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    if (amountOriginal.lt(orderTotalNio)) {
      throw new BadRequestException({
        errorCode: 'PAYMENT_AMOUNT_INSUFFICIENT',
        message: `El monto recibido (C$ ${amountOriginal.toFixed(2)}) es menor al total del pedido (C$ ${orderTotalNio.toFixed(2)}).`,
        details: [
          {
            currency: Currency.NIO,
            orderTotalNio: orderTotalNio.toFixed(2),
            amountOriginal: amountOriginal.toFixed(2),
          },
        ],
      });
    }

    const changeNio = amountOriginal
      .minus(orderTotalNio)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    return {
      paymentMethod: input.paymentMethod,
      currency: Currency.NIO,
      amountOriginal,
      exchangeRateId: null,
      exchangeRateApplied: null,
      amountNio: amountOriginal,
      orderTotalNio,
      changeNio,
      posReference: null,
    };
  }

  // 2. Efectivo USD (CASH_USD — DEC-010: snapshot TC vigente + vuelto siempre en C$)
  if (input.paymentMethod === PaymentMethod.CASH_USD) {
    if (!rawAmountString) {
      throw new BadRequestException({
        errorCode: 'INVALID_PAYMENT_AMOUNT',
        message: 'Debes indicar el monto recibido en dólares (USD).',
      });
    }
    if (!input.activeUsdToNioRate || input.activeUsdToNioRate.lte(0)) {
      throw new ConflictException({
        errorCode: 'ACTIVE_EXCHANGE_RATE_REQUIRED',
        message:
          'No existe un tipo de cambio USD→NIO vigente configurado para cobrar en dólares.',
      });
    }

    const amountOriginal = parseExactDecimal(rawAmountString, {
      field: 'amountOriginal',
      errorCode: 'INVALID_PAYMENT_AMOUNT',
      maxScale: 2,
      min: '0.01',
    }).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    const exchangeRateApplied = new Prisma.Decimal(
      input.activeUsdToNioRate,
    ).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);

    const amountNio = amountOriginal
      .mul(exchangeRateApplied)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    if (amountNio.lt(orderTotalNio)) {
      throw new BadRequestException({
        errorCode: 'PAYMENT_AMOUNT_INSUFFICIENT',
        message: `El monto recibido (USD ${amountOriginal.toFixed(2)} ≈ C$ ${amountNio.toFixed(2)}) es menor al total del pedido (C$ ${orderTotalNio.toFixed(2)}).`,
        details: [
          {
            currency: Currency.USD,
            orderTotalNio: orderTotalNio.toFixed(2),
            amountOriginal: amountOriginal.toFixed(2),
            exchangeRateApplied: exchangeRateApplied.toFixed(4),
            amountNio: amountNio.toFixed(2),
          },
        ],
      });
    }

    const changeNio = amountNio
      .minus(orderTotalNio)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    return {
      paymentMethod: input.paymentMethod,
      currency: Currency.USD,
      amountOriginal,
      exchangeRateId: input.activeExchangeRateId ?? null,
      exchangeRateApplied,
      amountNio,
      orderTotalNio,
      changeNio,
      posReference: null,
    };
  }

  // 3. Tarjeta débito POS C$ (DEBIT_POS_NIO — pago exacto, cambio 0.00)
  if (input.paymentMethod === PaymentMethod.DEBIT_POS_NIO) {
    const amountOriginal = rawAmountString
      ? parseExactDecimal(rawAmountString, {
          field: 'amountOriginal',
          errorCode: 'INVALID_PAYMENT_AMOUNT',
          maxScale: 2,
          min: '0.01',
        }).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
      : orderTotalNio;

    if (!amountOriginal.equals(orderTotalNio)) {
      throw new BadRequestException({
        errorCode: 'POS_PAYMENT_AMOUNT_MISMATCH',
        message: `El cobro con tarjeta POS en córdobas debe coincidir exactamente con el total del pedido (C$ ${orderTotalNio.toFixed(2)}).`,
      });
    }

    return {
      paymentMethod: input.paymentMethod,
      currency: Currency.NIO,
      amountOriginal,
      exchangeRateId: null,
      exchangeRateApplied: null,
      amountNio: orderTotalNio,
      orderTotalNio,
      changeNio: new Prisma.Decimal('0.00'),
      posReference,
    };
  }

  // 4. Tarjeta débito POS USD (DEBIT_POS_USD — snapshot TC vigente, cambio 0.00)
  if (!input.activeUsdToNioRate || input.activeUsdToNioRate.lte(0)) {
    throw new ConflictException({
      errorCode: 'ACTIVE_EXCHANGE_RATE_REQUIRED',
      message:
        'No existe un tipo de cambio USD→NIO vigente configurado para cobrar con tarjeta POS en dólares.',
    });
  }

  const exchangeRateApplied = new Prisma.Decimal(
    input.activeUsdToNioRate,
  ).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
  const expectedUsd = orderTotalNio
    .div(exchangeRateApplied)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

  const amountOriginal = rawAmountString
    ? parseExactDecimal(rawAmountString, {
        field: 'amountOriginal',
        errorCode: 'INVALID_PAYMENT_AMOUNT',
        maxScale: 2,
        min: '0.01',
      }).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
    : expectedUsd;

  // Permite desviación máxima de 0.01 USD por redondeo del datáfono al dividir NIO / TC
  if (amountOriginal.minus(expectedUsd).abs().gt(new Prisma.Decimal('0.01'))) {
    throw new BadRequestException({
      errorCode: 'POS_PAYMENT_AMOUNT_MISMATCH',
      message: `El monto en dólares para tarjeta POS (USD ${amountOriginal.toFixed(2)}) no coincide con el equivalente exacto del pedido (USD ${expectedUsd.toFixed(2)} a TC ${exchangeRateApplied.toFixed(4)}).`,
    });
  }

  const amountNio = amountOriginal
    .mul(exchangeRateApplied)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

  return {
    paymentMethod: input.paymentMethod,
    currency: Currency.USD,
    amountOriginal,
    exchangeRateId: input.activeExchangeRateId ?? null,
    exchangeRateApplied,
    amountNio,
    orderTotalNio,
    changeNio: new Prisma.Decimal('0.00'),
    posReference,
  };
}

/**
 * Calcula los saldos esperados en vivo de una sesión de caja separados por:
 * - Efectivo C$ (apertura + efectivo neto C$ - vueltos en C$ de pagos USD + movimientos manuales NIO)
 * - Efectivo USD (apertura + efectivo USD recibido + movimientos manuales USD)
 * - Vouchers Débito POS C$ (jamás mezclados con efectivo)
 * - Vouchers Débito POS USD (jamás mezclados con efectivo)
 * Nota anti-duplicidad: los cash_movements de tipo PAYMENT_IN son bitácora de respaldo
 * y no se vuelven a sumar porque el cobro vigente ya se contabiliza desde payments (RECORDED).
 */
export function computeSessionExpectedBalances(input: {
  openingCashNio: Prisma.Decimal;
  openingCashUsd: Prisma.Decimal;
  payments: ReadonlyArray<SessionPaymentEntry>;
  movements: ReadonlyArray<SessionCashMovementEntry>;
  activeUsdToNioRate?: Prisma.Decimal | null;
}): SessionExpectedBalances {
  let expectedCashNio = new Prisma.Decimal(input.openingCashNio);
  let expectedCashUsd = new Prisma.Decimal(input.openingCashUsd);
  let expectedDebitPosNio = new Prisma.Decimal('0.00');
  let expectedDebitPosUsd = new Prisma.Decimal('0.00');

  for (const p of input.payments) {
    if (p.status !== PaymentStatus.RECORDED) {
      continue;
    }
    if (p.paymentMethod === PaymentMethod.CASH_NIO) {
      // Efectivo neto ingresado a gaveta C$: monto recibido - vuelto entregado
      expectedCashNio = expectedCashNio
        .plus(new Prisma.Decimal(p.amountOriginal))
        .minus(new Prisma.Decimal(p.changeNio));
    } else if (p.paymentMethod === PaymentMethod.CASH_USD) {
      // Billete USD entra a gaveta USD; vuelto siempre sale de gaveta C$ (DEC-010)
      expectedCashUsd = expectedCashUsd.plus(new Prisma.Decimal(p.amountOriginal));
      expectedCashNio = expectedCashNio.minus(new Prisma.Decimal(p.changeNio));
    } else if (p.paymentMethod === PaymentMethod.DEBIT_POS_NIO) {
      expectedDebitPosNio = expectedDebitPosNio.plus(
        new Prisma.Decimal(p.amountOriginal),
      );
    } else if (p.paymentMethod === PaymentMethod.DEBIT_POS_USD) {
      expectedDebitPosUsd = expectedDebitPosUsd.plus(
        new Prisma.Decimal(p.amountOriginal),
      );
    }
  }

  for (const m of input.movements) {
    if (m.movementType === CashMovementType.PAYMENT_IN) {
      continue;
    }
    const amt = new Prisma.Decimal(m.amountOriginal);
    const delta = m.direction === CashDirection.IN ? amt : amt.neg();
    if (m.currency === Currency.NIO) {
      expectedCashNio = expectedCashNio.plus(delta);
    } else {
      expectedCashUsd = expectedCashUsd.plus(delta);
    }
  }

  expectedCashNio = expectedCashNio.toDecimalPlaces(
    2,
    Prisma.Decimal.ROUND_HALF_UP,
  );
  expectedCashUsd = expectedCashUsd.toDecimalPlaces(
    2,
    Prisma.Decimal.ROUND_HALF_UP,
  );
  expectedDebitPosNio = expectedDebitPosNio.toDecimalPlaces(
    2,
    Prisma.Decimal.ROUND_HALF_UP,
  );
  expectedDebitPosUsd = expectedDebitPosUsd.toDecimalPlaces(
    2,
    Prisma.Decimal.ROUND_HALF_UP,
  );

  let expectedConsolidatedNio: Prisma.Decimal | null = null;
  if (input.activeUsdToNioRate && input.activeUsdToNioRate.gt(0)) {
    const rate = new Prisma.Decimal(input.activeUsdToNioRate).toDecimalPlaces(
      4,
      Prisma.Decimal.ROUND_HALF_UP,
    );
    const cashUsdNio = expectedCashUsd
      .mul(rate)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const posUsdNio = expectedDebitPosUsd
      .mul(rate)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    expectedConsolidatedNio = expectedCashNio
      .plus(cashUsdNio)
      .plus(expectedDebitPosNio)
      .plus(posUsdNio)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  }

  return {
    expectedCashNio,
    expectedCashUsd,
    expectedDebitPosNio,
    expectedDebitPosUsd,
    expectedConsolidatedNio,
  };
}

/**
 * Calcula el cierre físico separado + consolidado equivalente en C$ y diferencia
 * (positivo = sobrante, negativo = faltante, 0.00 = cuadrado) en Prisma.Decimal exacto.
 */
export function computeCashSessionClose(input: {
  expected: SessionExpectedBalances;
  countedCashNio: Prisma.Decimal;
  countedCashUsd: Prisma.Decimal;
  countedDebitPosNio: Prisma.Decimal;
  countedDebitPosUsd: Prisma.Decimal;
  closingExchangeRateSnapshot: Prisma.Decimal;
}): SessionCloseCalculation {
  const rate = new Prisma.Decimal(
    input.closingExchangeRateSnapshot,
  ).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);

  if (rate.lte(0)) {
    throw new ConflictException({
      errorCode: 'ACTIVE_EXCHANGE_RATE_REQUIRED',
      message:
        'Se requiere un tipo de cambio USD→NIO vigente positivo para consolidar el cierre físico de caja.',
    });
  }

  const countedCashNio = new Prisma.Decimal(
    input.countedCashNio,
  ).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  const countedCashUsd = new Prisma.Decimal(
    input.countedCashUsd,
  ).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  const countedDebitPosNio = new Prisma.Decimal(
    input.countedDebitPosNio,
  ).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  const countedDebitPosUsd = new Prisma.Decimal(
    input.countedDebitPosUsd,
  ).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

  const expectedConsolidatedNio = input.expected.expectedCashNio
    .plus(
      input.expected.expectedCashUsd
        .mul(rate)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
    )
    .plus(input.expected.expectedDebitPosNio)
    .plus(
      input.expected.expectedDebitPosUsd
        .mul(rate)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
    )
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

  const consolidatedTotalNio = countedCashNio
    .plus(
      countedCashUsd
        .mul(rate)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
    )
    .plus(countedDebitPosNio)
    .plus(
      countedDebitPosUsd
        .mul(rate)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
    )
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

  const differenceNio = consolidatedTotalNio
    .minus(expectedConsolidatedNio)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

  return {
    expectedCashNio: input.expected.expectedCashNio,
    expectedCashUsd: input.expected.expectedCashUsd,
    expectedDebitPosNio: input.expected.expectedDebitPosNio,
    expectedDebitPosUsd: input.expected.expectedDebitPosUsd,
    countedCashNio,
    countedCashUsd,
    countedDebitPosNio,
    countedDebitPosUsd,
    closingExchangeRateSnapshot: rate,
    expectedConsolidatedNio,
    consolidatedTotalNio,
    differenceNio,
    differenceCashNio: countedCashNio
      .minus(input.expected.expectedCashNio)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
    differenceCashUsd: countedCashUsd
      .minus(input.expected.expectedCashUsd)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
    differenceDebitPosNio: countedDebitPosNio
      .minus(input.expected.expectedDebitPosNio)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
    differenceDebitPosUsd: countedDebitPosUsd
      .minus(input.expected.expectedDebitPosUsd)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
  };
}
