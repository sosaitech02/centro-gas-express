'use client';

import * as React from 'react';
import { AlertTriangle, Check, Truck, XCircle } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ModalCancelButton, ModalDialog } from '@/components/ui/modal-dialog';
import {
  createClientIdempotencyKey,
  deliveriesApi,
  driversApi,
  ordersApi,
} from '@/lib/api/client';
import { getHumanErrorMessage, isAbortError } from '@/lib/api/error-messages';
import {
  ApiClientError,
  type DeliveryDetailItem,
  type DriverListItem,
  type OrderDetailItem,
} from '@/lib/api/types';
import {
  formatNio,
  percentInputToFraction,
  percentToHundredths,
} from '@/lib/format/numbers';
import { cn } from '@/lib/utils';
import {
  DriverAvailabilityBadge,
  OrderStatusBadge,
} from './order-presentation';

interface AssignDeliveryModalProps {
  open: boolean;
  mode: 'assign' | 'reassign';
  order: OrderDetailItem | null;
  establishmentId: string | null;
  onClose: () => void;
  onSuccess: (delivery: DeliveryDetailItem) => void;
}

export function AssignDeliveryModal({
  open,
  mode,
  order,
  establishmentId,
  onClose,
  onSuccess,
}: AssignDeliveryModalProps) {
  const [drivers, setDrivers] = React.useState<DriverListItem[]>([]);
  const [loadingDrivers, setLoadingDrivers] = React.useState(false);
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [primaryPercent, setPrimaryPercent] = React.useState('50');
  const [supportPercent, setSupportPercent] = React.useState('50');
  const [reason, setReason] = React.useState('');
  const [confirmCapacityOverride, setConfirmCapacityOverride] =
    React.useState(false);
  const [needsCapacityConfirm, setNeedsCapacityConfirm] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const idempotencyKeyRef = React.useRef<string | null>(null);

  const initialDriverIds = React.useMemo(() => {
    if (mode === 'reassign' && order?.activeDelivery) {
      return order.activeDelivery.participants.map((p) => p.driverId);
    }
    return [] as string[];
  }, [mode, order]);

  React.useEffect(() => {
    if (!open || !establishmentId || !order) return;

    const controller = new AbortController();
    idempotencyKeyRef.current = null;
    setErrorMsg(null);
    setReason('');
    setConfirmCapacityOverride(false);
    setNeedsCapacityConfirm(false);
    setSelectedIds(initialDriverIds);

    if (
      mode === 'reassign' &&
      order.activeDelivery &&
      order.activeDelivery.participants.length === 2
    ) {
      const p1 = Math.round(
        Number(order.activeDelivery.participants[0].weight) * 100,
      );
      const p2 = 100 - p1;
      setPrimaryPercent(String(p1));
      setSupportPercent(String(p2));
    } else {
      setPrimaryPercent('50');
      setSupportPercent('50');
    }

    setLoadingDrivers(true);
    void driversApi
      .list({ isActive: true }, { establishmentId, signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          setDrivers(res.data);
        }
      })
      .catch((err) => {
        if (!isAbortError(err)) {
          setErrorMsg(getHumanErrorMessage(err));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingDrivers(false);
        }
      });

    return () => controller.abort();
  }, [open, establishmentId, order, mode, initialDriverIds]);

  const hasUnsavedChanges = React.useMemo(() => {
    if (!open) return false;
    const sameSelection =
      selectedIds.length === initialDriverIds.length &&
      selectedIds.every((id, idx) => id === initialDriverIds[idx]);
    return (
      !sameSelection ||
      reason.trim().length > 0 ||
      confirmCapacityOverride
    );
  }, [open, selectedIds, initialDriverIds, reason, confirmCapacityOverride]);

  function toggleDriver(driverId: string) {
    idempotencyKeyRef.current = null;
    setErrorMsg(null);
    setNeedsCapacityConfirm(false);
    setConfirmCapacityOverride(false);
    setSelectedIds((prev) => {
      if (prev.includes(driverId)) {
        return prev.filter((id) => id !== driverId);
      }
      if (prev.length >= 2) {
        return [prev[0], driverId];
      }
      return [...prev, driverId];
    });
  }

  const selectedDrivers = React.useMemo(
    () =>
      selectedIds
        .map((id) => drivers.find((d) => d.id === id))
        .filter((d): d is DriverListItem => Boolean(d)),
    [selectedIds, drivers],
  );

  const combinedCapacityExceeded = React.useMemo(() => {
    if (!order || selectedDrivers.length === 0) return false;
    if (selectedDrivers.some((d) => d.availableCapacity === null)) return false;
    const available = selectedDrivers.reduce((sum, d) => {
      const base = Math.max(0, d.availableCapacity ?? 0);
      // Si ya estaba asignado a esta entrega en una reasignación, su carga actual ya incluye este pedido
      const alreadyOnThisOrder =
        mode === 'reassign' && initialDriverIds.includes(d.id)
          ? order.cylinderLoad
          : 0;
      return sum + base + alreadyOnThisOrder;
    }, 0);
    return order.cylinderLoad > available;
  }, [order, selectedDrivers, mode, initialDriverIds]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!order || !establishmentId || submitting) return;

    setErrorMsg(null);

    if (selectedIds.length === 0) {
      setErrorMsg('Selecciona al menos un motorizado para continuar.');
      return;
    }

    let participantsPayload:
      | Array<{
          driverId: string;
          participantRole: 'PRINCIPAL' | 'SUPPORT';
          weight: string;
        }>
      | undefined;

    if (selectedIds.length === 2) {
      const h1 = percentToHundredths(primaryPercent);
      const h2 = percentToHundredths(supportPercent);
      const f1 = percentInputToFraction(primaryPercent);
      const f2 = percentInputToFraction(supportPercent);
      if (h1 === null || h2 === null || !f1 || !f2 || h1 <= 0n || h2 <= 0n) {
        setErrorMsg(
          'Ingresa porcentajes válidos mayores a 0 % para ambos motorizados.',
        );
        return;
      }
      if (h1 + h2 !== 10000n) {
        setErrorMsg(
          'Los porcentajes de participación de los dos motorizados deben sumar exactamente 100 %.',
        );
        return;
      }
      participantsPayload = [
        { driverId: selectedIds[0], participantRole: 'PRINCIPAL', weight: f1 },
        { driverId: selectedIds[1], participantRole: 'SUPPORT', weight: f2 },
      ];
    }

    const key =
      idempotencyKeyRef.current ??
      createClientIdempotencyKey(
        mode === 'assign' ? 'delivery-assign' : 'delivery-reassign',
      );
    idempotencyKeyRef.current = key;

    setSubmitting(true);
    try {
      let result: DeliveryDetailItem;
      if (mode === 'assign') {
        const res = await deliveriesApi.assign(
          {
            orderId: order.id,
            ...(participantsPayload
              ? { participants: participantsPayload }
              : { driverIds: selectedIds }),
            ...(confirmCapacityOverride
              ? { confirmCapacityOverride: true }
              : {}),
          },
          { establishmentId, idempotencyKey: key },
        );
        result = res.data;
      } else {
        if (!order.activeDelivery) {
          setErrorMsg('Este pedido no tiene una entrega activa para reasignar.');
          return;
        }
        const res = await deliveriesApi.reassign(
          order.activeDelivery.id,
          {
            ...(participantsPayload
              ? { participants: participantsPayload }
              : { driverIds: selectedIds }),
            reason: reason.trim() || null,
            ...(confirmCapacityOverride
              ? { confirmCapacityOverride: true }
              : {}),
          },
          { establishmentId, idempotencyKey: key },
        );
        result = res.data;
      }

      idempotencyKeyRef.current = null;
      onSuccess(result);
    } catch (err) {
      if (
        err instanceof ApiClientError &&
        err.errorCode === 'DRIVER_CAPACITY_EXCEEDED'
      ) {
        setNeedsCapacityConfirm(true);
        idempotencyKeyRef.current = null;
      }
      setErrorMsg(getHumanErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={
        mode === 'assign'
          ? 'Asignar motorizado al pedido'
          : 'Reasignar motorizado'
      }
      description={
        order
          ? `Pedido ${order.orderNumber} · ${order.customer.snapshotName} · ${order.cylinderLoad} ${order.cylinderLoad === 1 ? 'cilindro' : 'cilindros'}`
          : undefined
      }
      size="lg"
      preventClose={submitting}
      hasUnsavedChanges={hasUnsavedChanges}
    >
      {order ? (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3 text-xs">
            <p className="font-semibold text-[var(--foreground)]">
              {order.location.neighborhoodName
                ? `${order.location.neighborhoodName} · `
                : ''}
              {order.location.primaryAddress}
            </p>
            {order.location.additionalReferences ? (
              <p className="mt-1 text-[var(--text-secondary)]">
                Ref: {order.location.additionalReferences}
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label>
              Selecciona 1 o 2 motorizados activos{' '}
              <span className="font-normal text-[var(--muted-foreground)]">
                (el primero será Principal; el segundo, Apoyo)
              </span>
            </Label>

            {loadingDrivers ? (
              <p className="py-4 text-center text-sm text-[var(--text-secondary)]">
                Consultando disponibilidad y carga de motorizados...
              </p>
            ) : drivers.length === 0 ? (
              <Alert variant="warning">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>No hay motorizados activos en este establecimiento.</span>
              </Alert>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {drivers.map((driver) => {
                  const idx = selectedIds.indexOf(driver.id);
                  const isSelected = idx >= 0;
                  return (
                    <button
                      key={driver.id}
                      type="button"
                      data-testid={`modal-driver-${driver.driverCode}`}
                      onClick={() => toggleDriver(driver.id)}
                      className={cn(
                        'flex flex-col gap-1.5 rounded-lg border p-3 text-left transition-colors',
                        isSelected
                          ? 'border-[var(--primary)] bg-[var(--primary-soft)]'
                          : 'border-[var(--border)] bg-[var(--card)] hover:bg-[var(--surface-subtle)]',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-sm font-semibold text-[var(--foreground)]">
                          {isSelected ? (
                            <Check
                              className="h-4 w-4 text-[var(--primary)]"
                              aria-hidden="true"
                            />
                          ) : null}
                          <span>{driver.fullName}</span>
                        </span>
                        <DriverAvailabilityBadge
                          status={driver.availabilityStatus}
                        />
                      </div>
                      <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                        <span className="cge-num">
                          {driver.driverCode}
                          {driver.vehiclePlate ? ` · ${driver.vehiclePlate}` : ''}
                        </span>
                        <span className="cge-num font-semibold text-[var(--foreground)]">
                          {driver.motoCylinderCapacity !== null
                            ? `${driver.activeCylinderLoad}/${driver.motoCylinderCapacity} cil.`
                            : `${driver.activeCylinderLoad} cil.`}
                        </span>
                      </div>
                      {isSelected ? (
                        <span className="text-[11px] font-semibold text-[var(--primary)]">
                          {idx === 0 ? 'Rol: Principal' : 'Rol: Apoyo'}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {selectedIds.length === 2 ? (
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5">
              <p className="text-xs font-semibold text-[var(--foreground)]">
                Distribución de participación entre motorizados (debe sumar 100 %)
              </p>
              <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="assign-weight-primary" className="text-xs">
                    Principal ({selectedDrivers[0]?.fullName ?? '1°'}) %
                  </Label>
                  <Input
                    id="assign-weight-primary"
                    type="text"
                    inputMode="decimal"
                    value={primaryPercent}
                    onChange={(e) => {
                      idempotencyKeyRef.current = null;
                      setPrimaryPercent(e.target.value);
                    }}
                    className="cge-num"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="assign-weight-support" className="text-xs">
                    Apoyo ({selectedDrivers[1]?.fullName ?? '2°'}) %
                  </Label>
                  <Input
                    id="assign-weight-support"
                    type="text"
                    inputMode="decimal"
                    value={supportPercent}
                    onChange={(e) => {
                      idempotencyKeyRef.current = null;
                      setSupportPercent(e.target.value);
                    }}
                    className="cge-num"
                  />
                </div>
              </div>
            </div>
          ) : null}

          {mode === 'reassign' ? (
            <div className="space-y-1.5">
              <Label htmlFor="reassign-reason">
                Motivo de la reasignación{' '}
                <span className="font-normal text-[var(--muted-foreground)]">
                  (opcional)
                </span>
              </Label>
              <textarea
                id="reassign-reason"
                rows={2}
                placeholder="Ej. Cambio por ruta saturada o avería en motocicleta"
                value={reason}
                onChange={(e) => {
                  idempotencyKeyRef.current = null;
                  setReason(e.target.value);
                }}
                className="w-full rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
              />
            </div>
          ) : null}

          {combinedCapacityExceeded || needsCapacityConfirm ? (
            <Alert variant="warning">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <div className="space-y-2 text-xs">
                <p className="font-semibold">
                  La carga del pedido supera la capacidad disponible del motorizado seleccionado.
                </p>
                <p>
                  Puedes sumar un motorizado de apoyo o autorizar explícitamente esta asignación excepcional.
                </p>
                <label className="flex cursor-pointer items-start gap-2 rounded-md bg-[var(--card)] p-2 font-medium text-[var(--foreground)]">
                  <input
                    type="checkbox"
                    checked={confirmCapacityOverride}
                    onChange={(e) => {
                      idempotencyKeyRef.current = null;
                      setConfirmCapacityOverride(e.target.checked);
                    }}
                    className="mt-0.5 h-4 w-4 rounded border-[var(--input)]"
                  />
                  <span>
                    Autorizo asignar este pedido por encima de la capacidad habitual de la moto.
                  </span>
                </label>
              </div>
            </Alert>
          ) : null}

          {errorMsg ? (
            <Alert variant="danger">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{errorMsg}</span>
            </Alert>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
            <ModalCancelButton />
            <Button
              type="submit"
              disabled={submitting || selectedIds.length === 0}
              data-testid="confirm-assign-btn"
            >
              <Truck className="h-4 w-4" aria-hidden="true" />
              <span>
                {submitting
                  ? 'Guardando...'
                  : mode === 'assign'
                    ? 'Confirmar asignación'
                    : 'Confirmar reasignación'}
              </span>
            </Button>
          </div>
        </form>
      ) : null}
    </ModalDialog>
  );
}

interface CancelOrderModalProps {
  open: boolean;
  order: OrderDetailItem | null;
  establishmentId: string | null;
  onClose: () => void;
  onSuccess: (updated: OrderDetailItem) => void;
}

export function CancelOrderModal({
  open,
  order,
  establishmentId,
  onClose,
  onSuccess,
}: CancelOrderModalProps) {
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
  }, [open, order?.id]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!order || !establishmentId || submitting) return;

    const cleanReason = reason.trim();
    if (cleanReason.length < 5) {
      setErrorMsg(
        'Ingresa un motivo claro de cancelación (mínimo 5 caracteres).',
      );
      return;
    }

    const key =
      idempotencyKeyRef.current ?? createClientIdempotencyKey('order-cancel');
    idempotencyKeyRef.current = key;

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await ordersApi.cancel(order.id, cleanReason, {
        establishmentId,
        idempotencyKey: key,
      });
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
      title="Cancelar pedido"
      description="El pedido quedará en estado Cancelado conservando su historial y auditoría."
      size="sm"
      preventClose={submitting}
      hasUnsavedChanges={reason.trim().length > 0}
    >
      {order ? (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="cge-num font-bold text-[var(--foreground)]">
                {order.orderNumber}
              </span>
              <OrderStatusBadge status={order.status} compact />
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Cliente: <strong className="text-[var(--foreground)]">{order.customer.snapshotName}</strong>
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              Total:{' '}
              <span className="cge-num font-semibold text-[var(--foreground)]">
                {formatNio(order.totalNio)}
              </span>
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cancel-order-reason">
              Motivo de cancelación{' '}
              <span className="text-[var(--destructive)]">*</span>
            </Label>
            <textarea
              id="cancel-order-reason"
              rows={3}
              required
              minLength={5}
              placeholder="Ej. El cliente llamó para cancelar porque ya no se encontraba en el domicilio"
              value={reason}
              onChange={(e) => {
                idempotencyKeyRef.current = null;
                setReason(e.target.value);
              }}
              className="w-full rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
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

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
            <ModalCancelButton autoFocus />
            <Button
              type="submit"
              variant="critical"
              disabled={submitting}
              data-testid="confirm-cancel-order-btn"
            >
              <XCircle className="h-4 w-4" aria-hidden="true" />
              <span>{submitting ? 'Cancelando...' : 'Confirmar cancelación'}</span>
            </Button>
          </div>
        </form>
      ) : null}
    </ModalDialog>
  );
}
