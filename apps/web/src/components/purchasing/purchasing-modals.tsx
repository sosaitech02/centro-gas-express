'use client';

import * as React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Plus,
  X,
} from 'lucide-react';
import {
  formatCalendarDateDisplay,
  PurchaseStatusBadge,
} from '@/components/inventory/inventory-presentation';
import { CylinderBrandChip } from '@/components/orders/order-presentation';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ModalCancelButton, ModalDialog } from '@/components/ui/modal-dialog';
import { Select } from '@/components/ui/select';
import {
  createClientIdempotencyKey,
  purchasesApi,
  suppliersApi,
} from '@/lib/api/client';
import { getHumanErrorMessage } from '@/lib/api/error-messages';
import type {
  BrandItem,
  ProductBalanceRowItem,
  PurchaseDetailItem,
  SupplierItem,
} from '@/lib/api/types';
import {
  formatOperationalDateTime,
  getManaguaTodayIso,
} from '@/lib/format/dates';
import {
  formatNio,
  multiplyNioAmount,
  parseNioAmountInput,
  sumNioAmounts,
} from '@/lib/format/numbers';

// ============================================================================
// 1. Modal: Nueva Compra de Abastecimiento (GENERAL_ADMIN y ACCOUNTING - DEC-012)
// ============================================================================

interface DraftPurchaseLine {
  key: string;
  productId: string;
  quantityReceived: string;
  emptiesReturnedToSupplier: string;
  unitCostNio: string;
}

