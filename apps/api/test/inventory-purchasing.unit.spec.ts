import { BadRequestException } from '@nestjs/common';
import { StockCondition } from '@prisma/client';
import {
  computePurchaseTotals,
  formatDateOnlyIso,
  formatPurchaseNumber,
  parseNonNegativeMoneyDecimal,
  parseStrictCalendarDate,
  resolveLoadConditionForProduct,
  resolvePrimarySaleCondition,
  sortCustodyKeys,
  sortWarehouseKeys,
  validateStockConditionForProduct,
} from '../src/modules/inventory-purchasing/utils/inventory-purchasing.util';

describe('Ola 3A.1 — Utilidades puras de Inventario, Kardex Dual y Compras (unit)', () => {
  describe('validateStockConditionForProduct y resolveLoadConditionForProduct (DEC-007)', () => {
    it('acepta FULL, EMPTY y DAMAGED_LEAK para cilindros (tracksEmptyReturn = true) y rechaza STANDARD', () => {
      expect(() =>
        validateStockConditionForProduct(
          'Cilindro TropiGas 25 lb',
          true,
          StockCondition.FULL,
        ),
      ).not.toThrow();
      expect(() =>
        validateStockConditionForProduct(
          'Cilindro TropiGas 25 lb',
          true,
          StockCondition.EMPTY,
        ),
      ).not.toThrow();
      expect(() =>
        validateStockConditionForProduct(
          'Cilindro TropiGas 25 lb',
          true,
          StockCondition.DAMAGED_LEAK,
        ),
      ).not.toThrow();

      expect(() =>
        validateStockConditionForProduct(
          'Cilindro TropiGas 25 lb',
          true,
          StockCondition.STANDARD,
        ),
      ).toThrow(BadRequestException);
    });

    it('acepta STANDARD y DAMAGED_LEAK para agua/accesorios (tracksEmptyReturn = false) y rechaza FULL/EMPTY', () => {
      expect(() =>
        validateStockConditionForProduct(
          'Garrafón de Agua 20 L',
          false,
          StockCondition.STANDARD,
        ),
      ).not.toThrow();
      expect(() =>
        validateStockConditionForProduct(
          'Garrafón de Agua 20 L',
          false,
          StockCondition.DAMAGED_LEAK,
        ),
      ).not.toThrow();

      expect(() =>
        validateStockConditionForProduct(
          'Garrafón de Agua 20 L',
          false,
          StockCondition.FULL,
        ),
      ).toThrow(BadRequestException);
      expect(() =>
        validateStockConditionForProduct(
          'Garrafón de Agua 20 L',
          false,
          StockCondition.EMPTY,
        ),
      ).toThrow(BadRequestException);
    });

    it('resuelve condición vendible primaria y rechaza cargar EMPTY o DAMAGED_LEAK a custodia', () => {
      expect(resolvePrimarySaleCondition(true)).toBe(StockCondition.FULL);
      expect(resolvePrimarySaleCondition(false)).toBe(StockCondition.STANDARD);

      expect(
        resolveLoadConditionForProduct('Cilindro TropiGas 25 lb', true),
      ).toBe(StockCondition.FULL);
      expect(
        resolveLoadConditionForProduct(
          'Garrafón de Agua 20 L',
          false,
          StockCondition.STANDARD,
        ),
      ).toBe(StockCondition.STANDARD);

      expect(() =>
        resolveLoadConditionForProduct(
          'Cilindro TropiGas 25 lb',
          true,
          StockCondition.EMPTY,
        ),
      ).toThrow(BadRequestException);
      expect(() =>
        resolveLoadConditionForProduct(
          'Cilindro TropiGas 25 lb',
          true,
          StockCondition.DAMAGED_LEAK,
        ),
      ).toThrow(BadRequestException);
    });
  });

  describe('parseNonNegativeMoneyDecimal y computePurchaseTotals (RNF-DAT-05)', () => {
    it('calcula totales exactos en Prisma.Decimal sin errores de punto flotante', () => {
      expect(parseNonNegativeMoneyDecimal('0', 'unitCostNio').toFixed(2)).toBe(
        '0.00',
      );
      expect(
        parseNonNegativeMoneyDecimal('410.1', 'unitCostNio').toFixed(2),
      ).toBe('410.10');

      const computed = computePurchaseTotals([
        {
          productId: 'p1',
          quantityReceived: 3,
          emptiesReturnedToSupplier: 2,
          unitCostNio: '0.10',
        },
        {
          productId: 'p2',
          quantityReceived: 7,
          emptiesReturnedToSupplier: 0,
          unitCostNio: '410.25',
        },
      ]);

      expect(computed.lines[0].lineTotalNio.toFixed(2)).toBe('0.30');
      expect(computed.lines[1].lineTotalNio.toFixed(2)).toBe('2871.75');
      expect(computed.totalCostNio.toFixed(2)).toBe('2872.05');
    });

    it('rechaza costos negativos, más de 2 decimales, cantidades <= 0 y vacíos negativos', () => {
      expect(() =>
        parseNonNegativeMoneyDecimal('-10.00', 'unitCostNio'),
      ).toThrow(BadRequestException);
      expect(() =>
        parseNonNegativeMoneyDecimal('10.123', 'unitCostNio'),
      ).toThrow(BadRequestException);
      expect(() => computePurchaseTotals([])).toThrow(BadRequestException);
      expect(() =>
        computePurchaseTotals([
          {
            productId: 'p1',
            quantityReceived: 0,
            emptiesReturnedToSupplier: 0,
            unitCostNio: '100.00',
          },
        ]),
      ).toThrow(BadRequestException);
      expect(() =>
        computePurchaseTotals([
          {
            productId: 'p1',
            quantityReceived: 2,
            emptiesReturnedToSupplier: -1,
            unitCostNio: '100.00',
          },
        ]),
      ).toThrow(BadRequestException);
    });
  });

  describe('parseStrictCalendarDate, formatPurchaseNumber y orden determinista de bloqueos', () => {
    it('valida fechas calendario YYYY-MM-DD y rechaza fechas inexistentes', () => {
      const valid = parseStrictCalendarDate('2026-12-16', 'purchaseDate');
      expect(formatDateOnlyIso(valid)).toBe('2026-12-16');

      expect(() =>
        parseStrictCalendarDate('2026-02-30', 'purchaseDate'),
      ).toThrow(BadRequestException);
      expect(() =>
        parseStrictCalendarDate('16/12/2026', 'purchaseDate'),
      ).toThrow(BadRequestException);
    });

    it('formatea números secuenciales PUR-000001 y ordena llaves de bloqueo de forma determinista', () => {
      expect(formatPurchaseNumber(1)).toBe('PUR-000001');
      expect(formatPurchaseNumber(425)).toBe('PUR-000425');

      const sortedW = sortWarehouseKeys([
        { productId: 'b', stockCondition: StockCondition.FULL },
        { productId: 'a', stockCondition: StockCondition.FULL },
        { productId: 'a', stockCondition: StockCondition.EMPTY },
      ]);
      expect(sortedW).toEqual([
        { productId: 'a', stockCondition: StockCondition.EMPTY },
        { productId: 'a', stockCondition: StockCondition.FULL },
        { productId: 'b', stockCondition: StockCondition.FULL },
      ]);

      const sortedC = sortCustodyKeys([
        { driverId: 'd2', productId: 'a', stockCondition: StockCondition.FULL },
        { driverId: 'd1', productId: 'b', stockCondition: StockCondition.EMPTY },
        { driverId: 'd1', productId: 'a', stockCondition: StockCondition.FULL },
      ]);
      expect(sortedC).toEqual([
        { driverId: 'd1', productId: 'a', stockCondition: StockCondition.FULL },
        { driverId: 'd1', productId: 'b', stockCondition: StockCondition.EMPTY },
        { driverId: 'd2', productId: 'a', stockCondition: StockCondition.FULL },
      ]);
    });
  });
});
