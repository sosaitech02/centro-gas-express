'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Plus,
  RefreshCw,
  Search,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  createClientIdempotencyKey,
  driversApi,
  ordersApi,
} from '@/lib/api/client';
import { getHumanErrorMessage, isAbortError } from '@/lib/api/error-messages';
import type {
  DriverListItem,
  OrderDetailItem,
  OrderStatus,
  PaginationMeta,
} from '@/lib/api/types';
import { PERMISSIONS } from '@/lib/auth/permissions';
import { useSession } from '@/lib/auth/session-context';
import {
  formatDurationSeconds,
  formatOperationalDateTime,
} from '@/lib/format/dates';
import { formatNio } from '@/lib/format/numbers';
import { cn } from '@/lib/utils';
import {
  CylinderBrandChip,
  getExpectedPaymentDispatchSummary,
  ORDER_CHANNEL_LABELS,
  ORDER_STATUS_META,
  OrderStatusBadge,
  PARTICIPANT_ROLE_LABELS,
  SALE_MODE_LABELS,
} from './order-presentation';

const AssignDeliveryModal = dynamic(
  () => import('./order-modals').then((m) => m.AssignDeliveryModal),
  { ssr: false },
);

const CancelOrderModal = dynamic(
  () => import('./order-modals').then((m) => m.CancelOrderModal),
  { ssr: false },
);

const EMPTY_META: PaginationMeta = { page: 1, limit: 15, total: 0, totalPages: 1 };
const EMPTY_COUNTS: Record<OrderStatus, number> = {
  PENDING_APPROVAL: 0,
  APPROVED: 0,
  ASSIGNED: 0,
  IN_TRANSIT: 0,
  DELIVERED: 0,
  FAILED: 0,
  CANCELLED: 0,
};

const STATUS_TABS: Array<{ value: OrderStatus | ''; label: string }> = [
  { value: '', label: 'Todos' },
  { value: 'PENDING_APPROVAL', label: ORDER_STATUS_META.PENDING_APPROVAL.shortLabel },
  { value: 'APPROVED', label: ORDER_STATUS_META.APPROVED.shortLabel },
  { value: 'ASSIGNED', label: ORDER_STATUS_META.ASSIGNED.shortLabel },
  { value: 'IN_TRANSIT', label: ORDER_STATUS_META.IN_TRANSIT.shortLabel },
  { value: 'DELIVERED', label: ORDER_STATUS_META.DELIVERED.shortLabel },
  { value: 'FAILED', label: ORDER_STATUS_META.FAILED.shortLabel },
  { value: 'CANCELLED', label: ORDER_STATUS_META.CANCELLED.shortLabel },
];

/**
 * SCR-05 — Tablero de Pedidos y Despacho.
 * Permite filtrar por estado, motorizado, fechas y texto; aprobar pedidos pendientes,
 * asignar o reasignar motorizados con control de capacidad y cancelar con motivo obligatorio.
 */