export function CreatePurchaseModal({
  open,
  establishmentId,
  suppliers,
  products,
  onClose,
  onSuccess,
}: {
  open: boolean;
  establishmentId: string;
  suppliers: SupplierItem[];
  products: ProductBalanceRowItem[];
  onClose: () => void;
  onSuccess: (purchase: PurchaseDetailItem) => void;
}) {
  const activeSuppliers = React.useMemo(
    () => suppliers.filter((s) => s.isActive),
    [suppliers],
  );
  const activeProducts = React.useMemo(
    () => products.filter((p) => p.isActive),
    [products],
  );

  const [supplierId, setSupplierId] = React.useState(
    activeSuppliers[0]?.id ?? '',
  );
  const [purchaseDate, setPurchaseDate] = React.useState(() =>
    getManaguaTodayIso(),
  );
  const [notes, setNotes] = React.useState('');
  const [lines, setLines] = React.useState<DraftPurchaseLine[]>(() => [
    {
      key: 'line-0',
      productId: activeProducts[0]?.productId ?? '',
      quantityReceived: '1',
      emptiesReturnedToSupplier: '0',
      unitCostNio: '0.00',
    },
  ]);
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const idempotencyKeyRef = React.useRef<string | null>(null);
  const lineSeqRef = React.useRef(1);

  const productById = React.useMemo(
    () => new Map(activeProducts.map((p) => [p.productId, p])),
    [activeProducts],
  );

  const computedLineTotals = React.useMemo(
    () =>
      lines.map((line) => {
        const qty = Number.parseInt(line.quantityReceived, 10);
        const validCost = parseNioAmountInput(line.unitCostNio);
        if (!Number.isInteger(qty) || qty <= 0 || !validCost) {
          return '0.00';
        }
        return multiplyNioAmount(validCost, qty);
      }),
    [lines],
  );

  const grandTotalNio = React.useMemo(
    () => sumNioAmounts(computedLineTotals),
    [computedLineTotals],
  );

  const hasUnsavedChanges =
    notes.trim().length > 0 ||
    lines.length > 1 ||
    (lines[0] &&
      (lines[0].quantityReceived !== '1' ||
        lines[0].emptiesReturnedToSupplier !== '0' ||
        lines[0].unitCostNio !== '0.00'));

  function addLine() {
    const usedIds = new Set(lines.map((l) => l.productId));
    const nextProd =
      activeProducts.find((p) => !usedIds.has(p.productId)) ?? activeProducts[0];
    lineSeqRef.current += 1;
    setLines((prev) => [
      ...prev,
      {
        key: `line-${lineSeqRef.current}`,
        productId: nextProd?.productId ?? '',
        quantityReceived: '1',
        emptiesReturnedToSupplier: '0',
        unitCostNio: '0.00',
      },
    ]);
    setErrorMsg(null);
  }

  function updateLine(key: string, patch: Partial<DraftPurchaseLine>) {
    setLines((prev) =>
      prev.map((l) => {
        if (l.key !== key) return l;
        const next = { ...l, ...patch };
        if (patch.productId !== undefined) {
          const prod = productById.get(patch.productId);
          if (prod && !prod.tracksEmptyReturn) {
            next.emptiesReturnedToSupplier = '0';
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
    if (submitting) return;

    if (!supplierId) {
      setErrorMsg('Selecciona un proveedor activo antes de guardar.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate)) {
      setErrorMsg('Selecciona una fecha válida para la compra.');
      return;
    }

    const seenProducts = new Set<string>();
    const payloadItems: Array<{
      productId: string;
      quantityReceived: number;
      emptiesReturnedToSupplier: number;
      unitCostNio: string;
    }> = [];

    for (let i = 0; i < lines.length; i += 1) {
      const l = lines[i];
      const prod = productById.get(l.productId);
      if (!prod) {
        setErrorMsg(`Selecciona un producto válido en la línea #${i + 1}.`);
        return;
      }
      if (seenProducts.has(l.productId)) {
        setErrorMsg(
          `El producto "${prod.productName}" aparece repetido. Consolídalo en una sola línea.`,
        );
        return;
      }
      seenProducts.add(l.productId);

      const qty = Number.parseInt(l.quantityReceived, 10);
      if (
        !/^\d+$/.test(l.quantityReceived.trim()) ||
        !Number.isInteger(qty) ||
        qty <= 0
      ) {
        setErrorMsg(
          `La cantidad recibida en la línea #${i + 1} debe ser un entero mayor a cero.`,
        );
        return;
      }

      const empties = prod.tracksEmptyReturn
        ? Number.parseInt(l.emptiesReturnedToSupplier || '0', 10)
        : 0;
      if (
        prod.tracksEmptyReturn &&
        (!/^\d+$/.test((l.emptiesReturnedToSupplier || '0').trim()) ||
          !Number.isInteger(empties) ||
          empties < 0)
      ) {
        setErrorMsg(
          `Los vacíos devueltos en la línea #${i + 1} deben ser un entero mayor o igual a cero.`,
        );
        return;
      }

      const parsedCost = parseNioAmountInput(l.unitCostNio);
      if (!parsedCost) {
        setErrorMsg(
          `El costo unitario en la línea #${i + 1} debe ser un monto válido mayor o igual a 0.`,
        );
        return;
      }

      payloadItems.push({
        productId: prod.productId,
        quantityReceived: qty,
        emptiesReturnedToSupplier: empties,
        unitCostNio: parsedCost,
      });
    }

    setSubmitting(true);
    setErrorMsg(null);
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createClientIdempotencyKey('pur-create');
    }

    try {
      const res = await purchasesApi.create(
        {
          supplierId,
          purchaseDate,
          notes: notes.trim() || null,
          items: payloadItems,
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
      title="Nueva compra de abastecimiento"
      description="Registra la compra en borrador y luego confírmala para acreditar existencias en el Kardex."
      size="lg"
      preventClose={submitting}
      hasUnsavedChanges={hasUnsavedChanges}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4"
        noValidate
        data-testid="create-purchase-form"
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

        {activeSuppliers.length === 0 ? (
          <Alert variant="warning">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span>
              Aún no hay proveedores activos registrados. Solicita al Administrador General crear un proveedor primero.
            </span>
          </Alert>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="pur-supplier">Proveedor *</Label>
            <Select
              id="pur-supplier"
              data-testid="pur-supplier-select"
              value={supplierId}
              onChange={(e) => {
                setSupplierId(e.target.value);
                setErrorMsg(null);
              }}
              disabled={submitting || activeSuppliers.length === 0}
            >
              {activeSuppliers.length === 0 ? (
                <option value="">Sin proveedores activos</option>
              ) : null}
              {activeSuppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.brandName ? ` (${s.brandName})` : ''}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pur-date">Fecha de compra *</Label>
            <Input
              id="pur-date"
              data-testid="pur-date-input"
              type="date"
              value={purchaseDate}
              onChange={(e) => {
                setPurchaseDate(e.target.value);
                setErrorMsg(null);
              }}
              disabled={submitting}
              className="cge-num"
            />
          </div>
        </div>

        {/* Líneas de productos */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <Label>Productos recibidos *</Label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addLine}
              disabled={submitting || activeProducts.length === 0}
              data-testid="pur-add-line-btn"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Agregar línea</span>
            </Button>
          </div>

          <div className="space-y-3">
            {lines.map((line, index) => {
              const prod = productById.get(line.productId);
              const tracksEmpty = prod?.tracksEmptyReturn ?? false;
              const lineTotal = computedLineTotals[index] ?? '0.00';

              return (
                <div
                  key={line.key}
                  className="space-y-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <Label htmlFor={`pur-prod-${line.key}`} className="text-xs">
                        Producto #{index + 1}
                      </Label>
                      <Select
                        id={`pur-prod-${line.key}`}
                        data-testid={`pur-line-product-${index}`}
                        value={line.productId}
                        onChange={(e) =>
                          updateLine(line.key, { productId: e.target.value })
                        }
                        disabled={submitting}
                      >
                        {activeProducts.map((p) => (
                          <option key={p.productId} value={p.productId}>
                            {p.productName} ({p.sku})
                          </option>
                        ))}
                      </Select>
                    </div>
                    {lines.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => removeLine(line.key)}
                        disabled={submitting}
                        aria-label={`Quitar línea ${index + 1}`}
                        className="mt-6 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--card)] text-[var(--text-secondary)] hover:text-[var(--status-danger-text)]"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-3">
                    <div className="space-y-1">
                      <Label htmlFor={`pur-qty-${line.key}`} className="text-xs">
                        Cantidad recibida *
                      </Label>
                      <Input
                        id={`pur-qty-${line.key}`}
                        data-testid={`pur-line-qty-${index}`}
                        type="number"
                        min={1}
                        step={1}
                        value={line.quantityReceived}
                        onChange={(e) =>
                          updateLine(line.key, {
                            quantityReceived: e.target.value,
                          })
                        }
                        disabled={submitting}
                        className="cge-num"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label
                        htmlFor={`pur-empties-${line.key}`}
                        className="text-xs"
                      >
                        Vacíos devueltos
                        {tracksEmpty && prod
                          ? ` (disp.: ${prod.balances.EMPTY})`
                          : ''}
                      </Label>
                      <Input
                        id={`pur-empties-${line.key}`}
                        data-testid={`pur-line-empties-${index}`}
                        type="number"
                        min={0}
                        step={1}
                        value={tracksEmpty ? line.emptiesReturnedToSupplier : '0'}
                        onChange={(e) =>
                          updateLine(line.key, {
                            emptiesReturnedToSupplier: e.target.value,
                          })
                        }
                        disabled={submitting || !tracksEmpty}
                        className="cge-num"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor={`pur-cost-${line.key}`} className="text-xs">
                        Costo unitario (C$) *
                      </Label>
                      <Input
                        id={`pur-cost-${line.key}`}
                        data-testid={`pur-line-cost-${index}`}
                        type="text"
                        inputMode="decimal"
                        value={line.unitCostNio}
                        onChange={(e) =>
                          updateLine(line.key, { unitCostNio: e.target.value })
                        }
                        disabled={submitting}
                        placeholder="410.00"
                        className="cge-num"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                    <span>
                      {tracksEmpty
                        ? 'Al confirmar ingresará a Llenos (y descontará Vacíos si aplica).'
                        : 'Al confirmar ingresará a Estándar.'}
                    </span>
                    <span className="cge-num font-bold text-[var(--foreground)]">
                      Subtotal: {formatNio(lineTotal)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="pur-notes">Observaciones (opcional)</Label>
          <textarea
            id="pur-notes"
            data-testid="pur-notes-input"
            rows={2}
            maxLength={500}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            disabled={submitting}
            placeholder="Ej.: Recarga semanal con camión distribuidor."
            className="w-full rounded-lg border border-[var(--border-control)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:opacity-60"
          />
        </div>

        <div className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--primary-soft)] px-4 py-3">
          <span className="text-sm font-semibold text-[var(--primary)]">
            Costo total estimado de compra
          </span>
          <span
            data-testid="pur-computed-total"
            className="cge-num text-lg font-bold text-[var(--primary)]"
          >
            {formatNio(grandTotalNio)}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton disabled={submitting} />
          <Button
            type="submit"
            disabled={submitting || activeSuppliers.length === 0}
            data-testid="pur-submit-btn"
          >
            {submitting ? 'Guardando compra...' : 'Guardar borrador'}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}

// ============================================================================
// 2. Modal: Confirmar entrada a inventario (DRAFT -> CONFIRMED)
// ============================================================================

export function ConfirmPurchaseModal({
  open,
  establishmentId,
  purchase,
  onClose,
  onSuccess,
}: {
  open: boolean;
  establishmentId: string;
  purchase: PurchaseDetailItem;
  onClose: () => void;
  onSuccess: (updated: PurchaseDetailItem) => void;
}) {
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const idempotencyKeyRef = React.useRef<string | null>(null);

  async function handleConfirm() {
    if (submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createClientIdempotencyKey('pur-confirm');
    }

    try {
      const res = await purchasesApi.confirm(purchase.id, {
        establishmentId,
        idempotencyKey: idempotencyKeyRef.current,
      });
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
      title={`Confirmar entrada — ${purchase.purchaseNumber}`}
      description="Al confirmar, las cantidades se acreditarán de inmediato en bodega y quedarán registradas de forma inmutable en el Kardex."
      size="md"
      preventClose={submitting}
    >
      <div className="space-y-4">
        {errorMsg ? (
          <Alert variant="danger">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span>{errorMsg}</span>
          </Alert>
        ) : null}

        <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--text-secondary)]">Proveedor</span>
            <span className="font-semibold text-[var(--foreground)]">
              {purchase.supplierName}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--text-secondary)]">Fecha</span>
            <span className="cge-num font-semibold text-[var(--foreground)]">
              {formatCalendarDateDisplay(purchase.purchaseDate)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--text-secondary)]">Costo total</span>
            <span className="cge-num font-bold text-[var(--primary)]">
              {formatNio(purchase.totalCostNio)}
            </span>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
            Impacto exacto en Inventario y Kardex
          </p>
          <ul className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border)] bg-[var(--card)]">
            {purchase.items.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-sm"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <CylinderBrandChip
                    brandName={item.brandName ?? item.productName}
                    sizeLabel={item.sizeLabel}
                    colorHex={item.brandColorHex}
                    className="py-0 text-xs"
                  />
                  <span className="font-medium text-[var(--foreground)]">
                    {item.productName}
                  </span>
                </div>
                <div className="cge-num flex items-center gap-2 text-xs font-bold">
                  <span className="text-[var(--status-success-text)]">
                    +{item.quantityReceived}{' '}
                    {item.tracksEmptyReturn ? 'Llenos' : 'Estándar'}
                  </span>
                  {item.emptiesReturnedToSupplier > 0 ? (
                    <span className="text-[var(--status-danger-text)]">
                      -{item.emptiesReturnedToSupplier} Vacíos
                    </span>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton autoFocus disabled={submitting} />
          <Button
            type="button"
            disabled={submitting}
            onClick={() => void handleConfirm()}
            data-testid="pur-confirm-submit-btn"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>
              {submitting
                ? 'Confirmando entrada...'
                : 'Confirmar entrada a inventario'}
            </span>
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}

// ============================================================================
// 3. Modal: Anular Compra en Borrador (DRAFT -> VOIDED)
// ============================================================================

export function CancelPurchaseModal({
  open,
  establishmentId,
  purchase,
  onClose,
  onSuccess,
}: {
  open: boolean;
  establishmentId: string;
  purchase: PurchaseDetailItem;
  onClose: () => void;
  onSuccess: (updated: PurchaseDetailItem) => void;
}) {
  const [reason, setReason] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const idempotencyKeyRef = React.useRef<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    if (reason.trim().length < 5) {
      setErrorMsg('Indica el motivo de anulación (mínimo 5 caracteres).');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createClientIdempotencyKey('pur-cancel');
    }

    try {
      const res = await purchasesApi.cancel(purchase.id, reason.trim(), {
        establishmentId,
        idempotencyKey: idempotencyKeyRef.current,
      });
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
      title={`Anular compra ${purchase.purchaseNumber}`}
      description="La compra quedará marcada como anulada conservando su trazabilidad en auditoría."
      size="sm"
      preventClose={submitting}
      hasUnsavedChanges={reason.trim().length > 0}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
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
          <Label htmlFor="pur-cancel-reason">Motivo de anulación *</Label>
          <textarea
            id="pur-cancel-reason"
            data-testid="pur-cancel-reason-input"
            rows={3}
            maxLength={500}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setErrorMsg(null);
            }}
            disabled={submitting}
            placeholder="Ej.: Error en cantidades registradas antes de recibir la descarga."
            className="w-full rounded-lg border border-[var(--border-control)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:opacity-60"
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton autoFocus disabled={submitting} />
          <Button
            type="submit"
            variant="critical"
            disabled={submitting}
            data-testid="pur-cancel-submit-btn"
          >
            {submitting ? 'Anulando...' : 'Confirmar anulación'}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}

// ============================================================================
// 4. Modal: Detalle de Compra
// ============================================================================

export function PurchaseDetailModal({
  open,
  purchase,
  onClose,
}: {
  open: boolean;
  purchase: PurchaseDetailItem;
  onClose: () => void;
}) {
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={`Detalle de compra ${purchase.purchaseNumber}`}
      size="lg"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 text-sm">
          <div>
            <p className="font-semibold text-[var(--foreground)]">
              {purchase.supplierName}
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              Fecha:{' '}
              <span className="cge-num font-semibold text-[var(--foreground)]">
                {formatCalendarDateDisplay(purchase.purchaseDate)}
              </span>{' '}
              · Registrada por {purchase.createdBy.fullName}
            </p>
            {purchase.confirmedBy && purchase.confirmedAt ? (
              <p className="mt-0.5 text-xs text-[var(--status-success-text)]">
                Confirmada por {purchase.confirmedBy.fullName} el{' '}
                {formatOperationalDateTime(purchase.confirmedAt)}
              </p>
            ) : null}
          </div>
          <PurchaseStatusBadge status={purchase.status} />
        </div>

        <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
          <table className="w-full min-w-[540px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                <th className="px-3.5 py-2.5">Producto</th>
                <th className="px-3 py-2.5 text-right">Recibidos</th>
                <th className="px-3 py-2.5 text-right">Vacíos dev.</th>
                <th className="px-3 py-2.5 text-right">Costo unit.</th>
                <th className="px-3.5 py-2.5 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {purchase.items.map((item) => (
                <tr key={item.id}>
                  <td className="px-3.5 py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <CylinderBrandChip
                        brandName={item.brandName ?? item.productName}
                        sizeLabel={item.sizeLabel}
                        colorHex={item.brandColorHex}
                        className="py-0 text-xs"
                      />
                      <span className="font-medium">{item.productName}</span>
                    </div>
                  </td>
                  <td className="cge-num px-3 py-2.5 text-right font-semibold">
                    {item.quantityReceived}
                  </td>
                  <td className="cge-num px-3 py-2.5 text-right text-[var(--text-secondary)]">
                    {item.tracksEmptyReturn ? item.emptiesReturnedToSupplier : '—'}
                  </td>
                  <td className="cge-num px-3 py-2.5 text-right text-[var(--text-secondary)]">
                    {formatNio(item.unitCostNio)}
                  </td>
                  <td className="cge-num px-3.5 py-2.5 text-right font-bold">
                    {formatNio(item.lineTotalNio)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-[var(--border)] bg-[var(--surface-subtle)]">
                <td
                  colSpan={4}
                  className="px-3.5 py-2.5 text-right text-sm font-semibold"
                >
                  Costo total
                </td>
                <td className="cge-num px-3.5 py-2.5 text-right text-base font-bold text-[var(--primary)]">
                  {formatNio(purchase.totalCostNio)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {purchase.notes ? (
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3 text-xs text-[var(--foreground)]">
            <span className="font-semibold text-[var(--text-secondary)]">
              Observaciones:
            </span>{' '}
            {purchase.notes}
          </div>
        ) : null}

        <div className="flex justify-end border-t border-[var(--border-subtle)] pt-3">
          <ModalCancelButton>Cerrar</ModalCancelButton>
        </div>
      </div>
    </ModalDialog>
  );
}

// ============================================================================
// 5. Modal: Crear / Editar Proveedor (EXCLUSIVO GENERAL_ADMIN)
// ============================================================================

export function SupplierFormModal({
  open,
  establishmentId,
  brands,
  editing,
  onClose,
  onSuccess,
}: {
  open: boolean;
  establishmentId: string;
  brands: BrandItem[];
  editing: SupplierItem | null;
  onClose: () => void;
  onSuccess: (supplier: SupplierItem) => void;
}) {
  const [name, setName] = React.useState(editing?.name ?? '');
  const [brandId, setBrandId] = React.useState(editing?.brandId ?? '');
  const [phone, setPhone] = React.useState(editing?.phone ?? '');
  const [notes, setNotes] = React.useState(editing?.notes ?? '');
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const idempotencyKeyRef = React.useRef<string | null>(null);

  const hasUnsavedChanges =
    name !== (editing?.name ?? '') ||
    brandId !== (editing?.brandId ?? '') ||
    phone !== (editing?.phone ?? '') ||
    notes !== (editing?.notes ?? '');

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    if (name.trim().length < 2) {
      setErrorMsg('Ingresa el nombre del proveedor (mínimo 2 caracteres).');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      if (editing) {
        const res = await suppliersApi.update(
          editing.id,
          {
            name: name.trim(),
            brandId: brandId || null,
            phone: phone.trim() || null,
            notes: notes.trim() || null,
          },
          { establishmentId },
        );
        onSuccess(res.data);
      } else {
        if (!idempotencyKeyRef.current) {
          idempotencyKeyRef.current = createClientIdempotencyKey('sup-create');
        }
        const res = await suppliersApi.create(
          {
            name: name.trim(),
            brandId: brandId || null,
            phone: phone.trim() || null,
            notes: notes.trim() || null,
          },
          {
            establishmentId,
            idempotencyKey: idempotencyKeyRef.current,
          },
        );
        idempotencyKeyRef.current = null;
        onSuccess(res.data);
      }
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
      title={editing ? 'Editar proveedor' : 'Nuevo proveedor'}
      description="Administra los proveedores de cilindros llenos y productos del establecimiento."
      size="sm"
      preventClose={submitting}
      hasUnsavedChanges={hasUnsavedChanges}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4"
        noValidate
        data-testid="supplier-form"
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
          <Label htmlFor="sup-name">Nombre del proveedor *</Label>
          <Input
            id="sup-name"
            data-testid="sup-name-input"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setErrorMsg(null);
            }}
            maxLength={160}
            disabled={submitting}
            placeholder="Ej.: Distribuidora TropiGas León"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sup-brand">Marca principal (opcional)</Label>
          <Select
            id="sup-brand"
            data-testid="sup-brand-select"
            value={brandId}
            onChange={(e) => setBrandId(e.target.value)}
            disabled={submitting}
          >
            <option value="">Sin marca específica</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sup-phone">Teléfono (opcional)</Label>
          <Input
            id="sup-phone"
            data-testid="sup-phone-input"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            maxLength={30}
            disabled={submitting}
            placeholder="+505 2311-0000"
            className="cge-num"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sup-notes">Notas (opcional)</Label>
          <textarea
            id="sup-notes"
            rows={2}
            maxLength={500}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            disabled={submitting}
            placeholder="Ej.: Entregas martes y viernes."
            className="w-full rounded-lg border border-[var(--border-control)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:opacity-60"
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton disabled={submitting} />
          <Button
            type="submit"
            disabled={submitting}
            data-testid="sup-submit-btn"
          >
            {submitting
              ? 'Guardando...'
              : editing
                ? 'Guardar cambios'
                : 'Crear proveedor'}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}

// ============================================================================
// 6. Modal: Desactivar Proveedor (Baja lógica exclusiva GENERAL_ADMIN)
// ============================================================================

export function DeactivateSupplierModal({
  open,
  establishmentId,
  supplier,
  onClose,
  onSuccess,
}: {
  open: boolean;
  establishmentId: string;
  supplier: SupplierItem;
  onClose: () => void;
  onSuccess: (updated: SupplierItem) => void;
}) {
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  async function handleDeactivate() {
    if (submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await suppliersApi.deactivate(supplier.id, {
        establishmentId,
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
      title="Desactivar proveedor"
      description="El proveedor dejará de aparecer para nuevas compras, pero se conservará todo el historial de abastecimientos previos."
      size="sm"
      preventClose={submitting}
    >
      <div className="space-y-4">
        {errorMsg ? (
          <Alert variant="danger">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span>{errorMsg}</span>
          </Alert>
        ) : null}

        <p className="text-sm text-[var(--foreground)]">
          ¿Confirmas desactivar al proveedor{' '}
          <strong>{supplier.name}</strong>?
        </p>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton autoFocus disabled={submitting} />
          <Button
            type="button"
            variant="critical"
            disabled={submitting}
            onClick={() => void handleDeactivate()}
            data-testid="sup-deactivate-confirm-btn"
          >
            {submitting ? 'Desactivando...' : 'Desactivar proveedor'}
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}
