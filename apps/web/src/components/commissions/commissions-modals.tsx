'use client';

import * as React from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, Info, Scale } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ModalCancelButton, ModalDialog } from '@/components/ui/modal-dialog';
import { commissionsApi } from '@/lib/api/client';
import { getHumanErrorMessage } from '@/lib/api/error-messages';
import type {
  CommissionSettlementItem,
  DriverListItem,
} from '@/lib/api/types';
import {
  formatCalendarDate,
  formatOperationalDateTime,
  getManaguaTodayIso,
  getUtcSafeTodayIso,
} from '@/lib/format/dates';
import {
  formatNio,
  formatRateAsPercent,
  formatSignedNio,
  formatWeightAsPercent,
  isDecimalZero,
  parseSignedNioAmountInput,
} from '@/lib/format/numbers';
import { cn } from '@/lib/utils';
import {
  COMMISSION_PARTICIPANT_ROLE_LABELS,
  CommissionEntryStatusBadge,
  CommissionSettlementStatusBadge,
} from './commissions-presentation';

const SELECT_CLASS =
  'flex h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-50';

const TEXTAREA_CLASS =
  'flex min-h-[84px] w-full rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-50';

// ============================================================================
// 1. Preparar pre-liquidación (Borrador) — GENERAL_ADMIN y ACCOUNTING
// ============================================================================

