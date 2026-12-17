'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  Clock,
  History,
  MapPin,
  Package,
  PackageCheck,
  RefreshCw,
  ShieldAlert,
  Truck,
  User,
  XCircle,
} from 'lucide-react';
import { formatNiPhoneDisplay } from '@/components/customers/customer-modals';
import { resolveOrderCustodyStatus } from '@/components/inventory/custody-guidance';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  createClientIdempotencyKey,
  custodyApi,
  inventoryApi,
  ordersApi,
} from '@/lib/api/client';
import { getHumanErrorMessage, isAbortError } from '@/lib/api/error-messages';
import type {
  DriverCustodySummaryItem,
  OrderDetailItem,
  ProductBalanceRowItem,
} from '@/lib/api/types';
import { PERMISSIONS, ROLE_LABELS } from '@/lib/auth/permissions';
import { useSession } from '@/lib/auth/session-context';
import {
  formatDurationSeconds,
  formatOperationalDateTime,
} from '@/lib/format/dates';
import {
  formatExchangeRate,
  formatNio,
  formatUsdCode,
  formatWeightAsPercent,
} from '@/lib/format/numbers';
import { cn } from '@/lib/utils';
import {
  CylinderBrandChip,
  DeliveryStatusBadge,
  formatExpectedTenderAmount,
  getStatusLabelByCode,
  isPosPaymentMethod,
  ORDER_CHANNEL_LABELS,
  OrderStatusBadge,
  PARTICIPANT_ROLE_LABELS,
  PAYMENT_METHOD_LABELS,
  SALE_MODE_LABELS,
  sortOrderStatusHistory,
} from './order-presentation';

const AssignDeliveryModal = dynamic(
  () => import('./order-modals').then((m) => m.AssignDeliveryModal),
  { ssr: false },
);

const CancelOrderModal = dynamic(
  () => import('./order-modals').then((m) => m.CancelOrderModal),
  { ssr: false },
);

const DamagedReplacementModal = dynamic(
  () =>
    import('./damaged-replacement-modal').then(
      (m) => m.DamagedReplacementModal,
    ),
  { ssr: false },
);

const LoadCustodyModal = dynamic(
  () =>
    import('@/components/inventory/custody-modals').then(
      (m) => m.LoadCustodyModal,
    ),
  { ssr: false },
);

/**
 * SCR-06 — Detalle de Pedido.
 * Muestra snapshots históricos inmutables de cliente, dirección principal y referencias separadas,
 * líneas de productos, despacho, tiempos de entrega y línea de tiempo de estados.
 */
