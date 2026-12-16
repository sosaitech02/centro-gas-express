import { BadRequestException } from '@nestjs/common';
import { Prisma, StockCondition } from '@prisma/client';

export interface InventoryRequestMeta {
  requestId: string;
  ipAddress?: string;
  userAgent?: string;
}

export const STOCK_CONDITION_LABELS: Record<StockCondition, string> = {
  [StockCondition.FULL]: 'Lleno',
  [StockCondition.EMPTY]: 'Vacío',
  [StockCondition.DAMAGED_LEAK]: 'Dañado / Con fuga',
  [StockCondition.STANDARD]: 'Estándar',
};

const NON_NEGATIVE_DECIMAL_2_REGEX = /^\d+(?:\.\d{1,2})?$/;
const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Valida la compatibilidad entre StockCondition y tracksEmptyReturn (DEC-007):
 * - Cilindros (tracksEmptyReturn = true): FULL, EMPTY, DAMAGED_LEAK (rechaza STANDARD).
 * - Agua/accesorios (tracksEmptyReturn = false): STANDARD, DAMAGED_LEAK (rechaza FULL/EMPTY).
 */
export function validateStockConditionForProduct(
  productName: string,
  tracksEmptyReturn: boolean,
  stockCondition: StockCondition,
): void {
  if (tracksEmptyReturn) {
    if (stockCondition === StockCondition.STANDARD) {
      throw new BadRequestException({
        errorCode: 'INVALID_STOCK_CONDITION_FOR_PRODUCT',
        message: `El producto "${productName}" controla envases (cilindro) y no admite condición Estándar; utiliza Lleno, Vacío o Dañado / Con fuga.`,
      });
    }
    return;
  }

  if (
    stockCondition === StockCondition.FULL ||
    stockCondition === StockCondition.EMPTY
  ) {
    throw new BadRequestException({
      errorCode: 'INVALID_STOCK_CONDITION_FOR_PRODUCT',
      message: `El producto "${productName}" no controla envases retornables y no admite condición ${STOCK_CONDITION_LABELS[stockCondition]}; utiliza Estándar o Dañado / Con fuga.`,
    });
  }
}

/**
 * Condición de entrada/salida comercial por defecto según tipo de producto.
 */
export function resolvePrimarySaleCondition(
  tracksEmptyReturn: boolean,
): StockCondition {
  return tracksEmptyReturn ? StockCondition.FULL : StockCondition.STANDARD;
}

/**
 * Valida que la condición solicitada al cargar a custodia del motorizado sea estrictamente vendible
 * (FULL para cilindros, STANDARD para agua/accesorios).
 */
export function resolveLoadConditionForProduct(
  productName: string,
  tracksEmptyReturn: boolean,
  requestedCondition?: StockCondition,
): StockCondition {
  const expected = resolvePrimarySaleCondition(tracksEmptyReturn);
  if (requestedCondition !== undefined && requestedCondition !== expected) {
    throw new BadRequestException({
      errorCode: 'INVALID_LOAD_CONDITION',
      message: `Para despachar "${productName}" a custodia del motorizado solo se permite la condición ${STOCK_CONDITION_LABELS[expected]}.`,
    });
  }
  return expected;
}

/**
 * Parsea un monto decimal no negativo exacto con hasta 2 decimales (RNF-DAT-05).
 */
export function parseNonNegativeMoneyDecimal(
  raw: string,
  fieldName: string,
): Prisma.Decimal {
  const trimmed = raw.trim();
  if (!NON_NEGATIVE_DECIMAL_2_REGEX.test(trimmed)) {
    throw new BadRequestException({
      errorCode: 'INVALID_MONETARY_AMOUNT',
      message: `${fieldName} debe ser un monto decimal no negativo válido con hasta 2 decimales (ej. "410.00").`,
    });
  }

  const dec = new Prisma.Decimal(trimmed).toDecimalPlaces(
    2,
    Prisma.Decimal.ROUND_HALF_UP,
  );
  if (dec.isNegative()) {
    throw new BadRequestException({
      errorCode: 'NEGATIVE_AMOUNT_NOT_ALLOWED',
      message: `${fieldName} no puede ser negativo.`,
    });
  }
  return dec;
}

