'use client';

import * as React from 'react';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import type {
  CashDirection,
  CashMovementType,
  CashSessionStatus,
  Currency,
  PaymentMethod,
  PaymentStatus,
} from '@/lib/api/types';

type BadgeVariant = NonNullable<BadgeProps['variant']>;

export const CASH_PAYMENT_METHOD_OPTIONS: Array<{
  value: PaymentMethod;
  label: string;
  shortLabel: string;
  currency: Currency;
  isPos: boolean;
}> = [
  {
    value: 'CASH_NIO',
    label: 'Efectivo C$',
    shortLabel: 'Efectivo C$',
    currency: 'NIO',
    isPos: false,
  },
  {
    value: 'CASH_USD',
    label: 'Efectivo USD',
    shortLabel: 'Efectivo USD',
    currency: 'USD',
    isPos: false,
  },
  {
    value: 'DEBIT_POS_NIO',
    label: 'Tarjeta POS C$',
    shortLabel: 'Tarjeta POS C$',
    currency: 'NIO',
    isPos: true,
  },
  {
    value: 'DEBIT_POS_USD',
    label: 'Tarjeta POS USD',
    shortLabel: 'Tarjeta POS USD',
    currency: 'USD',
    isPos: true,
  },
];

export const CASH_PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH_NIO: 'Efectivo C$',
  CASH_USD: 'Efectivo USD',
  DEBIT_POS_NIO: 'Tarjeta POS C$',
  DEBIT_POS_USD: 'Tarjeta POS USD',
};

export const CASH_SESSION_STATUS_META: Record<
  CashSessionStatus,
  { label: string; variant: BadgeVariant }
> = {
  OPEN: { label: 'Abierta', variant: 'success' },
  CLOSED: { label: 'Cerrada', variant: 'neutral' },
};

export const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  { label: string; variant: BadgeVariant }
> = {
  RECORDED: { label: 'Registrado', variant: 'success' },
  VOIDED: { label: 'Anulado', variant: 'neutral' },
};

export const CASH_MOVEMENT_TYPE_LABELS: Record<CashMovementType, string> = {
  PAYMENT_IN: 'Cobro de pedido',
  DRIVER_SETTLEMENT_IN: 'Ingreso de rendición',
  COMMISSION_PAYOUT_OUT: 'Pago de comisión',
  EXPENSE_OUT: 'Gasto operativo',
  AUTHORIZED_ADJUSTMENT: 'Ajuste autorizado',
};

export const MANUAL_CASH_MOVEMENT_OPTIONS: Array<{
  value: Exclude<CashMovementType, 'PAYMENT_IN'>;
  label: string;
  fixedDirection: CashDirection | null;
}> = [
  { value: 'EXPENSE_OUT', label: 'Gasto operativo', fixedDirection: 'OUT' },
  {
    value: 'COMMISSION_PAYOUT_OUT',
    label: 'Pago de comisión',
    fixedDirection: 'OUT',
  },
  {
    value: 'DRIVER_SETTLEMENT_IN',
    label: 'Ingreso de rendición',
    fixedDirection: 'IN',
  },
  {
    value: 'AUTHORIZED_ADJUSTMENT',
    label: 'Ajuste autorizado',
    fixedDirection: null,
  },
];

export const CASH_DIRECTION_LABELS: Record<CashDirection, string> = {
  IN: 'Entrada',
  OUT: 'Salida',
};

export function isPosMethod(method: PaymentMethod): boolean {
  return method === 'DEBIT_POS_NIO' || method === 'DEBIT_POS_USD';
}

export function currencyForMethod(method: PaymentMethod): Currency {
  return method === 'CASH_USD' || method === 'DEBIT_POS_USD' ? 'USD' : 'NIO';
}

export function CashSessionStatusBadge({
  status,
}: {
  status: CashSessionStatus;
}) {
  const meta = CASH_SESSION_STATUS_META[status];
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const meta = PAYMENT_STATUS_META[status];
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}
