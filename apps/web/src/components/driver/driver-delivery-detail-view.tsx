'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  CheckCircle2,
  CreditCard,
  MapPin,
  Navigation,
  Package,
  Phone,
  Users,
} from 'lucide-react';
import { formatNiPhoneDisplay } from '@/components/customers/customer-modals';
import {
  CylinderBrandChip,
  DeliveryStatusBadge,
  formatExpectedTenderAmount,
  isPosPaymentMethod,
  PARTICIPANT_ROLE_LABELS,
  PAYMENT_METHOD_LABELS,
  SALE_MODE_LABELS,
} from '@/components/orders/order-presentation';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  createClientIdempotencyKey,
  deliveriesApi,
} from '@/lib/api/client';
import { getHumanErrorMessage, isAbortError } from '@/lib/api/error-messages';
import type { DeliveryDetailItem } from '@/lib/api/types';
import { useSession } from '@/lib/auth/session-context';
import {
  formatDurationSeconds,
  formatOperationalDateTime,
} from '@/lib/format/dates';
import { formatExchangeRate, formatNio } from '@/lib/format/numbers';
import { cn } from '@/lib/utils';

const ConfirmDeliveryModal = dynamic(
  () => import('./driver-incident-modal').then((m) => m.ConfirmDeliveryModal),
  { ssr: false },
);

const ReportIncidentModal = dynamic(
  () => import('./driver-incident-modal').then((m) => m.ReportIncidentModal),
  { ssr: false },
);

/**
 * SCR-19 — Detalle de Entrega para el Motorizado.
 * Dirección principal y referencias separadas de alta legibilidad solar,
 * enlace directo tel:, y botones táctiles de pulgar >= 48px.
 */
