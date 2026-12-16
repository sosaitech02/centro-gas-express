'use client';

import * as React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Navigation,
  PackageCheck,
  Truck,
  XCircle,
} from 'lucide-react';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import type {
  CatalogProduct,
  DeliveryStatus,
  DriverAvailabilityStatus,
  OrderSourceChannel,
  OrderStatus,
  OrderStatusHistoryItem,
  ParticipantRole,
  PaymentMethod,
  ProductPriceItem,
  SaleMode,
} from '@/lib/api/types';
import { formatNio, formatUsd } from '@/lib/format/numbers';
import { cn } from '@/lib/utils';

type BadgeVariant = NonNullable<BadgeProps['variant']>;

export const ORDER_STATUS_META: Record<
  OrderStatus,
  {
    label: string;
    shortLabel: string;
    variant: BadgeVariant;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  PENDING_APPROVAL: {
    label: 'Pendiente de aprobación',
    shortLabel: 'Pendiente',
    variant: 'warning',
    Icon: Clock,
  },
  APPROVED: {
    label: 'Aprobado',
    shortLabel: 'Aprobado',
    variant: 'info',
    Icon: CheckCircle2,
  },
  ASSIGNED: {
    label: 'Asignado',
    shortLabel: 'Asignado',
    variant: 'info',
    Icon: Truck,
  },
  IN_TRANSIT: {
    label: 'En camino',
    shortLabel: 'En camino',
    variant: 'warning',
    Icon: Navigation,
  },
  DELIVERED: {
    label: 'Entregado',
    shortLabel: 'Entregado',
    variant: 'success',
    Icon: PackageCheck,
  },
  FAILED: {
    label: 'Fallido',
    shortLabel: 'Fallido',
    variant: 'danger',
    Icon: AlertTriangle,
  },
  CANCELLED: {
    label: 'Cancelado',
    shortLabel: 'Cancelado',
    variant: 'neutral',
    Icon: XCircle,
  },
};

export const DELIVERY_STATUS_META: Record<
  DeliveryStatus,
  {
    label: string;
    variant: BadgeVariant;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  ASSIGNED: {
    label: 'Asignado',
    variant: 'info',
    Icon: Truck,
  },
  IN_TRANSIT: {
    label: 'En camino',
    variant: 'warning',
    Icon: Navigation,
  },
  DELIVERED: {
    label: 'Entregado',
    variant: 'success',
    Icon: PackageCheck,
  },
  FAILED: {
    label: 'Incidencia reportada',
    variant: 'danger',
    Icon: AlertTriangle,
  },
  CANCELLED: {
    label: 'Cancelado',
    variant: 'neutral',
    Icon: XCircle,
  },
};

export const SALE_MODE_LABELS: Record<SaleMode, string> = {
  EXCHANGE: 'Intercambio',
  FULL_SALE: 'Venta completa',
  STANDARD: 'Venta estándar',
};

export const ORDER_CHANNEL_LABELS: Record<OrderSourceChannel, string> = {
  PHONE: 'Teléfono',
  COUNTER: 'Mostrador',
  OTHER: 'Otro',
};

export const PARTICIPANT_ROLE_LABELS: Record<ParticipantRole, string> = {
  PRINCIPAL: 'Principal',
  SUPPORT: 'Apoyo',
  SUBSTITUTE: 'Suplente',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH_NIO: 'Efectivo C$',
  CASH_USD: 'Efectivo USD',
  DEBIT_POS_NIO: 'Tarjeta POS C$',
  DEBIT_POS_USD: 'Tarjeta POS USD',
};

export function isPosPaymentMethod(method: PaymentMethod | null): boolean {
  return method === 'DEBIT_POS_NIO' || method === 'DEBIT_POS_USD';
}

export function isCashPaymentMethod(method: PaymentMethod | null): boolean {
  return method === 'CASH_NIO' || method === 'CASH_USD';
}

export function formatExpectedTenderAmount(
  method: PaymentMethod | null,
  amount: string | null,
): string | null {
  if (!method || !amount) return null;
  if (method === 'CASH_USD') return `${formatUsd(amount)} USD`;
  if (method === 'CASH_NIO') return formatNio(amount);
  return null;
}

export interface ExpectedPaymentBadgeSummary {
  kind: 'pos' | 'change' | 'exact' | 'cash_unspecified';
  shortLabel: string;
  tenderLabel: string | null;
}

/**
 * Resume la instrucción operativa de pago previsto/cambio para tablas y tarjetas de motorizado.
 * Devuelve null cuando el pedido no tiene forma de pago prevista registrada.
 */
