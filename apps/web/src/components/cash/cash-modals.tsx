'use client';

import * as React from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  Banknote,
  CheckCircle2,
  CreditCard,
  Info,
  Lock,
  ShieldAlert,
  Truck,
} from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ModalCancelButton, ModalDialog } from '@/components/ui/modal-dialog';
import { cashApi, paymentsApi } from '@/lib/api/client';
import { getHumanErrorMessage } from '@/lib/api/error-messages';
import type {
  CashDirection,
  CashMovementItem,
  CashMovementType,
  CashRegisterItem,
  CashSessionItem,
  Currency,
  DriverCashSettlementItem,
  DriverListItem,
  OrderDetailItem,
  PaymentItem,
  PaymentMethod,
} from '@/lib/api/types';
import {
  convertNioToUsdExact,
  convertUsdToNioExact,
  formatExchangeRate,
  formatNio,
  formatSignedNio,
  formatSignedUsdCode,
  formatUsdCode,
  isDecimalGreaterOrEqual,
  isDecimalZero,
  parseNioAmountInput,
  subtractDecimalAmounts,
} from '@/lib/format/numbers';
import { cn } from '@/lib/utils';
import {
  CASH_PAYMENT_METHOD_LABELS,
  CASH_PAYMENT_METHOD_OPTIONS,
  currencyForMethod,
  isPosMethod,
  MANUAL_CASH_MOVEMENT_OPTIONS,
} from './cash-presentation';

const SELECT_CLASS =
  'flex h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-50';

const TEXTAREA_CLASS =
  'flex min-h-[80px] w-full rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-50';

// ============================================================================
// 1. Abrir sesión de caja
// ============================================================================

