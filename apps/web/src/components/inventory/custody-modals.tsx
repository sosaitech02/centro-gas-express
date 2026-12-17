'use client';

import * as React from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Plus,
  X,
} from 'lucide-react';
import { STOCK_CONDITION_META } from '@/components/inventory/inventory-presentation';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ModalCancelButton, ModalDialog } from '@/components/ui/modal-dialog';
import { Select } from '@/components/ui/select';
import { createClientIdempotencyKey, custodyApi } from '@/lib/api/client';
import { getHumanErrorMessage } from '@/lib/api/error-messages';
import {
  ApiClientError,
  type CustodyBatchResult,
  type DriverCustodySummaryItem,
  type ProductBalanceRowItem,
  type StockCondition,
} from '@/lib/api/types';

// ============================================================================
// 1. Modal: Entregar Carga a Motorizado (Bodega -> Moto)
// ============================================================================

interface DraftLoadLine {
  key: string;
  productId: string;
  quantity: string;
}

export function LoadCustodyModal({
  open,
  establishmentId,
  drivers,
  products,
  defaultDriverId,
  onClose,
  onSuccess,
}: {
  open: boolean;
  establishmentId: string;
  drivers: DriverCustodySummaryItem[];
  products: ProductBalanceRowItem[];
  defaultDriverId?: string | null;
  onClose: () => void;
  onSuccess: (result: CustodyBatchResult) => void;
}) {
  const activeDrivers = React.useMemo(
    () => drivers.filter((d) => d.isActive),
    [drivers],
  );
  const activeProducts = React.useMemo(
    () => products.filter((p) => p.isActive),
    [products],
  );
  const firstAvailableProduct = React.useMemo(
    () =>
      activeProducts.find((p) => p.primaryAvailable > 0) ??
      activeProducts[0] ??
      null,
    [activeProducts],
  );

  const [driverId, setDriverId] = React.useState(
    defaultDriverId && activeDrivers.some((d) => d.driverId === defaultDriverId)
      ? defaultDriverId
      : (activeDrivers[0]?.driverId ?? ''),
  );
  const [lines, setLines] = React.useState<DraftLoadLine[]>(() => [
    {
      key: 'load-0',
      productId: firstAvailableProduct?.productId ?? '',
      quantity: '1',
    },
  ]);
  const [notes, setNotes] = React.useState('');
  const [capacityWarning, setCapacityWarning] = React.useState<string | null>(
    null,
  );
  const [confirmOverride, setConfirmOverride] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const idempotencyKeyRef = React.useRef<string | null>(null);
  const seqRef = React.useRef(1);

  const productById = React.useMemo(
    () => new Map(activeProducts.map((p) => [p.productId, p])),
    [activeProducts],
  );

  const selectedDriver = React.useMemo(
    () => activeDrivers.find((d) => d.driverId === driverId) ?? null,
    [activeDrivers, driverId],
  );

  const hasUnsavedChanges =
    notes.trim().length > 0 ||
    lines.length > 1 ||
    (lines[0] && lines[0].quantity !== '1');

  function addLine() {
    const used = new Set(lines.map((l) => l.productId));
    const nextProd =
      activeProducts.find(
        (p) => !used.has(p.productId) && p.primaryAvailable > 0,
      ) ??
      activeProducts.find((p) => !used.has(p.productId)) ??
      activeProducts[0];
    seqRef.current += 1;
    setLines((prev) => [
      ...prev,
      {
        key: `load-${seqRef.current}`,
        productId: nextProd?.productId ?? '',
        quantity: '1',
      },
    ]);
    setCapacityWarning(null);
    setConfirmOverride(false);
    setErrorMsg(null);
  }

  function updateLine(key: string, patch: Partial<DraftLoadLine>) {
    setLines((prev) =>
      prev.map((l) => (l.key === key ? { ...l, ...patch } : l)),
    );
    setCapacityWarning(null);
    setConfirmOverride(false);
    setErrorMsg(null);
  }

  function removeLine(key: string) {
    setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.key !== key) : prev));
    setCapacityWarning(null);
    setConfirmOverride(false);
    setErrorMsg(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    if (!driverId) {
      setErrorMsg('Selecciona un motorizado activo.');
      return;
    }

    const seen = new Set<string>();
    const payloadItems: Array<{ productId: string; quantity: number }> = [];
    for (let i = 0; i < lines.length; i += 1) {
      const l = lines[i];
      const prod = productById.get(l.productId);
      if (!prod) {
        setErrorMsg(`Selecciona un producto válido en la línea #${i + 1}.`);
        return;
      }
      if (seen.has(l.productId)) {
        setErrorMsg(
          `El producto "${prod.productName}" aparece repetido. Consolídalo en una sola línea.`,
        );
        return;
      }
      seen.add(l.productId);

      const qty = Number.parseInt(l.quantity, 10);
      if (!/^\d+$/.test(l.quantity.trim()) || !Number.isInteger(qty) || qty <= 0) {
        setErrorMsg(
          `La cantidad en la línea #${i + 1} debe ser un entero mayor a cero.`,
        );
        return;
      }
      if (qty > prod.primaryAvailable) {
        setErrorMsg(
          `Existencia insuficiente en bodega para "${prod.productName}" (disponible: ${prod.primaryAvailable}).`,
        );
        return;
      }
      payloadItems.push({ productId: prod.productId, quantity: qty });
    }

    setSubmitting(true);
    setErrorMsg(null);
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createClientIdempotencyKey('cust-load');
    }

    try {
      const res = await custodyApi.load(
        {
          driverId,
          items: payloadItems,
          confirmCapacityOverride: confirmOverride || undefined,
          notes: notes.trim() || null,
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
      title="Entregar carga a motorizado"
      description="Descuenta unidades disponibles de bodega y las registra en la custodia del motorizado para salir a ruta."
      size="md"
      preventClose={submitting}
      hasUnsavedChanges={hasUnsavedChanges}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4"
        noValidate
        data-testid="custody-load-form"
      >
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
                  data-testid="custody-load-override-checkbox"
                  checked={confirmOverride}
                  onChange={(e) => setConfirmOverride(e.target.checked)}
                  className="h-4 w-4 accent-[var(--primary)]"
                />
                <span>Autorizar carga superando capacidad configurada</span>
              </label>
            </div>
          </Alert>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="load-driver">Motorizado *</Label>
          <Select
            id="load-driver"
            data-testid="custody-load-driver-select"
            value={driverId}
            onChange={(e) => {
              setDriverId(e.target.value);
              setCapacityWarning(null);
              setConfirmOverride(false);
              setErrorMsg(null);
            }}
            disabled={submitting}
          >
            {activeDrivers.map((d) => (
              <option key={d.driverId} value={d.driverId}>
                {d.fullName} ({d.driverCode}) — Llenos actuales:{' '}
                {d.totals.motoCylindersFull}
                {d.motoCylinderCapacity !== null
                  ? `/${d.motoCylinderCapacity}`
                  : ''}
              </option>
            ))}
          </Select>
          {selectedDriver && selectedDriver.motoCylinderCapacity !== null ? (
            <p className="text-xs text-[var(--text-secondary)]">
              Capacidad configurada de moto:{' '}
              <span className="cge-num font-semibold text-[var(--foreground)]">
                {selectedDriver.totals.motoCylindersFull} /{' '}
                {selectedDriver.motoCylinderCapacity} cilindros llenos
              </span>
            </p>
          ) : null}
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <Label>Productos a entregar desde bodega *</Label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addLine}
              disabled={submitting}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Agregar línea</span>
            </Button>
          </div>

          <div className="space-y-2.5">
            {lines.map((line, idx) => {
              const prod = productById.get(line.productId);
              return (
                <div
                  key={line.key}
                  className="flex flex-wrap items-end gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3"
                >
                  <div className="min-w-[200px] flex-1 space-y-1">
                    <Label htmlFor={`load-prod-${line.key}`} className="text-xs">
                      Producto
                    </Label>
                    <Select
                      id={`load-prod-${line.key}`}
                      data-testid={`custody-load-product-${idx}`}
                      value={line.productId}
                      onChange={(e) =>
                        updateLine(line.key, { productId: e.target.value })
                      }
                      disabled={submitting}
                    >
                      {activeProducts.map((p) => (
                        <option key={p.productId} value={p.productId}>
                          {p.productName} (bodega:{' '}
                          {p.primaryAvailable}{' '}
                          {p.tracksEmptyReturn ? 'llenos' : 'estándar'})
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="w-28 space-y-1">
                    <Label htmlFor={`load-qty-${line.key}`} className="text-xs">
                      Cantidad
                    </Label>
                    <Input
                      id={`load-qty-${line.key}`}
                      data-testid={`custody-load-qty-${idx}`}
                      type="number"
                      min={1}
                      max={Math.max(1, prod?.primaryAvailable ?? 1000)}
                      step={1}
                      value={line.quantity}
                      onChange={(e) =>
                        updateLine(line.key, { quantity: e.target.value })
                      }
                      disabled={submitting}
                      className="cge-num"
                    />
                  </div>

                  {lines.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => removeLine(line.key)}
                      disabled={submitting}
                      aria-label={`Quitar producto ${idx + 1}`}
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--card)] text-[var(--text-secondary)] hover:text-[var(--status-danger-text)]"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="load-notes">Notas (opcional)</Label>
          <Input
            id="load-notes"
            data-testid="custody-load-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={500}
            disabled={submitting}
            placeholder="Ej.: Salida de ruta matutina."
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton disabled={submitting} />
          <Button
            type="submit"
            disabled={submitting || activeDrivers.length === 0}
            data-testid="custody-load-submit-btn"
          >
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? 'Registrando carga...' : 'Entregar carga'}</span>
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}

// ============================================================================
// 2. Modal: Recibir Retorno en Bodega (Moto -> Bodega)
// ============================================================================

interface ReturnableOption {
  optionKey: string;
  productId: string;
  productName: string;
  stockCondition: StockCondition;
  availableInCustody: number;
}

interface DraftReturnLine {
  key: string;
  optionKey: string;
  quantity: string;
}

export function ReturnCustodyModal({
  open,
  establishmentId,
  drivers,
  defaultDriverId,
  onClose,
  onSuccess,
}: {
  open: boolean;
  establishmentId: string;
  drivers: DriverCustodySummaryItem[];
  defaultDriverId?: string | null;
  onClose: () => void;
  onSuccess: (result: CustodyBatchResult) => void;
}) {
  const driversWithStock = React.useMemo(
    () =>
      drivers.filter(
        (d) =>
          d.totals.FULL +
            d.totals.EMPTY +
            d.totals.DAMAGED_LEAK +
            d.totals.STANDARD >
          0,
      ),
    [drivers],
  );

  const initialDriverId =
    defaultDriverId && drivers.some((d) => d.driverId === defaultDriverId)
      ? defaultDriverId
      : (driversWithStock[0]?.driverId ?? drivers[0]?.driverId ?? '');

  const [driverId, setDriverId] = React.useState(initialDriverId);
  const [notes, setNotes] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const idempotencyKeyRef = React.useRef<string | null>(null);
  const seqRef = React.useRef(1);

  const selectedDriver = React.useMemo(
    () => drivers.find((d) => d.driverId === driverId) ?? null,
    [drivers, driverId],
  );

  const returnableOptions = React.useMemo<ReturnableOption[]>(() => {
    if (!selectedDriver) return [];
    const opts: ReturnableOption[] = [];
    const conditions: StockCondition[] = [
      'EMPTY',
      'DAMAGED_LEAK',
      'FULL',
      'STANDARD',
    ];
    for (const item of selectedDriver.items) {
      for (const cond of conditions) {
        const qty = item.balances[cond];
        if (qty > 0) {
          opts.push({
            optionKey: `${item.productId}::${cond}`,
            productId: item.productId,
            productName: item.productName,
            stockCondition: cond,
            availableInCustody: qty,
          });
        }
      }
    }
    return opts;
  }, [selectedDriver]);

  const [lines, setLines] = React.useState<DraftReturnLine[]>(() => []);

  // Sincronizar líneas cuando cambia el motorizado seleccionado
  React.useEffect(() => {
    if (returnableOptions.length === 0) {
      setLines([]);
      return;
    }
    setLines([
      {
        key: 'ret-0',
        optionKey: returnableOptions[0].optionKey,
        quantity: String(returnableOptions[0].availableInCustody),
      },
    ]);
  }, [driverId, returnableOptions]);

  const optionByKey = React.useMemo(
    () => new Map(returnableOptions.map((o) => [o.optionKey, o])),
    [returnableOptions],
  );

  const hasUnsavedChanges = notes.trim().length > 0 || lines.length > 1;

  function addLine() {
    const used = new Set(lines.map((l) => l.optionKey));
    const nextOpt =
      returnableOptions.find((o) => !used.has(o.optionKey)) ??
      returnableOptions[0];
    if (!nextOpt) return;
    seqRef.current += 1;
    setLines((prev) => [
      ...prev,
      {
        key: `ret-${seqRef.current}`,
        optionKey: nextOpt.optionKey,
        quantity: String(nextOpt.availableInCustody),
      },
    ]);
    setErrorMsg(null);
  }

  function updateLine(key: string, patch: Partial<DraftReturnLine>) {
    setLines((prev) =>
      prev.map((l) => {
        if (l.key !== key) return l;
        const next = { ...l, ...patch };
        if (patch.optionKey) {
          const opt = optionByKey.get(patch.optionKey);
          if (opt) {
            next.quantity = String(opt.availableInCustody);
          }
        }
        return next;
      }),
    );
    setErrorMsg(null);
  }

  function removeLine(key: string) {
    setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.key !== key) : prev));
    setErrorMsg(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting || !selectedDriver) return;
    if (lines.length === 0) {
      setErrorMsg(
        'Este motorizado no tiene unidades en custodia pendientes por retornar.',
      );
      return;
    }

    const seen = new Set<string>();
    const payloadItems: Array<{
      productId: string;
      stockCondition: StockCondition;
      quantity: number;
    }> = [];

    for (let i = 0; i < lines.length; i += 1) {
      const l = lines[i];
      const opt = optionByKey.get(l.optionKey);
      if (!opt) {
        setErrorMsg(`Selecciona un elemento válido en la línea #${i + 1}.`);
        return;
      }
      if (seen.has(l.optionKey)) {
        setErrorMsg(
          'No repitas el mismo producto y condición en dos líneas del mismo retorno.',
        );
        return;
      }
      seen.add(l.optionKey);

      const qty = Number.parseInt(l.quantity, 10);
      if (!/^\d+$/.test(l.quantity.trim()) || !Number.isInteger(qty) || qty <= 0) {
        setErrorMsg(
          `La cantidad en la línea #${i + 1} debe ser un entero mayor a cero.`,
        );
        return;
      }
      if (qty > opt.availableInCustody) {
        setErrorMsg(
          `No puedes retornar ${qty} unidad(es) de "${opt.productName}" (${STOCK_CONDITION_META[opt.stockCondition].pluralLabel}); en custodia solo tiene ${opt.availableInCustody}.`,
        );
        return;
      }

      payloadItems.push({
        productId: opt.productId,
        stockCondition: opt.stockCondition,
        quantity: qty,
      });
    }

    setSubmitting(true);
    setErrorMsg(null);
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createClientIdempotencyKey('cust-ret');
    }

    try {
      const res = await custodyApi.returnItems(
        {
          driverId: selectedDriver.driverId,
          items: payloadItems,
          notes: notes.trim() || null,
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
      setErrorMsg(getHumanErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Recibir retorno en bodega"
      description="Ingresa a bodega y al Kardex los cilindros vacíos recolectados, llenos no vendidos o cilindros dañados / con fuga."
      size="md"
      preventClose={submitting}
      hasUnsavedChanges={hasUnsavedChanges}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4"
        noValidate
        data-testid="custody-return-form"
      >
        {errorMsg ? (
          <Alert variant="danger">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span>{errorMsg}</span>
          </Alert>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="ret-driver">Motorizado *</Label>
          <Select
            id="ret-driver"
            data-testid="custody-return-driver-select"
            value={driverId}
            onChange={(e) => {
              setDriverId(e.target.value);
              setErrorMsg(null);
            }}
            disabled={submitting}
          >
            {drivers.map((d) => (
              <option key={d.driverId} value={d.driverId}>
                {d.fullName} ({d.driverCode}) — Llenos: {d.totals.FULL}, Vacíos:{' '}
                {d.totals.EMPTY}, Dañados: {d.totals.DAMAGED_LEAK}
              </option>
            ))}
          </Select>
        </div>

        {returnableOptions.length === 0 ? (
          <Alert variant="info">
            <span>
              Este motorizado no tiene cilindros ni productos en custodia pendientes por retornar.
            </span>
          </Alert>
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <Label>Unidades a recibir en bodega *</Label>
              {returnableOptions.length > lines.length ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addLine}
                  disabled={submitting}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Agregar línea</span>
                </Button>
              ) : null}
            </div>

            <div className="space-y-2.5">
              {lines.map((line, idx) => {
                const opt = optionByKey.get(line.optionKey);
                return (
                  <div
                    key={line.key}
                    className="flex flex-wrap items-end gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3"
                  >
                    <div className="min-w-[210px] flex-1 space-y-1">
                      <Label
                        htmlFor={`ret-opt-${line.key}`}
                        className="text-xs"
                      >
                        Producto y condición
                      </Label>
                      <Select
                        id={`ret-opt-${line.key}`}
                        data-testid={`custody-return-option-${idx}`}
                        value={line.optionKey}
                        onChange={(e) =>
                          updateLine(line.key, { optionKey: e.target.value })
                        }
                        disabled={submitting}
                      >
                        {returnableOptions.map((o) => (
                          <option key={o.optionKey} value={o.optionKey}>
                            {o.productName} —{' '}
                            {STOCK_CONDITION_META[o.stockCondition].pluralLabel}{' '}
                            (en moto: {o.availableInCustody})
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="w-28 space-y-1">
                      <Label
                        htmlFor={`ret-qty-${line.key}`}
                        className="text-xs"
                      >
                        Cantidad
                      </Label>
                      <Input
                        id={`ret-qty-${line.key}`}
                        data-testid={`custody-return-qty-${idx}`}
                        type="number"
                        min={1}
                        max={opt?.availableInCustody ?? 100}
                        step={1}
                        value={line.quantity}
                        onChange={(e) =>
                          updateLine(line.key, { quantity: e.target.value })
                        }
                        disabled={submitting}
                        className="cge-num"
                      />
                    </div>

                    {lines.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => removeLine(line.key)}
                        disabled={submitting}
                        aria-label={`Quitar retorno ${idx + 1}`}
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--card)] text-[var(--text-secondary)] hover:text-[var(--status-danger-text)]"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="ret-notes">Notas (opcional)</Label>
          <Input
            id="ret-notes"
            data-testid="custody-return-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={500}
            disabled={submitting}
            placeholder="Ej.: Liquidación de vacíos al finalizar ruta."
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton disabled={submitting} />
          <Button
            type="submit"
            disabled={submitting || returnableOptions.length === 0}
            data-testid="custody-return-submit-btn"
          >
            <ArrowDownLeft className="h-4 w-4" aria-hidden="true" />
            <span>
              {submitting ? 'Registrando retorno...' : 'Recibir en bodega'}
            </span>
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}
