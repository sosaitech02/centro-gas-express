import { BadRequestException } from '@nestjs/common';
import {
  DeliveryStatus,
  DeliveryType,
  Prisma,
  StockCondition,
} from '@prisma/client';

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

// ============================================================================
// Cálculo autoritativo de carga sugerida de custodia por entregas activas (3A.3)
// ============================================================================

export interface ActiveDeliveryProductInput {
  productId: string;
  sku: string;
  productName: string;
  brandName: string | null;
  brandColorHex: string | null;
  sizeName: string | null;
  tracksEmptyReturn: boolean;
  consumesMotoCapacity: boolean;
  quantity: number;
}

export interface ActiveDeliveryParticipantInput {
  driverId: string;
  driverCode: string;
  fullName: string;
}

export interface ActiveDeliveryForCustodyInput {
  deliveryId: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  deliveryType: DeliveryType;
  deliveryStatus: DeliveryStatus;
  assignedAt: Date;
  participants: ActiveDeliveryParticipantInput[];
  items: ActiveDeliveryProductInput[];
}

export interface DriverPendingDeliveryCoDriver {
  driverId: string;
  driverCode: string;
  fullName: string;
}

export interface DriverPendingDeliveryItem {
  productId: string;
  sku: string;
  productName: string;
  brandName: string | null;
  brandColorHex: string | null;
  sizeName: string | null;
  tracksEmptyReturn: boolean;
  consumesMotoCapacity: boolean;
  stockCondition: StockCondition;
  requiredQty: number;
  currentCustodyQty: number;
  shortfallQty: number;
  warehouseAvailableQty: number;
}

export interface DriverPendingDelivery {
  deliveryId: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  deliveryStatus: DeliveryStatus;
  assignedAt: Date;
  isSharedDelivery: boolean;
  coDrivers: DriverPendingDeliveryCoDriver[];
  items: DriverPendingDeliveryItem[];
  remainingCombinedItems: DriverPendingDeliveryItem[];
}

export interface SuggestedCustodyLoadItem {
  productId: string;
  sku: string;
  productName: string;
  brandName: string | null;
  brandColorHex: string | null;
  sizeName: string | null;
  tracksEmptyReturn: boolean;
  consumesMotoCapacity: boolean;
  stockCondition: StockCondition;
  requiredQty: number;
  currentCustodyQty: number;
  suggestedLoadQty: number;
  warehouseAvailableQty: number;
  hasWarehouseShortage: boolean;
}

export interface SharedPendingDeliverySummary {
  deliveryId: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  deliveryStatus: DeliveryStatus;
  assignedAt: Date;
  coDrivers: DriverPendingDeliveryCoDriver[];
  remainingCombinedItems: DriverPendingDeliveryItem[];
  hasWarehouseShortage: boolean;
}

export interface DriverSuggestedLoadSummary {
  isLoadCovered: boolean;
  totalRequiredCylinders: number;
  totalShortfallUnits: number;
  hasSharedDeliveries: boolean;
  hasWarehouseShortage: boolean;
  items: SuggestedCustodyLoadItem[];
  sharedPendingDeliveries: SharedPendingDeliverySummary[];
}

export interface DriverPendingCustodyPlan {
  pendingDeliveries: DriverPendingDelivery[];
  suggestedLoad: DriverSuggestedLoadSummary;
}

export interface ComputeDriversPendingCustodyInput {
  targetDriverIds: readonly string[];
  activeDeliveries: readonly ActiveDeliveryForCustodyInput[];
  /** Mapa `${driverId}:${productId}:${stockCondition}` -> cantidad actual en custodia */
  custodyByDriverProductCondition: ReadonlyMap<string, number>;
  /** Mapa `${productId}:${stockCondition}` -> cantidad actual disponible en bodega */
  warehouseByProductCondition: ReadonlyMap<string, number>;
}