export function OpenCashSessionModal({
  open,
  onClose,
  establishmentId,
  registers,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  establishmentId: string;
  registers: CashRegisterItem[];
  onSuccess: (session: CashSessionItem) => void;
}) {
  const activeRegisters = React.useMemo(
    () => registers.filter((r) => r.isActive),
    [registers],
  );
  const [cashRegisterId, setCashRegisterId] = React.useState(
    () => activeRegisters[0]?.id ?? '',
  );
  const [openingCashNio, setOpeningCashNio] = React.useState('0.00');
  const [openingCashUsd, setOpeningCashUsd] = React.useState('0.00');
  const [notes, setNotes] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const idempotencyKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setOpeningCashNio('0.00');
    setOpeningCashUsd('0.00');
    setNotes('');
    setErrorMsg(null);
    idempotencyKeyRef.current = null;
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    if (!cashRegisterId && activeRegisters[0]?.id) {
      setCashRegisterId(activeRegisters[0].id);
    }
  }, [open, cashRegisterId, activeRegisters]);

  React.useEffect(() => {
    idempotencyKeyRef.current = null;
  }, [cashRegisterId, openingCashNio, openingCashUsd, notes]);

  const isDirty =
    openingCashNio !== '0.00' ||
    openingCashUsd !== '0.00' ||
    notes.trim().length > 0;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setErrorMsg(null);

    if (!cashRegisterId) {
      setErrorMsg('Selecciona una caja activa para iniciar el turno.');
      return;
    }

    const parsedNio = parseNioAmountInput(openingCashNio);
    const parsedUsd = parseNioAmountInput(openingCashUsd);
    if (!parsedNio || !parsedUsd) {
      setErrorMsg(
        'Ingresa montos de apertura válidos iguales o mayores a 0 con hasta 2 decimales.',
      );
      return;
    }

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = crypto.randomUUID();
    }

    setSubmitting(true);
    try {
      const res = await cashApi.openSession(
        {
          cashRegisterId,
          openingCashNio: parsedNio,
          openingCashUsd: parsedUsd,
          notes: notes.trim() || null,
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
      title="Abrir sesión de caja"
      description="Registra el fondo inicial separado en córdobas y dólares con el que inicia el turno operativo."
      size="md"
      preventClose={submitting}
      hasUnsavedChanges={isDirty}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMsg ? (
          <Alert variant="danger" data-testid="open-session-error">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </Alert>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="open-cash-register">Caja</Label>
          <select
            id="open-cash-register"
            data-testid="open-session-register"
            value={cashRegisterId}
            onChange={(e) => setCashRegisterId(e.target.value)}
            disabled={submitting}
            className={SELECT_CLASS}
            required
          >
            {activeRegisters.map((reg) => (
              <option key={reg.id} value={reg.id}>
                {reg.code} — {reg.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="open-cash-nio">Fondo inicial Efectivo C$</Label>
            <Input
              id="open-cash-nio"
              data-testid="open-session-nio"
              type="text"
              inputMode="decimal"
              value={openingCashNio}
              onChange={(e) => setOpeningCashNio(e.target.value)}
              disabled={submitting}
              className="cge-num"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="open-cash-usd">Fondo inicial Efectivo USD</Label>
            <Input
              id="open-cash-usd"
              data-testid="open-session-usd"
              type="text"
              inputMode="decimal"
              value={openingCashUsd}
              onChange={(e) => setOpeningCashUsd(e.target.value)}
              disabled={submitting}
              className="cge-num"
              required
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="open-cash-notes">Observaciones de apertura (opcional)</Label>
          <textarea
            id="open-cash-notes"
            data-testid="open-session-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            disabled={submitting}
            placeholder="Ej. Turno matutino con fondo de sencillo para vueltos"
            className={TEXTAREA_CLASS}
            maxLength={500}
          />
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton disabled={submitting} />
          <Button
            type="submit"
            disabled={submitting || !cashRegisterId}
            data-testid="open-session-submit"
          >
            {submitting ? 'Abriendo caja...' : 'Confirmar apertura'}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}

// ============================================================================
// 2. Registrar cobro de pedido (pre-llenado automático desde pago previsto)
// ============================================================================

export function RecordPaymentModal({
  open,
  onClose,
  establishmentId,
  cashSessionId,
  order,
  activeExchangeRate,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  establishmentId: string;
  cashSessionId: string;
  order: OrderDetailItem | null;
  activeExchangeRate: string | null;
  onSuccess: (payment: PaymentItem) => void;
}) {
  const [paymentMethod, setPaymentMethod] =
    React.useState<PaymentMethod>('CASH_NIO');
  const [amountOriginal, setAmountOriginal] = React.useState('');
  const [posReference, setPosReference] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const initialSnapshotRef = React.useRef({
    method: 'CASH_NIO' as PaymentMethod,
    amount: '',
  });
  const idempotencyKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!open || !order) return;

    const prefillMethod: PaymentMethod =
      order.expectedPaymentMethod ?? 'CASH_NIO';
    let prefillAmount = order.totalNio;

    if (
      (prefillMethod === 'CASH_NIO' || prefillMethod === 'CASH_USD') &&
      order.expectedTenderAmount
    ) {
      prefillAmount = order.expectedTenderAmount;
    } else if (prefillMethod === 'CASH_USD') {
      prefillAmount = activeExchangeRate
        ? (convertNioToUsdExact(order.totalNio, activeExchangeRate) ?? '')
        : '';
    } else if (prefillMethod === 'DEBIT_POS_NIO') {
      prefillAmount = order.totalNio;
    } else if (prefillMethod === 'DEBIT_POS_USD') {
      prefillAmount = activeExchangeRate
        ? (convertNioToUsdExact(order.totalNio, activeExchangeRate) ?? '')
        : '';
    }

    setPaymentMethod(prefillMethod);
    setAmountOriginal(prefillAmount);
    setPosReference('');
    setErrorMsg(null);
    initialSnapshotRef.current = {
      method: prefillMethod,
      amount: prefillAmount,
    };
    idempotencyKeyRef.current = null;
  }, [open, order, activeExchangeRate]);

  React.useEffect(() => {
    idempotencyKeyRef.current = null;
  }, [paymentMethod, amountOriginal, posReference]);

  if (!order) return null;

  const currentIsPos = isPosMethod(paymentMethod);
  const currentCurrency: Currency = currencyForMethod(paymentMethod);

  function handleSelectMethod(nextMethod: PaymentMethod) {
    if (!order) return;
    setPaymentMethod(nextMethod);
    setErrorMsg(null);

    if (nextMethod === 'DEBIT_POS_NIO') {
      setAmountOriginal(order.totalNio);
    } else if (nextMethod === 'DEBIT_POS_USD') {
      setAmountOriginal(
        activeExchangeRate
          ? (convertNioToUsdExact(order.totalNio, activeExchangeRate) ?? '')
          : '',
      );
    } else if (nextMethod === 'CASH_NIO') {
      setPosReference('');
      setAmountOriginal(
        order.expectedPaymentMethod === 'CASH_NIO' && order.expectedTenderAmount
          ? order.expectedTenderAmount
          : order.totalNio,
      );
    } else if (nextMethod === 'CASH_USD') {
      setPosReference('');
      setAmountOriginal(
        order.expectedPaymentMethod === 'CASH_USD' && order.expectedTenderAmount
          ? order.expectedTenderAmount
          : '',
      );
    }
  }

  // Cálculo exacto en vivo con BigInt centavos (cero float)
  const parsedAmount = parseNioAmountInput(amountOriginal);
  let liveEquivalentNio: string | null = null;
  let liveChangeNio: string | null = null;
  let liveInsufficient = false;

  if (paymentMethod === 'CASH_NIO' && parsedAmount) {
    liveEquivalentNio = parsedAmount;
    if (isDecimalGreaterOrEqual(parsedAmount, order.totalNio)) {
      liveChangeNio = subtractDecimalAmounts(parsedAmount, order.totalNio);
    } else {
      liveInsufficient = true;
    }
  } else if (
    paymentMethod === 'CASH_USD' &&
    parsedAmount &&
    activeExchangeRate
  ) {
    const eq = convertUsdToNioExact(parsedAmount, activeExchangeRate);
    liveEquivalentNio = eq;
    if (eq) {
      if (isDecimalGreaterOrEqual(eq, order.totalNio)) {
        liveChangeNio = subtractDecimalAmounts(eq, order.totalNio);
      } else {
        liveInsufficient = true;
      }
    }
  }

  const isDirty =
    paymentMethod !== initialSnapshotRef.current.method ||
    amountOriginal !== initialSnapshotRef.current.amount ||
    posReference.trim().length > 0;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!order) return;
    setErrorMsg(null);

    if (!currentIsPos) {
      const cleanAmt = parseNioAmountInput(amountOriginal);
      if (!cleanAmt || isDecimalZero(cleanAmt)) {
        setErrorMsg('Ingresa un monto recibido mayor a cero.');
        return;
      }
      if (liveInsufficient) {
        setErrorMsg(
          'El monto ingresado es menor al total del pedido. Verifica la cantidad recibida.',
        );
        return;
      }
    } else {
      const trimmedRef = posReference.trim();
      if (trimmedRef.length > 0) {
        const digitsOnly = trimmedRef.replace(/[\s-]/g, '');
        if (/\d{13,19}/.test(digitsOnly)) {
          setErrorMsg(
            'No ingreses números de tarjeta ni códigos de seguridad. Registra únicamente el número de autorización o comprobante.',
          );
          return;
        }
      }
    }

    if (
      (paymentMethod === 'CASH_USD' || paymentMethod === 'DEBIT_POS_USD') &&
      !activeExchangeRate
    ) {
      setErrorMsg(
        'No hay un tipo de cambio vigente configurado para registrar cobros en dólares.',
      );
      return;
    }

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = crypto.randomUUID();
    }

    setSubmitting(true);
    try {
      const cleanAmount = parseNioAmountInput(amountOriginal);
      const res = await paymentsApi.record(
        {
          orderId: order.id,
          cashSessionId,
          paymentMethod,
          currency: currentCurrency,
          ...(cleanAmount ? { amountOriginal: cleanAmount } : {}),
          ...(currentIsPos && posReference.trim()
            ? { posReference: posReference.trim() }
            : {}),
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
      title={`Registrar cobro · ${order.orderNumber}`}
      description={`${order.customer.snapshotName} · Total del pedido: ${formatNio(order.totalNio)}`}
      size="md"
      preventClose={submitting}
      hasUnsavedChanges={isDirty}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMsg ? (
          <Alert variant="danger" data-testid="record-payment-error">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </Alert>
        ) : null}

        {/* Aviso de pre-llenado desde pago previsto */}
        {order.expectedPaymentMethod ? (
          <div
            data-testid="payment-prefill-banner"
            className="flex items-start gap-2.5 rounded-lg border border-[var(--status-info-border)] bg-[var(--status-info-bg)] p-3 text-xs text-[var(--status-info-text)]"
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">
                Pre-llenado según lo indicado al recibir el pedido
              </p>
              <p className="mt-0.5">
                Forma prevista:{' '}
                <strong>
                  {CASH_PAYMENT_METHOD_LABELS[order.expectedPaymentMethod]}
                </strong>
                {order.expectedTenderAmount ? (
                  <>
                    {' · '}Monto previsto:{' '}
                    <span className="cge-num whitespace-nowrap font-semibold">
                      {order.expectedPaymentMethod === 'CASH_USD'
                        ? formatUsdCode(order.expectedTenderAmount)
                        : formatNio(order.expectedTenderAmount)}
                    </span>
                  </>
                ) : null}
                . Puedes editar cualquier campo si el cliente pagó de otra forma.
              </p>
            </div>
          </div>
        ) : null}

        {/* Selector estricto de los 4 métodos aprobados */}
        <div className="space-y-2">
          <Label>Método de pago recibido</Label>
          <div className="grid grid-cols-2 gap-2">
            {CASH_PAYMENT_METHOD_OPTIONS.map((opt) => {
              const selected = paymentMethod === opt.value;
              const Icon = opt.isPos ? CreditCard : Banknote;
              return (
                <button
                  key={opt.value}
                  type="button"
                  data-testid={`payment-method-${opt.value}`}
                  disabled={submitting}
                  onClick={() => handleSelectMethod(opt.value)}
                  className={cn(
                    'flex items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-xs font-semibold transition-colors',
                    selected
                      ? 'border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)]'
                      : 'border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:bg-[var(--surface-subtle)]',
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Flujo Efectivo C$ o Efectivo USD */}
        {!currentIsPos ? (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="payment-amount-original">
                {paymentMethod === 'CASH_USD'
                  ? 'Monto recibido en dólares (USD)'
                  : 'Monto recibido en córdobas (C$)'}
              </Label>
              <Input
                id="payment-amount-original"
                data-testid="payment-amount-input"
                type="text"
                inputMode="decimal"
                value={amountOriginal}
                onChange={(e) => setAmountOriginal(e.target.value)}
                disabled={submitting}
                placeholder={
                  paymentMethod === 'CASH_USD' ? 'Ej. 20.00' : order.totalNio
                }
                className="cge-num text-base font-semibold"
                required
              />
            </div>

            {paymentMethod === 'CASH_USD' ? (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-secondary)]">
                    Tipo de cambio vigente
                  </span>
                  <span
                    data-testid="payment-usd-rate"
                    className="cge-num whitespace-nowrap font-semibold text-[var(--foreground)]"
                  >
                    {activeExchangeRate
                      ? formatExchangeRate(activeExchangeRate)
                      : 'No configurado'}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <span className="text-[var(--text-secondary)]">
                    Equivalente recibido en córdobas
                  </span>
                  <span
                    data-testid="payment-usd-equivalent"
                    className="cge-num whitespace-nowrap font-semibold text-[var(--foreground)]"
                  >
                    {liveEquivalentNio ? formatNio(liveEquivalentNio) : '—'}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
                  <span className="font-semibold text-[var(--foreground)]">
                    Vuelto a entregar en C$
                  </span>
                  <span
                    data-testid="payment-live-change"
                    className={cn(
                      'cge-num whitespace-nowrap text-base font-bold',
                      liveInsufficient
                        ? 'text-[var(--status-danger-text)]'
                        : 'text-[var(--primary)]',
                    )}
                  >
                    {liveInsufficient
                      ? 'Monto insuficiente'
                      : liveChangeNio
                        ? formatNio(liveChangeNio)
                        : '—'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-3 text-xs">
                <span className="font-semibold text-[var(--foreground)]">
                  Vuelto a entregar en C$
                </span>
                <span
                  data-testid="payment-live-change"
                  className={cn(
                    'cge-num whitespace-nowrap text-base font-bold',
                    liveInsufficient
                      ? 'text-[var(--status-danger-text)]'
                      : 'text-[var(--primary)]',
                  )}
                >
                  {liveInsufficient
                    ? 'Monto insuficiente'
                    : liveChangeNio
                      ? formatNio(liveChangeNio)
                      : '—'}
                </span>
              </div>
            )}
          </div>
        ) : (
          /* Flujo Tarjeta POS C$ / USD (sin campo de billete ni vuelto, cero datos de tarjeta) */
          <div className="space-y-3">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-secondary)]">
                  Cobro exacto en terminal POS
                </span>
                <span className="cge-num whitespace-nowrap text-base font-bold text-[var(--primary)]">
                  {paymentMethod === 'DEBIT_POS_USD'
                    ? amountOriginal
                      ? formatUsdCode(amountOriginal)
                      : '—'
                    : formatNio(order.totalNio)}
                </span>
              </div>
              {paymentMethod === 'DEBIT_POS_USD' && activeExchangeRate ? (
                <p className="mt-1 text-[var(--text-secondary)]">
                  Equivalente exacto de{' '}
                  <span className="cge-num whitespace-nowrap font-semibold">
                    {formatNio(order.totalNio)}
                  </span>{' '}
                  al tipo de cambio vigente{' '}
                  <span className="cge-num whitespace-nowrap font-semibold">
                    {formatExchangeRate(activeExchangeRate)}
                  </span>
                  . Sin vuelto en efectivo.
                </p>
              ) : (
                <p className="mt-1 text-[var(--text-secondary)]">
                  Pago exacto con tarjeta de débito presencial. Este comprobante no se mezcla con el efectivo físico de caja.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="payment-pos-reference">
                Referencia del comprobante / autorización (opcional)
              </Label>
              <Input
                id="payment-pos-reference"
                data-testid="payment-pos-reference-input"
                type="text"
                value={posReference}
                onChange={(e) => setPosReference(e.target.value)}
                disabled={submitting}
                placeholder="Ej. AUT-982341 o VCH-0041"
                maxLength={80}
              />
              <p className="text-xs text-[var(--text-secondary)]">
                Registra únicamente el número de autorización o comprobante emitido por el datáfono. Nunca ingreses el número de tarjeta ni códigos de seguridad.
              </p>
            </div>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton disabled={submitting} />
          <Button
            type="submit"
            disabled={submitting || liveInsufficient}
            data-testid="record-payment-submit"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? 'Registrando cobro...' : 'Confirmar cobro'}</span>
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}

// ============================================================================
// 3. Anular cobro — EXCLUSIVO GENERAL_ADMIN (solo en sesión Abierta)
// ============================================================================

export function VoidPaymentModal({
  open,
  onClose,
  establishmentId,
  payment,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  establishmentId: string;
  payment: PaymentItem | null;
  onSuccess: (voided: PaymentItem) => void;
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
  }, [open, payment?.id]);

  if (!payment) return null;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!payment) return;
    setErrorMsg(null);

    const trimmed = reason.trim();
    if (trimmed.length < 5) {
      setErrorMsg(
        'Indica el motivo de la anulación del cobro (mínimo 5 caracteres).',
      );
      return;
    }

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = crypto.randomUUID();
    }

    setSubmitting(true);
    try {
      const res = await paymentsApi.voidPayment(payment.id, trimmed, {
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
      title="Anular cobro registrado"
      description="El cobro quedará marcado como Anulado para trazabilidad (sin eliminarlo) y el pedido volverá a aparecer como pendiente de cobro."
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
          <div className="flex items-center justify-between gap-2">
            <span className="cge-num font-bold text-[var(--foreground)]">
              {payment.orderNumber}
            </span>
            <Badge variant="neutral">
              {CASH_PAYMENT_METHOD_LABELS[payment.paymentMethod]}
            </Badge>
          </div>
          <p className="mt-1 text-[var(--text-secondary)]">
            {payment.customerName} · Recibido:{' '}
            <span className="cge-num whitespace-nowrap font-semibold text-[var(--foreground)]">
              {payment.currency === 'USD'
                ? formatUsdCode(payment.amountOriginal)
                : formatNio(payment.amountOriginal)}
            </span>
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="void-payment-reason">
            Motivo de anulación (obligatorio)
          </Label>
          <textarea
            id="void-payment-reason"
            data-testid="void-payment-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={submitting}
            placeholder="Ej. Se seleccionó método de pago equivocado al registrar"
            className={TEXTAREA_CLASS}
            maxLength={500}
            required
          />
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton autoFocus disabled={submitting} />
          <Button
            type="submit"
            variant="critical"
            disabled={submitting}
            data-testid="void-payment-submit"
          >
            {submitting ? 'Anulando...' : 'Confirmar anulación'}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}

// ============================================================================
// 4. Registrar movimiento manual de efectivo
// ============================================================================

export function CreateCashMovementModal({
  open,
  onClose,
  establishmentId,
  cashSessionId,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  establishmentId: string;
  cashSessionId: string;
  onSuccess: (movement: CashMovementItem) => void;
}) {
  const [movementType, setMovementType] =
    React.useState<Exclude<CashMovementType, 'PAYMENT_IN'>>('EXPENSE_OUT');
  const [direction, setDirection] = React.useState<CashDirection>('OUT');
  const [currency, setCurrency] = React.useState<Currency>('NIO');
  const [amountOriginal, setAmountOriginal] = React.useState('');
  const [notes, setNotes] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const idempotencyKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setMovementType('EXPENSE_OUT');
    setDirection('OUT');
    setCurrency('NIO');
    setAmountOriginal('');
    setNotes('');
    setErrorMsg(null);
    idempotencyKeyRef.current = null;
  }, [open]);

  React.useEffect(() => {
    idempotencyKeyRef.current = null;
  }, [movementType, direction, currency, amountOriginal, notes]);

  const selectedOption = MANUAL_CASH_MOVEMENT_OPTIONS.find(
    (o) => o.value === movementType,
  );

  function handleTypeChange(
    nextType: Exclude<CashMovementType, 'PAYMENT_IN'>,
  ) {
    setMovementType(nextType);
    const meta = MANUAL_CASH_MOVEMENT_OPTIONS.find((o) => o.value === nextType);
    if (meta?.fixedDirection) {
      setDirection(meta.fixedDirection);
    }
  }

  const isDirty = amountOriginal.trim().length > 0 || notes.trim().length > 0;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setErrorMsg(null);

    const cleanAmount = parseNioAmountInput(amountOriginal);
    if (!cleanAmount || isDecimalZero(cleanAmount)) {
      setErrorMsg('Ingresa un monto mayor a cero con hasta 2 decimales.');
      return;
    }

    const trimmedNotes = notes.trim();
    if (trimmedNotes.length < 3) {
      setErrorMsg('Describe el concepto o motivo del movimiento (mínimo 3 caracteres).');
      return;
    }

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = crypto.randomUUID();
    }

    setSubmitting(true);
    try {
      const res = await cashApi.createMovement(
        {
          cashSessionId,
          movementType,
          currency,
          direction,
          amountOriginal: cleanAmount,
          notes: trimmedNotes,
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
      title="Registrar movimiento de efectivo"
      description="Registra gastos operativos, pagos de comisiones en efectivo o ajustes autorizados dentro de la sesión abierta."
      size="md"
      preventClose={submitting}
      hasUnsavedChanges={isDirty}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMsg ? (
          <Alert variant="danger" data-testid="cash-movement-error">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </Alert>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="cash-mov-type">Tipo de movimiento</Label>
            <select
              id="cash-mov-type"
              data-testid="cash-movement-type"
              value={movementType}
              onChange={(e) =>
                handleTypeChange(
                  e.target.value as Exclude<CashMovementType, 'PAYMENT_IN'>,
                )
              }
              disabled={submitting}
              className={SELECT_CLASS}
            >
              {MANUAL_CASH_MOVEMENT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cash-mov-direction">Sentido</Label>
            <select
              id="cash-mov-direction"
              data-testid="cash-movement-direction"
              value={direction}
              onChange={(e) => setDirection(e.target.value as CashDirection)}
              disabled={submitting || selectedOption?.fixedDirection !== null}
              className={SELECT_CLASS}
            >
              <option value="OUT">Salida de efectivo</option>
              <option value="IN">Entrada de efectivo</option>
            </select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="cash-mov-currency">Moneda</Label>
            <select
              id="cash-mov-currency"
              data-testid="cash-movement-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as Currency)}
              disabled={submitting}
              className={SELECT_CLASS}
            >
              <option value="NIO">Córdobas (C$)</option>
              <option value="USD">Dólares (USD)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cash-mov-amount">
              Monto ({currency === 'USD' ? 'USD' : 'C$'})
            </Label>
            <Input
              id="cash-mov-amount"
              data-testid="cash-movement-amount"
              type="text"
              inputMode="decimal"
              value={amountOriginal}
              onChange={(e) => setAmountOriginal(e.target.value)}
              disabled={submitting}
              placeholder="Ej. 150.00"
              className="cge-num"
              required
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="cash-mov-notes">Descripción / motivo (obligatorio)</Label>
          <textarea
            id="cash-mov-notes"
            data-testid="cash-movement-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            disabled={submitting}
            placeholder="Ej. Compra de combustible para motos del turno matutino"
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
            data-testid="cash-movement-submit"
          >
            <ArrowDownUp className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? 'Guardando...' : 'Registrar movimiento'}</span>
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}

// ============================================================================
// 5. Registrar rendición de motorizado
// ============================================================================

export function CreateDriverCashSettlementModal({
  open,
  onClose,
  establishmentId,
  cashSessionId,
  drivers,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  establishmentId: string;
  cashSessionId: string;
  drivers: DriverListItem[];
  onSuccess: (settlement: DriverCashSettlementItem) => void;
}) {
  const [driverId, setDriverId] = React.useState(() => drivers[0]?.id ?? '');
  const [receivedCashNio, setReceivedCashNio] = React.useState('0.00');
  const [receivedCashUsd, setReceivedCashUsd] = React.useState('0.00');
  const [receivedPosVouchersNio, setReceivedPosVouchersNio] =
    React.useState('0.00');
  const [receivedPosVouchersUsd, setReceivedPosVouchersUsd] =
    React.useState('0.00');
  const [notes, setNotes] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const idempotencyKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setReceivedCashNio('0.00');
    setReceivedCashUsd('0.00');
    setReceivedPosVouchersNio('0.00');
    setReceivedPosVouchersUsd('0.00');
    setNotes('');
    setErrorMsg(null);
    idempotencyKeyRef.current = null;
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    if (!driverId && drivers[0]?.id) {
      setDriverId(drivers[0].id);
    }
  }, [open, driverId, drivers]);

  React.useEffect(() => {
    idempotencyKeyRef.current = null;
  }, [
    driverId,
    receivedCashNio,
    receivedCashUsd,
    receivedPosVouchersNio,
    receivedPosVouchersUsd,
    notes,
  ]);

  const isDirty =
    receivedCashNio !== '0.00' ||
    receivedCashUsd !== '0.00' ||
    receivedPosVouchersNio !== '0.00' ||
    receivedPosVouchersUsd !== '0.00' ||
    notes.trim().length > 0;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setErrorMsg(null);

    if (!driverId) {
      setErrorMsg('Selecciona el motorizado que entrega la rendición.');
      return;
    }

    const cNio = parseNioAmountInput(receivedCashNio);
    const cUsd = parseNioAmountInput(receivedCashUsd);
    const pNio = parseNioAmountInput(receivedPosVouchersNio);
    const pUsd = parseNioAmountInput(receivedPosVouchersUsd);

    if (!cNio || !cUsd || !pNio || !pUsd) {
      setErrorMsg(
        'Verifica los montos: deben ser valores iguales o mayores a 0 con hasta 2 decimales.',
      );
      return;
    }

    if (
      isDecimalZero(cNio) &&
      isDecimalZero(cUsd) &&
      isDecimalZero(pNio) &&
      isDecimalZero(pUsd)
    ) {
      setErrorMsg(
        'Ingresa al menos un monto mayor a cero en efectivo o vouchers recibidos.',
      );
      return;
    }

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = crypto.randomUUID();
    }

    setSubmitting(true);
    try {
      const res = await cashApi.createDriverSettlement(
        {
          cashSessionId,
          driverId,
          receivedCashNio: cNio,
          receivedCashUsd: cUsd,
          receivedPosVouchersNio: pNio,
          receivedPosVouchersUsd: pUsd,
          notes: notes.trim() || null,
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
      title="Registrar rendición de motorizado"
      description="Deja constancia del efectivo y los comprobantes de tarjeta entregados por el motorizado en caja."
      size="md"
      preventClose={submitting}
      hasUnsavedChanges={isDirty}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMsg ? (
          <Alert variant="danger" data-testid="driver-settlement-error">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </Alert>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="drv-settle-driver">Motorizado</Label>
          <select
            id="drv-settle-driver"
            data-testid="driver-settlement-driver"
            value={driverId}
            onChange={(e) => setDriverId(e.target.value)}
            disabled={submitting}
            className={SELECT_CLASS}
            required
          >
            <option value="">Selecciona un motorizado...</option>
            {drivers.map((d) => (
              <option key={d.id} value={d.id}>
                {d.driverCode} — {d.fullName}
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="drv-settle-nio">Efectivo recibido C$</Label>
            <Input
              id="drv-settle-nio"
              data-testid="driver-settlement-cash-nio"
              type="text"
              inputMode="decimal"
              value={receivedCashNio}
              onChange={(e) => setReceivedCashNio(e.target.value)}
              disabled={submitting}
              className="cge-num"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="drv-settle-usd">Efectivo recibido USD</Label>
            <Input
              id="drv-settle-usd"
              data-testid="driver-settlement-cash-usd"
              type="text"
              inputMode="decimal"
              value={receivedCashUsd}
              onChange={(e) => setReceivedCashUsd(e.target.value)}
              disabled={submitting}
              className="cge-num"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="drv-settle-pos-nio">Vouchers Tarjeta POS C$</Label>
            <Input
              id="drv-settle-pos-nio"
              data-testid="driver-settlement-pos-nio"
              type="text"
              inputMode="decimal"
              value={receivedPosVouchersNio}
              onChange={(e) => setReceivedPosVouchersNio(e.target.value)}
              disabled={submitting}
              className="cge-num"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="drv-settle-pos-usd">Vouchers Tarjeta POS USD</Label>
            <Input
              id="drv-settle-pos-usd"
              data-testid="driver-settlement-pos-usd"
              type="text"
              inputMode="decimal"
              value={receivedPosVouchersUsd}
              onChange={(e) => setReceivedPosVouchersUsd(e.target.value)}
              disabled={submitting}
              className="cge-num"
              required
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="drv-settle-notes">Observaciones (opcional)</Label>
          <textarea
            id="drv-settle-notes"
            data-testid="driver-settlement-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            disabled={submitting}
            placeholder="Ej. Entrega completa de cobros del turno matutino"
            className={TEXTAREA_CLASS}
            maxLength={500}
          />
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton disabled={submitting} />
          <Button
            type="submit"
            disabled={submitting || !driverId}
            data-testid="driver-settlement-submit"
          >
            <Truck className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? 'Guardando...' : 'Registrar rendición'}</span>
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}

// ============================================================================
// 6. Confirmación de Cierre Físico de Caja (SCR-14B)
// ============================================================================

export function ConfirmCashCloseModal({
  open,
  onClose,
  establishmentId,
  session,
  countedCashNio,
  countedCashUsd,
  countedDebitPosNio,
  countedDebitPosUsd,
  expectedConsolidatedNio,
  countedConsolidatedNio,
  differenceNio,
  notes,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  establishmentId: string;
  session: CashSessionItem;
  countedCashNio: string;
  countedCashUsd: string;
  countedDebitPosNio: string;
  countedDebitPosUsd: string;
  expectedConsolidatedNio: string;
  countedConsolidatedNio: string;
  differenceNio: string;
  notes: string;
  onSuccess: (closed: CashSessionItem) => void;
}) {
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const idempotencyKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    idempotencyKeyRef.current = null;
  }, [
    open,
    countedCashNio,
    countedCashUsd,
    countedDebitPosNio,
    countedDebitPosUsd,
    notes,
  ]);

  const diffCashNio = subtractDecimalAmounts(
    countedCashNio,
    session.expectedCashNio,
  );
  const diffCashUsd = subtractDecimalAmounts(
    countedCashUsd,
    session.expectedCashUsd,
  );
  const diffPosNio = subtractDecimalAmounts(
    countedDebitPosNio,
    session.expectedDebitPosNio,
  );
  const diffPosUsd = subtractDecimalAmounts(
    countedDebitPosUsd,
    session.expectedDebitPosUsd,
  );

  async function handleConfirm() {
    setErrorMsg(null);
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = crypto.randomUUID();
    }

    setSubmitting(true);
    try {
      const res = await cashApi.closeSession(
        session.id,
        {
          countedCashNio,
          countedCashUsd,
          countedDebitPosNio,
          countedDebitPosUsd,
          notes: notes.trim() || null,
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
      title="Confirmar cierre físico de caja"
      description="Al confirmar, esta sesión quedará cerrada de forma definitiva y no admitirá más cobros ni movimientos."
      size="md"
      preventClose={submitting}
    >
      <div className="space-y-4">
        {errorMsg ? (
          <Alert variant="danger" data-testid="confirm-close-error">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </Alert>
        ) : null}

        <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]">
                <th className="px-3 py-2 font-semibold">Concepto</th>
                <th className="px-3 py-2 text-right font-semibold">Contado</th>
                <th className="px-3 py-2 text-right font-semibold">Diferencia</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              <tr>
                <td className="px-3 py-2 font-medium">Efectivo C$</td>
                <td className="cge-num whitespace-nowrap px-3 py-2 text-right font-semibold">
                  {formatNio(countedCashNio)}
                </td>
                <td className="cge-num whitespace-nowrap px-3 py-2 text-right">
                  {formatSignedNio(diffCashNio)}
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2 font-medium">Efectivo USD</td>
                <td className="cge-num whitespace-nowrap px-3 py-2 text-right font-semibold">
                  {formatUsdCode(countedCashUsd)}
                </td>
                <td className="cge-num whitespace-nowrap px-3 py-2 text-right">
                  {formatSignedUsdCode(diffCashUsd)}
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2 font-medium">Vouchers POS C$</td>
                <td className="cge-num whitespace-nowrap px-3 py-2 text-right font-semibold">
                  {formatNio(countedDebitPosNio)}
                </td>
                <td className="cge-num whitespace-nowrap px-3 py-2 text-right">
                  {formatSignedNio(diffPosNio)}
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2 font-medium">Vouchers POS USD</td>
                <td className="cge-num whitespace-nowrap px-3 py-2 text-right font-semibold">
                  {formatUsdCode(countedDebitPosUsd)}
                </td>
                <td className="cge-num whitespace-nowrap px-3 py-2 text-right">
                  {formatSignedUsdCode(diffPosUsd)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--text-secondary)]">
              Consolidado esperado en C$
            </span>
            <span className="cge-num whitespace-nowrap font-semibold text-[var(--foreground)]">
              {formatNio(expectedConsolidatedNio)}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="text-[var(--text-secondary)]">
              Consolidado contado en C$
            </span>
            <span className="cge-num whitespace-nowrap font-semibold text-[var(--foreground)]">
              {formatNio(countedConsolidatedNio)}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
            <span className="font-semibold text-[var(--foreground)]">
              Diferencia neta consolidada
            </span>
            <span
              className={cn(
                'cge-num whitespace-nowrap text-base font-bold',
                isDecimalZero(differenceNio)
                  ? 'text-[var(--status-success-text)]'
                  : differenceNio.startsWith('-')
                    ? 'text-[var(--status-danger-text)]'
                    : 'text-[var(--status-warning-text)]',
              )}
            >
              {formatSignedNio(differenceNio)}
            </span>
          </div>
        </div>

        <Alert variant="warning">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            El cierre congela el tipo de cambio vigente y bloquea la sesión de forma irreversible. Verifica los montos físicos antes de confirmar.
          </span>
        </Alert>

        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton autoFocus disabled={submitting} />
          <Button
            type="button"
            disabled={submitting}
            onClick={() => void handleConfirm()}
            data-testid="confirm-close-submit"
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            <span>
              {submitting ? 'Cerrando sesión...' : 'Confirmar cierre definitivo'}
            </span>
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}
