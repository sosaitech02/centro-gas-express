'use client';

import * as React from 'react';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import type {
  CommissionEntryStatus,
  CommissionSettlementStatus,
  ParticipantRole,
} from '@/lib/api/types';

type BadgeVariant = NonNullable<BadgeProps['variant']>;

export const COMMISSION_ENTRY_STATUS_META: Record<
  CommissionEntryStatus,
  { label: string; variant: BadgeVariant }
> = {
  ACCRUED: { label: 'Devengada', variant: 'info' },
  PENDING: { label: 'Pendiente', variant: 'warning' },
  SETTLED: { label: 'Liquidada', variant: 'success' },
  ADJUSTED: { label: 'Ajustada', variant: 'warning' },
  VOIDED: { label: 'Anulada', variant: 'neutral' },
};

export const COMMISSION_SETTLEMENT_STATUS_META: Record<
  CommissionSettlementStatus,
  { label: string; variant: BadgeVariant }
> = {
  DRAFT: { label: 'Borrador', variant: 'warning' },
  SETTLED: { label: 'Liquidada', variant: 'success' },
  VOIDED: { label: 'Anulada', variant: 'neutral' },
};

export const COMMISSION_PARTICIPANT_ROLE_LABELS: Record<
  ParticipantRole,
  string
> = {
  PRINCIPAL: 'Principal',
  SUPPORT: 'Apoyo',
  SUBSTITUTE: 'Suplente',
};

export function formatSplitPolicyLabel(policy: string | null | undefined): string {
  if (!policy) return 'Reparto estándar';
  if (policy === 'EQUAL_50_50') return 'Reparto 50 % / 50 %';
  if (policy === 'CUSTOM_WEIGHTS') return 'Reparto personalizado';
  return 'Reparto configurado';
}

export function CommissionEntryStatusBadge({
  status,
  inDraft,
}: {
  status: CommissionEntryStatus;
  inDraft?: boolean;
}) {
  if (inDraft && (status === 'ACCRUED' || status === 'PENDING')) {
    return <Badge variant="warning">En borrador</Badge>;
  }
  const meta = COMMISSION_ENTRY_STATUS_META[status];
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}

export function CommissionSettlementStatusBadge({
  status,
}: {
  status: CommissionSettlementStatus;
}) {
  const meta = COMMISSION_SETTLEMENT_STATUS_META[status];
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}