interface ConsolidatedProductDemand {
  productId: string;
  sku: string;
  productName: string;
  brandName: string | null;
  brandColorHex: string | null;
  sizeName: string | null;
  tracksEmptyReturn: boolean;
  consumesMotoCapacity: boolean;
  stockCondition: StockCondition;
  requiredQty: number;
}

function makeProductConditionKey(
  productId: string,
  stockCondition: StockCondition,
): string {
  return `${productId}:${stockCondition}`;
}

function makeDriverProductConditionKey(
  driverId: string,
  productId: string,
  stockCondition: StockCondition,
): string {
  return `${driverId}:${productId}:${stockCondition}`;
}

function consolidateDeliveryItems(
  items: readonly ActiveDeliveryProductInput[],
): ConsolidatedProductDemand[] {
  const map = new Map<string, ConsolidatedProductDemand>();
  for (const item of items) {
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) continue;
    const stockCondition = resolvePrimarySaleCondition(item.tracksEmptyReturn);
    const key = makeProductConditionKey(item.productId, stockCondition);
    const existing = map.get(key);
    if (existing) {
      existing.requiredQty += item.quantity;
    } else {
      map.set(key, {
        productId: item.productId,
        sku: item.sku,
        productName: item.productName,
        brandName: item.brandName,
        brandColorHex: item.brandColorHex,
        sizeName: item.sizeName,
        tracksEmptyReturn: item.tracksEmptyReturn,
        consumesMotoCapacity: item.consumesMotoCapacity,
        stockCondition,
        requiredQty: item.quantity,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    a.productName.localeCompare(b.productName),
  );
}

/**
 * Calcula de forma pura y determinista los pedidos pendientes y el faltante neto de custodia
 * por motorizado, aplicando estrictamente las 5 reglas de Ola 3A.3:
 * 1. Solo entregas STANDARD_ORDER en estado ASSIGNED o IN_TRANSIT (excluye DAMAGED_REPLACEMENT).
 * 2. Faltante neto (requerido - custodia actual) para entregas individuales (1 participante).
 * 3. Entregas compartidas (>1 participante) calculadas sobre custodia combinada disponible sin duplicar
 *    la carga sugerida individual en ambos motorizados.
 * 4. Cruce de solo lectura contra stock real en bodega (warehouseAvailableQty / hasWarehouseShortage).
 * 5. Orden cronológico determinista (assignedAt ASC, orderNumber ASC, deliveryId ASC).
 */
export function computeDriversPendingCustodyPlans(
  input: ComputeDriversPendingCustodyInput,
): Map<string, DriverPendingCustodyPlan> {
  // 1. Filtrar exclusivamente entregas STANDARD_ORDER activas con al menos 1 participante
  const eligibleDeliveries = input.activeDeliveries
    .filter(
      (d) =>
        d.deliveryType === DeliveryType.STANDARD_ORDER &&
        (d.deliveryStatus === DeliveryStatus.ASSIGNED ||
          d.deliveryStatus === DeliveryStatus.IN_TRANSIT) &&
        d.participants.length > 0,
    )
    .sort((a, b) => {
      const timeCmp = a.assignedAt.getTime() - b.assignedAt.getTime();
      if (timeCmp !== 0) return timeCmp;
      const ordCmp = a.orderNumber.localeCompare(b.orderNumber);
      if (ordCmp !== 0) return ordCmp;
      return a.deliveryId.localeCompare(b.deliveryId);
    });

  // Consolidar ítems por entrega una sola vez
  const consolidatedByDeliveryId = new Map<string, ConsolidatedProductDemand[]>();
  for (const delivery of eligibleDeliveries) {
    consolidatedByDeliveryId.set(
      delivery.deliveryId,
      consolidateDeliveryItems(delivery.items),
    );
  }

  // Calcular consumo exclusivo por (driverId, productId, stockCondition) para evitar doble conteo
  // de custodia en entregas compartidas cuando un motorizado ya comprometió su carga en pedidos propios.
  const exclusiveDemandByDriverKey = new Map<string, number>();
  for (const delivery of eligibleDeliveries) {
    if (delivery.participants.length !== 1) continue;
    const soleDriverId = delivery.participants[0].driverId;
    const lines = consolidatedByDeliveryId.get(delivery.deliveryId) ?? [];
    for (const line of lines) {
      const k = makeDriverProductConditionKey(
        soleDriverId,
        line.productId,
        line.stockCondition,
      );
      exclusiveDemandByDriverKey.set(
        k,
        (exclusiveDemandByDriverKey.get(k) ?? 0) + line.requiredQty,
      );
    }
  }

  // Custodia sobrante disponible de cada participante para cubrir entregas compartidas (FIFO cronológico)
  const sharedSpareByDriverKey = new Map<string, number>();
  const getDriverSharedSpare = (
    driverId: string,
    productId: string,
    stockCondition: StockCondition,
  ): number => {
    const k = makeDriverProductConditionKey(driverId, productId, stockCondition);
    if (sharedSpareByDriverKey.has(k)) {
      return sharedSpareByDriverKey.get(k)!;
    }
    const rawCustody = input.custodyByDriverProductCondition.get(k) ?? 0;
    const exclusiveReserved = exclusiveDemandByDriverKey.get(k) ?? 0;
    const spare = Math.max(0, rawCustody - exclusiveReserved);
    sharedSpareByDriverKey.set(k, spare);
    return spare;
  };

  // Precalcular evaluación combinada para entregas compartidas en orden cronológico
  const sharedEvaluationByDeliveryId = new Map<
    string,
    {
      items: DriverPendingDeliveryItem[];
      remainingCombinedItems: DriverPendingDeliveryItem[];
      hasWarehouseShortage: boolean;
    }
  >();

  for (const delivery of eligibleDeliveries) {
    if (delivery.participants.length <= 1) continue;
    const lines = consolidatedByDeliveryId.get(delivery.deliveryId) ?? [];
    const evalItems: DriverPendingDeliveryItem[] = [];
    const remainingItems: DriverPendingDeliveryItem[] = [];
    let deliveryWarehouseShortage = false;

    for (const line of lines) {
      let combinedAvailable = 0;
      for (const participant of delivery.participants) {
        combinedAvailable += getDriverSharedSpare(
          participant.driverId,
          line.productId,
          line.stockCondition,
        );
      }

      const covered = Math.min(line.requiredQty, combinedAvailable);
      const shortfallQty = Math.max(0, line.requiredQty - covered);

      // Consumir la custodia sobrante en orden de participantes para no reutilizarla en otra entrega compartida
      let toConsume = covered;
      for (const participant of delivery.participants) {
        if (toConsume <= 0) break;
        const k = makeDriverProductConditionKey(
          participant.driverId,
          line.productId,
          line.stockCondition,
        );
        const avail = sharedSpareByDriverKey.get(k) ?? 0;
        const used = Math.min(avail, toConsume);
        sharedSpareByDriverKey.set(k, avail - used);
        toConsume -= used;
      }

      const warehouseAvailableQty =
        input.warehouseByProductCondition.get(
          makeProductConditionKey(line.productId, line.stockCondition),
        ) ?? 0;

      const viewItem: DriverPendingDeliveryItem = {
        productId: line.productId,
        sku: line.sku,
        productName: line.productName,
        brandName: line.brandName,
        brandColorHex: line.brandColorHex,
        sizeName: line.sizeName,
        tracksEmptyReturn: line.tracksEmptyReturn,
        consumesMotoCapacity: line.consumesMotoCapacity,
        stockCondition: line.stockCondition,
        requiredQty: line.requiredQty,
        currentCustodyQty: combinedAvailable,
        shortfallQty,
        warehouseAvailableQty,
      };
      evalItems.push(viewItem);
      if (shortfallQty > 0) {
        remainingItems.push(viewItem);
        if (warehouseAvailableQty < shortfallQty) {
          deliveryWarehouseShortage = true;
        }
      }
    }

    sharedEvaluationByDeliveryId.set(delivery.deliveryId, {
      items: evalItems,
      remainingCombinedItems: remainingItems,
      hasWarehouseShortage: deliveryWarehouseShortage,
    });
  }

  // Construir plan por cada motorizado objetivo
  const plans = new Map<string, DriverPendingCustodyPlan>();

  for (const driverId of input.targetDriverIds) {
    const driverDeliveries = eligibleDeliveries.filter((d) =>
      d.participants.some((p) => p.driverId === driverId),
    );

    // Rastreo FIFO de la custodia propia del motorizado a lo largo de sus entregas exclusivas
    const remainingOwnCustody = new Map<string, number>();
    const getOwnRemaining = (
      productId: string,
      stockCondition: StockCondition,
    ): number => {
      const pk = makeProductConditionKey(productId, stockCondition);
      if (remainingOwnCustody.has(pk)) {
        return remainingOwnCustody.get(pk)!;
      }
      const initial =
        input.custodyByDriverProductCondition.get(
          makeDriverProductConditionKey(driverId, productId, stockCondition),
        ) ?? 0;
      remainingOwnCustody.set(pk, initial);
      return initial;
    };

    const exclusiveTotalsByKey = new Map<string, ConsolidatedProductDemand>();
    const pendingDeliveries: DriverPendingDelivery[] = [];
    const sharedPendingDeliveries: SharedPendingDeliverySummary[] = [];

    for (const delivery of driverDeliveries) {
      const isShared = delivery.participants.length > 1;
      const coDrivers: DriverPendingDeliveryCoDriver[] = isShared
        ? delivery.participants
            .filter((p) => p.driverId !== driverId)
            .map((p) => ({
              driverId: p.driverId,
              driverCode: p.driverCode,
              fullName: p.fullName,
            }))
        : [];

      if (isShared) {
        const sharedEval = sharedEvaluationByDeliveryId.get(delivery.deliveryId)!;
        pendingDeliveries.push({
          deliveryId: delivery.deliveryId,
          orderId: delivery.orderId,
          orderNumber: delivery.orderNumber,
          customerName: delivery.customerName,
          deliveryStatus: delivery.deliveryStatus,
          assignedAt: delivery.assignedAt,
          isSharedDelivery: true,
          coDrivers,
          items: sharedEval.items,
          remainingCombinedItems: sharedEval.remainingCombinedItems,
        });
        if (sharedEval.remainingCombinedItems.length > 0) {
          sharedPendingDeliveries.push({
            deliveryId: delivery.deliveryId,
            orderId: delivery.orderId,
            orderNumber: delivery.orderNumber,
            customerName: delivery.customerName,
            deliveryStatus: delivery.deliveryStatus,
            assignedAt: delivery.assignedAt,
            coDrivers,
            remainingCombinedItems: sharedEval.remainingCombinedItems,
            hasWarehouseShortage: sharedEval.hasWarehouseShortage,
          });
        }
        continue;
      }

      // Entrega exclusiva del motorizado (participantCount === 1)
      const lines = consolidatedByDeliveryId.get(delivery.deliveryId) ?? [];
      const deliveryItemsView: DriverPendingDeliveryItem[] = [];

      for (const line of lines) {
        const pk = makeProductConditionKey(line.productId, line.stockCondition);
        const existingTotal = exclusiveTotalsByKey.get(pk);
        if (existingTotal) {
          existingTotal.requiredQty += line.requiredQty;
        } else {
          exclusiveTotalsByKey.set(pk, { ...line });
        }

        const availForThisDelivery = getOwnRemaining(
          line.productId,
          line.stockCondition,
        );
        const covered = Math.min(line.requiredQty, availForThisDelivery);
        const shortfallQty = Math.max(0, line.requiredQty - covered);
        remainingOwnCustody.set(pk, availForThisDelivery - covered);

        const warehouseAvailableQty =
          input.warehouseByProductCondition.get(pk) ?? 0;

        deliveryItemsView.push({
          productId: line.productId,
          sku: line.sku,
          productName: line.productName,
          brandName: line.brandName,
          brandColorHex: line.brandColorHex,
          sizeName: line.sizeName,
          tracksEmptyReturn: line.tracksEmptyReturn,
          consumesMotoCapacity: line.consumesMotoCapacity,
          stockCondition: line.stockCondition,
          requiredQty: line.requiredQty,
          currentCustodyQty: availForThisDelivery,
          shortfallQty,
          warehouseAvailableQty,
        });
      }

      pendingDeliveries.push({
        deliveryId: delivery.deliveryId,
        orderId: delivery.orderId,
        orderNumber: delivery.orderNumber,
        customerName: delivery.customerName,
        deliveryStatus: delivery.deliveryStatus,
        assignedAt: delivery.assignedAt,
        isSharedDelivery: false,
        coDrivers: [],
        items: deliveryItemsView,
        remainingCombinedItems: [],
      });
    }

    // Consolidar sugerencia neta de carga (solo entregas exclusivas; las compartidas van separadas sin duplicar)
    const suggestedItems: SuggestedCustodyLoadItem[] = [];
    let totalRequiredCylinders = 0;
    let totalShortfallUnits = 0;
    let hasWarehouseShortage = false;

    for (const totalLine of Array.from(exclusiveTotalsByKey.values()).sort((a, b) =>
      a.productName.localeCompare(b.productName),
    )) {
      if (totalLine.consumesMotoCapacity) {
        totalRequiredCylinders += totalLine.requiredQty;
      }

      const currentCustodyQty =
        input.custodyByDriverProductCondition.get(
          makeDriverProductConditionKey(
            driverId,
            totalLine.productId,
            totalLine.stockCondition,
          ),
        ) ?? 0;
      const suggestedLoadQty = Math.max(
        0,
        totalLine.requiredQty - currentCustodyQty,
      );

      if (suggestedLoadQty <= 0) continue;

      const warehouseAvailableQty =
        input.warehouseByProductCondition.get(
          makeProductConditionKey(
            totalLine.productId,
            totalLine.stockCondition,
          ),
        ) ?? 0;
      const itemShortage = warehouseAvailableQty < suggestedLoadQty;
      if (itemShortage) {
        hasWarehouseShortage = true;
      }
      totalShortfallUnits += suggestedLoadQty;

      suggestedItems.push({
        productId: totalLine.productId,
        sku: totalLine.sku,
        productName: totalLine.productName,
        brandName: totalLine.brandName,
        brandColorHex: totalLine.brandColorHex,
        sizeName: totalLine.sizeName,
        tracksEmptyReturn: totalLine.tracksEmptyReturn,
        consumesMotoCapacity: totalLine.consumesMotoCapacity,
        stockCondition: totalLine.stockCondition,
        requiredQty: totalLine.requiredQty,
        currentCustodyQty,
        suggestedLoadQty,
        warehouseAvailableQty,
        hasWarehouseShortage: itemShortage,
      });
    }

    const hasSharedDeliveries = pendingDeliveries.some(
      (d) => d.isSharedDelivery,
    );
    if (sharedPendingDeliveries.some((d) => d.hasWarehouseShortage)) {
      hasWarehouseShortage = true;
    }

    const isLoadCovered =
      suggestedItems.length === 0 && sharedPendingDeliveries.length === 0;

    plans.set(driverId, {
      pendingDeliveries,
      suggestedLoad: {
        isLoadCovered,
        totalRequiredCylinders,
        totalShortfallUnits,
        hasSharedDeliveries,
        hasWarehouseShortage,
        items: suggestedItems,
        sharedPendingDeliveries,
      },
    });
  }

  return plans;
}
