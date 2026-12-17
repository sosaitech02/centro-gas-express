'use client';

import * as React from 'react';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  CircleDashed,
  Clock,
  Flame,
  XCircle,
} from 'lucide-react';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import type {
  DriverCustodyMovementType,
  InventoryMovementType,
  PurchaseStatus,
  StockCondition,
} from '@/lib/api/types';

type BadgeVariant = NonNullable<BadgeProps['variant']>;

/**
 * Capa 2 — Etiquetas e íconos operativos en español natural (cero jerga técnica).
 */
export const STOCK_CONDITION_META: Record<
  StockCondition,
  {
    label: string;
    pluralLabel: string;
    variant: BadgeVariant;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  FULL: {
    label: 'Lleno',
    pluralLabel: 'Llenos',
    variant: 'success',
    Icon: Flame,
  },
  EMPTY: {
    label: 'Vacío',
    pluralLabel: 'Vacíos',
    variant: 'neutral',
    Icon: CircleDashed,
  },
  DAMAGED_LEAK: {
    label: 'Dañado / Con fuga',
    pluralLabel: 'Dañados / Con fuga',
    variant: 'danger',
    Icon: AlertTriangle,
  },
  STANDARD: {
    label: 'Estándar',
    pluralLabel: 'Estándar',
    variant: 'info',
    Icon: Box,
  },
};

export const INVENTORY_MOVEMENT_LABELS: Record<InventoryMovementType, string> = {
  PURCHASE_IN: 'Ingreso por compra',
  SUPPLIER_EMPTY_OUT: 'Vacíos entregados a proveedor',
  DISPATCH_OUT: 'Salida a custodia motorizado',
  DRIVER_RETURN_IN: 'Retorno de motorizado a bodega',
  COUNTER_SALE_OUT: 'Venta en mostrador',
  COUNTER_EMPTY_IN: 'Vacío recibido en mostrador',
  DAMAGED_REPLACEMENT_OUT: 'Salida por reposición de fuga/daño',
  DAMAGED_RECEIVE_IN: 'Ingreso de cilindro dañado / con fuga',
  AUTHORIZED_ADJUSTMENT: 'Ajuste autorizado',
};

export const CUSTODY_MOVEMENT_LABELS: Record<DriverCustodyMovementType, string> = {
  LOADED_FROM_STORE: 'Cargado desde bodega',
  DELIVERED_TO_CUSTOMER: 'Entregado a cliente',
  EMPTY_COLLECTED: 'Vacío recogido en entrega',
  DAMAGED_COLLECTED: 'Cilindro dañado retirado',
  RETURNED_TO_STORE: 'Retornado a bodega',
};

export const PURCHASE_STATUS_META: Record<
  PurchaseStatus,
  {
    label: string;
    variant: BadgeVariant;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  DRAFT: {
    label: 'Borrador',
    variant: 'info',
    Icon: Clock,
  },
  CONFIRMED: {
    label: 'Confirmada',
    variant: 'success',
    Icon: CheckCircle2,
  },
  VOIDED: {
    label: 'Anulada',
    variant: 'neutral',
    Icon: XCircle,
  },
};

export function StockConditionBadge({
  condition,
  plural = false,
  className,
}: {
  condition: StockCondition;
  plural?: boolean;
  className?: string;
}) {
  const meta = STOCK_CONDITION_META[condition];
  const Icon = meta.Icon;
  return (
    <Badge variant={meta.variant} className={className}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{plural ? meta.pluralLabel : meta.label}</span>
    </Badge>
  );
}

export function PurchaseStatusBadge({
  status,
  className,
}: {
  status: PurchaseStatus;
  className?: string;
}) {
  const meta = PURCHASE_STATUS_META[status];
  const Icon = meta.Icon;
  return (
    <Badge variant={meta.variant} className={className}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </Badge>
  );
}

/** Formatea una fecha YYYY-MM-DD (sin desfase de zona horaria) a DD/MM/AAAA. */
export function formatCalendarDateDisplay(ymd: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) return ymd;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/** Retorna las condiciones válidas para un producto según tracksEmptyReturn. */
export function getAllowedConditionsForProduct(
  tracksEmptyReturn: boolean,
): StockCondition[] {
  return tracksEmptyReturn
    ? ['FULL', 'EMPTY', 'DAMAGED_LEAK']
    : ['STANDARD', 'DAMAGED_LEAK'];
}