export function PrepareSettlementModal({
  open,
  onClose,
  establishmentId,
  drivers,
  initialDriverId,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  establishmentId: string;
  drivers: DriverListItem[];
  initialDriverId?: string;
  onSuccess: (created: CommissionSettlementItem) => void;
}) {
  const defaultStart = React.useMemo(() => getManaguaTodayIso(-14), []);
  const defaultEnd = React.useMemo(() => getUtcSafeTodayIso(), []);

  const [driverId, setDriverId] = React.useState(
    () => initialDriverId || drivers[0]?.id || '',
  );
  const [periodStart, setPeriodStart] = React.useState(defaultStart);
  const [periodEnd, setPeriodEnd] = React.useState(defaultEnd);
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const idempotencyKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    if (initialDriverId) {
      setDriverId(initialDriverId);
    }
    setPeriodStart(getManaguaTodayIso(-14));
    setPeriodEnd(getUtcSafeTodayIso());
    setErrorMsg(null);
    idempotencyKeyRef.current = null;
  }, [open, initialDriverId]);

  React.useEffect(() => {
    if (!open) return;
    if (!driverId && drivers[0]?.id) {
      setDriverId(drivers[0].id);
    }
  }, [open, driverId, drivers]);

  React.useEffect(() => {
    idempotencyKeyRef.current = null;
  }, [driverId, periodStart, periodEnd]);

  const isDirty =
    driverId !== (initialDriverId || drivers[0]?.id || '') ||
    periodStart !== defaultStart ||
    periodEnd !== defaultEnd;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setErrorMsg(null);

    if (!driverId) {
      setErrorMsg('Selecciona el motorizado para preparar la pre-liquidación.');
      return;
    }
    if (!periodStart || !periodEnd) {
      setErrorMsg('Indica las fechas inicial y final del período.');
      return;
    }
    if (periodEnd < periodStart) {
      setErrorMsg('La fecha final no puede ser anterior a la fecha inicial.');
      return;
    }

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = crypto.randomUUID();
    }

    setSubmitting(true);
    try {
      const res = await commissionsApi.prepareSettlement(
        {
          driverId,
          periodStart,
          periodEnd,
        },
        {
          establishmentId,
          idempotencyKey: idempotencyKeyRef.current,
        },
      );
      onSuccess(res.data);
    } catch (err) {
      setErrorMsg(getHumanErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Preparar pre-liquidación"
      description="Agrupa las comisiones pendientes del motorizado en un corte en borrador para revisión y posterior aprobación."
      size="md"
      preventClose={submitting}
      hasUnsavedChanges={isDirty}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMsg ? (
          <Alert variant="danger" data-testid="prepare-settlement-error">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </Alert>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="prep-settlement-driver">Motorizado</Label>
          <select
            id="prep-settlement-driver"
            data-testid="prepare-settlement-driver"
            value={driverId}
            onChange={(e) => setDriverId(e.target.value)}
            disabled={submitting}
            className={SELECT_CLASS}
            required
          >
            <option value="">Selecciona un motorizado...</option>
            {drivers.map((drv) => (
              <option key={drv.id} value={drv.id}>
                {drv.driverCode} — {drv.fullName}
                {drv.isActive ? '' : ' (Inactivo)'}
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="prep-settlement-start">Fecha inicial</Label>
            <Input
              id="prep-settlement-start"
              data-testid="prepare-settlement-start"
              type="date"
              value={periodStart}
              onChange={(e) => setPeriodStart(e.target.value)}
              disabled={submitting}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="prep-settlement-end">Fecha final</Label>
            <Input
              id="prep-settlement-end"
              data-testid="prepare-settlement-end"
              type="date"
              value={periodEnd}
              onChange={(e) => setPeriodEnd(e.target.value)}
              disabled={submitting}
              required
            />
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs text-[var(--text-secondary)]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />
          <span>
            Se incluirán todas las comisiones devengadas pendientes que aún no pertenezcan a otro corte dentro del rango indicado. El corte quedará en estado <strong>Borrador</strong> hasta la aprobación del Administrador General.
          </span>
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton disabled={submitting} />
          <Button
            type="submit"
            disabled={submitting || !driverId}
            data-testid="prepare-settlement-submit"
          >
            {submitting ? 'Preparando borrador...' : 'Crear borrador de corte'}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}

// ============================================================================
// 2. Aprobar y liquidar definitivamente — EXCLUSIVO GENERAL_ADMIN
// ============================================================================

export function SettleSettlementModal({
  open,
  onClose,
  establishmentId,
  settlement,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  establishmentId: string;
  settlement: CommissionSettlementItem | null;
  onSuccess: (settled: CommissionSettlementItem) => void;
}) {
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const idempotencyKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    idempotencyKeyRef.current = null;
  }, [open, settlement?.id]);

  if (!settlement) return null;

  async function handleConfirm() {
    if (!settlement) return;
    setErrorMsg(null);
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = crypto.randomUUID();
    }

    setSubmitting(true);
    try {
      const res = await commissionsApi.settleSettlement(settlement.id, {
        establishmentId,
        idempotencyKey: idempotencyKeyRef.current,
      });
      onSuccess(res.data);
    } catch (err) {
      setErrorMsg(getHumanErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Aprobar y liquidar corte"
      description="Esta acción es definitiva e inmutable. Una vez aprobada, el corte y sus comisiones no podrán editarse ni anularse."
      size="md"
      preventClose={submitting}
    >
      <div className="space-y-4">
        {errorMsg ? (
          <Alert variant="danger">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </Alert>
        ) : null}

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="cge-num font-bold text-[var(--foreground)]">
              {settlement.settlementNumber}
            </span>
            <CommissionSettlementStatusBadge status={settlement.status} />
          </div>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {settlement.driver.driverCode} · {settlement.driver.fullName} ·{' '}
            {formatCalendarDate(settlement.periodStart)} al{' '}
            {formatCalendarDate(settlement.periodEnd)}
          </p>

          <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs sm:grid-cols-3">
            <div>
              <dt className="text-[var(--text-secondary)]">Comisiones ({settlement.entriesCount})</dt>
              <dd className="cge-num mt-0.5 whitespace-nowrap font-semibold text-[var(--foreground)]">
                {formatNio(settlement.totalEntriesNio)}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--text-secondary)]">Ajustes</dt>
              <dd className="cge-num mt-0.5 whitespace-nowrap font-semibold text-[var(--foreground)]">
                {formatSignedNio(settlement.totalAdjustmentsNio)}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--text-secondary)]">Neto a pagar</dt>
              <dd className="cge-num mt-0.5 whitespace-nowrap text-base font-bold text-[var(--primary)]">
                {formatNio(settlement.netPayableNio)}
              </dd>
            </div>
          </dl>
        </div>

        <Alert variant="warning">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Si después de liquidar requieres una corrección, deberás registrar una <strong>Nota de ajuste auditada</strong> sin alterar este corte histórico.
          </span>
        </Alert>

        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton autoFocus disabled={submitting} />
          <Button
            type="button"
            disabled={submitting}
            onClick={() => void handleConfirm()}
            data-testid="confirm-settle-submit"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? 'Aprobando...' : 'Confirmar y liquidar'}</span>
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}

