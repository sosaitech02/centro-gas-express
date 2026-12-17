'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  Flame,
  History,
  PackageCheck,
  RefreshCw,
  Truck,
  Users,
} from 'lucide-react';
import {
  buildSuggestedNotesForDriver,
} from '@/components/inventory/custody-guidance';
import type { LoadCustodyPrefillItem } from '@/components/inventory/custody-modals';
import {
  CylinderBrandChip,
  DELIVERY_STATUS_META,
} from '@/components/orders/order-presentation';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { custodyApi, inventoryApi } from '@/lib/api/client';
import { getHumanErrorMessage, isAbortError } from '@/lib/api/error-messages';
import type {
  DriverCustodyMovementItem,
  DriverCustodySummaryItem,
  ProductBalanceRowItem,
  StockCondition,
} from '@/lib/api/types';
import { PERMISSIONS } from '@/lib/auth/permissions';
import { useSession } from '@/lib/auth/session-context';
import { formatOperationalDateTime } from '@/lib/format/dates';
import { cn } from '@/lib/utils';
import {
  CUSTODY_MOVEMENT_LABELS,
  STOCK_CONDITION_META,
  StockConditionBadge,
} from './inventory-presentation';

const LoadCustodyModal = dynamic(
  () => import('./custody-modals').then((m) => m.LoadCustodyModal),
  { ssr: false },
);
const ReturnCustodyModal = dynamic(
  () => import('./custody-modals').then((m) => m.ReturnCustodyModal),
  { ssr: false },
);

/**
 * SCR-12 — Custodia de Cilindros por Motorizado (/inventory/custody).
 * Visibilidad clara de Despacho ≠ Venta: llenos en moto, vacíos por entregar,
 * dañados/con fuga retirados e historial inmutable de custodia.
 */