export function DriverDeliveryDetailView({
  deliveryId,
}: {
  deliveryId: string;
}) {
  const { activeEstablishment } = useSession();
  const establishmentId = activeEstablishment?.id ?? null;

  const [delivery, setDelivery] = React.useState<DeliveryDetailItem | null>(
    null,
  );
  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [successNotice, setSuccessNotice] = React.useState<string | null>(null);
  const [startingTransit, setStartingTransit] = React.useState(false);

  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [incidentOpen, setIncidentOpen] = React.useState(false);

  // Asegura que los banners de éxito/error queden siempre completamente visibles debajo del header fijo
  React.useEffect(() => {
    if (!successNotice && !errorMsg) return;
    if (typeof window === 'undefined') return;
    window.scrollTo({ top: 0, behavior: 'auto' });
    const rafId = window.requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: 'auto' });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [successNotice, errorMsg]);

  React.useEffect(() => {
    if (!establishmentId || !deliveryId) return;
    const controller = new AbortController();
    setLoading(true);
    setErrorMsg(null);

    void deliveriesApi
      .getById(deliveryId, { establishmentId, signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          setDelivery(res.data);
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
  }, [establishmentId, deliveryId]);

  async function handleStartTransit() {
    if (!delivery || !establishmentId || startingTransit) return;
    setStartingTransit(true);
    setErrorMsg(null);
    setSuccessNotice(null);
    try {
      const res = await deliveriesApi.transition(
        delivery.id,
        { toStatus: 'IN_TRANSIT' },
        {
          establishmentId,
          idempotencyKey: createClientIdempotencyKey('delivery-transit'),
        },
      );
      setDelivery(res.data);
      setSuccessNotice('Recorrido iniciado. El pedido ahora está En camino.');
    } catch (err) {
      setErrorMsg(getHumanErrorMessage(err));
    } finally {
      setStartingTransit(false);
    }
  }

  if (loading && !delivery) {
    return (
      <div className="space-y-4">
        <Link
          href="/driver"
          className={cn(buttonVariants({ variant: 'outline' }), 'min-h-[44px]')}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Mis Pedidos</span>
        </Link>
        <Card className="border-[1.5px]">
          <CardContent className="py-10 text-center text-sm text-[var(--text-secondary)]">
            Cargando detalle de la entrega...
          </CardContent>
        </Card>
      </div>
    );
  }

  if (errorMsg && !delivery) {
    return (
      <div className="space-y-4">
        <Link
          href="/driver"
          className={cn(buttonVariants({ variant: 'outline' }), 'min-h-[44px]')}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Mis Pedidos</span>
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

  if (!delivery) return null;

  const isAssigned = delivery.status === 'ASSIGNED';
  const isInTransit = delivery.status === 'IN_TRANSIT';
  const isDelivered = delivery.status === 'DELIVERED';
  const isFailed = delivery.status === 'FAILED';
  const isReplacement = delivery.deliveryType === 'DAMAGED_REPLACEMENT';

  return (
    <div className="space-y-3">
      {/* Navegación superior */}
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/driver"
          className={cn(
            buttonVariants({ variant: 'outline', size: 'sm' }),
            'min-h-[44px] px-3',
          )}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Mis Pedidos</span>
        </Link>

        <DeliveryStatusBadge status={delivery.status} />
      </div>

      {/* Número de pedido y monto */}
      <div className="flex items-baseline justify-between gap-2">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h1 className="cge-num font-heading text-xl font-bold text-[var(--foreground)]">
              {delivery.orderNumber}
            </h1>
            {isReplacement ? (
              <Badge variant="warning" data-testid="driver-replacement-badge">
                Reposición por fuga/daño
              </Badge>
            ) : null}
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Asignado: {formatOperationalDateTime(delivery.assignedAt)}
          </p>
        </div>
        <div className="text-right">
          {isReplacement ? (
            <>
              <span className="block text-[11px] font-medium uppercase text-[var(--muted-foreground)]">
                Cobro
              </span>
              <span className="text-sm font-bold text-[var(--status-info-text)]">
                Sin cobro adicional
              </span>
            </>
          ) : (
            <>
              <span className="block text-[11px] font-medium uppercase text-[var(--muted-foreground)]">
                Total pedido
              </span>
              <span className="cge-num text-xl font-bold text-[var(--primary)]">
                {formatNio(delivery.totalNio)}
              </span>
            </>
          )}
        </div>
      </div>

      {isReplacement ? (
        <Alert variant="warning" data-testid="driver-replacement-alert">
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>
            <strong>Reposición sin cobro adicional:</strong> entrega el cilindro
            lleno en buen estado y retira el cilindro defectuoso para entregarlo
            en bodega.
          </span>
        </Alert>
      ) : null}

      {successNotice ? (
        <Alert
          variant="success"
          data-testid="driver-delivery-success-banner"
          className="scroll-mt-20"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{successNotice}</span>
        </Alert>
      ) : null}

      {errorMsg ? (
        <Alert
          variant="danger"
          data-testid="driver-delivery-error-banner"
          className="scroll-mt-20"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{errorMsg}</span>
        </Alert>
      ) : null}

      {/* Bloque 1: Dirección principal (separada) */}
      <Card className="border-[1.5px]" data-testid="driver-primary-address-card">
        <CardContent className="space-y-1.5 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--primary)]">
              <MapPin className="h-4 w-4" aria-hidden="true" />
              Dirección principal
            </span>
            {delivery.location.neighborhoodName ? (
              <span className="rounded-md bg-[var(--primary-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--primary)]">
                {delivery.location.neighborhoodName}
              </span>
            ) : null}
          </div>
          <p className="text-base font-bold leading-6 text-[var(--foreground)]">
            {delivery.location.primaryAddress}
          </p>
        </CardContent>
      </Card>

      {/* Bloque 2: Referencias adicionales (separadas explícitamente) */}
      <Card
        className="border-[1.5px]"
        data-testid="driver-additional-references-card"
      >
        <CardContent className="space-y-1 p-3.5">
          <span className="block text-xs font-bold uppercase tracking-wide text-[var(--muted-foreground)]">
            Referencias adicionales
          </span>
          <p className="text-base leading-6 text-[var(--foreground)]">
            {delivery.location.additionalReferences ||
              'Sin referencias adicionales registradas.'}
          </p>
        </CardContent>
      </Card>

      {/* Cliente y llamada directa */}
      <Card className="border-[1.5px]">
        <CardContent className="space-y-2.5 p-3.5">
          <div>
            <span className="block text-xs font-bold uppercase tracking-wide text-[var(--muted-foreground)]">
              Cliente
            </span>
            <p className="mt-0.5 text-base font-semibold text-[var(--foreground)]">
              {delivery.customer.fullName}
            </p>
          </div>

          {delivery.customer.primaryPhone ? (
            <a
              href={`tel:${delivery.customer.primaryPhone}`}
              data-testid="driver-call-customer-link"
              className={cn(
                buttonVariants({ variant: 'outline', size: 'mobile' }),
                'justify-center gap-2 border-[var(--primary)] text-[var(--primary)]',
              )}
            >
              <Phone className="h-5 w-5" aria-hidden="true" />
              <span className="cge-num font-bold">
                Llamar: {formatNiPhoneDisplay(delivery.customer.primaryPhone)}
              </span>
            </a>
          ) : (
            <p className="text-sm text-[var(--text-secondary)]">
              Este cliente no tiene teléfono registrado.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Productos a entregar */}
      <Card className="border-[1.5px]">
        <CardContent className="space-y-2.5 p-3.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--muted-foreground)]">
              <Package className="h-4 w-4" aria-hidden="true" />
              Productos a entregar
            </span>
            <span className="cge-num text-xs font-semibold text-[var(--text-secondary)]">
              {delivery.cylinderLoad}{' '}
              {delivery.cylinderLoad === 1 ? 'cilindro' : 'cilindros'}
            </span>
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {isReplacement &&
            delivery.replacementItems &&
            delivery.replacementItems.length > 0
              ? delivery.replacementItems.map((item) => (
                  <div
                    key={item.productId}
                    className="space-y-1.5 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="cge-num text-base font-bold text-[var(--foreground)]">
                          {item.quantity}×
                        </span>
                        <CylinderBrandChip
                          brandName={item.brandName ?? item.productName}
                          sizeLabel={item.sizeLabel}
                          colorHex={item.brandColorHex}
                        />
                      </div>
                      <span className="text-xs font-semibold text-[var(--status-info-text)]">
                        Sin cobro
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {item.productName} ·{' '}
                      <strong className="text-[var(--foreground)]">
                        Reposición (retirar cilindro con fuga o daño)
                      </strong>
                    </p>
                  </div>
                ))
              : delivery.items.map((item) => (
                  <div
                    key={item.id}
                    className="space-y-1.5 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="cge-num text-base font-bold text-[var(--foreground)]">
                          {item.quantity}×
                        </span>
                        <CylinderBrandChip
                          brandName={item.brandName ?? item.productName}
                          sizeLabel={item.sizeLabel}
                          colorHex={item.brandColorHex}
                        />
                      </div>
                      <span className="cge-num text-sm font-bold text-[var(--foreground)]">
                        {formatNio(item.lineTotalNio)}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {item.productName} ·{' '}
                      <strong className="text-[var(--foreground)]">
                        {SALE_MODE_LABELS[item.fulfillmentMode]}
                      </strong>
                      {item.fulfillmentMode === 'EXCHANGE'
                        ? ' (recoger cilindro vacío)'
                        : ''}
                    </p>
                  </div>
                ))}
          </div>

          {delivery.participants.length > 1 ? (
            <div className="flex items-start gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2.5 text-xs text-[var(--text-secondary)]">
              <Users
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold text-[var(--foreground)]">
                  Entrega compartida
                </p>
                <p>
                  {delivery.participants
                    .map(
                      (p) =>
                        `${p.fullName} (${PARTICIPANT_ROLE_LABELS[p.participantRole]})`,
                    )
                    .join(' · ')}
                </p>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Cobro previsto y cambio a entregar (solo visible en entrega comercial con pago previsto) */}
      {!isReplacement && delivery.expectedPaymentMethod ? (
        <Card
          className="border-[1.5px] border-[var(--primary)]/40"
          data-testid="driver-expected-payment-card"
        >
          <CardContent className="space-y-2.5 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--primary)]">
                {isPosPaymentMethod(delivery.expectedPaymentMethod) ? (
                  <CreditCard className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Banknote className="h-4 w-4" aria-hidden="true" />
                )}
                Cobro previsto
              </span>
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                {PAYMENT_METHOD_LABELS[delivery.expectedPaymentMethod]}
              </span>
            </div>

            <div className="flex items-center justify-between text-sm">
              <span className="text-[var(--text-secondary)]">
                Total a cobrar
              </span>
              <span className="cge-num font-bold text-[var(--foreground)]">
                {formatNio(delivery.totalNio)}
              </span>
            </div>

            {isPosPaymentMethod(delivery.expectedPaymentMethod) ? (
              <div
                data-testid="driver-expected-pos-banner"
                className="rounded-lg border border-[var(--status-info-border)] bg-[var(--status-info-bg)] px-3 py-2.5 text-sm font-bold text-[var(--status-info-text)]"
              >
                Pago con tarjeta — Llevar datáfono POS
              </div>
            ) : (
              <>
                {delivery.expectedTenderAmount ? (
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[var(--text-secondary)]">
                      Cliente paga con
                    </span>
                    <span className="cge-num font-bold text-[var(--foreground)]">
                      {formatExpectedTenderAmount(
                        delivery.expectedPaymentMethod,
                        delivery.expectedTenderAmount,
                      )}
                    </span>
                  </div>
                ) : null}

                {delivery.expectedExchangeRateSnapshot ? (
                  <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                    <span>Tipo de cambio aplicado</span>
                    <span className="cge-num font-semibold">
                      {formatExchangeRate(delivery.expectedExchangeRateSnapshot)}
                    </span>
                  </div>
                ) : null}

                {delivery.expectedChangeNio !== null ? (
                  <div
                    data-testid="driver-expected-change-box"
                    className={cn(
                      'rounded-lg border px-3 py-2.5 text-sm font-bold',
                      delivery.expectedChangeNio === '0.00'
                        ? 'border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]'
                        : 'border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--primary)]',
                    )}
                  >
                    {delivery.expectedChangeNio === '0.00' ? (
                      <span>Pago exacto (sin cambio)</span>
                    ) : (
                      <span>
                        Cambio a entregar:{' '}
                        <span className="cge-num">
                          {formatNio(delivery.expectedChangeNio)}
                        </span>
                      </span>
                    )}
                  </div>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>
      ) : null}

      {/* Tiempos al completar entrega */}
      {isDelivered ? (
        <Card className="border-[1.5px] border-[var(--status-success-border)] bg-[var(--status-success-bg)]">
          <CardContent className="space-y-3 p-4">
            <div className="flex items-center gap-2 text-[var(--status-success-text)]">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              <p className="font-heading text-base font-bold">
                Entrega completada
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg bg-[var(--card)] p-3">
                <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                  Desde asignación hasta entrega
                </p>
                <p
                  data-testid="driver-delivered-duration-total"
                  className="cge-num mt-1 text-base font-bold text-[var(--foreground)]"
                >
                  {formatDurationSeconds(delivery.assignedToDeliveredSeconds)}
                </p>
              </div>
              <div className="rounded-lg bg-[var(--card)] p-3">
                <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                  Desde inicio de recorrido hasta entrega
                </p>
                <p
                  data-testid="driver-delivered-duration-transit"
                  className="cge-num mt-1 text-base font-bold text-[var(--foreground)]"
                >
                  {formatDurationSeconds(delivery.inTransitToDeliveredSeconds)}
                </p>
              </div>
            </div>
            <Link
              href="/driver/history"
              className={cn(
                buttonVariants({ variant: 'outline', size: 'mobile' }),
                'bg-[var(--card)]',
              )}
            >
              Ver en Mi Historial
            </Link>
          </CardContent>
        </Card>
      ) : null}

      {isFailed ? (
        <Alert variant="danger">
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold">Incidencia registrada</p>
            <p className="mt-0.5 text-sm">
              {delivery.failureReason || 'Entrega marcada con incidencia.'}
            </p>
          </div>
        </Alert>
      ) : null}

      {/* Botones táctiles grandes en zona de pulgar */}
      {isAssigned || isInTransit ? (
        <div className="space-y-2.5 pt-1">
          {isAssigned ? (
            <Button
              type="button"
              size="mobile"
              onClick={() => void handleStartTransit()}
              disabled={startingTransit}
              data-testid="driver-start-transit-btn"
            >
              <Navigation className="h-5 w-5" aria-hidden="true" />
              <span>
                {startingTransit ? 'Iniciando recorrido...' : 'Iniciar recorrido'}
              </span>
            </Button>
          ) : null}

          {isInTransit ? (
            <Button
              type="button"
              size="mobile"
              onClick={() => {
                setSuccessNotice(null);
                setErrorMsg(null);
                setConfirmOpen(true);
              }}
              data-testid="driver-confirm-delivery-btn"
            >
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              <span>Confirmar entrega</span>
            </Button>
          ) : null}

          <Button
            type="button"
            variant="outline"
            size="mobile"
            onClick={() => {
              setSuccessNotice(null);
              setErrorMsg(null);
              setIncidentOpen(true);
            }}
            data-testid="driver-report-incident-btn"
            className="border-[var(--status-danger-border)] text-[var(--status-danger-text)] hover:bg-[var(--status-danger-bg)]"
          >
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            <span>Reportar incidencia</span>
          </Button>
        </div>
      ) : null}

      {/* Modales blindados bajo demanda */}
      {confirmOpen ? (
        <ConfirmDeliveryModal
          open={confirmOpen}
          delivery={delivery}
          establishmentId={establishmentId}
          onClose={() => setConfirmOpen(false)}
          onSuccess={(updated) => {
            setConfirmOpen(false);
            setDelivery(updated);
            setSuccessNotice('Entrega confirmada correctamente.');
          }}
        />
      ) : null}

      {incidentOpen ? (
        <ReportIncidentModal
          open={incidentOpen}
          delivery={delivery}
          establishmentId={establishmentId}
          onClose={() => setIncidentOpen(false)}
          onSuccess={(updated) => {
            setIncidentOpen(false);
            setDelivery(updated);
            setSuccessNotice('Incidencia registrada y enviada a despacho.');
          }}
        />
      ) : null}
    </div>
  );
}