export function getExpectedPaymentDispatchSummary(input: {
  expectedPaymentMethod: PaymentMethod | null;
  expectedTenderAmount: string | null;
  expectedChangeNio: string | null;
}): ExpectedPaymentBadgeSummary | null {
  const { expectedPaymentMethod, expectedTenderAmount, expectedChangeNio } =
    input;
  if (!expectedPaymentMethod) return null;

  if (isPosPaymentMethod(expectedPaymentMethod)) {
    return {
      kind: 'pos',
      shortLabel: 'Llevar POS',
      tenderLabel: null,
    };
  }

  const tenderLabel = formatExpectedTenderAmount(
    expectedPaymentMethod,
    expectedTenderAmount,
  );

  if (expectedChangeNio !== null) {
    if (expectedChangeNio === '0.00') {
      return {
        kind: 'exact',
        shortLabel: 'Pago exacto',
        tenderLabel,
      };
    }
    return {
      kind: 'change',
      shortLabel: `Cambio: ${formatNio(expectedChangeNio)}`,
      tenderLabel,
    };
  }

  return {
    kind: 'cash_unspecified',
    shortLabel: PAYMENT_METHOD_LABELS[expectedPaymentMethod],
    tenderLabel: null,
  };
}

export const DRIVER_AVAILABILITY_META: Record<
  DriverAvailabilityStatus,
  { label: string; variant: BadgeVariant }
> = {
  AVAILABLE: { label: 'Disponible', variant: 'success' },
  PARTIAL: { label: 'Con carga parcial', variant: 'info' },
  AT_CAPACITY: { label: 'Capacidad llena', variant: 'warning' },
  INACTIVE: { label: 'Inactivo', variant: 'neutral' },
};

export function getStatusLabelByCode(code: string | null): string {
  if (!code) return 'Inicio';
  if (code in ORDER_STATUS_META) {
    return ORDER_STATUS_META[code as OrderStatus].label;
  }
  return code;
}

const STATUS_LIFECYCLE_RANK: Record<string, number> = {
  PENDING_APPROVAL: 1,
  APPROVED: 2,
  ASSIGNED: 3,
  IN_TRANSIT: 4,
  DELIVERED: 5,
  FAILED: 6,
  CANCELLED: 7,
};

function lifecycleRank(status: string | null): number {
  if (!status) return 0;
  return STATUS_LIFECYCLE_RANK[status] ?? 99;
}

/**
 * Ordenamiento cronológico y causal determinista para el historial de estados.
 * - Ordena primero por `changedAt` ascendente.
 * - Cuando varios eventos comparten exactamente el mismo `changedAt` (misma transacción BD,
 *   ej. "Registrar y asignar"), encadena causalmente `fromStatus === null` -> transición cuyo
 *   `fromStatus` coincide con el `toStatus` previo, con desempate estable por rango de ciclo de vida.
 */
export function sortOrderStatusHistory(
  entries: OrderStatusHistoryItem[],
): OrderStatusHistoryItem[] {
  if (entries.length <= 1) return [...entries];

  const byTime = new Map<number, OrderStatusHistoryItem[]>();
  for (const entry of entries) {
    const ts = Date.parse(entry.changedAt);
    const key = Number.isNaN(ts) ? 0 : ts;
    const bucket = byTime.get(key);
    if (bucket) {
      bucket.push(entry);
    } else {
      byTime.set(key, [entry]);
    }
  }

  const sortedTimestamps = Array.from(byTime.keys()).sort((a, b) => a - b);
  const ordered: OrderStatusHistoryItem[] = [];
  let currentStatus: string | null = null;

  const compareEntries = (
    a: OrderStatusHistoryItem,
    b: OrderStatusHistoryItem,
  ): number => {
    const aIsInitial = a.fromStatus === null ? 0 : 1;
    const bIsInitial = b.fromStatus === null ? 0 : 1;
    if (aIsInitial !== bIsInitial) return aIsInitial - bIsInitial;

    const fromDiff = lifecycleRank(a.fromStatus) - lifecycleRank(b.fromStatus);
    if (fromDiff !== 0) return fromDiff;

    const toDiff = lifecycleRank(a.toStatus) - lifecycleRank(b.toStatus);
    if (toDiff !== 0) return toDiff;

    return a.id.localeCompare(b.id);
  };

  for (const ts of sortedTimestamps) {
    const remaining = [...(byTime.get(ts) ?? [])];
    while (remaining.length > 0) {
      const chainMatches = remaining.filter(
        (item) => item.fromStatus === currentStatus,
      );
      let chosen: OrderStatusHistoryItem;
      if (chainMatches.length > 0) {
        chainMatches.sort((a, b) => {
          const toDiff = lifecycleRank(a.toStatus) - lifecycleRank(b.toStatus);
          if (toDiff !== 0) return toDiff;
          return a.id.localeCompare(b.id);
        });
        chosen = chainMatches[0];
      } else {
        remaining.sort(compareEntries);
        chosen = remaining[0];
      }

      ordered.push(chosen);
      currentStatus = chosen.toStatus;
      const idx = remaining.indexOf(chosen);
      if (idx >= 0) {
        remaining.splice(idx, 1);
      }
    }
  }

  return ordered;
}

export function OrderStatusBadge({
  status,
  compact = false,
  className,
}: {
  status: OrderStatus;
  compact?: boolean;
  className?: string;
}) {
  const meta = ORDER_STATUS_META[status];
  const Icon = meta.Icon;
  return (
    <Badge variant={meta.variant} className={className}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </Badge>
  );
}