export function DriverCustodyView() {
  const { activeEstablishment, hasPermission } = useSession();
  const establishmentId = activeEstablishment?.id ?? null;

  const canLoad = hasPermission(PERMISSIONS.INVENTORY_DISPATCH_LOAD);
  const canReturn = hasPermission(PERMISSIONS.INVENTORY_DISPATCH_RETURN);

  const [refreshTick, setRefreshTick] = React.useState(0);
  const [driverFilter, setDriverFilter] = React.useState('');
  const [conditionFilter, setConditionFilter] = React.useState<
    StockCondition | ''
  >('');
  const [movementsPage, setMovementsPage] = React.useState(1);

  const [drivers, setDrivers] = React.useState<DriverCustodySummaryItem[]>([]);
  const [allDrivers, setAllDrivers] = React.useState<
    DriverCustodySummaryItem[]
  >([]);
  const [products, setProducts] = React.useState<ProductBalanceRowItem[]>([]);
  const [summary, setSummary] = React.useState({
    totalFull: 0,
    totalEmpty: 0,
    totalDamagedLeak: 0,
    totalStandard: 0,
    driversWithCustodyCount: 0,
  });
  const [movements, setMovements] = React.useState<DriverCustodyMovementItem[]>(
    [],
  );
  const [movementsMeta, setMovementsMeta] = React.useState({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });

  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [successNotice, setSuccessNotice] = React.useState<string | null>(null);

  const [loadOpen, setLoadOpen] = React.useState(false);
  const [returnOpen, setReturnOpen] = React.useState(false);
  const [targetDriverId, setTargetDriverId] = React.useState<string | null>(
    null,
  );
  const [loadPrefillItems, setLoadPrefillItems] = React.useState<
    LoadCustodyPrefillItem[] | undefined
  >(undefined);
  const [loadPrefillNotes, setLoadPrefillNotes] = React.useState<
    string | undefined
  >(undefined);

  // Cargar catálogo de bodega y padrón sin filtros para los modales
  React.useEffect(() => {
    if (!establishmentId) return;
    const controller = new AbortController();

    void Promise.all([
      inventoryApi.listBalances(
        { limit: 100 },
        { establishmentId, signal: controller.signal },
      ),
      custodyApi.list(
        { movementsLimit: 1 },
        { establishmentId, signal: controller.signal },
      ),
    ])
      .then(([balRes, custRes]) => {
        if (controller.signal.aborted) return;
        setProducts(balRes.data);
        setAllDrivers(custRes.data);
      })
      .catch((err) => {
        if (isAbortError(err)) return;
      });

    return () => controller.abort();
  }, [establishmentId, refreshTick]);

  // Cargar vista filtrada de custodia y movimientos
  React.useEffect(() => {
    if (!establishmentId) return;
    const controller = new AbortController();
    setLoading(true);
    setErrorMsg(null);

    void custodyApi
      .list(
        {
          driverId: driverFilter || undefined,
          stockCondition: conditionFilter || undefined,
          movementsPage,
          movementsLimit: 15,
        },
        { establishmentId, signal: controller.signal },
      )
      .then((res) => {
        if (controller.signal.aborted) return;
        setDrivers(res.data);
        setSummary(res.summary);
        setMovements(res.movements.data);
        setMovementsMeta(res.movements.meta);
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
  }, [establishmentId, driverFilter, conditionFilter, movementsPage, refreshTick]);

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="flex flex-wrap items-start justify-between gap-4 xl:flex-nowrap">
        <div className="min-w-0 flex-1">
          <h1 className="font-heading text-2xl font-bold tracking-[-0.02em] text-[var(--foreground)]">
            Custodia de Motorizados
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Control de cilindros en ruta y retorno de vacíos, sobrantes o envases con fuga a bodega.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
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

          {canReturn ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="custody-open-return-btn"
              onClick={() => {
                setTargetDriverId(driverFilter || null);
                setReturnOpen(true);
              }}
            >
              <ArrowDownLeft className="h-4 w-4" aria-hidden="true" />
              <span>Recibir retorno en bodega</span>
            </Button>
          ) : null}

          {canLoad ? (
            <Button
              type="button"
              size="sm"
              data-testid="custody-open-load-btn"
              onClick={() => {
                setTargetDriverId(driverFilter || null);
                setLoadPrefillItems(undefined);
                setLoadPrefillNotes(undefined);
                setLoadOpen(true);
              }}
            >
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              <span>Entregar carga a motorizado</span>
            </Button>
          ) : null}
        </div>
      </div>

      {successNotice ? (
        <Alert variant="success" data-testid="custody-success-banner">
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

      {/* KPIs superiores */}
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="flex items-center justify-between gap-3 p-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                Llenos en moto
              </p>
              <p
                data-testid="custody-kpi-full"
                className="cge-num mt-1 font-heading text-2xl font-bold text-[var(--status-success-text)]"
              >
                {summary.totalFull}
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]">
              <Flame className="h-5 w-5" aria-hidden="true" />
            </span>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between gap-3 p-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                Vacíos por retornar
              </p>
              <p
                data-testid="custody-kpi-empty"
                className="cge-num mt-1 font-heading text-2xl font-bold text-[var(--foreground)]"
              >
                {summary.totalEmpty}
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--status-neutral-border)] bg-[var(--status-neutral-bg)] text-[var(--status-neutral-text)]">
              <CircleDashed className="h-5 w-5" aria-hidden="true" />
            </span>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between gap-3 p-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                Dañados / Con fuga en ruta
              </p>
              <p
                data-testid="custody-kpi-damaged"
                className="cge-num mt-1 font-heading text-2xl font-bold text-[var(--status-danger-text)]"
              >
                {summary.totalDamagedLeak}
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-text)]">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </span>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between gap-3 p-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                Motorizados con carga
              </p>
              <p className="cge-num mt-1 font-heading text-2xl font-bold text-[var(--primary)]">
                {summary.driversWithCustodyCount}
              </p>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Estándar en ruta:{' '}
                <span className="cge-num font-semibold text-[var(--foreground)]">
                  {summary.totalStandard}
                </span>
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--status-info-text)]">
              <Truck className="h-5 w-5" aria-hidden="true" />
            </span>
          </CardContent>
        </Card>
      </div>

      {/* Filtros */}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <Select
          aria-label="Filtrar por motorizado"
          value={driverFilter}
          onChange={(e) => {
            setDriverFilter(e.target.value);
            setMovementsPage(1);
          }}
        >
          <option value="">Todos los motorizados</option>
          {allDrivers.map((d) => (
            <option key={d.driverId} value={d.driverId}>
              {d.fullName} ({d.driverCode})
            </option>
          ))}
        </Select>

        <Select
          aria-label="Filtrar por condición"
          value={conditionFilter}
          onChange={(e) => {
            setConditionFilter(e.target.value as StockCondition | '');
            setMovementsPage(1);
          }}
        >
          <option value="">Todas las condiciones</option>
          <option value="FULL">{STOCK_CONDITION_META.FULL.pluralLabel}</option>
          <option value="EMPTY">{STOCK_CONDITION_META.EMPTY.pluralLabel}</option>
          <option value="DAMAGED_LEAK">
            {STOCK_CONDITION_META.DAMAGED_LEAK.pluralLabel}
          </option>
          <option value="STANDARD">
            {STOCK_CONDITION_META.STANDARD.pluralLabel}
          </option>
        </Select>
      </div>

      {/* Tarjetas por motorizado */}
      {loading && drivers.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-[var(--text-secondary)]">
            Cargando custodia de motorizados...
          </CardContent>
        </Card>
      ) : drivers.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-[var(--text-secondary)]">
            No se encontraron motorizados para mostrar.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {drivers.map((drv) => {
            const totalUnits =
              drv.totals.FULL +
              drv.totals.EMPTY +
              drv.totals.DAMAGED_LEAK +
              drv.totals.STANDARD;

            return (
              <Card
                key={drv.driverId}
                data-testid={`custody-driver-card-${drv.driverCode}`}
              >
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="text-base">{drv.fullName}</CardTitle>
                      <Badge variant="info" className="cge-num">
                        {drv.driverCode}
                      </Badge>
                      {drv.vehiclePlate ? (
                        <span className="cge-num text-xs text-[var(--text-secondary)]">
                          Placa: {drv.vehiclePlate}
                        </span>
                      ) : null}
                      {!drv.isActive ? (
                        <Badge variant="neutral">Inactivo</Badge>
                      ) : null}
                      {drv.pendingDeliveries.length > 0 &&
                      drv.suggestedLoad.isLoadCovered ? (
                        <Badge
                          variant="success"
                          data-testid={`custody-covered-badge-${drv.driverCode}`}
                        >
                          <PackageCheck
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          <span>Carga cubierta para pedidos activos</span>
                        </Badge>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
                      <span>
                        Llenos en moto:{' '}
                        <strong className="cge-num text-[var(--status-success-text)]">
                          {drv.totals.FULL}
                          {drv.motoCylinderCapacity !== null
                            ? ` / ${drv.motoCylinderCapacity}`
                            : ''}
                        </strong>
                      </span>
                      <span>
                        Vacíos por entregar:{' '}
                        <strong className="cge-num text-[var(--foreground)]">
                          {drv.totals.EMPTY}
                        </strong>
                      </span>
                      <span>
                        Dañados / Con fuga:{' '}
                        <strong
                          className={cn(
                            'cge-num',
                            drv.totals.DAMAGED_LEAK > 0
                              ? 'text-[var(--status-danger-text)]'
                              : 'text-[var(--foreground)]',
                          )}
                        >
                          {drv.totals.DAMAGED_LEAK}
                        </strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canLoad && drv.isActive ? (
                      <Button
                        type="button"
                        variant={
                          drv.pendingDeliveries.length > 0 &&
                          !drv.suggestedLoad.isLoadCovered
                            ? 'outline'
                            : 'default'
                        }
                        size="sm"
                        data-testid={`custody-card-load-${drv.driverCode}`}
                        onClick={() => {
                          setTargetDriverId(drv.driverId);
                          setLoadPrefillItems(undefined);
                          setLoadPrefillNotes(undefined);
                          setLoadOpen(true);
                        }}
                      >
                        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                        <span>Cargar</span>
                      </Button>
                    ) : null}
                    {canReturn && totalUnits > 0 ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-testid={`custody-card-return-${drv.driverCode}`}
                        onClick={() => {
                          setTargetDriverId(drv.driverId);
                          setReturnOpen(true);
                        }}
                      >
                        <ArrowDownLeft className="h-4 w-4" aria-hidden="true" />
                        <span>Recibir retorno</span>
                      </Button>
                    ) : null}
                  </div>
                </CardHeader>

                <CardContent className="p-0">
                  {/* Bloque guiado: Pendiente de cargar para pedidos asignados (Ola 3A.3) */}
                  {drv.pendingDeliveries.length > 0 &&
                  !drv.suggestedLoad.isLoadCovered ? (
                    <div
                      data-testid={`custody-pending-panel-${drv.driverCode}`}
                      className="space-y-3 border-t border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]/70 px-5 py-3.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--status-warning-text)]">
                            <AlertTriangle
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>
                              Pendiente de cargar para pedidos asignados
                            </span>
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--foreground)]">
                            {drv.pendingDeliveries
                              .filter(
                                (pd) =>
                                  pd.isSharedDelivery
                                    ? pd.remainingCombinedItems.length > 0
                                    : pd.items.some((i) => i.shortfallQty > 0),
                              )
                              .map((pd) => (
                                <span
                                  key={pd.deliveryId}
                                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--card)] px-2 py-0.5 text-xs"
                                >
                                  <strong className="cge-num">
                                    {pd.orderNumber}
                                  </strong>
                                  <span className="text-[var(--text-secondary)]">
                                    · {pd.customerName} (
                                    {DELIVERY_STATUS_META[pd.deliveryStatus]
                                      ?.label ?? pd.deliveryStatus}
                                    )
                                  </span>
                                </span>
                              ))}
                          </div>
                        </div>

                        {canLoad && drv.isActive ? (
                          <Button
                            type="button"
                            size="sm"
                            data-testid={`custody-card-load-shortfall-${drv.driverCode}`}
                            onClick={() => {
                              setTargetDriverId(drv.driverId);
                              if (drv.suggestedLoad.items.length > 0) {
                                setLoadPrefillItems(
                                  drv.suggestedLoad.items.map((item) => ({
                                    productId: item.productId,
                                    quantity: item.suggestedLoadQty,
                                  })),
                                );
                              } else {
                                setLoadPrefillItems(undefined);
                              }
                              setLoadPrefillNotes(
                                buildSuggestedNotesForDriver(drv),
                              );
                              setLoadOpen(true);
                            }}
                          >
                            <ArrowUpRight
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                            <span>Cargar faltante</span>
                          </Button>
                        ) : null}
                      </div>

                      {drv.suggestedLoad.items.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-2">
                          {drv.suggestedLoad.items.map((item) => (
                            <div
                              key={`${item.productId}-${item.stockCondition}`}
                              className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs"
                            >
                              <strong className="cge-num text-[var(--primary)]">
                                +{item.suggestedLoadQty}×
                              </strong>
                              <CylinderBrandChip
                                brandName={item.brandName ?? item.productName}
                                sizeLabel={item.sizeName}
                                colorHex={item.brandColorHex}
                                className="py-0 text-xs"
                              />
                              <span className="text-[var(--text-secondary)]">
                                (en moto:{' '}
                                <span className="cge-num font-semibold text-[var(--foreground)]">
                                  {item.currentCustodyQty}
                                </span>
                                /
                                <span className="cge-num font-semibold text-[var(--foreground)]">
                                  {item.requiredQty}
                                </span>
                                )
                              </span>
                              {item.hasWarehouseShortage ? (
                                <span className="font-semibold text-[var(--status-danger-text)]">
                                  · Bodega: {item.warehouseAvailableQty}
                                </span>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      ) : null}

                      {drv.suggestedLoad.sharedPendingDeliveries.length > 0 ? (
                        <div className="space-y-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs">
                          {drv.suggestedLoad.sharedPendingDeliveries.map(
                            (sd) => (
                              <div
                                key={sd.deliveryId}
                                className="flex flex-wrap items-center gap-2"
                              >
                                <Users
                                  className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]"
                                  aria-hidden="true"
                                />
                                <span>
                                  Entrega compartida{' '}
                                  <strong className="cge-num">
                                    {sd.orderNumber}
                                  </strong>{' '}
                                  con{' '}
                                  <strong>
                                    {sd.coDrivers
                                      .map(
                                        (c) =>
                                          `${c.fullName} (${c.driverCode})`,
                                      )
                                      .join(', ')}
                                  </strong>{' '}
                                  — falta cargar entre ambos:
                                </span>
                                {sd.remainingCombinedItems.map((ri) => (
                                  <span
                                    key={`${sd.deliveryId}-${ri.productId}`}
                                    className="inline-flex items-center gap-1"
                                  >
                                    <strong className="cge-num">
                                      {ri.shortfallQty}×
                                    </strong>
                                    <CylinderBrandChip
                                      brandName={ri.brandName ?? ri.productName}
                                      sizeLabel={ri.sizeName}
                                      colorHex={ri.brandColorHex}
                                      className="py-0 text-[11px]"
                                    />
                                  </span>
                                ))}
                              </div>
                            ),
                          )}
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {drv.items.length === 0 ? (
                    <div className="border-t border-[var(--border-subtle)] px-5 py-4 text-xs text-[var(--text-secondary)]">
                      Sin cilindros ni productos en custodia actualmente.
                    </div>
                  ) : (
                    <div className="overflow-x-auto border-t border-[var(--border-subtle)]">
                      <table className="w-full min-w-[620px] border-collapse text-left text-sm">
                        <thead>
                          <tr className="bg-[var(--surface-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                            <th className="px-5 py-2.5">Producto</th>
                            <th className="px-3 py-2.5 text-right">
                              Llenos en moto
                            </th>
                            <th className="px-3 py-2.5 text-right">
                              Vacíos por entregar
                            </th>
                            <th className="px-3 py-2.5 text-right">
                              Dañados / Con fuga
                            </th>
                            <th className="px-5 py-2.5 text-right">Estándar</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-subtle)]">
                          {drv.items.map((item) => (
                            <tr key={item.productId}>
                              <td className="px-5 py-3">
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
                              </td>
                              <td className="cge-num px-3 py-3 text-right font-bold text-[var(--status-success-text)]">
                                {item.tracksEmptyReturn ? item.balances.FULL : '—'}
                              </td>
                              <td className="cge-num px-3 py-3 text-right font-semibold text-[var(--foreground)]">
                                {item.tracksEmptyReturn ? item.balances.EMPTY : '—'}
                              </td>
                              <td className="cge-num px-3 py-3 text-right font-semibold">
                                <span
                                  className={
                                    item.balances.DAMAGED_LEAK > 0
                                      ? 'text-[var(--status-danger-text)]'
                                      : 'text-[var(--text-secondary)]'
                                  }
                                >
                                  {item.balances.DAMAGED_LEAK}
                                </span>
                              </td>
                              <td className="cge-num px-5 py-3 text-right font-bold text-[var(--foreground)]">
                                {!item.tracksEmptyReturn
                                  ? item.balances.STANDARD
                                  : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Historial de movimientos de custodia */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <History
              className="h-4 w-4 text-[var(--primary)]"
              aria-hidden="true"
            />
            <CardTitle className="text-base">
              Historial de movimientos de custodia
            </CardTitle>
          </div>
          <span className="cge-num text-xs text-[var(--text-secondary)]">
            {movementsMeta.total} movimiento(s)
          </span>
        </CardHeader>

        <CardContent className="p-0">
          {movements.length === 0 ? (
            <div className="border-t border-[var(--border-subtle)] px-5 py-10 text-center text-sm text-[var(--text-secondary)]">
              Aún no se registran movimientos de custodia.
            </div>
          ) : (
            <>
              <div className="overflow-x-auto border-t border-[var(--border-subtle)]">
                <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                      <th className="px-4 py-3">Fecha y hora</th>
                      <th className="px-4 py-3">Motorizado</th>
                      <th className="px-4 py-3">Producto</th>
                      <th className="px-4 py-3">Condición</th>
                      <th className="px-4 py-3">Movimiento</th>
                      <th className="px-3 py-3 text-right">Saldo</th>
                      <th className="px-4 py-3">Referencia</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {movements.map((m) => (
                      <tr
                        key={m.id}
                        className="hover:bg-[var(--surface-subtle)]/60"
                      >
                        <td className="cge-num whitespace-nowrap px-4 py-3 text-xs text-[var(--text-secondary)]">
                          {formatOperationalDateTime(m.createdAt)}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <p className="font-semibold text-[var(--foreground)]">
                            {m.driverFullName}
                          </p>
                          <p className="cge-num text-[var(--text-secondary)]">
                            {m.driverCode}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <CylinderBrandChip
                              brandName={m.brandName ?? m.productName}
                              sizeLabel={m.sizeLabel}
                              colorHex={m.brandColorHex}
                              className="py-0 text-xs"
                            />
                            <span className="text-xs font-medium text-[var(--foreground)]">
                              {m.productName}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <StockConditionBadge condition={m.stockCondition} />
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-[var(--foreground)]">
                          {CUSTODY_MOVEMENT_LABELS[m.movementType]}
                        </td>
                        <td className="cge-num whitespace-nowrap px-3 py-3 text-right text-xs">
                          <span className="text-[var(--text-secondary)]">
                            {m.balanceBefore} →{' '}
                          </span>
                          <span
                            className={cn(
                              'font-bold',
                              m.quantityDelta > 0
                                ? 'text-[var(--status-success-text)]'
                                : 'text-[var(--status-danger-text)]',
                            )}
                          >
                            {m.quantityDelta > 0
                              ? `+${m.quantityDelta}`
                              : m.quantityDelta}
                          </span>
                          <span className="font-bold text-[var(--foreground)]">
                            {' '}
                            = {m.balanceAfter}
                          </span>
                        </td>
                        <td className="cge-num px-4 py-3 text-xs text-[var(--text-secondary)]">
                          {m.orderNumber ?? m.createdBy.fullName}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {movementsMeta.totalPages > 1 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-5 py-3 text-xs text-[var(--text-secondary)]">
                  <span className="cge-num">
                    Página {movementsMeta.page} de {movementsMeta.totalPages}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={movementsMeta.page <= 1}
                      onClick={() =>
                        setMovementsPage((p) => Math.max(1, p - 1))
                      }
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                      <span>Anterior</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={movementsMeta.page >= movementsMeta.totalPages}
                      onClick={() =>
                        setMovementsPage((p) =>
                          Math.min(movementsMeta.totalPages, p + 1),
                        )
                      }
                    >
                      <span>Siguiente</span>
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      {/* Modales blindados bajo demanda */}
      {loadOpen && canLoad && establishmentId ? (
        <LoadCustodyModal
          open={loadOpen}
          establishmentId={establishmentId}
          drivers={allDrivers}
          products={products}
          initialDriverId={targetDriverId}
          prefillItems={loadPrefillItems}
          prefillNotes={loadPrefillNotes}
          onClose={() => setLoadOpen(false)}
          onSuccess={(result) => {
            setLoadOpen(false);
            setSuccessNotice(
              `Carga entregada a ${result.driverFullName} (${result.driverCode}) y descontada de bodega.`,
            );
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}

      {returnOpen && canReturn && establishmentId ? (
        <ReturnCustodyModal
          open={returnOpen}
          establishmentId={establishmentId}
          drivers={allDrivers}
          defaultDriverId={targetDriverId}
          onClose={() => setReturnOpen(false)}
          onSuccess={(result) => {
            setReturnOpen(false);
            setSuccessNotice(
              `Retorno recibido desde ${result.driverFullName} (${result.driverCode}) y acreditado en bodega.`,
            );
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}
    </div>
  );
}