// ============================================================================
// 3. Anular borrador de pre-liquidación — GENERAL_ADMIN y ACCOUNTING
// ============================================================================

export function VoidDraftSettlementModal({
  open,
  onClose,
  establishmentId,
  settlement,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  establishmentId: string;
  settlement: CommissionSettlementItem | null;
  onSuccess: (voided: CommissionSettlementItem) => void;
}) {
  const [reason, setReason] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const idempotencyKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setReason('');
    setErrorMsg(null);
    idempotencyKeyRef.current = null;
  }, [open, settlement?.id]);

  if (!settlement) return null;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!settlement) return;
    setErrorMsg(null);

    const trimmed = reason.trim();
    if (trimmed.length > 0 && trimmed.length < 5) {
      setErrorMsg('Si indicas un motivo, escribe al menos 5 caracteres.');
      return;
    }

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = crypto.randomUUID();
    }

    setSubmitting(true);
    try {
      const res = await commissionsApi.voidDraftSettlement(
        settlement.id,
        trimmed || undefined,
        {
          establishmentId,
          idempotencyKey: idempotencyKeyRef.current,
        },
      );
      onSuccess(res.data);
    } catch (err) {
      setErrorMsg(getHumanErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Anular borrador de corte"
      description="El borrador quedará marcado como Anulado y todas sus comisiones volverán a estar disponibles para incluirse en un nuevo corte."
      size="sm"
      preventClose={submitting}
      hasUnsavedChanges={reason.trim().length > 0}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMsg ? (
          <Alert variant="danger">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </Alert>
        ) : null}

        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs">
          <p className="cge-num font-bold text-[var(--foreground)]">
            {settlement.settlementNumber}
          </p>
          <p className="mt-0.5 text-[var(--text-secondary)]">
            {settlement.driver.driverCode} · {settlement.driver.fullName} ·{' '}
            {settlement.entriesCount} comisión(es) ·{' '}
            <span className="cge-num whitespace-nowrap font-semibold text-[var(--foreground)]">
              {formatNio(settlement.netPayableNio)}
            </span>
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="void-draft-reason">Motivo (opcional)</Label>
          <textarea
            id="void-draft-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={submitting}
            placeholder="Ej. Se requieren agregar entregas del turno vespertino antes de aprobar"
            className={TEXTAREA_CLASS}
            maxLength={500}
          />
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton autoFocus disabled={submitting} />
          <Button
            type="submit"
            variant="critical"
            disabled={submitting}
            data-testid="confirm-void-draft-submit"
          >
            {submitting ? 'Anulando...' : 'Anular borrador'}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}

// ============================================================================
// 4. Registrar nota de ajuste auditada — EXCLUSIVO GENERAL_ADMIN
// ============================================================================

