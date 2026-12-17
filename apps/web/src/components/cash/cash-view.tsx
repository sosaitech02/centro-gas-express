'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowDownUp,
  Banknote,
  Calculator,
  CheckCircle2,
  CreditCard,
  DollarSign,
  Lock,
  Plus,
  RefreshCw,
  Truck,
  XCircle,
} from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cashApi, driversApi, ordersApi, paymentsApi } from '@/lib/api/client';
import { getHumanErrorMessage, isAbortError } from '@/lib/api/error-messages';
import {
  ApiClientError,
  type CashMovementItem,
  type CashRegisterItem,
  type CashSessionItem,
  type DriverCashSettlementItem,
  type DriverListItem,
  type OrderDetailItem,
  type PaymentItem,
} from '@/lib/api/types';
import { PERMISSIONS } from '@/lib/auth/permissions';
import { useSession } from '@/lib/auth/session-context';
import { formatOperationalDateTime } from '@/lib/format/dates';
import {
  formatExchangeRate,
  formatNio,
  formatUsdCode,
  isDecimalNegative,
} from '@/lib/format/numbers';
import { cn } from '@/lib/utils';
import {
  CASH_DIRECTION_LABELS,
  CASH_MOVEMENT_TYPE_LABELS,
  CASH_PAYMENT_METHOD_LABELS,
  CashSessionStatusBadge,
  PaymentStatusBadge,
} from './cash-presentation';

const OpenCashSessionModal = dynamic(
  () => import('./cash-modals').then((m) => m.OpenCashSessionModal),
  { ssr: false },
);
const RecordPaymentModal = dynamic(
  () => import('./cash-modals').then((m) => m.RecordPaymentModal),
  { ssr: false },
);
const VoidPaymentModal = dynamic(
  () => import('./cash-modals').then((m) => m.VoidPaymentModal),
  { ssr: false },
);
const CreateCashMovementModal = dynamic(
  () => import('./cash-modals').then((m) => m.CreateCashMovementModal),
  { ssr: false },
);
const CreateDriverCashSettlementModal = dynamic(
  () =>
    import('./cash-modals').then((m) => m.CreateDriverCashSettlementModal),
  { ssr: false },
);

type CashTab = 'payments' | 'movements' | 'driver-settlements';

