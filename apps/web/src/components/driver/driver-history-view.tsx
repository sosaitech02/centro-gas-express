'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Package,
  RefreshCw,
} from 'lucide-react';
import {
  CylinderBrandChip,
  DeliveryStatusBadge,
} from '@/components/orders/order-presentation';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { deliveriesApi } from '@/lib/api/client';
import { getHumanErrorMessage, isAbortError } from '@/lib/api/error-messages';
import type {
  DeliveryDetailItem,
  DriverMyDeliveriesSummary,
} from '@/lib/api/types';
import { useSession } from '@/lib/auth/session-context';
import {
  formatDurationSeconds,
  formatOperationalDateTime,
  getManaguaTodayIso,
} from '@/lib/format/dates';
import { formatNio } from '@/lib/format/numbers';
import { cn } from '@/lib/utils';

type PeriodFilter = 'today' | '7d' | '30d' | 'all';

function subtractDaysFromIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map((n) => Number.parseInt(n, 10));
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

const PERIOD_OPTIONS: Array<{ value: PeriodFilter; label: string }> = [
  { value: 'today', label: 'Hoy' },
  { value: '7d', label: '7 días' },
  { value: '30d', label: '30 días' },
  { value: 'all', label: 'Todo' },
];

/**
 * SCR-20 — Mi Historial y Conteos del Motorizado.
 * Muestra entregas completadas, cilindros entregados, ambas duraciones por separado
 * y el resumen real de comisiones propias del motorizado (sin exponer datos ajenos).
 */