export function OrderDetailView({ orderId }: { orderId: string }) {
  const { activeEstablishment, hasPermission } = useSession();
  const establishmentId = activeEstablishment?.id ?? null;

  const canApprove = hasPermission(PERMISSIONS.ORDERS_APPROVE);
  const canCancel = hasPermission(PERMISSIONS.ORDERS_CANCEL);
  const canAssign = hasPermission(PERMISSIONS.DELIVERIES_ASSIGN);
  const canReassign = hasPermission(PERMISSIONS.DELIVERIES_REASSIGN);
  const canDispatchCustodyLoad = hasPermission(
    PERMISSIONS.INVENTORY_DISPATCH_LOAD,
  );
  const canRecordPayment = hasPermission(PERMISSIONS.PAYMENTS_RECORD);

  const [order, setOrder] = React.useState<OrderDetailItem | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [successNotice, setSuccessNotice] = React.useState<string | null>(null);
  const [approving, setApproving] = React.useState(false);
  const [refreshTick, setRefreshTick] = React.useState(0);

  const [assignMode, setAssignMode] = React.useState<'assign' | 'reassign' | null>(
    null,
  );
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [replacementOpen, setReplacementOpen] = React.useState(false);
  const [loadCustodyOpen, setLoadCustodyOpen] = React.useState(false);
  const [custodyDrivers, setCustodyDrivers] = React.useState<
    DriverCustodySummaryItem[]
  >([]);
  const [warehouseBalances, setWarehouseBalances] = React.useState<
    ProductBalanceRowItem[]
  >([]);

  React.useEffect(() => {
    if (!establishmentId || !orderId) return;
    const controller = new AbortController();
    setLoading(true);
    setErrorMsg(null);

    void ordersApi
      .getById(orderId, { establishmentId, signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          setOrder(res.data);
        }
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
  }, [establishmentId, orderId, refreshTick]);

  // Estado real de carga en custodia para entregas estándar activas (Ola 3A.3)
  React.useEffect(() => {
    if (
      !establishmentId ||
      !canDispatchCustodyLoad ||
      !order?.activeDelivery ||
      order.activeDelivery.deliveryType !== 'STANDARD_ORDER' ||
      (order.activeDelivery.status !== 'ASSIGNED' &&
        order.activeDelivery.status !== 'IN_TRANSIT')
    ) {
      setCustodyDrivers([]);
      setWarehouseBalances([]);
      return;
    }

    const controller = new AbortController();
    void Promise.all([
      custodyApi.list(
        { movementsLimit: 1 },
        { establishmentId, signal: controller.signal },
      ),
      inventoryApi.listBalances(
        { limit: 100 },
        { establishmentId, signal: controller.signal },
      ),
    ])
      .then(([custRes, balRes]) => {
        if (controller.signal.aborted) return;
        setCustodyDrivers(custRes.data);
        setWarehouseBalances(balRes.data);
      })
      .catch((err) => {
        if (isAbortError(err)) return;
      });

    return () => controller.abort();
  }, [establishmentId, canDispatchCustodyLoad, order, refreshTick]);

  const orderCustody = React.useMemo(
    () => resolveOrderCustodyStatus(order, custodyDrivers),
    [order, custodyDrivers],
  );

  async function handleApprove() {
    if (!order || !establishmentId || approving) return;
    setApproving(true);
    setErrorMsg(null);
    setSuccessNotice(null);
    try {
      const res = await ordersApi.approve(order.id, null, {
        establishmentId,
        idempotencyKey: createClientIdempotencyKey('order-approve'),
      });
      setOrder(res.data);
      setSuccessNotice('Pedido aprobado correctamente.');
    } catch (err) {
      setErrorMsg(getHumanErrorMessage(err));
    } finally {
      setApproving(false);
    }
  }

  const sortedStatusHistory = React.useMemo(
    () => (order ? sortOrderStatusHistory(order.statusHistory) : []),
    [order],
  );

  if (loading && !order) {
    return (
      <div className="space-y-4">
        <Link
          href="/orders"
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Volver a Pedidos y Despacho</span>
        </Link>
        <Card>
          <CardContent className="py-12 text-center text-sm text-[var(--text-secondary)]">
            Cargando detalle del pedido...
          </CardContent>
        </Card>
      </div>
    );
  }

  if (errorMsg && !order) {
    return (
      <div className="space-y-4">
        <Link
          href="/orders"
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Volver a Pedidos y Despacho</span>
        </Link>
        <Alert variant="danger">
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{errorMsg}</span>
        </Alert>
      </div>
    );
  }

  if (!order) return null;

  const canApproveThis = canApprove && order.status === 'PENDING_APPROVAL';
  const canAssignThis =
    canAssign && (order.status === 'APPROVED' || order.status === 'FAILED');
  const canReassignThis =
    canReassign &&
    Boolean(order.activeDelivery) &&
    (order.status === 'ASSIGNED' || order.status === 'IN_TRANSIT');
  const canCancelThis =
    canCancel && order.status !== 'DELIVERED' && order.status !== 'CANCELLED';
  const hasEligibleCylinders = order.items.some(
    (item) => item.tracksEmptyReturn,
  );
  const canDispatchReplacement =
    canAssign &&
    order.status === 'DELIVERED' &&
    hasEligibleCylinders &&
    !order.activeDelivery;

  return (
    <div className="space-y-5">
      {/* Encabezado y barra de acciones */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/orders"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Pedidos</span>
            </Link>
            <h1 className="cge-num font-heading text-2xl font-bold tracking-[-0.02em] text-[var(--foreground)]">
              {order.orderNumber}
            </h1>
            <OrderStatusBadge status={order.status} />
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Registrado el {formatOperationalDateTime(order.createdAt)} por{' '}
            <strong className="text-[var(--foreground)]">
              {order.createdByUser.fullName}
            </strong>{' '}
            · Canal: {ORDER_CHANNEL_LABELS[order.sourceChannel]}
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

          {canApproveThis ? (
            <Button
              type="button"
              size="sm"
              onClick={() => void handleApprove()}
              disabled={approving}
              data-testid="detail-approve-btn"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>{approving ? 'Aprobando...' : 'Aprobar pedido'}</span>
            </Button>
          ) : null}

          {canAssignThis ? (
            <Button
              type="button"
              size="sm"
              onClick={() => setAssignMode('assign')}
              data-testid="detail-assign-btn"
            >
              <Truck className="h-4 w-4" aria-hidden="true" />
              <span>Asignar motorizado</span>
            </Button>
          ) : null}

          {canReassignThis ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAssignMode('reassign')}
              data-testid="detail-reassign-btn"
            >
              <Truck className="h-4 w-4" aria-hidden="true" />
              <span>Reasignar motorizado</span>
            </Button>
          ) : null}

          {canDispatchReplacement ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSuccessNotice(null);
                setErrorMsg(null);
                setReplacementOpen(true);
              }}
              data-testid="detail-replacement-btn"
            >
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              <span>Registrar reposición por fuga/daño</span>
            </Button>
          ) : null}

          {canCancelThis ? (
            <Button
              type="button"
              variant="critical"
              size="sm"
              onClick={() => setCancelOpen(true)}
              data-testid="detail-cancel-btn"
            >
              <XCircle className="h-4 w-4" aria-hidden="true" />
              <span>Cancelar pedido</span>
            </Button>
          ) : null}
        </div>
      </div>

      {successNotice ? (
        <Alert variant="success">
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{successNotice}</span>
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

      {/* Cliente y Domicilio (Dirección Principal y Referencias separadas) */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader className="p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <User
                className="h-4 w-4 text-[var(--primary)]"
                aria-hidden="true"
              />
              <CardTitle className="text-base">Cliente</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 p-4 text-sm sm:p-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                Nombre registrado en el pedido
              </p>
              <p className="mt-0.5 font-semibold text-[var(--foreground)]">
                {order.customer.snapshotName}
              </p>
              <p className="cge-num text-xs text-[var(--text-secondary)]">
                Código: {order.customer.customerCode}
              </p>
            </div>

            <div className="border-t border-[var(--border-subtle)] pt-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                Teléfonos del cliente
              </p>
              {order.customer.phones.length === 0 ? (
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Sin teléfono registrado.
                </p>
              ) : (
                <ul className="mt-1 space-y-1">
                  {order.customer.phones.map((phone) => (
                    <li
                      key={phone.id}
                      className="cge-num text-sm font-medium text-[var(--foreground)]"
                    >
                      {formatNiPhoneDisplay(phone.normalizedPhone)}
                      {phone.isPrimary ? (
                        <span className="ml-2 font-sans text-xs font-normal text-[var(--text-secondary)]">
                          (Principal)
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPin
                  className="h-4 w-4 text-[var(--primary)]"
                  aria-hidden="true"
                />
                <CardTitle className="text-base">Domicilio de entrega</CardTitle>
              </div>
              <span className="cge-num text-xs font-medium text-[var(--text-secondary)]">
                {order.location.locationCode}
                {order.location.neighborhoodName
                  ? ` · ${order.location.neighborhoodName}`
                  : ''}
              </span>
            </div>
          </CardHeader>
          <CardContent className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
            <div
              data-testid="detail-primary-address"
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5"
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                Dirección principal
              </p>
              <p className="mt-1 text-sm font-semibold text-[var(--foreground)]">
                {order.location.primaryAddress}
              </p>
            </div>

            <div
              data-testid="detail-additional-references"
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5"
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                Referencias adicionales
              </p>
              <p className="mt-1 text-sm text-[var(--foreground)]">
                {order.location.additionalReferences ||
                  'Sin referencias adicionales registradas.'}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Líneas de productos (precios congelados) */}
      <Card>
        <CardHeader className="p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Package
                className="h-4 w-4 text-[var(--primary)]"
                aria-hidden="true"
              />
              <CardTitle className="text-base">Productos del pedido</CardTitle>
            </div>
            <span className="cge-num text-xs font-semibold text-[var(--text-secondary)]">
              Carga de cilindros: {order.cylinderLoad}
            </span>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                  <th className="px-5 py-3">Producto</th>
                  <th className="px-4 py-3">Modalidad</th>
                  <th className="px-4 py-3 text-right">Cantidad</th>
                  <th className="px-4 py-3 text-right">Precio unitario</th>
                  <th className="px-5 py-3 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {order.items.map((item) => (
                  <tr key={item.id}>
                    <td className="px-5 py-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <CylinderBrandChip
                          brandName={item.brandName ?? item.categoryName}
                          sizeLabel={item.sizeLabel}
                          colorHex={item.brandColorHex}
                        />
                        <span className="font-medium text-[var(--foreground)]">
                          {item.productName}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-sm text-[var(--text-secondary)]">
                      {SALE_MODE_LABELS[item.fulfillmentMode]}
                    </td>
                    <td className="cge-num px-4 py-3.5 text-right font-semibold">
                      {item.quantity}
                    </td>
                    <td className="cge-num px-4 py-3.5 text-right text-[var(--text-secondary)]">
                      {formatNio(item.unitPriceNioSnapshot)}
                    </td>
                    <td className="cge-num px-5 py-3.5 text-right font-bold text-[var(--foreground)]">
                      {formatNio(item.lineTotalNio)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-[var(--border)] bg-[var(--surface-subtle)]">
                  <td
                    colSpan={4}
                    className="px-5 py-3.5 text-right text-sm font-semibold text-[var(--foreground)]"
                  >
                    Total del pedido
                  </td>
                  <td
                    data-testid="detail-order-total"
                    className="cge-num px-5 py-3.5 text-right text-lg font-bold text-[var(--primary)]"
                  >
                    {formatNio(order.totalNio)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Forma de pago prevista para despacho */}
      <Card data-testid="detail-expected-payment-card">
        <CardHeader className="p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Banknote
                className="h-4 w-4 text-[var(--primary)]"
                aria-hidden="true"
              />
              <CardTitle className="text-base">
                Forma de pago prevista (para despacho)
              </CardTitle>
            </div>
            {order.expectedPaymentMethod ? (
              <span className="text-xs font-semibold text-[var(--primary)]">
                {PAYMENT_METHOD_LABELS[order.expectedPaymentMethod]}
              </span>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="p-4 sm:p-5">
          {!order.expectedPaymentMethod ? (
            <p className="text-sm text-[var(--text-secondary)]">
              No se especificó forma de pago prevista al registrar este pedido.
            </p>
          ) : isPosPaymentMethod(order.expectedPaymentMethod) ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--status-info-border)] bg-[var(--status-info-bg)] p-3.5 text-sm">
              <div>
                <p className="font-semibold text-[var(--status-info-text)]">
                  Llevar datáfono POS
                </p>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Método previsto:{' '}
                  <strong className="text-[var(--foreground)]">
                    {PAYMENT_METHOD_LABELS[order.expectedPaymentMethod]}
                  </strong>
                </p>
              </div>
              <span className="cge-num text-base font-bold text-[var(--foreground)]">
                Total: {formatNio(order.totalNio)}
              </span>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3">
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  Cliente paga con
                </p>
                <p className="cge-num mt-1 text-base font-bold text-[var(--foreground)]">
                  {formatExpectedTenderAmount(
                    order.expectedPaymentMethod,
                    order.expectedTenderAmount,
                  ) ?? 'Sin monto especificado'}
                </p>
              </div>

              {order.expectedExchangeRateSnapshot ? (
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3">
                  <p className="text-xs font-medium text-[var(--text-secondary)]">
                    Tipo de cambio aplicado
                  </p>
                  <p className="cge-num mt-1 text-base font-bold text-[var(--foreground)]">
                    {formatExchangeRate(order.expectedExchangeRateSnapshot)}
                  </p>
                </div>
              ) : (
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3">
                  <p className="text-xs font-medium text-[var(--text-secondary)]">
                    Total del pedido
                  </p>
                  <p className="cge-num mt-1 text-base font-bold text-[var(--foreground)]">
                    {formatNio(order.totalNio)}
                  </p>
                </div>
              )}

              <div className="rounded-lg border border-[var(--status-info-border)] bg-[var(--status-info-bg)] p-3">
                <p className="text-xs font-medium text-[var(--status-info-text)]">
                  Cambio a entregar (C$)
                </p>
                <p
                  data-testid="detail-expected-change"
                  className="cge-num mt-1 text-base font-bold text-[var(--primary)]"
                >
                  {order.expectedChangeNio === null
                    ? 'Por confirmar'
                    : order.expectedChangeNio === '0.00'
                      ? 'Pago exacto (C$ 0.00)'
                      : formatNio(order.expectedChangeNio)}
                </p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Despacho / Tiempos y Línea de Tiempo */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Despacho y métricas duales */}
        <Card className="lg:col-span-6">
          <CardHeader className="p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <Truck
                className="h-4 w-4 text-[var(--primary)]"
                aria-hidden="true"
              />
              <CardTitle className="text-base">Despacho y tiempos</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 p-4 sm:p-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3">
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  Desde asignación hasta entrega
                </p>
                <p
                  data-testid="detail-duration-total"
                  className="cge-num mt-1 text-base font-bold text-[var(--foreground)]"
                >
                  {formatDurationSeconds(order.assignedToDeliveredSeconds)}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3">
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  Desde inicio de recorrido hasta entrega
                </p>
                <p
                  data-testid="detail-duration-transit"
                  className="cge-num mt-1 text-base font-bold text-[var(--foreground)]"
                >
                  {formatDurationSeconds(order.inTransitToDeliveredSeconds)}
                </p>
              </div>
            </div>

            {/* Estado físico de carga en moto para entregas estándar activas (Ola 3A.3) */}
            {canDispatchCustodyLoad && orderCustody.applicable ? (
              orderCustody.isCovered ? (
                <div
                  data-testid="detail-custody-status-strip"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--status-success-border)] bg-[var(--status-success-bg)]/70 px-3.5 py-2.5 text-xs"
                >
                  <Badge
                    variant="success"
                    data-testid="detail-custody-ready-badge"
                  >
                    <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Carga lista en moto</span>
                  </Badge>
                  <span className="text-[var(--status-success-text)]">
                    El motorizado asignado ya lleva las unidades requeridas para este pedido.
                  </span>
                </div>
              ) : (
                <div
                  data-testid="detail-custody-status-strip"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]/80 px-3.5 py-3 text-xs"
                >
                  <div className="space-y-1.5">
                    <p className="font-semibold text-[var(--status-warning-text)]">
                      Falta entregar carga física a la moto desde bodega
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {orderCustody.shortfallItems.map((si) => (
                        <span
                          key={si.productId}
                          className="inline-flex items-center gap-1 rounded bg-[var(--card)] px-2 py-0.5"
                        >
                          <strong className="cge-num text-[var(--primary)]">
                            {si.shortfallQty}×
                          </strong>
                          <CylinderBrandChip
                            brandName={si.brandName ?? si.productName}
                            sizeLabel={si.sizeName}
                            colorHex={si.brandColorHex}
                            className="py-0 text-[11px]"
                          />
                        </span>
                      ))}
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    data-testid="detail-load-custody-btn"
                    onClick={() => setLoadCustodyOpen(true)}
                  >
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                    <span>Entregar carga a moto</span>
                  </Button>
                </div>
              )
            ) : null}

            {order.deliveries.length === 0 ? (
              <p className="rounded-lg border border-dashed border-[var(--border)] p-4 text-center text-sm text-[var(--text-secondary)]">
                Este pedido aún no ha sido asignado a ningún motorizado.
              </p>
            ) : (
              <div className="space-y-3">
                {order.deliveries.map((delivery, idx) => (
                  <div
                    key={delivery.id}
                    className="space-y-2 rounded-lg border border-[var(--border)] p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[var(--foreground)]">
                          {delivery.deliveryType === 'DAMAGED_REPLACEMENT'
                            ? `Reposición #${order.deliveries.length - idx}`
                            : `Despacho #${order.deliveries.length - idx}`}
                        </span>
                        {delivery.deliveryType === 'DAMAGED_REPLACEMENT' ? (
                          <Badge
                            variant="warning"
                            data-testid="delivery-replacement-badge"
                          >
                            Reposición (sin cobro adicional)
                          </Badge>
                        ) : null}
                      </div>
                      <DeliveryStatusBadge status={delivery.status} />
                    </div>
                    {delivery.replacementItems &&
                    delivery.replacementItems.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5 rounded-md bg-[var(--surface-subtle)] px-2.5 py-1.5">
                        <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                          Cilindros a reponer:
                        </span>
                        {delivery.replacementItems.map((ri) => (
                          <span
                            key={ri.productId}
                            className="inline-flex items-center gap-1 text-xs"
                          >
                            <strong className="cge-num">{ri.quantity}×</strong>
                            <CylinderBrandChip
                              brandName={ri.brandName ?? ri.productName}
                              sizeLabel={ri.sizeLabel}
                              colorHex={ri.brandColorHex}
                              className="py-0 text-[11px]"
                            />
                          </span>
                        ))}
                      </div>
                    ) : null}
                    <div className="space-y-1">
                      {delivery.participants.map((p) => (
                        <div
                          key={p.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-sm"
                        >
                          <span className="font-medium text-[var(--foreground)]">
                            {p.fullName}{' '}
                            <span className="cge-num text-xs text-[var(--text-secondary)]">
                              ({p.driverCode})
                            </span>
                          </span>
                          <span className="text-xs text-[var(--text-secondary)]">
                            {PARTICIPANT_ROLE_LABELS[p.participantRole]} ·{' '}
                            <span className="cge-num font-semibold">
                              {formatWeightAsPercent(p.weight)}
                            </span>
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--text-secondary)]">
                      <span>
                        Asignado: {formatOperationalDateTime(delivery.assignedAt)}
                      </span>
                      {delivery.inTransitAt ? (
                        <span>
                          En camino:{' '}
                          {formatOperationalDateTime(delivery.inTransitAt)}
                        </span>
                      ) : null}
                      {delivery.deliveredAt ? (
                        <span>
                          Entregado:{' '}
                          {formatOperationalDateTime(delivery.deliveredAt)}
                        </span>
                      ) : null}
                    </div>
                    {delivery.failureReason ? (
                      <Alert variant="danger" className="py-2 text-xs">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>Motivo de incidencia: {delivery.failureReason}</span>
                      </Alert>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Historial de estados */}
        <Card className="lg:col-span-6">
          <CardHeader className="p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <History
                className="h-4 w-4 text-[var(--primary)]"
                aria-hidden="true"
              />
              <CardTitle className="text-base">Historial de estados</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            {sortedStatusHistory.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">
                Sin movimientos registrados.
              </p>
            ) : (
              <ol className="space-y-3" data-testid="order-status-history-list">
                {sortedStatusHistory.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex gap-3 border-l-2 border-[var(--border)] pl-3.5"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5 text-xs">
                      <p className="font-semibold text-[var(--foreground)]">
                        {entry.fromStatus
                          ? `${getStatusLabelByCode(entry.fromStatus)} → ${getStatusLabelByCode(entry.toStatus)}`
                          : getStatusLabelByCode(entry.toStatus)}
                      </p>
                      <p className="text-[var(--text-secondary)]">
                        {entry.changedByUser.fullName} (
                        {ROLE_LABELS[entry.changedByUser.role]}) ·{' '}
                        <Clock className="inline h-3 w-3 align-text-top" />{' '}
                        {formatOperationalDateTime(entry.changedAt)}
                      </p>
                      {entry.reason ? (
                        <p className="rounded bg-[var(--surface-subtle)] px-2 py-1 text-[var(--foreground)]">
                          {entry.reason}
                        </p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Bloques operativos de Cobro en Caja y Reposición por fuga/daño */}
      <div className="grid gap-4 md:grid-cols-2">
        <div
          data-testid="detail-real-payment-card"
          className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 text-xs text-[var(--text-secondary)]"
        >
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Banknote
                  className="h-4 w-4 shrink-0 text-[var(--primary)]"
                  aria-hidden="true"
                />
                <p className="font-semibold text-[var(--foreground)]">
                  Cobro y registro en Caja
                </p>
              </div>
              {order.isPaid && order.payment ? (
                <Badge variant="success" data-testid="detail-payment-paid-badge">
                  Cobrado
                </Badge>
              ) : order.status === 'DELIVERED' ? (
                <Badge
                  variant="warning"
                  data-testid="detail-payment-pending-badge"
                >
                  Pendiente de cobro en Caja
                </Badge>
              ) : (
                <Badge variant="neutral">Sin cobro</Badge>
              )}
            </div>

            {order.isPaid && order.payment ? (
              <dl className="grid grid-cols-2 gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3">
                <div>
                  <dt className="text-[11px] text-[var(--text-secondary)]">
                    Método real
                  </dt>
                  <dd className="mt-0.5 font-semibold text-[var(--foreground)]">
                    {PAYMENT_METHOD_LABELS[order.payment.paymentMethod]}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-[var(--text-secondary)]">
                    Monto recibido
                  </dt>
                  <dd className="cge-num mt-0.5 whitespace-nowrap font-bold text-[var(--foreground)]">
                    {order.payment.currency === 'USD'
                      ? formatUsdCode(order.payment.amountOriginal)
                      : formatNio(order.payment.amountOriginal)}
                  </dd>
                </div>
                {order.payment.exchangeRateApplied ? (
                  <div>
                    <dt className="text-[11px] text-[var(--text-secondary)]">
                      Tipo de cambio aplicado
                    </dt>
                    <dd className="cge-num mt-0.5 whitespace-nowrap font-medium text-[var(--foreground)]">
                      {formatExchangeRate(order.payment.exchangeRateApplied)}
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt className="text-[11px] text-[var(--text-secondary)]">
                    Vuelto entregado
                  </dt>
                  <dd className="cge-num mt-0.5 whitespace-nowrap font-semibold text-[var(--primary)]">
                    {formatNio(order.payment.changeNio)}
                  </dd>
                </div>
                {order.payment.posReference ? (
                  <div className="col-span-2">
                    <dt className="text-[11px] text-[var(--text-secondary)]">
                      Referencia de comprobante
                    </dt>
                    <dd className="cge-num mt-0.5 font-medium text-[var(--foreground)]">
                      {order.payment.posReference}
                    </dd>
                  </div>
                ) : null}
                <div className="col-span-2 border-t border-[var(--border-subtle)] pt-2 text-[11px] text-[var(--text-secondary)]">
                  Registrado por{' '}
                  <span className="font-medium text-[var(--foreground)]">
                    {order.payment.recordedByUser.fullName}
                  </span>{' '}
                  el {formatOperationalDateTime(order.payment.recordedAt)}
                </div>
              </dl>
            ) : order.status === 'DELIVERED' ? (
              <p>
                Este pedido ya fue entregado y está listo para registrar su cobro real en Caja Multimoneda.
                {order.expectedPaymentMethod
                  ? ' El formulario se abrirá pre-llenado con la forma de pago prevista.'
                  : ''}
              </p>
            ) : (
              <p>
                {order.status === 'CANCELLED'
                  ? 'Este pedido fue cancelado y no requiere cobro en caja.'
                  : 'El cobro en caja se habilita una vez que el motorizado confirme la entrega en domicilio.'}
              </p>
            )}
          </div>

          {!order.isPaid && order.status === 'DELIVERED' && canRecordPayment ? (
            <div>
              <Link
                href={`/cash?orderId=${order.id}`}
                data-testid="detail-collect-in-cash-link"
                className={buttonVariants({ size: 'sm' })}
              >
                <Banknote className="h-4 w-4" aria-hidden="true" />
                <span>Cobrar en Caja</span>
              </Link>
            </div>
          ) : null}
        </div>

        <div className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 text-xs text-[var(--text-secondary)]">
          <div className="flex items-start gap-3">
            <ShieldAlert
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold text-[var(--foreground)]">
                Reposición por cilindro dañado o con fuga
              </p>
              <p className="mt-0.5">
                {canDispatchReplacement
                  ? 'Despacha un cilindro en buen estado sin cobrar de nuevo al cliente y registra el retiro del envase defectuoso en custodia y Kardex.'
                  : order.status !== 'DELIVERED'
                    ? 'Disponible únicamente una vez que el pedido haya sido entregado al cliente.'
                    : order.activeDelivery
                      ? 'Ya existe una entrega o reposición activa para este pedido.'
                      : 'Este pedido no contiene cilindros elegibles para reposición por fuga o daño.'}
              </p>
            </div>
          </div>
          {canDispatchReplacement ? (
            <div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setSuccessNotice(null);
                  setErrorMsg(null);
                  setReplacementOpen(true);
                }}
                data-testid="detail-replacement-card-btn"
              >
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                <span>Registrar reposición por fuga/daño</span>
              </Button>
            </div>
          ) : null}
        </div>
      </div>

      {/* Modales blindados bajo demanda */}
      {loadCustodyOpen && establishmentId && orderCustody.applicable ? (
        <LoadCustodyModal
          open={loadCustodyOpen}
          establishmentId={establishmentId}
          drivers={custodyDrivers}
          products={warehouseBalances}
          initialDriverId={orderCustody.primaryDriverId}
          prefillItems={orderCustody.prefillItems}
          prefillNotes={orderCustody.prefillNotes}
          contextOrderNumber={order.orderNumber}
          onClose={() => setLoadCustodyOpen(false)}
          onSuccess={() => {
            setLoadCustodyOpen(false);
            setSuccessNotice(
              'Carga entregada al motorizado. Listo para salir a ruta.',
            );
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}

      {replacementOpen && establishmentId ? (
        <DamagedReplacementModal
          open={replacementOpen}
          order={order}
          establishmentId={establishmentId}
          onClose={() => setReplacementOpen(false)}
          onSuccess={() => {
            setReplacementOpen(false);
            setSuccessNotice(
              'Reposición por fuga/daño despachada correctamente (sin cobro adicional).',
            );
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}
      {assignMode ? (
        <AssignDeliveryModal
          open={Boolean(assignMode)}
          mode={assignMode}
          order={order}
          establishmentId={establishmentId}
          onClose={() => setAssignMode(null)}
          onSuccess={() => {
            setAssignMode(null);
            setSuccessNotice('Despacho actualizado correctamente.');
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}

      {cancelOpen ? (
        <CancelOrderModal
          open={cancelOpen}
          order={order}
          establishmentId={establishmentId}
          onClose={() => setCancelOpen(false)}
          onSuccess={(updated) => {
            setCancelOpen(false);
            setOrder(updated);
            setSuccessNotice(`Pedido ${updated.orderNumber} cancelado.`);
          }}
        />
      ) : null}
    </div>
  );
}