export interface PurchaseLineComputationInput {
  productId: string;
  quantityReceived: number;
  emptiesReturnedToSupplier: number;
  unitCostNio: string;
}

export interface ComputedPurchaseLine {
  productId: string;
  quantityReceived: number;
  emptiesReturnedToSupplier: number;
  unitCostNio: Prisma.Decimal;
  lineTotalNio: Prisma.Decimal;
}

export function computePurchaseTotals(items: PurchaseLineComputationInput[]): {
  lines: ComputedPurchaseLine[];
  totalCostNio: Prisma.Decimal;
} {
  if (items.length === 0) {
    throw new BadRequestException({
      errorCode: 'PURCHASE_ITEMS_REQUIRED',
      message: 'La compra debe incluir al menos un producto.',
    });
  }

  let totalCostNio = new Prisma.Decimal('0.00');
  const lines: ComputedPurchaseLine[] = items.map((item, idx) => {
    if (!Number.isInteger(item.quantityReceived) || item.quantityReceived <= 0) {
      throw new BadRequestException({
        errorCode: 'INVALID_PURCHASE_QUANTITY',
        message: `La línea #${idx + 1} debe tener una cantidad recibida entera mayor a cero.`,
      });
    }
    if (
      !Number.isInteger(item.emptiesReturnedToSupplier) ||
      item.emptiesReturnedToSupplier < 0
    ) {
      throw new BadRequestException({
        errorCode: 'INVALID_EMPTIES_RETURNED',
        message: `La línea #${idx + 1} no puede tener cilindros vacíos devueltos negativos.`,
      });
    }

    const unitCostNio = parseNonNegativeMoneyDecimal(
      item.unitCostNio,
      `items[${idx}].unitCostNio`,
    );
    const lineTotalNio = unitCostNio
      .mul(item.quantityReceived)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    totalCostNio = totalCostNio
      .add(lineTotalNio)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    return {
      productId: item.productId,
      quantityReceived: item.quantityReceived,
      emptiesReturnedToSupplier: item.emptiesReturnedToSupplier,
      unitCostNio,
      lineTotalNio,
    };
  });

  return { lines, totalCostNio };
}

/**
 * Valida estrictamente una fecha calendario YYYY-MM-DD (rechaza fechas inexistentes como 2026-02-31)
 * y retorna un Date UTC a las 00:00:00.000Z para almacenar en columnas PostgreSQL @db.Date.
 */
export function parseStrictCalendarDate(raw: string, fieldName: string): Date {
  const match = ISO_DATE_REGEX.exec(raw.trim());
  if (!match) {
    throw new BadRequestException({
      errorCode: 'INVALID_DATE_FORMAT',
      message: `${fieldName} debe tener formato YYYY-MM-DD.`,
    });
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new BadRequestException({
      errorCode: 'INVALID_CALENDAR_DATE',
      message: `${fieldName} ("${raw}") no corresponde a una fecha calendario válida.`,
    });
  }

  return date;
}

export function formatPurchaseNumber(sequenceNumber: number): string {
  return `PUR-${String(sequenceNumber).padStart(6, '0')}`;
}

export function formatDateOnlyIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Ordenamiento determinista para bloqueo FOR UPDATE de inventory_balances.
 */
export function sortWarehouseKeys<
  T extends { productId: string; stockCondition: StockCondition },
>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    const prodCmp = a.productId.localeCompare(b.productId);
    if (prodCmp !== 0) return prodCmp;
    return a.stockCondition.localeCompare(b.stockCondition);
  });
}

/**
 * Ordenamiento determinista para bloqueo FOR UPDATE de driver_custody_balances.
 */
export function sortCustodyKeys<
  T extends { driverId: string; productId: string; stockCondition: StockCondition },
>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    const drvCmp = a.driverId.localeCompare(b.driverId);
    if (drvCmp !== 0) return drvCmp;
    const prodCmp = a.productId.localeCompare(b.productId);
    if (prodCmp !== 0) return prodCmp;
    return a.stockCondition.localeCompare(b.stockCondition);
  });
}