export function DeliveryStatusBadge({
  status,
  className,
}: {
  status: DeliveryStatus;
  className?: string;
}) {
  const meta = DELIVERY_STATUS_META[status];
  const Icon = meta.Icon;
  return (
    <Badge variant={meta.variant} className={className}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </Badge>
  );
}

export function DriverAvailabilityBadge({
  status,
  className,
}: {
  status: DriverAvailabilityStatus;
  className?: string;
}) {
  const meta = DRIVER_AVAILABILITY_META[status];
  return (
    <Badge variant={meta.variant} className={className}>
      {meta.label}
    </Badge>
  );
}

/**
 * Capa 3 — Chip rectangular identificativo de marca de cilindro.
 * Morfología rectangular con franja lateral de color de marca, distinta a las píldoras de estado.
 */
export function CylinderBrandChip({
  brandName,
  sizeLabel,
  colorHex,
  fallbackLabel,
  className,
}: {
  brandName: string | null;
  sizeLabel?: string | null;
  colorHex?: string | null;
  fallbackLabel?: string;
  className?: string;
}) {
  const swatchColor =
    colorHex && /^#[0-9a-fA-F]{6}$/.test(colorHex) ? colorHex : '#1b4965';
  const primaryText = brandName ?? fallbackLabel ?? 'Producto';

  return (
    <span className={cn('cge-cylinder-chip max-w-full', className)}>
      <span
        aria-hidden="true"
        className="h-3.5 w-1.5 shrink-0 rounded-[2px]"
        style={{ backgroundColor: swatchColor }}
      />
      <span className="truncate">{primaryText}</span>
      {sizeLabel ? (
        <span className="cge-num shrink-0 text-xs font-medium text-[var(--text-secondary)]">
          {sizeLabel}
        </span>
      ) : null}
    </span>
  );
}

export function getActivePriceForMode(
  product: CatalogProduct,
  mode: SaleMode,
): ProductPriceItem | null {
  return (
    product.prices.find(
      (price) => price.saleMode === mode && price.effectiveTo === null,
    ) ?? null
  );
}

export interface ProductModeOption {
  mode: SaleMode;
  label: string;
  unitPriceNio: string | null;
  enabled: boolean;
  disabledReason: string | null;
}

/**
 * Calcula las modalidades disponibles para un producto en recepción rápida.
 * - "Intercambio" solo se habilita si el producto controla retorno de envase vacío
 *   y cuenta con precio vigente configurado.
 */
export function getProductModeOptions(
  product: CatalogProduct,
): ProductModeOption[] {
  const exchangePrice = getActivePriceForMode(product, 'EXCHANGE');
  const fullSalePrice = getActivePriceForMode(product, 'FULL_SALE');
  const standardPrice = getActivePriceForMode(product, 'STANDARD');

  const options: ProductModeOption[] = [];

  if (product.tracksEmptyReturn) {
    options.push({
      mode: 'EXCHANGE',
      label: SALE_MODE_LABELS.EXCHANGE,
      unitPriceNio: exchangePrice?.unitPriceNio ?? null,
      enabled: Boolean(exchangePrice),
      disabledReason: exchangePrice
        ? null
        : 'Sin precio vigente para intercambio',
    });
    options.push({
      mode: 'FULL_SALE',
      label: SALE_MODE_LABELS.FULL_SALE,
      unitPriceNio: fullSalePrice?.unitPriceNio ?? null,
      enabled: Boolean(fullSalePrice),
      disabledReason: fullSalePrice
        ? null
        : 'Sin precio vigente para venta completa',
    });
    if (standardPrice) {
      options.push({
        mode: 'STANDARD',
        label: SALE_MODE_LABELS.STANDARD,
        unitPriceNio: standardPrice.unitPriceNio,
        enabled: true,
        disabledReason: null,
      });
    }
  } else {
    options.push({
      mode: 'EXCHANGE',
      label: SALE_MODE_LABELS.EXCHANGE,
      unitPriceNio: null,
      enabled: false,
      disabledReason: 'No aplica: este producto no lleva retorno de envase',
    });
    if (standardPrice) {
      options.push({
        mode: 'STANDARD',
        label: SALE_MODE_LABELS.STANDARD,
        unitPriceNio: standardPrice.unitPriceNio,
        enabled: true,
        disabledReason: null,
      });
    }
    if (fullSalePrice) {
      options.push({
        mode: 'FULL_SALE',
        label: SALE_MODE_LABELS.FULL_SALE,
        unitPriceNio: fullSalePrice.unitPriceNio,
        enabled: true,
        disabledReason: null,
      });
    }
    if (!standardPrice && !fullSalePrice) {
      options.push({
        mode: 'STANDARD',
        label: SALE_MODE_LABELS.STANDARD,
        unitPriceNio: null,
        enabled: false,
        disabledReason: 'Sin precio vigente configurado',
      });
    }
  }

  return options;
}
