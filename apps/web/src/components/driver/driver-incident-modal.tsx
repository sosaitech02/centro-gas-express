'use client';

import * as React from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { ModalCancelButton, ModalDialog } from '@/components/ui/modal-dialog';
import {
  createClientIdempotencyKey,
  deliveriesApi,
} from '@/lib/api/client';
import { getHumanErrorMessage } from '@/lib/api/error-messages';
import type { DeliveryDetailItem } from '@/lib/api/types';
import { formatNio } from '@/lib/format/numbers';

interface ConfirmDeliveryModalProps {
  open: boolean;
  delivery: DeliveryDetailItem | null;
  establishmentId: string | null;
  onClose: () => void;
  onSuccess: (updated: DeliveryDetailItem) => void;
}

/**
 * Confirmación anti-toque accidental antes de marcar una entrega como DELIVERED.
 * Utiliza ModalDialog blindado (closeOnBackdropClick = false).
 */
export function ConfirmDeliveryModal({
  open,
  delivery,
  establishmentId,
  onClose,
  onSuccess,
}: ConfirmDeliveryModalProps) {
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const idempotencyKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setErrorMsg(null);
      idempotencyKeyRef.current = null;
    }
  }, [open, delivery?.id]);

  async function handleConfirm() {
    if (!delivery || !establishmentId || submitting) return;

    const key =
      idempotencyKeyRef.current ??
      createClientIdempotencyKey('delivery-delivered');
    idempotencyKeyRef.current = key;

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await deliveriesApi.transition(
        delivery.id,
        { toStatus: 'DELIVERED' },
        { establishmentId, idempotencyKey: key },
      );
      idempotencyKeyRef.current = null;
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
      title="Confirmar entrega completada"
      description="Verifica que los productos fueron entregados al cliente antes de confirmar."
      size="sm"
      preventClose={submitting}
    >
      {delivery ? (
        <div className="space-y-4">
          <div className="space-y-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5 text-sm">
            <p className="cge-num font-bold text-[var(--foreground)]">
              {delivery.orderNumber}
            </p>
            <p className="font-medium text-[var(--foreground)]">
              {delivery.customer.fullName}
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              {delivery.location.primaryAddress}
            </p>
            <p className="cge-num pt-1 text-base font-bold text-[var(--primary)]">
              Total: {formatNio(delivery.totalNio)}
            </p>
          </div>

          {errorMsg ? (
            <Alert variant="danger">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{errorMsg}</span>
            </Alert>
          ) : null}

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <ModalCancelButton className="min-h-[48px] w-full sm:w-auto" />
            <Button
              type="button"
              onClick={() => void handleConfirm()}
              disabled={submitting}
              data-testid="modal-confirm-delivered-btn"
              className="min-h-[48px] w-full sm:w-auto"
            >
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              <span>
                {submitting ? 'Confirmando...' : 'Sí, entrega completada'}
              </span>
            </Button>
          </div>
        </div>
      ) : null}
    </ModalDialog>
  );
}

interface ReportIncidentModalProps {
  open: boolean;
  delivery: DeliveryDetailItem | null;
  establishmentId: string | null;
  onClose: () => void;
  onSuccess: (updated: DeliveryDetailItem) => void;
}

const QUICK_INCIDENT_REASONS = [
  'No se encontraba nadie en el domicilio',
  'Dirección no localizada o incompleta',
  'El cliente decidió no recibir el pedido',
];

/**
 * Modal blindado para reportar incidencia en entrega (FAILED) con motivo obligatorio.
 */
export function ReportIncidentModal({
  open,
  delivery,
  establishmentId,
  onClose,
  onSuccess,
}: ReportIncidentModalProps) {
  const [reason, setReason] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const idempotencyKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setReason('');
      setErrorMsg(null);
      idempotencyKeyRef.current = null;
    }
  }, [open, delivery?.id]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!delivery || !establishmentId || submitting) return;

    const cleanReason = reason.trim();
    if (cleanReason.length < 5) {
      setErrorMsg(
        'Describe brevemente lo ocurrido (mínimo 5 caracteres).',
      );
      return;
    }

    const key =
      idempotencyKeyRef.current ??
      createClientIdempotencyKey('delivery-failed');
    idempotencyKeyRef.current = key;

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await deliveriesApi.transition(
        delivery.id,
        { toStatus: 'FAILED', failureReason: cleanReason },
        { establishmentId, idempotencyKey: key },
      );
      idempotencyKeyRef.current = null;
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
      title="Reportar incidencia en entrega"
      description={
        delivery
          ? `Pedido ${delivery.orderNumber}. El despacho quedará disponible para seguimiento o reasignación.`
          : undefined
      }
      size="sm"
      preventClose={submitting}
      hasUnsavedChanges={reason.trim().length > 0}
    >
      {delivery ? (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-[var(--text-secondary)]">
              Motivos frecuentes (toca para rellenar)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_INCIDENT_REASONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    idempotencyKeyRef.current = null;
                    setReason(preset);
                  }}
                  className="min-h-[36px] rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1.5 text-left text-xs font-medium text-[var(--foreground)] hover:bg-[var(--secondary)]"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="driver-incident-reason">
              Motivo de la incidencia{' '}
              <span className="text-[var(--destructive)]">*</span>
            </Label>
            <textarea
              id="driver-incident-reason"
              rows={3}
              required
              minLength={5}
              placeholder="Ej. Nadie respondió en el portón tras esperar 10 minutos"
              value={reason}
              onChange={(e) => {
                idempotencyKeyRef.current = null;
                setReason(e.target.value);
              }}
              className="w-full rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 py-2 text-base text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
            />
          </div>

          {errorMsg ? (
            <Alert variant="danger">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{errorMsg}</span>
            </Alert>
          ) : null}

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <ModalCancelButton
              autoFocus
              className="min-h-[48px] w-full sm:w-auto"
            />
            <Button
              type="submit"
              variant="critical"
              disabled={submitting}
              data-testid="modal-confirm-incident-btn"
              className="min-h-[48px] w-full sm:w-auto"
            >
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              <span>
                {submitting ? 'Reportando...' : 'Enviar incidencia'}
              </span>
            </Button>
          </div>
        </form>
      ) : null}
    </ModalDialog>
  );
}
