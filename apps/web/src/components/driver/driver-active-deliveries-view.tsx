'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ChevronRight,
  MapPin,
  Package,
  RefreshCw,
  Truck,
} from 'lucide-react';
import {
  CylinderBrandChip,
  DeliveryStatusBadge,
  getExpectedPaymentDispatchSummary,
  SALE_MODE_LABELS,
} from '@/components/orders/order-presentation';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { deliveriesApi } from '@/lib/api/client';
import { getHumanErrorMessage, isAbortError } from '@/lib/api/error-messages';
import type {
  DeliveryDetailItem,
  DriverMyDeliveriesSummary,
} from '@/lib/api/types';
import { useSession } from '@/lib/auth/session-context';
import { formatOperationalDateTime } from '@/lib/format/dates';
import { formatNio } from '@/lib/format/numbers';
import { cn } from '@/lib/utils';

/**
 * SCR-18 — Mis Pedidos Asignados (Motorizado).
 * Tarjetas táctiles de alto contraste solar con navegación de 1 toque al detalle de entrega.
 */
export function DriverActiveDeliveriesView() {
  const { activeEstablishment } = useSession();
  const establishmentId = activeEstablishment?.id ?? null;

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

    void deliveriesApi
      .listMy(
        { scope: 'active', limit: 30 },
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
  }, [establishmentId, refreshTick]);

  const activeCylinders = React.useMemo(
    () => deliveries.reduce((sum, item) => sum + item.cylinderLoad, 0),
    [deliveries],
  );

  return (
    <div className="space-y-4">
      {/* Encabezado táctil y botón de recarga */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="font-heading text-xl font-bold text-[var(--foreground)]">
            Mis Pedidos Asignados
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            {summary?.motoCylinderCapacity !== null &&
            summary?.motoCylinderCapacity !== undefined ? (
              <>
                Carga actual en moto:{' '}
                <strong className="cge-num text-[var(--foreground)]">
                  {activeCylinders}/{summary.motoCylinderCapacity} cil.
                </strong>
              </>
            ) : (
              <>
                Entregas activas:{' '}
                <strong className="cge-num text-[var(--foreground)]">
                  {deliveries.length}
                </strong>
              </>
            )}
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

      {errorMsg ? (
        <Alert variant="danger">
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{errorMsg}</span>
        </Alert>
      ) : null}

      {loading && deliveries.length === 0 ? (
        <Card className="border-[1.5px]">
          <CardContent className="py-10 text-center text-sm text-[var(--text-secondary)]">
            Buscando tus entregas asignadas...
          </CardContent>
        </Card>
      ) : deliveries.length === 0 ? (
        <Card className="border-[1.5px]">
          <CardContent className="space-y-2 py-10 text-center">
            <Truck
              className="mx-auto h-9 w-9 text-[var(--muted-foreground)]"
              aria-hidden="true"
            />
            <p className="text-base font-semibold text-[var(--foreground)]">
              No tienes entregas pendientes
            </p>
            <p className="text-sm text-[var(--text-secondary)]">
              Cuando oficina te asigne un pedido aparecerá aquí de inmediato.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3.5">
          {deliveries.map((delivery) => {
            const isReplacement =
              delivery.deliveryType === 'DAMAGED_REPLACEMENT';
            return (
            <Card
              key={delivery.id}
              data-testid={`driver-delivery-card-${delivery.orderNumber}`}
              className="border-[1.5px]"
            >
              <CardContent className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="cge-num text-base font-bold text-[var(--foreground)]">
                        {delivery.orderNumber}
                      </p>
                      {isReplacement ? (
                        <Badge variant="warning">Reposición por fuga/daño</Badge>
                      ) : null}
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Asignado: {formatOperationalDateTime(delivery.assignedAt)}
                    </p>
                  </div>
                  <DeliveryStatusBadge status={delivery.status} />
                </div>

                {/* Dirección principal y referencia en contraste alto */}
                <div className="space-y-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
                  <div className="flex items-start gap-2">
                    <MapPin
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      {delivery.location.neighborhoodName ? (
                        <p className="text-xs font-bold uppercase tracking-wide text-[var(--primary)]">
                          {delivery.location.neighborhoodName}
                        </p>
                      ) : null}
                      <p className="text-base font-semibold leading-5 text-[var(--foreground)]">
                        {delivery.location.primaryAddress}
                      </p>
                      {delivery.location.additionalReferences ? (
                        <p className="mt-1 text-sm text-[var(--text-secondary)]">
                          Ref: {delivery.location.additionalReferences}
                        </p>
                      ) : null}
                    </div>
                  </div>
                </div>

                {/* Productos y cliente */}
                <div className="space-y-2">
                  <p className="text-sm font-medium text-[var(--foreground)]">
                    Cliente: {delivery.customer.fullName}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {isReplacement &&
                    delivery.replacementItems &&
                    delivery.replacementItems.length > 0
                      ? delivery.replacementItems.map((item) => (
                          <div
                            key={item.productId}
                            className="flex items-center gap-1.5 rounded-md bg-[var(--surface-subtle)] px-2 py-1 text-xs"
                          >
                            <Package
                              className="h-3.5 w-3.5 text-[var(--primary)]"
                              aria-hidden="true"
                            />
                            <span className="cge-num font-bold">
                              {item.quantity}×
                            </span>
                            <CylinderBrandChip
                              brandName={item.brandName ?? item.productName}
                              sizeLabel={item.sizeLabel}
                              colorHex={item.brandColorHex}
                              className="py-0 text-xs"
                            />
                            <span className="text-[var(--text-secondary)]">
                              Retirar defectuoso
                            </span>
                          </div>
                        ))
                      : delivery.items.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center gap-1.5 rounded-md bg-[var(--surface-subtle)] px-2 py-1 text-xs"
                          >
                            <Package
                              className="h-3.5 w-3.5 text-[var(--primary)]"
                              aria-hidden="true"
                            />
                            <span className="cge-num font-bold">
                              {item.quantity}×
                            </span>
                            <CylinderBrandChip
                              brandName={item.brandName ?? item.productName}
                              sizeLabel={item.sizeLabel}
                              colorHex={item.brandColorHex}
                              className="py-0 text-xs"
                            />
                            <span className="text-[var(--text-secondary)]">
                              {SALE_MODE_LABELS[item.fulfillmentMode]}
                            </span>
                          </div>
                        ))}
                  </div>
                </div>

                {/* Pie táctil con monto, cambio/POS previsto y apertura de entrega */}
                <div className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3">
                  <div className="min-w-0">
                    {isReplacement ? (
                      <>
                        <span className="block text-[11px] font-medium uppercase text-[var(--muted-foreground)]">
                          Cobro en entrega
                        </span>
                        <span className="text-sm font-bold text-[var(--status-info-text)]">
                          Sin cobro adicional
                        </span>
                        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                          Retirar cilindro con fuga o daño
                        </p>
                      </>
                    ) : (
                      <>
                        <span className="block text-[11px] font-medium uppercase text-[var(--muted-foreground)]">
                          Monto a cobrar
                        </span>
                        <span className="cge-num text-base font-bold text-[var(--foreground)]">
                          {formatNio(delivery.totalNio)}
                        </span>
                        {(() => {
                          const pay =
                            getExpectedPaymentDispatchSummary(delivery);
                          if (!pay) return null;
                          return (
                            <p
                              data-testid={`driver-card-payment-hint-${delivery.orderNumber}`}
                              className={cn(
                                'mt-0.5 text-xs font-bold',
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
                      </>
                    )}
                  </div>
                  <Link
                    href={`/driver/deliveries/${delivery.id}`}
                    data-testid={`open-delivery-${delivery.orderNumber}`}
                    className={cn(
                      buttonVariants({ size: 'default' }),
                      'min-h-[48px] px-4 text-sm',
                    )}
                  >
                    <span>Abrir entrega</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </CardContent>
            </Card>
          );
          })}
        </div>
      )}
    </div>
  );
}