export function CreateAdjustmentModal({
  open,
  onClose,
  establishmentId,
  drivers,
  settlements,
  initialDriverId,
  initialSettlementId,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  establishmentId: string;
  drivers: DriverListItem[];
  settlements: CommissionSettlementItem[];
  initialDriverId?: string;
  initialSettlementId?: string;
  onSuccess: () => void;
}) {
  const [driverId, setDriverId] = React.useState(
    () => initialDriverId || drivers[0]?.id || '',
  );
  const [settlementId, setSettlementId] = React.useState(
    initialSettlementId ?? '',
  );
  const [amountNio, setAmountNio] = React.useState('');
  const [reason, setReason] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const idempotencyKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    if (initialDriverId) {
      setDriverId(initialDriverId);
    }
    setSettlementId(initialSettlementId ?? '');
    setAmountNio('');
    setReason('');
    setErrorMsg(null);
    idempotencyKeyRef.current = null;
  }, [open, initialDriverId, initialSettlementId]);

  React.useEffect(() => {
    if (!open) return;
    if (!driverId && drivers[0]?.id) {
      setDriverId(drivers[0].id);
    }
  }, [open, driverId, drivers]);

  React.useEffect(() => {
    idempotencyKeyRef.current = null;
  }, [driverId, settlementId, amountNio, reason]);

  const eligibleSettlements = React.useMemo(
    () =>
      settlements.filter(
        (s) => s.driverId === driverId && s.status !== 'VOIDED',
      ),
    [settlements, driverId],
  );

  const selectedSettlement = React.useMemo(
    () => eligibleSettlements.find((s) => s.id === settlementId) ?? null,
    [eligibleSettlements, settlementId],
  );

  const isDirty = amountNio.trim().length > 0 || reason.trim().length > 0;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setErrorMsg(null);

    if (!driverId) {
      setErrorMsg('Selecciona el motorizado afectado por la nota de ajuste.');
      return;
    }

    const parsedAmount = parseSignedNioAmountInput(amountNio);
    if (!parsedAmount || isDecimalZero(parsedAmount)) {
      setErrorMsg(
        'Ingresa un monto de ajuste distinto de cero con hasta 2 decimales (ej. -25.00 o 30.00).',
      );
      return;
    }

    const trimmedReason = reason.trim();
    if (trimmedReason.length < 5) {
      setErrorMsg('Describe el motivo del ajuste (mínimo 5 caracteres).');
      return;
    }

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = crypto.randomUUID();
    }

    setSubmitting(true);
    try {
      await commissionsApi.createAdjustment(
        {
          driverId,
          ...(settlementId ? { settlementId } : {}),
          amountNio: parsedAmount,
          reason: trimmedReason,
        },
        {
          establishmentId,
          idempotencyKey: idempotencyKeyRef.current,
        },
      );
      onSuccess();
    } catch (err) {
      setErrorMsg(getHumanErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Registrar nota de ajuste"
      description="Registra una corrección positiva o negativa auditada para un motorizado sin alterar registros históricos liquidados."
      size="md"
      preventClose={submitting}
      hasUnsavedChanges={isDirty}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMsg ? (
          <Alert variant="danger" data-testid="create-adjustment-error">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </Alert>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="adj-driver">Motorizado</Label>
          <select
            id="adj-driver"
            data-testid="adjustment-driver"
            value={driverId}
            onChange={(e) => {
              setDriverId(e.target.value);
              setSettlementId('');
            }}
            disabled={submitting || Boolean(initialSettlementId)}
            className={SELECT_CLASS}
            required
          >
            <option value="">Selecciona un motorizado...</option>
            {drivers.map((drv) => (
              <option key={drv.id} value={drv.id}>
                {drv.driverCode} — {drv.fullName}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="adj-settlement">Corte de referencia (opcional)</Label>
          <select
            id="adj-settlement"
            data-testid="adjustment-settlement"
            value={settlementId}
            onChange={(e) => setSettlementId(e.target.value)}
            disabled={submitting || !driverId}
            className={SELECT_CLASS}
          >
            <option value="">Sin vincular a un corte específico</option>
            {eligibleSettlements.map((s) => (
              <option key={s.id} value={s.id}>
                {s.settlementNumber} ·{' '}
                {s.status === 'DRAFT' ? 'Borrador' : 'Liquidada'} (
                {formatNio(s.netPayableNio)})
              </option>
            ))}
          </select>
          {selectedSettlement?.status === 'SETTLED' ? (
            <p className="text-xs text-[var(--text-secondary)]">
              Este corte ya está liquidado: la nota quedará vinculada como registro auditado posterior sin modificar los totales cerrados del corte.
            </p>
          ) : selectedSettlement?.status === 'DRAFT' ? (
            <p className="text-xs text-[var(--text-secondary)]">
              Este corte está en borrador: el ajuste actualizará el neto a pagar antes de su aprobación final.
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="adj-amount">Monto del ajuste en C$ (acepta signo - o +)</Label>
          <Input
            id="adj-amount"
            data-testid="adjustment-amount"
            type="text"
            inputMode="decimal"
            value={amountNio}
            onChange={(e) => setAmountNio(e.target.value)}
            disabled={submitting}
            placeholder="Ej. -25.00 o 40.00"
            className="cge-num"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="adj-reason">Motivo del ajuste (obligatorio)</Label>
          <textarea
            id="adj-reason"
            data-testid="adjustment-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={submitting}
            placeholder="Describe claramente la justificación del ajuste..."
            className={TEXTAREA_CLASS}
            maxLength={500}
            required
          />
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton disabled={submitting} />
          <Button
            type="submit"
            disabled={submitting}
            data-testid="adjustment-submit"
          >
            <Scale className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? 'Guardando...' : 'Guardar nota de ajuste'}</span>
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}

// ============================================================================
// 5. Detalle de corte de liquidación (Drawer lateral)
// ============================================================================

export function SettlementDetailModal({
  open,
  onClose,
  settlement,
}: {
  open: boolean;
  onClose: () => void;
  settlement: CommissionSettlementItem | null;
}) {
  if (!settlement) return null;

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      variant="drawer-right"
      title={`Corte ${settlement.settlementNumber}`}
      description={`${settlement.driver.driverCode} · ${settlement.driver.fullName} · ${formatCalendarDate(settlement.periodStart)} al ${formatCalendarDate(settlement.periodEnd)}`}
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
          <div>
            <p className="text-xs text-[var(--text-secondary)]">Neto a pagar</p>
            <p className="cge-num whitespace-nowrap text-xl font-bold text-[var(--primary)]">
              {formatNio(settlement.netPayableNio)}
            </p>
          </div>
          <CommissionSettlementStatusBadge status={settlement.status} />
        </div>

        <dl className="grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-lg border border-[var(--border)] p-3">
            <dt className="text-[var(--text-secondary)]">Preparado por</dt>
            <dd className="mt-1 font-medium text-[var(--foreground)]">
              {settlement.preparedByUser.fullName}
            </dd>
            <dd className="text-[var(--text-secondary)]">
              {formatOperationalDateTime(settlement.preparedAt)}
            </dd>
          </div>
          <div className="rounded-lg border border-[var(--border)] p-3">
            <dt className="text-[var(--text-secondary)]">Aprobado por</dt>
            <dd className="mt-1 font-medium text-[var(--foreground)]">
              {settlement.settledByUser?.fullName ?? 'Pendiente de aprobación'}
            </dd>
            <dd className="text-[var(--text-secondary)]">
              {settlement.settledAt
                ? formatOperationalDateTime(settlement.settledAt)
                : '—'}
            </dd>
          </div>
        </dl>

        <div className="space-y-2">
          <h2 className="text-sm font-semibold text-[var(--foreground)]">
            Comisiones incluidas ({settlement.entries.length})
          </h2>
          {settlement.entries.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">
              No hay comisiones asociadas a este corte.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border)]">
              {settlement.entries.map((entry) => (
                <div
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/orders/${entry.orderId}`}
                        className="cge-num font-bold text-[var(--primary)] hover:underline"
                      >
                        {entry.orderNumber}
                      </Link>
                      <CommissionEntryStatusBadge status={entry.status} />
                    </div>
                    <p className="mt-0.5 text-[var(--text-secondary)]">
                      {entry.customerName} ·{' '}
                      {COMMISSION_PARTICIPANT_ROLE_LABELS[entry.participantRole]}{' '}
                      ({formatWeightAsPercent(entry.weightSnapshot)}) · Tasa{' '}
                      {formatRateAsPercent(entry.rateSnapshot)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="cge-num whitespace-nowrap font-bold text-[var(--foreground)]">
                      {formatNio(entry.amountNio)}
                    </p>
                    <p className="cge-num whitespace-nowrap text-[11px] text-[var(--text-secondary)]">
                      Base {formatNio(entry.commissionableBaseNio)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <h2 className="text-sm font-semibold text-[var(--foreground)]">
            Notas de ajuste vinculadas ({settlement.adjustments.length})
          </h2>
          {settlement.adjustments.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">
              Sin notas de ajuste vinculadas a este corte.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border)]">
              {settlement.adjustments.map((adj) => (
                <div key={adj.id} className="space-y-1 px-3 py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[var(--foreground)]">
                      {adj.approvedByUser.fullName}
                    </span>
                    <span
                      className={cn(
                        'cge-num whitespace-nowrap font-bold',
                        adj.amountNio.startsWith('-')
                          ? 'text-[var(--status-danger-text)]'
                          : 'text-[var(--status-success-text)]',
                      )}
                    >
                      {formatSignedNio(adj.amountNio)}
                    </span>
                  </div>
                  <p className="text-[var(--text-secondary)]">{adj.reason}</p>
                  <p className="text-[11px] text-[var(--muted-foreground)]">
                    {formatOperationalDateTime(adj.createdAt)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton>Cerrar</ModalCancelButton>
        </div>
      </div>
    </ModalDialog>
  );
}