export function DriverHistoryView() {
  const { activeEstablishment } = useSession();
  const establishmentId = activeEstablishment?.id ?? null;

  const [period, setPeriod] = React.useState<PeriodFilter>('all');
  const [deliveries, setDeliveries] = React.useState<DeliveryDetailItem[]>([]);
  const [summary, setSummary] = React.useState<DriverMyDeliveriesSummary | null>(
    null,
  );
  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);

  React.useEffect(() => {
    if (!establishmentId) return;
    const controller = new AbortController();
    setLoading(true);
    setErrorMsg(null);

    const today = getManaguaTodayIso();
    let dateFrom: string | undefined;
    let dateTo: string | undefined;

    if (period === 'today') {
      dateFrom = today;
      dateTo = today;
    } else if (period === '7d') {
      dateFrom = subtractDaysFromIso(today, 6);
      dateTo = today;
    } else if (period === '30d') {
      dateFrom = subtractDaysFromIso(today, 29);
      dateTo = today;
    }

    void deliveriesApi
      .listMy(
        {
          scope: 'completed',
          dateFrom,
          dateTo,
          limit: 30,
        },
        { establishmentId, signal: controller.signal },
      )
      .then((res) => {
        if (controller.signal.aborted) return;
        setDeliveries(res.data);
        setSummary(res.summary);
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
  }, [establishmentId, period, refreshTick]);

  return (
    <div className="space-y-4">
      {/* Encabezado */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="font-heading text-xl font-bold text-[var(--foreground)]">
            Mi Historial y Conteos
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Resumen de tus entregas completadas y tiempos de recorrido.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setRefreshTick((t) => t + 1)}
          disabled={loading}
          className="h-11 px-3"
        >
          <RefreshCw
            className={cn('h-4 w-4', loading && 'animate-spin')}
            aria-hidden="true"
          />
          <span>Actualizar</span>
        </Button>
      </div>

      {/* Filtros de periodo */}
      <div className="grid grid-cols-4 gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-1.5">
        {PERIOD_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => setPeriod(opt.value)}
            data-testid={`history-period-${opt.value}`}
            className={cn(
              'min-h-[40px] rounded-lg px-2 text-xs font-semibold transition-colors',
              period === opt.value
                ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]',
            )}
          >
            {opt.label}
          </button>
        ))}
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

      {/* Tarjetas de conteo operativo */}
      <div className="grid grid-cols-2 gap-3">
        <Card className="border-[1.5px]">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
              <CheckCircle2
                className="h-3.5 w-3.5 text-[var(--status-success-text)]"
                aria-hidden="true"
              />
              <span>Entregas completadas</span>
            </div>
            <p
              data-testid="driver-history-completed-count"
              className="cge-num mt-1.5 text-2xl font-bold text-[var(--foreground)]"
            >
              {summary?.completedDeliveriesCount ?? 0}
            </p>
          </CardContent>
        </Card>

        <Card className="border-[1.5px]">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
              <Package
                className="h-3.5 w-3.5 text-[var(--primary)]"
                aria-hidden="true"
              />
              <span>Cilindros entregados</span>
            </div>
            <p
              data-testid="driver-history-cylinders-count"
              className="cge-num mt-1.5 text-2xl font-bold text-[var(--primary)]"
            >
              {summary?.deliveredCylindersCount ?? 0}
            </p>
          </CardContent>
        </Card>

        <Card className="border-[1.5px]">
          <CardContent className="p-3.5">
            <p className="text-[11px] font-medium leading-4 text-[var(--text-secondary)]">
              Promedio desde asignación
            </p>
            <p className="cge-num mt-1 text-base font-bold text-[var(--foreground)]">
              {formatDurationSeconds(summary?.avgTotalDurationSeconds)}
            </p>
          </CardContent>
        </Card>

        <Card className="border-[1.5px]">
          <CardContent className="p-3.5">
            <p className="text-[11px] font-medium leading-4 text-[var(--text-secondary)]">
              Promedio en recorrido
            </p>
            <p className="cge-num mt-1 text-base font-bold text-[var(--foreground)]">
              {formatDurationSeconds(summary?.avgTransitDurationSeconds)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Resumen real de comisiones propias del motorizado */}
      <Card
        data-testid="driver-history-commissions-card"
        className="border-[1.5px] border-[var(--primary)]/25 bg-[var(--card)]"
      >
        <CardContent className="space-y-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--foreground)]">
              <Award
                className="h-4 w-4 text-[var(--primary)]"
                aria-hidden="true"
              />
              <span>Mis comisiones en este período</span>
            </div>
            <span
              data-testid="driver-history-total-commission"
              className="cge-num whitespace-nowrap text-base font-bold text-[var(--primary)]"
            >
              {formatNio(summary?.totalCommissionNio ?? '0.00')}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 border-t border-[var(--border-subtle)] pt-2.5 text-xs">
            <div className="rounded-lg bg-[var(--surface-subtle)] px-3 py-2">
              <span className="block text-[11px] text-[var(--text-secondary)]">
                Pendientes de liquidar
              </span>
              <span
                data-testid="driver-history-pending-commission"
                className="cge-num mt-0.5 block whitespace-nowrap text-sm font-bold text-[var(--foreground)]"
              >
                {formatNio(summary?.pendingCommissionNio ?? '0.00')}
              </span>
            </div>
            <div className="rounded-lg bg-[var(--surface-subtle)] px-3 py-2">
              <span className="block text-[11px] text-[var(--text-secondary)]">
                Liquidadas
              </span>
              <span
                data-testid="driver-history-settled-commission"
                className="cge-num mt-0.5 block whitespace-nowrap text-sm font-bold text-[var(--status-success-text)]"
              >
                {formatNio(summary?.settledCommissionNio ?? '0.00')}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Lista de entregas cerradas */}
      {loading && deliveries.length === 0 ? (
        <Card className="border-[1.5px]">
          <CardContent className="py-10 text-center text-sm text-[var(--text-secondary)]">
            Cargando historial de entregas...
          </CardContent>
        </Card>
      ) : deliveries.length === 0 ? (
        <Card className="border-[1.5px]">
          <CardContent className="space-y-2 py-10 text-center">
            <Clock
              className="mx-auto h-8 w-8 text-[var(--muted-foreground)]"
              aria-hidden="true"
            />
            <p className="text-base font-semibold text-[var(--foreground)]">
              Sin entregas completadas en este periodo
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              Prueba seleccionando otro periodo arriba para consultar entregas anteriores.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {deliveries.map((delivery) => (
            <Card
              key={delivery.id}
              data-testid={`driver-history-item-${delivery.orderNumber}`}
              className="border-[1.5px]"
            >
              <CardContent className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link
                        href={`/driver/deliveries/${delivery.id}`}
                        className="cge-num text-base font-bold text-[var(--primary)] hover:underline"
                      >
                        {delivery.orderNumber}
                      </Link>
                      {delivery.deliveryType === 'DAMAGED_REPLACEMENT' ? (
                        <Badge variant="warning">Reposición</Badge>
                      ) : null}
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {delivery.deliveredAt
                        ? formatOperationalDateTime(delivery.deliveredAt)
                        : formatOperationalDateTime(delivery.updatedAt)}
                    </p>
                  </div>
                  <DeliveryStatusBadge status={delivery.status} />
                </div>

                <div className="text-xs text-[var(--foreground)]">
                  <p className="font-semibold">{delivery.customer.fullName}</p>
                  <p className="text-[var(--text-secondary)]">
                    {delivery.location.neighborhoodName
                      ? `${delivery.location.neighborhoodName} · `
                      : ''}
                    {delivery.location.primaryAddress}
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {delivery.items.map((item) => (
                    <span
                      key={item.id}
                      className="inline-flex items-center gap-1 text-xs"
                    >
                      <span className="cge-num font-bold">
                        {item.quantity}×
                      </span>
                      <CylinderBrandChip
                        brandName={item.brandName ?? item.productName}
                        sizeLabel={item.sizeLabel}
                        colorHex={item.brandColorHex}
                        className="py-0 text-xs"
                      />
                    </span>
                  ))}
                </div>

                {delivery.status === 'DELIVERED' ? (
                  <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-2.5 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="block text-[11px] text-[var(--text-secondary)]">
                          Desde asignación hasta entrega
                        </span>
                        <span className="cge-num font-bold text-[var(--foreground)]">
                          {formatDurationSeconds(
                            delivery.assignedToDeliveredSeconds,
                          )}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[11px] text-[var(--text-secondary)]">
                          Desde inicio de recorrido hasta entrega
                        </span>
                        <span className="cge-num font-bold text-[var(--foreground)]">
                          {formatDurationSeconds(
                            delivery.inTransitToDeliveredSeconds,
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-lg bg-[var(--surface-subtle)] px-3 py-2">
                      <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                        Comisión de esta entrega
                      </span>
                      {delivery.deliveryType === 'DAMAGED_REPLACEMENT' ? (
                        <Badge variant="neutral">Sin comisión</Badge>
                      ) : delivery.myCommission ? (
                        <div className="flex items-center gap-1.5">
                          <span className="cge-num whitespace-nowrap font-bold text-[var(--foreground)]">
                            {formatNio(delivery.myCommission.amountNio)}
                          </span>
                          <Badge
                            variant={
                              delivery.myCommission.status === 'SETTLED'
                                ? 'success'
                                : 'info'
                            }
                          >
                            {delivery.myCommission.status === 'SETTLED'
                              ? 'Liquidada'
                              : 'Pendiente'}
                          </Badge>
                        </div>
                      ) : (
                        <Badge variant="neutral">Sin comisión</Badge>
                      )}
                    </div>
                  </div>
                ) : delivery.failureReason ? (
                  <p className="rounded bg-[var(--status-danger-bg)] px-2.5 py-1.5 text-xs text-[var(--status-danger-text)]">
                    Incidencia: {delivery.failureReason}
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
