'use client';

import * as React from 'react';
import { AlertTriangle, ArrowDownCircle, ArrowUpCircle } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ModalCancelButton, ModalDialog } from '@/components/ui/modal-dialog';
import { Select } from '@/components/ui/select';
import { createClientIdempotencyKey, inventoryApi } from '@/lib/api/client';
import { getHumanErrorMessage } from '@/lib/api/error-messages';
import type {
  KardexMovementItem,
  ProductBalanceRowItem,
  StockCondition,
} from '@/lib/api/types';
import { cn } from '@/lib/utils';
import {
  getAllowedConditionsForProduct,
  STOCK_CONDITION_META,
} from './inventory-presentation';

interface InventoryAdjustmentModalProps {
  open: boolean;
  establishmentId: string;
  products: ProductBalanceRowItem[];
  defaultProductId?: string | null;
  onClose: () => void;
  onSuccess: (movement: KardexMovementItem) => void;
}

export function InventoryAdjustmentModal({
  open,
  establishmentId,
  products,
  defaultProductId,
  onClose,
  onSuccess,
}: InventoryAdjustmentModalProps) {
  const activeProducts = React.useMemo(
    () => products.filter((p) => p.isActive),
    [products],
  );

  const initialProduct =
    activeProducts.find((p) => p.productId === defaultProductId) ??
    activeProducts[0] ??
    null;

  const [productId, setProductId] = React.useState(
    initialProduct?.productId ?? '',
  );
  const [stockCondition, setStockCondition] = React.useState<StockCondition>(
    initialProduct
      ? getAllowedConditionsForProduct(initialProduct.tracksEmptyReturn)[0]
      : 'FULL',
  );
  const [direction, setDirection] = React.useState<'IN' | 'OUT'>('IN');
  const [quantityStr, setQuantityStr] = React.useState('1');
  const [reason, setReason] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const idempotencyKeyRef = React.useRef<string | null>(null);

  const selectedProduct = React.useMemo(
    () => activeProducts.find((p) => p.productId === productId) ?? null,
    [activeProducts, productId],
  );

  const allowedConditions = React.useMemo(
    () =>
      selectedProduct
        ? getAllowedConditionsForProduct(selectedProduct.tracksEmptyReturn)
        : (['FULL', 'EMPTY', 'DAMAGED_LEAK'] as StockCondition[]),
    [selectedProduct],
  );

  React.useEffect(() => {
    if (!allowedConditions.includes(stockCondition)) {
      setStockCondition(allowedConditions[0]);
    }
  }, [allowedConditions, stockCondition]);

  const parsedQty = Number.parseInt(quantityStr, 10);
  const validQty =
    /^\d+$/.test(quantityStr.trim()) &&
    Number.isInteger(parsedQty) &&
    parsedQty > 0;
  const currentBalance = selectedProduct
    ? selectedProduct.balances[stockCondition]
    : 0;
  const signedDelta = validQty ? (direction === 'IN' ? parsedQty : -parsedQty) : 0;
  const projectedBalance = currentBalance + signedDelta;
  const wouldGoNegative = validQty && projectedBalance < 0;

  const hasUnsavedChanges =
    reason.trim().length > 0 ||
    quantityStr !== '1' ||
    direction !== 'IN' ||
    productId !== (initialProduct?.productId ?? '');

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedProduct || submitting) return;

    if (!validQty) {
      setErrorMsg('Ingresa una cantidad entera mayor a cero.');
      return;
    }
    if (wouldGoNegative) {
      setErrorMsg(
        `No es posible dejar existencias negativas (saldo actual: ${currentBalance}).`,
      );
      return;
    }
    if (reason.trim().length < 5) {
      setErrorMsg(
        'Ingresa un motivo claro del ajuste (mínimo 5 caracteres).',
      );
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createClientIdempotencyKey('inv-adj');
    }

    try {
      const res = await inventoryApi.recordAdjustment(
        {
          productId: selectedProduct.productId,
          stockCondition,
          quantityDelta: signedDelta,
          reason: reason.trim(),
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
      title="Registrar ajuste de inventario"
      description="Registra un inventario inicial, conteo físico o ajuste auditable en el Kardex de bodega."
      size="md"
      preventClose={submitting}
      hasUnsavedChanges={hasUnsavedChanges}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4"
        noValidate
        data-testid="inventory-adjustment-form"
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
          <Label htmlFor="adj-product">Producto *</Label>
          <Select
            id="adj-product"
            data-testid="adj-product-select"
            value={productId}
            onChange={(e) => {
              setProductId(e.target.value);
              setErrorMsg(null);
            }}
            disabled={submitting}
          >
            {activeProducts.map((p) => (
              <option key={p.productId} value={p.productId}>
                {p.productName} ({p.sku})
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="adj-condition">Condición en bodega *</Label>
          <Select
            id="adj-condition"
            data-testid="adj-condition-select"
            value={stockCondition}
            onChange={(e) => {
              setStockCondition(e.target.value as StockCondition);
              setErrorMsg(null);
            }}
            disabled={submitting}
          >
            {allowedConditions.map((cond) => (
              <option key={cond} value={cond}>
                {STOCK_CONDITION_META[cond].pluralLabel} (actual:{' '}
                {selectedProduct ? selectedProduct.balances[cond] : 0})
              </option>
            ))}
          </Select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Tipo de movimiento *</Label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="adj-dir-in"
                onClick={() => {
                  setDirection('IN');
                  setErrorMsg(null);
                }}
                disabled={submitting}
                className={cn(
                  'inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border text-sm font-semibold transition-colors',
                  direction === 'IN'
                    ? 'border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]'
                    : 'border-[var(--border)] bg-[var(--card)] text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]',
                )}
              >
                <ArrowUpCircle className="h-4 w-4" aria-hidden="true" />
                <span>Ingreso (+)</span>
              </button>
              <button
                type="button"
                data-testid="adj-dir-out"
                onClick={() => {
                  setDirection('OUT');
                  setErrorMsg(null);
                }}
                disabled={submitting}
                className={cn(
                  'inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border text-sm font-semibold transition-colors',
                  direction === 'OUT'
                    ? 'border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-text)]'
                    : 'border-[var(--border)] bg-[var(--card)] text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]',
                )}
              >
                <ArrowDownCircle className="h-4 w-4" aria-hidden="true" />
                <span>Salida (-)</span>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="adj-quantity">Cantidad *</Label>
            <Input
              id="adj-quantity"
              data-testid="adj-quantity-input"
              type="number"
              min={1}
              max={100000}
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

        {/* Vista previa exacta de saldo */}
        <div
          className={cn(
            'flex items-center justify-between rounded-lg border px-3.5 py-2.5 text-sm',
            wouldGoNegative
              ? 'border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-text)]'
              : 'border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--foreground)]',
          )}
        >
          <span>Saldo resultante en bodega</span>
          <span className="cge-num font-bold">
            {currentBalance} → {validQty ? projectedBalance : '—'}
          </span>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="adj-reason">Motivo auditable *</Label>
          <textarea
            id="adj-reason"
            data-testid="adj-reason-input"
            rows={3}
            maxLength={500}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setErrorMsg(null);
            }}
            disabled={submitting}
            placeholder="Ej.: Inventario inicial verificado en bodega Sutiaba."
            className="w-full rounded-lg border border-[var(--border-control)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:opacity-60"
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton disabled={submitting} />
          <Button
            type="submit"
            disabled={submitting || !selectedProduct || wouldGoNegative}
            data-testid="adj-submit-btn"
          >
            {submitting ? 'Registrando ajuste...' : 'Guardar ajuste'}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}