export function OrdersDispatchView() {
  const { activeEstablishment, hasPermission } = useSession();
  const establishmentId = activeEstablishment?.id ?? null;

  const canCreate = hasPermission(PERMISSIONS.ORDERS_CREATE);
  const canApprove = hasPermission(PERMISSIONS.ORDERS_APPROVE);
  const canCancel = hasPermission(PERMISSIONS.ORDERS_CANCEL);
  const canAssign = hasPermission(PERMISSIONS.DELIVERIES_ASSIGN);
  const canReassign = hasPermission(PERMISSIONS.DELIVERIES_REASSIGN);

  const [statusFilter, setStatusFilter] = React.useState<OrderStatus | ''>('');
  const [driverFilter, setDriverFilter] = React.useState('');
  const [dateFrom, setDateFrom] = React.useState('');
  const [dateTo, setDateTo] = React.useState('');
  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [refreshTick, setRefreshTick] = React.useState(0);

  const [orders, setOrders] = React.useState<OrderDetailItem[]>([]);
  const [drivers, setDrivers] = React.useState<DriverListItem[]>([]);
  const [statusCounts, setStatusCounts] =
    React.useState<Record<OrderStatus, number>>(EMPTY_COUNTS);
  const [meta, setMeta] = React.useState<PaginationMeta>(EMPTY_META);
  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [successNotice, setSuccessNotice] = React.useState<string | null>(null);
  const [approvingOrderId, setApprovingOrderId] = React.useState<string | null>(
    null,
  );

  // Modales blindados (lazy loaded)
  const [assignModal, setAssignModal] = React.useState<{
    mode: 'assign' | 'reassign';
    order: OrderDetailItem;
  } | null>(null);
  const [cancellingOrder, setCancellingOrder] =
    React.useState<OrderDetailItem | null>(null);

  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Cargar lista de motorizados para filtro
  React.useEffect(() => {
    if (!establishmentId) return;
    const controller = new AbortController();
    void driversApi
      .list({}, { establishmentId, signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          setDrivers(res.data);
        }
      })
      .catch(() => {
        // Filtro opcional de motorizados
      });
    return () => controller.abort();
  }, [establishmentId]);

  // Cargar pedidos paginados y conteos por estado
  React.useEffect(() => {
    if (!establishmentId) return;
    const controller = new AbortController();
    setLoading(true);
    setErrorMsg(null);

    void ordersApi
      .list(
        {
          page,
          limit: 15,
          status: statusFilter || undefined,
          driverId: driverFilter || undefined,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          search: debouncedSearch || undefined,
        },
        { establishmentId, signal: controller.signal },
      )
      .then((res) => {
        if (controller.signal.aborted) return;
        setOrders(res.data);
        setMeta(res.meta);
        setStatusCounts(res.statusCounts ?? EMPTY_COUNTS);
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
  }, [
    establishmentId,
    page,
    statusFilter,
    driverFilter,
    dateFrom,
    dateTo,
    debouncedSearch,
    refreshTick,
  ]);

  const totalAllStatuses = React.useMemo(
    () =>
      Object.values(statusCounts).reduce((sum, count) => sum + count, 0),
    [statusCounts],
  );

  const hasActiveFilters = Boolean(
    statusFilter || driverFilter || dateFrom || dateTo || searchInput.trim(),
  );

  function clearFilters() {
    setStatusFilter('');
    setDriverFilter('');
    setDateFrom('');
    setDateTo('');
    setSearchInput('');
    setDebouncedSearch('');
    setPage(1);
  }

  async function handleApproveOrder(order: OrderDetailItem) {
    if (!establishmentId || approvingOrderId) return;
    setApprovingOrderId(order.id);
    setErrorMsg(null);
    setSuccessNotice(null);
    try {
      const res = await ordersApi.approve(order.id, null, {
        establishmentId,
        idempotencyKey: createClientIdempotencyKey('order-approve'),
      });
      setSuccessNotice(
        `Pedido ${res.data.orderNumber} aprobado y listo para asignar motorizado.`,
      );
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setErrorMsg(getHumanErrorMessage(err));
    } finally {
      setApprovingOrderId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Encabezado y acciones */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-[-0.02em] text-[var(--foreground)]">
            Pedidos y Despacho
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Seguimiento de pedidos, aprobación, asignación a motorizados y tiempos de entrega.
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
          {canCreate ? (
            <Link
              href="/orders/new"
              className={buttonVariants({ size: 'sm' })}
              data-testid="new-order-link"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Nuevo pedido</span>
            </Link>
          ) : null}
        </div>
      </div>

      {/* Pestañas de estado con conteos reales */}
      <div
        role="tablist"
        aria-label="Filtrar pedidos por estado"
        className="flex flex-wrap gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-2"
      >
        {STATUS_TABS.map((tab) => {
          const isActive = statusFilter === tab.value;
          const count =
            tab.value === ''
              ? totalAllStatuses
              : statusCounts[tab.value] ?? 0;
          return (
            <button
              key={tab.value || 'ALL'}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`status-tab-${tab.value || 'ALL'}`}
              onClick={() => {
                setStatusFilter(tab.value);
                setPage(1);
              }}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
                isActive
                  ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]',
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  'cge-num rounded-full px-1.5 py-0.2 text-[11px]',
                  isActive
                    ? 'bg-white/20 text-white'
                    : 'bg-[var(--secondary)] text-[var(--foreground)]',
                )}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Barra de búsqueda y filtros */}
      <div className="grid gap-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 sm:grid-cols-2 lg:grid-cols-12">
        <div className="relative sm:col-span-2 lg:col-span-4">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]"
            aria-hidden="true"
          />
          <Input
            type="search"
            placeholder="Buscar por número, cliente o dirección..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            aria-label="Buscar pedidos"
            className="pl-9"
          />
        </div>

        <div className="lg:col-span-3">
          <select
            aria-label="Filtrar por motorizado"
            value={driverFilter}
            onChange={(e) => {
              setDriverFilter(e.target.value);
              setPage(1);
            }}
            className="flex h-10 w-full rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 text-sm text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
          >
            <option value="">Todos los motorizados</option>
            {drivers.map((drv) => (
              <option key={drv.id} value={drv.id}>
                {drv.fullName} ({drv.driverCode})
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <Input
            type="date"
            aria-label="Fecha desde"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
          />
        </div>

        <div className="lg:col-span-2">
          <Input
            type="date"
            aria-label="Fecha hasta"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
          />
        </div>

        <div className="flex items-center justify-end lg:col-span-1">
          {hasActiveFilters ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearFilters}
              title="Limpiar filtros"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span className="lg:sr-only">Limpiar</span>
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
          <span className="flex-1">{successNotice}</span>
          <button
            type="button"
            onClick={() => setSuccessNotice(null)}
            aria-label="Cerrar aviso"
            className="rounded p-0.5 hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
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

      {/* Tabla operativa de pedidos */}
      <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                <th className="px-4 py-3">Pedido</th>
                <th className="px-4 py-3">Cliente y domicilio</th>
                <th className="px-4 py-3">Productos</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3">Motorizado / Tiempo</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {loading && orders.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-10 text-center text-sm text-[var(--text-secondary)]"
                  >
                    Cargando pedidos...
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-10 text-center text-sm text-[var(--text-secondary)]"
                  >
                    {hasActiveFilters
                      ? 'No se encontraron pedidos con los filtros aplicados.'
                      : 'Todavía no hay pedidos registrados.'}
                  </td>
                </tr>
              ) : (
                orders.map((order) => {
                  const canApproveThis =
                    canApprove && order.status === 'PENDING_APPROVAL';
                  const canAssignThis =
                    canAssign &&
                    (order.status === 'APPROVED' || order.status === 'FAILED');
                  const canReassignThis =
                    canReassign &&
                    Boolean(order.activeDelivery) &&
                    (order.status === 'ASSIGNED' ||
                      order.status === 'IN_TRANSIT');
                  const canCancelThis =
                    canCancel &&
                    order.status !== 'DELIVERED' &&
                    order.status !== 'CANCELLED';

                  return (
                    <tr
                      key={order.id}
                      data-testid={`order-row-${order.orderNumber}`}
                      className="align-top transition-colors hover:bg-[var(--surface-subtle)]/70"
                    >
                      <td className="px-4 py-3.5">
                        <Link
                          href={`/orders/${order.id}`}
                          className="cge-num font-bold text-[var(--primary)] hover:underline"
                        >
                          {order.orderNumber}
                        </Link>
                        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                          {formatOperationalDateTime(order.createdAt)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
                          {ORDER_CHANNEL_LABELS[order.sourceChannel]}
                        </p>
                      </td>

                      <td className="max-w-[260px] px-4 py-3.5">
                        <p className="font-semibold text-[var(--foreground)]">
                          {order.customer.snapshotName}
                        </p>
                        <p className="mt-0.5 text-xs text-[var(--foreground)]">
                          {order.location.neighborhoodName
                            ? `${order.location.neighborhoodName} · `
                            : ''}
                          {order.location.primaryAddress}
                        </p>
                        {order.location.additionalReferences ? (
                          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                            Ref: {order.location.additionalReferences}
                          </p>
                        ) : null}
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="space-y-1.5">
                          {order.items.map((item) => (
                            <div
                              key={item.id}
                              className="flex flex-wrap items-center gap-1.5 text-xs"
                            >
                              <span className="cge-num font-bold text-[var(--foreground)]">
                                {item.quantity}×
                              </span>
                              <CylinderBrandChip
                                brandName={item.brandName ?? item.categoryName}
                                sizeLabel={item.sizeLabel}
                                colorHex={item.brandColorHex}
                                className="py-0.5 text-xs"
                              />
                              <span className="text-[11px] text-[var(--text-secondary)]">
                                {SALE_MODE_LABELS[item.fulfillmentMode]}
                              </span>
                            </div>
                          ))}
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        <span className="cge-num whitespace-nowrap font-bold text-[var(--foreground)]">
                          {formatNio(order.totalNio)}
                        </span>
                        <p className="cge-num mt-0.5 text-[11px] text-[var(--muted-foreground)]">
                          {order.cylinderLoad} cil.
                        </p>
                        {(() => {
                          const pay = getExpectedPaymentDispatchSummary(order);
                          if (!pay) return null;
                          return (
                            <p
                              title={
                                pay.tenderLabel
                                  ? `Paga con ${pay.tenderLabel}`
                                  : undefined
                              }
                              className={cn(
                                'mt-1 text-[11px] font-semibold whitespace-nowrap',
                                pay.kind === 'change'
                                  ? 'cge-num text-[var(--primary)]'
                                  : pay.kind === 'pos'
                                    ? 'text-[var(--status-info-text)]'
                                    : pay.kind === 'exact'
                                      ? 'text-[var(--status-success-text)]'
                                      : 'text-[var(--text-secondary)]',
                              )}
                            >
                              {pay.shortLabel}
                            </p>
                          );
                        })()}
                      </td>

                      <td className="px-4 py-3.5">
                        <OrderStatusBadge status={order.status} compact />
                      </td>

                      <td className="px-4 py-3.5 text-xs">
                        {order.activeDelivery ? (
                          <div className="space-y-1">
                            {order.activeDelivery.participants.map((p) => (
                              <p
                                key={p.id}
                                className="font-medium text-[var(--foreground)]"
                              >
                                {p.fullName}{' '}
                                <span className="text-[var(--text-secondary)]">
                                  ({PARTICIPANT_ROLE_LABELS[p.participantRole]})
                                </span>
                              </p>
                            ))}
                            {order.status === 'DELIVERED' ? (
                              <p className="cge-num text-[11px] text-[var(--status-success-text)]">
                                Total:{' '}
                                {formatDurationSeconds(
                                  order.assignedToDeliveredSeconds,
                                )}
                              </p>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-[var(--muted-foreground)]">
                            Sin asignar
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {canApproveThis ? (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => void handleApproveOrder(order)}
                              disabled={approvingOrderId === order.id}
                              data-testid={`approve-order-${order.orderNumber}`}
                            >
                              <CheckCircle2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>
                                {approvingOrderId === order.id
                                  ? 'Aprobando...'
                                  : 'Aprobar'}
                              </span>
                            </Button>
                          ) : null}

                          {canAssignThis ? (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() =>
                                setAssignModal({ mode: 'assign', order })
                              }
                              data-testid={`assign-order-${order.orderNumber}`}
                            >
                              <Truck
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>Asignar</span>
                            </Button>
                          ) : null}

                          {canReassignThis ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setAssignModal({ mode: 'reassign', order })
                              }
                              data-testid={`reassign-order-${order.orderNumber}`}
                            >
                              <Truck
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>Reasignar</span>
                            </Button>
                          ) : null}

                          <Link
                            href={`/orders/${order.id}`}
                            className={buttonVariants({
                              variant: 'outline',
                              size: 'sm',
                            })}
                            data-testid={`view-order-${order.orderNumber}`}
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Ver</span>
                          </Link>

                          {canCancelThis ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => setCancellingOrder(order)}
                              aria-label={`Cancelar pedido ${order.orderNumber}`}
                              data-testid={`cancel-order-${order.orderNumber}`}
                              className="text-[var(--status-danger-text)] hover:bg-[var(--status-danger-bg)]"
                            >
                              <XCircle
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>Cancelar</span>
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Paginación */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-4 py-3 text-xs text-[var(--text-secondary)]">
          <span>
            Mostrando{' '}
            <strong className="cge-num text-[var(--foreground)]">
              {orders.length}
            </strong>{' '}
            de{' '}
            <strong className="cge-num text-[var(--foreground)]">
              {meta.total}
            </strong>{' '}
            pedidos
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={meta.page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Anterior
            </Button>
            <span className="cge-num font-semibold text-[var(--foreground)]">
              Página {meta.page} de {Math.max(1, meta.totalPages)}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={meta.page >= meta.totalPages || loading}
              onClick={() => setPage((p) => p + 1)}
            >
              Siguiente
            </Button>
          </div>
        </div>
      </div>

      {/* Modales blindados bajo demanda */}
      {assignModal ? (
        <AssignDeliveryModal
          open={Boolean(assignModal)}
          mode={assignModal.mode}
          order={assignModal.order}
          establishmentId={establishmentId}
          onClose={() => setAssignModal(null)}
          onSuccess={(delivery) => {
            setAssignModal(null);
            setSuccessNotice(
              `Despacho actualizado para ${delivery.orderNumber}.`,
            );
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}

      {cancellingOrder ? (
        <CancelOrderModal
          open={Boolean(cancellingOrder)}
          order={cancellingOrder}
          establishmentId={establishmentId}
          onClose={() => setCancellingOrder(null)}
          onSuccess={(updated) => {
            setCancellingOrder(null);
            setSuccessNotice(`Pedido ${updated.orderNumber} cancelado.`);
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}
    </div>
  );
}
