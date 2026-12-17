'use client';

import * as React from 'react';
import { AlertTriangle, ShieldAlert, Truck } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ModalCancelButton, ModalDialog } from '@/components/ui/modal-dialog';
import { Select } from '@/components/ui/select';
import {
  createClientIdempotencyKey,
  deliveriesApi,
  driversApi,
} from '@/lib/api/client';
import { getHumanErrorMessage, isAbortError } from '@/lib/api/error-messages';
import {
  ApiClientError,
  type DeliveryDetailItem,
  type DriverListItem,
  type OrderDetailItem,
} from '@/lib/api/types';
import { CylinderBrandChip } from './order-presentation';

interface EligibleCylinderLine {
  productId: string;
  sku: string;
  productName: string;
  brandName: string | null;
  brandColorHex: string | null;
  sizeLabel: string | null;
  maxQuantity: number;
}

export function DamagedReplacementModal({
  open,
  order,
  establishmentId,
  onClose,
  onSuccess,
}: {
  open: boolean;
  order: OrderDetailItem;
  establishmentId: string;
  onClose: () => void;
  onSuccess: (delivery: DeliveryDetailItem) => void;
}) {
  const eligibleCylinders = React.useMemo<EligibleCylinderLine[]>(() => {
    const map = new Map<string, EligibleCylinderLine>();
    for (const item of order.items) {
      if (!item.tracksEmptyReturn) continue;
      const existing = map.get(item.productId);
      if (existing) {
        existing.maxQuantity += item.quantity;
      } else {
        map.set(item.productId, {
          productId: item.productId,
          sku: item.sku,
          productName: item.productName,
          brandName: item.brandName,
          brandColorHex: item.brandColorHex,
          sizeLabel: item.sizeLabel,
          maxQuantity: item.quantity,
        });
      }
    }
    return Array.from(map.values());
  }, [order.items]);

  const [drivers, setDrivers] = React.useState<DriverListItem[]>([]);
  const [loadingDrivers, setLoadingDrivers] = React.useState(true);
  const [selectedProductId, setSelectedProductId] = React.useState(
    eligibleCylinders[0]?.productId ?? '',
  );
  const [quantityStr, setQuantityStr] = React.useState('1');
  const [driverId, setDriverId] = React.useState('');
  const [reason, setReason] = React.useState('');
  const [capacityWarning, setCapacityWarning] = React.useState<string | null>(
    null,
  );
  const [confirmOverride, setConfirmOverride] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const idempotencyKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    const controller = new AbortController();
    setLoadingDrivers(true);

    void driversApi
      .list({ isActive: true }, { establishmentId, signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        setDrivers(res.data);
        if (res.data.length > 0) {
          setDriverId((prev) => prev || res.data[0].id);
        }
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        setErrorMsg(getHumanErrorMessage(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingDrivers(false);
        }
      });

    return () => controller.abort();
  }, [establishmentId]);

  const selectedCylinder = React.useMemo(
    () =>
      eligibleCylinders.find((c) => c.productId === selectedProductId) ?? null,
    [eligibleCylinders, selectedProductId],
  );

  const hasUnsavedChanges =
    reason.trim().length > 0 || quantityStr !== '1' || confirmOverride;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting || !selectedCylinder) return;

    const qty = Number.parseInt(quantityStr, 10);
    if (
      !/^\d+$/.test(quantityStr.trim()) ||
      !Number.isInteger(qty) ||
      qty <= 0 ||
      qty > selectedCylinder.maxQuantity
    ) {
      setErrorMsg(
        `La cantidad a reponer debe estar entre 1 y ${selectedCylinder.maxQuantity}.`,
      );
      return;
    }

    if (!driverId) {
      setErrorMsg('Selecciona el motorizado que entregará la reposición.');
      return;
    }

    if (reason.trim().length < 5) {
      setErrorMsg(
        'Describe el motivo de la reposición por fuga o daño (mínimo 5 caracteres).',
      );
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createClientIdempotencyKey('dmg-replace');
    }

    try {
      const res = await deliveriesApi.assign(
        {
          orderId: order.id,
          deliveryType: 'DAMAGED_REPLACEMENT',
          driverIds: [driverId],
          reason: reason.trim(),
          replacementItems: [
            {
              productId: selectedCylinder.productId,
              quantity: qty,
            },
          ],
          confirmCapacityOverride: confirmOverride || undefined,
        },
        {
          establishmentId,
          idempotencyKey: idempotencyKeyRef.current,
        },
      );
      idempotencyKeyRef.current = null;
      onSuccess(res.data);
    } catch (err) {
      idempotencyKeyRef.current = null;
      if (
        err instanceof ApiClientError &&
        err.errorCode === 'DRIVER_CAPACITY_EXCEEDED'
      ) {
        setCapacityWarning(getHumanErrorMessage(err));
      } else {
        setErrorMsg(getHumanErrorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={`Registrar reposición por fuga/daño — ${order.orderNumber}`}
      description="Despacha un cilindro en buen estado desde bodega y registra el retiro del cilindro defectuoso sin cobrar de nuevo al cliente."
      size="md"
      preventClose={submitting}
      hasUnsavedChanges={hasUnsavedChanges}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4"
        noValidate
        data-testid="damaged-replacement-form"
      >
        <Alert variant="info">
          <ShieldAlert
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>
            Esta reposición descuenta un cilindro lleno de bodega, registra el envase con fuga en custodia al completar la entrega y{' '}
            <strong>no modifica el total del pedido ni genera nueva venta</strong>.
          </span>
        </Alert>

        {errorMsg ? (
          <Alert variant="danger">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span>{errorMsg}</span>
          </Alert>
        ) : null}

        {capacityWarning ? (
          <Alert variant="warning">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <div className="space-y-2">
              <p>{capacityWarning}</p>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--foreground)]">
                <input
                  type="checkbox"
                  data-testid="replacement-override-checkbox"
                  checked={confirmOverride}
                  onChange={(e) => setConfirmOverride(e.target.checked)}
                  className="h-4 w-4 accent-[var(--primary)]"
                />
                <span>Autorizar despacho superando capacidad configurada</span>
              </label>
            </div>
          </Alert>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="rep-product">Cilindro a reponer *</Label>
            <Select
              id="rep-product"
              data-testid="rep-product-select"
              value={selectedProductId}
              onChange={(e) => {
                setSelectedProductId(e.target.value);
                setQuantityStr('1');
                setErrorMsg(null);
              }}
              disabled={submitting}
            >
              {eligibleCylinders.map((c) => (
                <option key={c.productId} value={c.productId}>
                  {c.productName} (entregados: {c.maxQuantity})
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="rep-quantity">Cantidad *</Label>
            <Input
              id="rep-quantity"
              data-testid="rep-quantity-input"
              type="number"
              min={1}
              max={selectedCylinder?.maxQuantity ?? 1}
              step={1}
              value={quantityStr}
              onChange={(e) => {
                setQuantityStr(e.target.value);
                setErrorMsg(null);
              }}
              disabled={submitting}
              className="cge-num"
            />
          </div>
        </div>

        {selectedCylinder ? (
          <div className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 py-2 text-xs">
            <CylinderBrandChip
              brandName={selectedCylinder.brandName ?? selectedCylinder.productName}
              sizeLabel={selectedCylinder.sizeLabel}
              colorHex={selectedCylinder.brandColorHex}
              className="py-0 text-xs"
            />
            <span className="text-[var(--text-secondary)]">
              Máximo reponible en este pedido:{' '}
              <strong className="cge-num text-[var(--foreground)]">
                {selectedCylinder.maxQuantity}
              </strong>
            </span>
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="rep-driver">Motorizado asignado *</Label>
          <Select
            id="rep-driver"
            data-testid="rep-driver-select"
            value={driverId}
            onChange={(e) => {
              setDriverId(e.target.value);
              setCapacityWarning(null);
              setConfirmOverride(false);
              setErrorMsg(null);
            }}
            disabled={submitting || loadingDrivers}
          >
            {loadingDrivers ? (
              <option value="">Cargando motorizados...</option>
            ) : (
              drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.fullName} ({d.driverCode}) — Carga:{' '}
                  {d.activeCylinderLoad}
                  {d.motoCylinderCapacity !== null
                    ? `/${d.motoCylinderCapacity}`
                    : ''}
                </option>
              ))
            )}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="rep-reason">Motivo de fuga o daño *</Label>
          <textarea
            id="rep-reason"
            data-testid="rep-reason-input"
            rows={3}
            maxLength={500}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setErrorMsg(null);
            }}
            disabled={submitting}
            placeholder="Ej.: Cliente reportó olor a gas y fuga en la válvula tras la entrega."
            className="w-full rounded-lg border border-[var(--border-control)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:opacity-60"
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton disabled={submitting} />
          <Button
            type="submit"
            disabled={submitting || !selectedCylinder || !driverId}
            data-testid="rep-submit-btn"
          >
            <Truck className="h-4 w-4" aria-hidden="true" />
            <span>
              {submitting ? 'Despachando reposición...' : 'Despachar reposición'}
            </span>
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}