export function CashView() {
  const searchParams = useSearchParams();
  const preselectOrderId = searchParams.get('orderId');
  const { activeEstablishment, hasPermission } = useSession();
  const establishmentId = activeEstablishment?.id ?? null;

  const canOpenSession = hasPermission(PERMISSIONS.CASH_SESSIONS_OPEN);
  const canCloseSession = hasPermission(PERMISSIONS.CASH_SESSIONS_CLOSE);
  const canRecordPayment = hasPermission(PERMISSIONS.PAYMENTS_RECORD);
  const canVoidPayment = hasPermission(PERMISSIONS.PAYMENTS_VOID);
  const canRecordDriverSettlement = hasPermission(
    PERMISSIONS.CASH_DRIVER_SETTLEMENT_RECORD,
  );

  const [activeTab, setActiveTab] = React.useState<CashTab>('payments');
  const [registers, setRegisters] = React.useState<CashRegisterItem[]>([]);
  const [activeExchangeRate, setActiveExchangeRate] = React.useState<
    string | null
  >(null);
  const [currentSession, setCurrentSession] =
    React.useState<CashSessionItem | null>(null);
  const [unpaidOrders, setUnpaidOrders] = React.useState<OrderDetailItem[]>([]);
  const [payments, setPayments] = React.useState<PaymentItem[]>([]);
  const [movements, setMovements] = React.useState<CashMovementItem[]>([]);
  const [driverSettlements, setDriverSettlements] = React.useState<
    DriverCashSettlementItem[]
  >([]);
  const [drivers, setDrivers] = React.useState<DriverListItem[]>([]);

  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);

  // Modales
  const [openSessionModal, setOpenSessionModal] = React.useState(false);
  const [paymentOrderTarget, setPaymentOrderTarget] =
    React.useState<OrderDetailItem | null>(null);
  const [voidPaymentTarget, setVoidPaymentTarget] =
    React.useState<PaymentItem | null>(null);
  const [movementModalOpen, setMovementModalOpen] = React.useState(false);
  const [driverSettlementModalOpen, setDriverSettlementModalOpen] =
    React.useState(false);
  const consumedPreselectRef = React.useRef<string | null>(null);

  // Cargar motorizados una vez por sede
  React.useEffect(() => {
    if (!establishmentId) return;
    const controller = new AbortController();
    void driversApi
      .list({}, { establishmentId, signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) setDrivers(res.data);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [establishmentId]);

  // Cargar cajas, sesión activa, pedidos entregados pendientes de cobro y bitácoras
  React.useEffect(() => {
    if (!establishmentId) return;
    const controller = new AbortController();
    setLoading(true);
    setErrorMsg(null);

    const loadCurrentSession = async (): Promise<CashSessionItem | null> => {
      try {
        const res = await cashApi.getCurrentSession(undefined, {
          establishmentId,
          signal: controller.signal,
        });
        return res.data;
      } catch (err) {
        if (err instanceof ApiClientError && err.statusCode === 404) {
          return null;
        }
        throw err;
      }
    };

    void Promise.all([
      cashApi.listRegisters({ establishmentId, signal: controller.signal }),
      loadCurrentSession(),
      ordersApi.list(
        { status: 'DELIVERED', paymentStatus: 'UNPAID', limit: 30 },
        { establishmentId, signal: controller.signal },
      ),
    ])
      .then(async ([registersRes, session, unpaidRes]) => {
        if (controller.signal.aborted) return;
        setRegisters(registersRes.data);
        setActiveExchangeRate(
          session?.activeExchangeRate?.rate ??
            registersRes.activeExchangeRate?.rate ??
            null,
        );
        setCurrentSession(session);
        setUnpaidOrders(unpaidRes.data);

        const sessionFilter = session?.id;
        const [payRes, movRes, drvSettleRes] = await Promise.all([
          paymentsApi.list(
            { cashSessionId: sessionFilter, page: 1, limit: 30 },
            { establishmentId, signal: controller.signal },
          ),
          cashApi.listMovements(
            { cashSessionId: sessionFilter, page: 1, limit: 30 },
            { establishmentId, signal: controller.signal },
          ),
          cashApi.listDriverSettlements(
            { cashSessionId: sessionFilter, page: 1, limit: 30 },
            { establishmentId, signal: controller.signal },
          ),
        ]);

        if (controller.signal.aborted) return;
        setPayments(payRes.data);
        setMovements(movRes.data);
        setDriverSettlements(drvSettleRes.data);
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        setErrorMsg(getHumanErrorMessage(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [establishmentId, refreshTick]);

  // Si venimos desde SCR-06 (/cash?orderId=...) y hay sesión abierta, abrir modal pre-llenado automáticamente una vez
  React.useEffect(() => {
    if (
      !preselectOrderId ||
      !currentSession ||
      consumedPreselectRef.current === preselectOrderId
    ) {
      return;
    }
    const found = unpaidOrders.find((o) => o.id === preselectOrderId);
    if (found) {
      consumedPreselectRef.current = preselectOrderId;
      setPaymentOrderTarget(found);
    }
  }, [preselectOrderId, currentSession, unpaidOrders]);

  const cashNioIsNegative =
    currentSession !== null && isDecimalNegative(currentSession.expectedCashNio);

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-[-0.02em] text-[var(--foreground)]">
            Caja Multimoneda
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Registro de cobros en efectivo y tarjeta POS, vueltos en córdobas, movimientos de efectivo y rendiciones de motorizados.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setRefreshTick((t) => t + 1)}
            disabled={loading}
          >
            <RefreshCw
              className={cn('h-4 w-4', loading && 'animate-spin')}
              aria-hidden="true"
            />
            <span>Actualizar</span>
          </Button>

          {!currentSession && canOpenSession ? (
            <Button
              type="button"
              size="sm"
              data-testid="open-cash-session-btn"
              onClick={() => setOpenSessionModal(true)}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Abrir sesión de caja</span>
            </Button>
          ) : null}

          {currentSession && canOpenSession ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="open-cash-movement-btn"
              onClick={() => setMovementModalOpen(true)}
            >
              <ArrowDownUp className="h-4 w-4" aria-hidden="true" />
              <span>Registrar movimiento</span>
            </Button>
          ) : null}

          {currentSession && canRecordDriverSettlement ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="open-driver-settlement-btn"
              onClick={() => setDriverSettlementModalOpen(true)}
            >
              <Truck className="h-4 w-4" aria-hidden="true" />
              <span>Rendición motorizado</span>
            </Button>
          ) : null}

          {currentSession && canCloseSession ? (
            <Link
              href="/cash/close"
              data-testid="go-to-cash-close-link"
              className={buttonVariants({ size: 'sm' })}
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              <span>Ir a cierre físico</span>
            </Link>
          ) : null}
        </div>
      </div>

      {feedbackMsg ? (
        <Alert variant="success" data-testid="cash-feedback">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{feedbackMsg}</span>
        </Alert>
      ) : null}

      {errorMsg ? (
        <Alert variant="danger">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </Alert>
      ) : null}

      {/* Cabecera de sesión activa o estado sin sesión abierta */}
      {!currentSession ? (
        <Card data-testid="cash-no-session-card">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-heading text-base font-bold text-[var(--foreground)]">
                  No hay una sesión de caja abierta
                </span>
                <Badge variant="neutral">Cerrada</Badge>
              </div>
              <p className="text-sm text-[var(--text-secondary)]">
                Abre una sesión de caja indicando el fondo inicial en córdobas y dólares para registrar cobros y movimientos del turno.
              </p>
              {activeExchangeRate ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  Tipo de cambio vigente:{' '}
                  <span className="cge-num whitespace-nowrap font-semibold text-[var(--foreground)]">
                    {formatExchangeRate(activeExchangeRate)}
                  </span>
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canOpenSession ? (
                <Button
                  type="button"
                  onClick={() => setOpenSessionModal(true)}
                  data-testid="empty-open-cash-session-btn"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Abrir sesión de caja</span>
                </Button>
              ) : null}
              <Link
                href="/cash/close"
                className={buttonVariants({ variant: 'outline' })}
              >
                Ver historial de cierres
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4" data-testid="cash-active-session-panel">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <CashSessionStatusBadge status={currentSession.status} />
              <span className="font-semibold text-[var(--foreground)]">
                {currentSession.cashRegister.name}
              </span>
              <span className="text-[var(--text-secondary)]">
                Abierta por {currentSession.openedByUser.fullName} ·{' '}
                {formatOperationalDateTime(currentSession.openedAt)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[var(--text-secondary)]">
              <span>
                Apertura:{' '}
                <span className="cge-num whitespace-nowrap font-semibold text-[var(--foreground)]">
                  {formatNio(currentSession.openingCashNio)}
                </span>{' '}
                /{' '}
                <span className="cge-num whitespace-nowrap font-semibold text-[var(--foreground)]">
                  {formatUsdCode(currentSession.openingCashUsd)}
                </span>
              </span>
              {activeExchangeRate ? (
                <span>
                  Tipo de cambio:{' '}
                  <span className="cge-num whitespace-nowrap font-semibold text-[var(--foreground)]">
                    {formatExchangeRate(activeExchangeRate)}
                  </span>
                </span>
              ) : null}
            </div>
          </div>

          {/* 4 indicadores separados (Efectivo C$, Efectivo USD, Vouchers POS, Consolidado C$) */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--text-secondary)]">
                  <span>Efectivo C$ esperado</span>
                  <Banknote className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                </div>
                <p
                  data-testid="cash-kpi-expected-nio"
                  className={cn(
                    'cge-num mt-2 whitespace-nowrap text-2xl font-bold',
                    cashNioIsNegative
                      ? 'text-[var(--status-warning-text)]'
                      : 'text-[var(--foreground)]',
                  )}
                >
                  {formatNio(currentSession.expectedCashNio)}
                </p>
                {cashNioIsNegative ? (
                  <p className="mt-1 text-xs text-[var(--status-warning-text)]">
                    Requiere reposición de sencillo en C$ por vueltos de cobros en dólares.
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Gaveta física en córdobas
                  </p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--text-secondary)]">
                  <span>Efectivo USD esperado</span>
                  <DollarSign className="h-4 w-4 text-[var(--status-success-text)]" aria-hidden="true" />
                </div>
                <p
                  data-testid="cash-kpi-expected-usd"
                  className="cge-num mt-2 whitespace-nowrap text-2xl font-bold text-[var(--foreground)]"
                >
                  {formatUsdCode(currentSession.expectedCashUsd)}
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Gaveta física en dólares
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--text-secondary)]">
                  <span>Vouchers Tarjeta POS</span>
                  <CreditCard className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                </div>
                <p
                  data-testid="cash-kpi-expected-pos-nio"
                  className="cge-num mt-2 whitespace-nowrap text-lg font-bold text-[var(--foreground)]"
                >
                  {formatNio(currentSession.expectedDebitPosNio)}
                </p>
                <p
                  data-testid="cash-kpi-expected-pos-usd"
                  className="cge-num mt-0.5 whitespace-nowrap text-sm font-semibold text-[var(--text-secondary)]"
                >
                  {formatUsdCode(currentSession.expectedDebitPosUsd)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--text-secondary)]">
                  <span>Consolidado estimado en C$</span>
                  <Calculator className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                </div>
                <p
                  data-testid="cash-kpi-consolidated"
                  className="cge-num mt-2 whitespace-nowrap text-2xl font-bold text-[var(--primary)]"
                >
                  {currentSession.expectedConsolidatedNio
                    ? formatNio(currentSession.expectedConsolidatedNio)
                    : '—'}
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {currentSession.counts.paymentsCount} cobro(s) ·{' '}
                  {currentSession.counts.movementsCount} mov. manual(es)
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* Pedidos entregados pendientes de cobro */}
      <Card data-testid="unpaid-orders-section">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
          <div>
            <CardTitle className="text-base">
              Pedidos entregados pendientes de cobro ({unpaidOrders.length})
            </CardTitle>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Al cobrar, el formulario se pre-llena automáticamente con la forma de pago prevista indicada al recibir el pedido.
            </p>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {unpaidOrders.length === 0 ? (
            <div className="p-6 text-center text-sm text-[var(--text-secondary)]">
              Todos los pedidos entregados ya tienen su cobro registrado en caja.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[660px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-y border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold text-[var(--text-secondary)]">
                    <th className="px-3 py-3 lg:px-4">Pedido</th>
                    <th className="px-3 py-3 lg:px-4">Cliente</th>
                    <th className="px-3 py-3 lg:px-4">Motorizado</th>
                    <th className="px-3 py-3 lg:px-4">Pago previsto</th>
                    <th className="px-3 py-3 text-right lg:px-4">Total</th>
                    <th className="px-3 py-3 text-right lg:px-4">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {unpaidOrders.map((ord) => {
                    const lastDelivered =
                      ord.deliveries.find((d) => d.status === 'DELIVERED') ??
                      ord.deliveries[0];
                    const driverNames =
                      lastDelivered?.participants
                        .map((p) => `${p.driverCode} (${p.fullName})`)
                        .join(', ') ?? '—';

                    return (
                      <tr
                        key={ord.id}
                        data-testid={`unpaid-order-row-${ord.orderNumber}`}
                        className="hover:bg-[var(--surface-subtle)]/60"
                      >
                        <td className="whitespace-nowrap px-3 py-3 lg:px-4">
                          <Link
                            href={`/orders/${ord.id}`}
                            className="cge-num font-bold text-[var(--primary)] hover:underline"
                          >
                            {ord.orderNumber}
                          </Link>
                          <p className="text-xs text-[var(--text-secondary)]">
                            {formatOperationalDateTime(
                              ord.deliveredAt ?? ord.createdAt,
                            )}
                          </p>
                        </td>
                        <td className="px-3 py-3 lg:px-4">
                          <p className="font-medium text-[var(--foreground)]">
                            {ord.customer.snapshotName}
                          </p>
                          <p className="text-xs text-[var(--text-secondary)]">
                            {ord.location.neighborhoodName ?? 'Sin barrio'}
                          </p>
                        </td>
                        <td className="px-3 py-3 text-xs text-[var(--text-secondary)] lg:px-4">
                          {driverNames}
                        </td>
                        <td className="px-3 py-3 text-xs lg:px-4">
                          {ord.expectedPaymentMethod ? (
                            <div className="space-y-0.5">
                              <Badge variant="info">
                                Previsto:{' '}
                                {
                                  CASH_PAYMENT_METHOD_LABELS[
                                    ord.expectedPaymentMethod
                                  ]
                                }
                              </Badge>
                              {ord.expectedTenderAmount ? (
                                <p className="cge-num whitespace-nowrap text-[11px] text-[var(--text-secondary)]">
                                  Paga con{' '}
                                  {ord.expectedPaymentMethod === 'CASH_USD'
                                    ? formatUsdCode(ord.expectedTenderAmount)
                                    : formatNio(ord.expectedTenderAmount)}
                                </p>
                              ) : null}
                            </div>
                          ) : (
                            <span className="text-[var(--text-secondary)]">
                              Sin especificar
                            </span>
                          )}
                        </td>
                        <td className="cge-num whitespace-nowrap px-3 py-3 text-right font-bold text-[var(--foreground)] lg:px-4">
                          {formatNio(ord.totalNio)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right lg:px-4">
                          {canRecordPayment ? (
                            <Button
                              type="button"
                              size="sm"
                              disabled={!currentSession}
                              data-testid={`collect-order-btn-${ord.orderNumber}`}
                              onClick={() => setPaymentOrderTarget(ord)}
                            >
                              <Banknote className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Registrar cobro</span>
                            </Button>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Pestañas de bitácora operativa de caja */}
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1 border-b border-[var(--border)]">
          <button
            type="button"
            data-testid="cash-tab-payments"
            onClick={() => setActiveTab('payments')}
            className={cn(
              'border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors',
              activeTab === 'payments'
                ? 'border-[var(--primary)] text-[var(--primary)]'
                : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--foreground)]',
            )}
          >
            Cobros registrados ({payments.length})
          </button>
          <button
            type="button"
            data-testid="cash-tab-movements"
            onClick={() => setActiveTab('movements')}
            className={cn(
              'border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors',
              activeTab === 'movements'
                ? 'border-[var(--primary)] text-[var(--primary)]'
                : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--foreground)]',
            )}
          >
            Movimientos de efectivo ({movements.length})
          </button>
          <button
            type="button"
            data-testid="cash-tab-driver-settlements"
            onClick={() => setActiveTab('driver-settlements')}
            className={cn(
              'border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors',
              activeTab === 'driver-settlements'
                ? 'border-[var(--primary)] text-[var(--primary)]'
                : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--foreground)]',
            )}
          >
            Rendiciones de motorizados ({driverSettlements.length})
          </button>
        </div>

        {/* Tab 1: Historial de cobros */}
        {activeTab === 'payments' ? (
          <Card>
            <CardContent className="p-0">
              {payments.length === 0 ? (
                <div className="p-6 text-center text-sm text-[var(--text-secondary)]">
                  Aún no hay cobros registrados en esta sesión.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[860px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-y border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold text-[var(--text-secondary)]">
                        <th className="px-4 py-3">Pedido y hora</th>
                        <th className="px-4 py-3">Método</th>
                        <th className="px-4 py-3 text-right">Recibido</th>
                        <th className="px-4 py-3 text-right">Equiv. C$</th>
                        <th className="px-4 py-3 text-right">Vuelto C$</th>
                        <th className="px-4 py-3">Comprobante / Operador</th>
                        <th className="px-4 py-3">Estado</th>
                        {canVoidPayment ? (
                          <th className="px-4 py-3 text-right">Acciones</th>
                        ) : null}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {payments.map((pay) => (
                        <tr
                          key={pay.id}
                          data-testid={`payment-row-${pay.orderNumber}`}
                          className="hover:bg-[var(--surface-subtle)]/60"
                        >
                          <td className="px-4 py-3">
                            <Link
                              href={`/orders/${pay.orderId}`}
                              className="cge-num font-bold text-[var(--primary)] hover:underline"
                            >
                              {pay.orderNumber}
                            </Link>
                            <p className="text-xs text-[var(--text-secondary)]">
                              {formatOperationalDateTime(pay.recordedAt)}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <span className="font-medium text-[var(--foreground)]">
                              {CASH_PAYMENT_METHOD_LABELS[pay.paymentMethod]}
                            </span>
                            {pay.exchangeRateApplied ? (
                              <p className="cge-num text-[11px] text-[var(--text-secondary)]">
                                TC {formatExchangeRate(pay.exchangeRateApplied)}
                              </p>
                            ) : null}
                          </td>
                          <td className="cge-num whitespace-nowrap px-4 py-3 text-right font-semibold text-[var(--foreground)]">
                            {pay.currency === 'USD'
                              ? formatUsdCode(pay.amountOriginal)
                              : formatNio(pay.amountOriginal)}
                          </td>
                          <td className="cge-num whitespace-nowrap px-4 py-3 text-right text-xs text-[var(--text-secondary)]">
                            {formatNio(pay.amountNio)}
                          </td>
                          <td className="cge-num whitespace-nowrap px-4 py-3 text-right text-xs font-medium text-[var(--foreground)]">
                            {formatNio(pay.changeNio)}
                          </td>
                          <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                            <p className="text-[var(--foreground)]">
                              {pay.recordedByUser.fullName}
                            </p>
                            {pay.posReference ? (
                              <p className="cge-num text-[11px]">
                                Ref. {pay.posReference}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-4 py-3">
                            <PaymentStatusBadge status={pay.status} />
                          </td>
                          {canVoidPayment ? (
                            <td className="px-4 py-3 text-right">
                              {pay.status === 'RECORDED' &&
                              currentSession &&
                              pay.cashSessionId === currentSession.id ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  data-testid={`void-payment-btn-${pay.orderNumber}`}
                                  onClick={() => setVoidPaymentTarget(pay)}
                                >
                                  <XCircle
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>Anular cobro</span>
                                </Button>
                              ) : (
                                <span className="text-xs text-[var(--muted-foreground)]">
                                  —
                                </span>
                              )}
                            </td>
                          ) : null}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        ) : activeTab === 'movements' ? (
          <Card>
            <CardContent className="p-0">
              {movements.length === 0 ? (
                <div className="p-6 text-center text-sm text-[var(--text-secondary)]">
                  No hay movimientos de efectivo registrados en esta sesión.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[740px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-y border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold text-[var(--text-secondary)]">
                        <th className="px-4 py-3">Fecha y hora</th>
                        <th className="px-4 py-3">Tipo</th>
                        <th className="px-4 py-3">Sentido</th>
                        <th className="px-4 py-3 text-right">Monto</th>
                        <th className="px-4 py-3 text-right">Equiv. C$</th>
                        <th className="px-4 py-3">Descripción y operador</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {movements.map((mov) => (
                        <tr
                          key={mov.id}
                          className="hover:bg-[var(--surface-subtle)]/60"
                        >
                          <td className="whitespace-nowrap px-4 py-3 text-xs text-[var(--text-secondary)]">
                            {formatOperationalDateTime(mov.createdAt)}
                          </td>
                          <td className="px-4 py-3 text-xs font-medium text-[var(--foreground)]">
                            {CASH_MOVEMENT_TYPE_LABELS[mov.movementType]}
                          </td>
                          <td className="px-4 py-3">
                            <Badge
                              variant={
                                mov.direction === 'IN' ? 'success' : 'warning'
                              }
                            >
                              {CASH_DIRECTION_LABELS[mov.direction]}
                            </Badge>
                          </td>
                          <td className="cge-num whitespace-nowrap px-4 py-3 text-right font-semibold text-[var(--foreground)]">
                            {mov.currency === 'USD'
                              ? formatUsdCode(mov.amountOriginal)
                              : formatNio(mov.amountOriginal)}
                          </td>
                          <td className="cge-num whitespace-nowrap px-4 py-3 text-right text-xs text-[var(--text-secondary)]">
                            {formatNio(mov.amountNio)}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <p className="text-[var(--foreground)]">
                              {mov.notes ?? '—'}
                            </p>
                            <p className="text-[var(--text-secondary)]">
                              {mov.createdByUser.fullName}
                            </p>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="p-0">
              {driverSettlements.length === 0 ? (
                <div className="p-6 text-center text-sm text-[var(--text-secondary)]">
                  No se han registrado rendiciones de motorizados en esta sesión.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[780px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-y border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold text-[var(--text-secondary)]">
                        <th className="px-4 py-3">Fecha y hora</th>
                        <th className="px-4 py-3">Motorizado</th>
                        <th className="px-4 py-3 text-right">Efectivo C$</th>
                        <th className="px-4 py-3 text-right">Efectivo USD</th>
                        <th className="px-4 py-3 text-right">Vouchers POS</th>
                        <th className="px-4 py-3">Notas y receptor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {driverSettlements.map((ds) => (
                        <tr
                          key={ds.id}
                          className="hover:bg-[var(--surface-subtle)]/60"
                        >
                          <td className="whitespace-nowrap px-4 py-3 text-xs text-[var(--text-secondary)]">
                            {formatOperationalDateTime(ds.settledAt)}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-[var(--foreground)]">
                              {ds.driver.fullName}
                            </p>
                            <p className="cge-num text-xs text-[var(--text-secondary)]">
                              {ds.driver.driverCode}
                            </p>
                          </td>
                          <td className="cge-num whitespace-nowrap px-4 py-3 text-right font-semibold">
                            {formatNio(ds.receivedCashNio)}
                          </td>
                          <td className="cge-num whitespace-nowrap px-4 py-3 text-right font-semibold">
                            {formatUsdCode(ds.receivedCashUsd)}
                          </td>
                          <td className="cge-num whitespace-nowrap px-4 py-3 text-right text-xs text-[var(--text-secondary)]">
                            <div>{formatNio(ds.receivedPosVouchersNio)}</div>
                            <div>{formatUsdCode(ds.receivedPosVouchersUsd)}</div>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <p className="text-[var(--foreground)]">
                              {ds.notes ?? '—'}
                            </p>
                            <p className="text-[var(--text-secondary)]">
                              Recibido por {ds.settledByUser.fullName}
                            </p>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Modales dinámicos blindados */}
      {establishmentId && openSessionModal ? (
        <OpenCashSessionModal
          open={openSessionModal}
          onClose={() => setOpenSessionModal(false)}
          establishmentId={establishmentId}
          registers={registers}
          onSuccess={(session) => {
            setOpenSessionModal(false);
            setFeedbackMsg(
              `Sesión de caja abierta en ${session.cashRegister.name} con fondo inicial de ${formatNio(session.openingCashNio)} y ${formatUsdCode(session.openingCashUsd)}.`,
            );
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}

      {establishmentId && currentSession && paymentOrderTarget ? (
        <RecordPaymentModal
          open={Boolean(paymentOrderTarget)}
          onClose={() => setPaymentOrderTarget(null)}
          establishmentId={establishmentId}
          cashSessionId={currentSession.id}
          order={paymentOrderTarget}
          activeExchangeRate={activeExchangeRate}
          onSuccess={(pay) => {
            setPaymentOrderTarget(null);
            setActiveTab('payments');
            setFeedbackMsg(
              `Cobro de ${pay.orderNumber} registrado correctamente (${CASH_PAYMENT_METHOD_LABELS[pay.paymentMethod]} · vuelto ${formatNio(pay.changeNio)}).`,
            );
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}

      {establishmentId && canVoidPayment && voidPaymentTarget ? (
        <VoidPaymentModal
          open={Boolean(voidPaymentTarget)}
          onClose={() => setVoidPaymentTarget(null)}
          establishmentId={establishmentId}
          payment={voidPaymentTarget}
          onSuccess={(voided) => {
            setVoidPaymentTarget(null);
            setFeedbackMsg(
              `Cobro del pedido ${voided.orderNumber} anulado correctamente.`,
            );
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}

      {establishmentId && currentSession && movementModalOpen ? (
        <CreateCashMovementModal
          open={movementModalOpen}
          onClose={() => setMovementModalOpen(false)}
          establishmentId={establishmentId}
          cashSessionId={currentSession.id}
          onSuccess={(mov) => {
            setMovementModalOpen(false);
            setActiveTab('movements');
            setFeedbackMsg(
              `Movimiento registrado: ${CASH_MOVEMENT_TYPE_LABELS[mov.movementType]} por ${mov.currency === 'USD' ? formatUsdCode(mov.amountOriginal) : formatNio(mov.amountOriginal)}.`,
            );
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}

      {establishmentId && currentSession && driverSettlementModalOpen ? (
        <CreateDriverCashSettlementModal
          open={driverSettlementModalOpen}
          onClose={() => setDriverSettlementModalOpen(false)}
          establishmentId={establishmentId}
          cashSessionId={currentSession.id}
          drivers={drivers}
          onSuccess={(ds) => {
            setDriverSettlementModalOpen(false);
            setActiveTab('driver-settlements');
            setFeedbackMsg(
              `Rendición registrada para ${ds.driver.driverCode} (${ds.driver.fullName}).`,
            );
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}
    </div>
  );
}
