import { BadRequestException } from '@nestjs/common';
import { DeliveryStatus, DeliveryType, StockCondition } from '@prisma/client';
import {
  computeDriversPendingCustodyPlans,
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
  type ActiveDeliveryForCustodyInput,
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

  describe('Ola 3A.3 — computeDriversPendingCustodyPlans (carga guiada de custodia)', () => {
    const prodTg25 = {
      productId: 'prod-tg-25',
      sku: 'GAS-TG-25',
      productName: 'Cilindro TropiGas 25 lb',
      brandName: 'TropiGas',
      brandColorHex: '#F97316',
      sizeName: '25 lb',
      tracksEmptyReturn: true,
      consumesMotoCapacity: true,
    };
    const prodWater = {
      productId: 'prod-water',
      sku: 'AGU-20L',
      productName: 'Garrafón de Agua 20 L',
      brandName: null,
      brandColorHex: null,
      sizeName: '20 L',
      tracksEmptyReturn: false,
      consumesMotoCapacity: false,
    };

    const drv1 = { driverId: 'drv-1', driverCode: 'MOT-001', fullName: 'Carlos Ruiz' };
    const drv2 = { driverId: 'drv-2', driverCode: 'MOT-002', fullName: 'Luis Gómez' };

    it('calcula faltante neto (no bruto) cuando el motorizado ya lleva cilindros en custodia y respeta FULL vs STANDARD', () => {
      const deliveries: ActiveDeliveryForCustodyInput[] = [
        {
          deliveryId: 'del-1',
          orderId: 'ord-1',
          orderNumber: 'ORD-000001',
          customerName: 'Ana Pérez',
          deliveryType: DeliveryType.STANDARD_ORDER,
          deliveryStatus: DeliveryStatus.ASSIGNED,
          assignedAt: new Date('2026-12-17T10:00:00.000Z'),
          participants: [drv1],
          items: [
            { ...prodTg25, quantity: 2 },
            { ...prodWater, quantity: 1 },
          ],
        },
        {
          deliveryId: 'del-2',
          orderId: 'ord-2',
          orderNumber: 'ORD-000002',
          customerName: 'José Díaz',
          deliveryType: DeliveryType.STANDARD_ORDER,
          deliveryStatus: DeliveryStatus.IN_TRANSIT,
          assignedAt: new Date('2026-12-17T10:15:00.000Z'),
          participants: [drv1],
          items: [{ ...prodTg25, quantity: 1 }],
        },
      ];

      // drv-1 ya lleva 1 TropiGas 25 lb FULL y 1 Agua STANDARD en moto
      const custody = new Map<string, number>([
        [`drv-1:${prodTg25.productId}:FULL`, 1],
        [`drv-1:${prodWater.productId}:STANDARD`, 1],
      ]);
      const warehouse = new Map<string, number>([
        [`${prodTg25.productId}:FULL`, 10],
        [`${prodWater.productId}:STANDARD`, 5],
      ]);

      const plans = computeDriversPendingCustodyPlans({
        targetDriverIds: ['drv-1'],
        activeDeliveries: deliveries,
        custodyByDriverProductCondition: custody,
        warehouseByProductCondition: warehouse,
      });

      const plan = plans.get('drv-1')!;
      expect(plan.pendingDeliveries).toHaveLength(2);
      expect(plan.pendingDeliveries[0].orderNumber).toBe('ORD-000001');
      expect(plan.pendingDeliveries[1].orderNumber).toBe('ORD-000002');
      expect(plan.suggestedLoad.isLoadCovered).toBe(false);
      expect(plan.suggestedLoad.totalRequiredCylinders).toBe(3);
      // Faltante neto: 3 requeridos - 1 en custodia = 2 TropiGas; agua ya cubierta (1 - 1 = 0)
      expect(plan.suggestedLoad.totalShortfallUnits).toBe(2);
      expect(plan.suggestedLoad.hasWarehouseShortage).toBe(false);
      expect(plan.suggestedLoad.items).toEqual([
        expect.objectContaining({
          productId: prodTg25.productId,
          stockCondition: StockCondition.FULL,
          requiredQty: 3,
          currentCustodyQty: 1,
          suggestedLoadQty: 2,
          warehouseAvailableQty: 10,
          hasWarehouseShortage: false,
        }),
      ]);

      // Cuando ya cubre los 3 cilindros -> isLoadCovered: true, suggestedLoad.items: []
      custody.set(`drv-1:${prodTg25.productId}:FULL`, 3);
      const coveredPlans = computeDriversPendingCustodyPlans({
        targetDriverIds: ['drv-1'],
        activeDeliveries: deliveries,
        custodyByDriverProductCondition: custody,
        warehouseByProductCondition: warehouse,
      });
      const covered = coveredPlans.get('drv-1')!;
      expect(covered.suggestedLoad.isLoadCovered).toBe(true);
      expect(covered.suggestedLoad.items).toEqual([]);
      expect(covered.suggestedLoad.totalShortfallUnits).toBe(0);
    });

    it('excluye estrictamente entregas DAMAGED_REPLACEMENT y entregas no activas (DELIVERED/FAILED)', () => {
      const deliveries: ActiveDeliveryForCustodyInput[] = [
        {
          deliveryId: 'del-rep',
          orderId: 'ord-rep',
          orderNumber: 'ORD-000010',
          customerName: 'Cliente Reposición',
          deliveryType: DeliveryType.DAMAGED_REPLACEMENT,
          deliveryStatus: DeliveryStatus.ASSIGNED,
          assignedAt: new Date('2026-12-17T11:00:00.000Z'),
          participants: [drv1],
          items: [{ ...prodTg25, quantity: 1 }],
        },
        {
          deliveryId: 'del-done',
          orderId: 'ord-done',
          orderNumber: 'ORD-000011',
          customerName: 'Cliente Entregado',
          deliveryType: DeliveryType.STANDARD_ORDER,
          deliveryStatus: DeliveryStatus.DELIVERED,
          assignedAt: new Date('2026-12-17T09:00:00.000Z'),
          participants: [drv1],
          items: [{ ...prodTg25, quantity: 2 }],
        },
      ];

      const plans = computeDriversPendingCustodyPlans({
        targetDriverIds: ['drv-1'],
        activeDeliveries: deliveries,
        custodyByDriverProductCondition: new Map(),
        warehouseByProductCondition: new Map([[`${prodTg25.productId}:FULL`, 5]]),
      });

      const plan = plans.get('drv-1')!;
      expect(plan.pendingDeliveries).toEqual([]);
      expect(plan.suggestedLoad.isLoadCovered).toBe(true);
      expect(plan.suggestedLoad.items).toEqual([]);
    });

    it('maneja entregas compartidas (2 motorizados) por custodia combinada sin duplicar sugerencia individual', () => {
      const deliveries: ActiveDeliveryForCustodyInput[] = [
        {
          deliveryId: 'del-shared',
          orderId: 'ord-shared',
          orderNumber: 'ORD-000020',
          customerName: 'Comedor Central',
          deliveryType: DeliveryType.STANDARD_ORDER,
          deliveryStatus: DeliveryStatus.ASSIGNED,
          assignedAt: new Date('2026-12-17T12:00:00.000Z'),
          participants: [drv1, drv2],
          items: [{ ...prodTg25, quantity: 3 }],
        },
      ];

      // drv-1 lleva 1 y drv-2 lleva 1 => combinados llevan 2, falta 1
      const custody = new Map<string, number>([
        [`drv-1:${prodTg25.productId}:FULL`, 1],
        [`drv-2:${prodTg25.productId}:FULL`, 1],
      ]);
      const warehouse = new Map<string, number>([
        [`${prodTg25.productId}:FULL`, 4],
      ]);

      const plans = computeDriversPendingCustodyPlans({
        targetDriverIds: ['drv-1', 'drv-2'],
        activeDeliveries: deliveries,
        custodyByDriverProductCondition: custody,
        warehouseByProductCondition: warehouse,
      });

      const plan1 = plans.get('drv-1')!;
      const plan2 = plans.get('drv-2')!;

      // Ninguno recibe sugerencia individual duplicada de los 3 cilindros
      expect(plan1.suggestedLoad.items).toEqual([]);
      expect(plan2.suggestedLoad.items).toEqual([]);
      expect(plan1.suggestedLoad.hasSharedDeliveries).toBe(true);
      expect(plan2.suggestedLoad.hasSharedDeliveries).toBe(true);
      expect(plan1.suggestedLoad.isLoadCovered).toBe(false);
      expect(plan2.suggestedLoad.isLoadCovered).toBe(false);

      expect(plan1.pendingDeliveries[0].isSharedDelivery).toBe(true);
      expect(plan1.pendingDeliveries[0].coDrivers).toEqual([drv2]);
      expect(plan1.pendingDeliveries[0].remainingCombinedItems).toEqual([
        expect.objectContaining({
          productId: prodTg25.productId,
          requiredQty: 3,
          currentCustodyQty: 2,
          shortfallQty: 1,
          warehouseAvailableQty: 4,
        }),
      ]);
      expect(plan2.pendingDeliveries[0].coDrivers).toEqual([drv1]);
      expect(plan1.suggestedLoad.sharedPendingDeliveries).toHaveLength(1);
    });

    it('detecta hasWarehouseShortage cuando la bodega tiene menos existencia que el faltante sugerido', () => {
      const deliveries: ActiveDeliveryForCustodyInput[] = [
        {
          deliveryId: 'del-short',
          orderId: 'ord-short',
          orderNumber: 'ORD-000030',
          customerName: 'Pulpería León',
          deliveryType: DeliveryType.STANDARD_ORDER,
          deliveryStatus: DeliveryStatus.ASSIGNED,
          assignedAt: new Date('2026-12-17T13:00:00.000Z'),
          participants: [drv1],
          items: [{ ...prodTg25, quantity: 4 }],
        },
      ];

      const plans = computeDriversPendingCustodyPlans({
        targetDriverIds: ['drv-1'],
        activeDeliveries: deliveries,
        custodyByDriverProductCondition: new Map(),
        warehouseByProductCondition: new Map([[`${prodTg25.productId}:FULL`, 2]]),
      });

      const plan = plans.get('drv-1')!;
      expect(plan.suggestedLoad.hasWarehouseShortage).toBe(true);
      expect(plan.suggestedLoad.items[0]).toMatchObject({
        productId: prodTg25.productId,
        suggestedLoadQty: 4,
        warehouseAvailableQty: 2,
        hasWarehouseShortage: true,
      });
    });
  });
});
