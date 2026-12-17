import type {
  DriverCustodySummaryItem,
  DriverPendingDelivery,
  DriverPendingDeliveryItem,
  OrderDetailItem,
} from '@/lib/api/types';

export interface OrderCustodyStatus {
  applicable: boolean;
  deliveryId: string | null;
  isSharedDelivery: boolean;
  isCovered: boolean;
  primaryDriverId: string | null;
  primaryDriverName: string | null;
  primaryDriverCode: string | null;
  coDriversLabel: string | null;
  shortfallItems: DriverPendingDeliveryItem[];
  hasWarehouseShortage: boolean;
  prefillItems: Array<{ productId: string; quantity: number }>;
  prefillNotes: string;
}

/**
 * Resuelve el estado real de carga física en moto para un pedido estándar activo,
 * usando exclusivamente los datos autoritativos devueltos por GET /api/v1/inventory/driver-custody.
 * Nunca aplica a entregas DAMAGED_REPLACEMENT ni a pedidos DELIVERED/CANCELLED/FAILED.
 */
export function resolveOrderCustodyStatus(
  order: OrderDetailItem | null,
  custodyDrivers: DriverCustodySummaryItem[],
): OrderCustodyStatus {
  const empty: OrderCustodyStatus = {
    applicable: false,
    deliveryId: null,
    isSharedDelivery: false,
    isCovered: true,
    primaryDriverId: null,
    primaryDriverName: null,
    primaryDriverCode: null,
    coDriversLabel: null,
    shortfallItems: [],
    hasWarehouseShortage: false,
    prefillItems: [],
    prefillNotes: '',
  };

  if (!order || !order.activeDelivery) return empty;
  const active = order.activeDelivery;
  if (
    active.deliveryType !== 'STANDARD_ORDER' ||
    (active.status !== 'ASSIGNED' && active.status !== 'IN_TRANSIT')
  ) {
    return empty;
  }

  const participants = active.participants;
  if (participants.length === 0) return empty;

  const primary =
    participants.find((p) => p.participantRole === 'PRINCIPAL') ??
    participants[0];

  let matchedPending: DriverPendingDelivery | null = null;
  for (const p of participants) {
    const drv = custodyDrivers.find((d) => d.driverId === p.driverId);
    if (!drv) continue;
    const found = drv.pendingDeliveries.find(
      (pd) => pd.deliveryId === active.id,
    );
    if (found) {
      matchedPending = found;
      break;
    }
  }

  if (!matchedPending) {
    return empty;
  }

  const shortfallItems = matchedPending.isSharedDelivery
    ? matchedPending.remainingCombinedItems
    : matchedPending.items.filter((i) => i.shortfallQty > 0);

  const isCovered = shortfallItems.length === 0;
  const hasWarehouseShortage = shortfallItems.some(
    (i) => i.warehouseAvailableQty < i.shortfallQty,
  );

  // En entregas individuales pre-llenamos exactamente el faltante neto del pedido;
  // en entregas compartidas pre-llenamos con el faltante editable (1 unidad sugerida por producto
  // cuando hay 2 motorizados para que Contabilidad ajuste el reparto sin duplicar).
  const prefillItems = shortfallItems.map((item) => ({
    productId: item.productId,
    quantity: matchedPending!.isSharedDelivery
      ? Math.max(1, Math.min(item.shortfallQty, Math.ceil(item.shortfallQty / participants.length)))
      : item.shortfallQty,
  }));

  const coDriversLabel = matchedPending.isSharedDelivery
    ? participants.map((p) => `${p.fullName} (${p.driverCode})`).join(' y ')
    : null;

  return {
    applicable: true,
    deliveryId: active.id,
    isSharedDelivery: matchedPending.isSharedDelivery,
    isCovered,
    primaryDriverId: primary.driverId,
    primaryDriverName: primary.fullName,
    primaryDriverCode: primary.driverCode,
    coDriversLabel,
    shortfallItems,
    hasWarehouseShortage,
    prefillItems,
    prefillNotes: `Carga para ${order.orderNumber}`,
  };
}

/**
 * Construye una nota operativa limpia para la carga sugerida de un motorizado en SCR-12.
 */
export function buildSuggestedNotesForDriver(
  driver: DriverCustodySummaryItem | null,
): string {
  if (!driver) return '';
  const exclusiveWithShortfall = driver.pendingDeliveries.filter(
    (d) => !d.isSharedDelivery && d.items.some((i) => i.shortfallQty > 0),
  );
  if (exclusiveWithShortfall.length === 1) {
    return `Carga para ${exclusiveWithShortfall[0].orderNumber}`;
  }
  if (exclusiveWithShortfall.length > 1) {
    const codes = exclusiveWithShortfall
      .slice(0, 3)
      .map((d) => d.orderNumber)
      .join(', ');
    return exclusiveWithShortfall.length > 3
      ? `Carga para ${codes} y más`
      : `Carga para ${codes}`;
  }
  const sharedWithShortfall = driver.suggestedLoad.sharedPendingDeliveries;
  if (sharedWithShortfall.length === 1) {
    return `Carga compartida para ${sharedWithShortfall[0].orderNumber}`;
  }
  return '';
}
