'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  Flame,
  History,
  Package,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { CylinderBrandChip } from '@/components/orders/order-presentation';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { catalogApi, inventoryApi } from '@/lib/api/client';
import { getHumanErrorMessage, isAbortError } from '@/lib/api/error-messages';
import type {
  BrandItem,
  InventoryBalancesSummary,
  InventoryMovementType,
  KardexMovementItem,
  ProductBalanceRowItem,
  ProductCategoryItem,
  StockCondition,
} from '@/lib/api/types';
import { PERMISSIONS } from '@/lib/auth/permissions';
import { useSession } from '@/lib/auth/session-context';
import { formatOperationalDateTime } from '@/lib/format/dates';
import { cn } from '@/lib/utils';
import {
  INVENTORY_MOVEMENT_LABELS,
  STOCK_CONDITION_META,
  StockConditionBadge,
} from './inventory-presentation';

const InventoryAdjustmentModal = dynamic(
  () =>
    import('./inventory-adjustment-modal').then(
      (m) => m.InventoryAdjustmentModal,
    ),
  { ssr: false },
);

const MOVEMENT_TYPES: InventoryMovementType[] = [
  'PURCHASE_IN',
  'SUPPLIER_EMPTY_OUT',
  'DISPATCH_OUT',
  'DRIVER_RETURN_IN',
  'DAMAGED_REPLACEMENT_OUT',
  'DAMAGED_RECEIVE_IN',
  'AUTHORIZED_ADJUSTMENT',
  'COUNTER_SALE_OUT',
  'COUNTER_EMPTY_IN',
];

/**
 * SCR-10 — Inventario Dual y Kardex (/inventory).
 * - Pestaña 1: Existencias actuales por marca, tamaño y condición (Llenos, Vacíos, Dañados/Fuga, Estándar).
 * - Pestaña 2: Kardex cronológico inmutable con saldo anterior, cambio y saldo nuevo.
 * - Ajuste manual reservado exclusivamente a Administrador General.
 */
export function InventoryKardexView() {
  const { activeEstablishment, hasPermission } = useSession();
  const establishmentId = activeEstablishment?.id ?? null;

  const canAdjust = hasPermission(PERMISSIONS.INVENTORY_ADJUST);

  const [activeTab, setActiveTab] = React.useState<'balances' | 'kardex'>(
    'balances',
  );
  const [refreshTick, setRefreshTick] = React.useState(0);
  const [successNotice, setSuccessNotice] = React.useState<string | null>(null);

  // Catálogos auxiliares para filtros
  const [categories, setCategories] = React.useState<ProductCategoryItem[]>([]);
  const [brands, setBrands] = React.useState<BrandItem[]>([]);
  const [allProductsForModal, setAllProductsForModal] = React.useState<
    ProductBalanceRowItem[]
  >([]);

  // Estado pestaña Existencias
  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [categoryFilter, setCategoryFilter] = React.useState('');
  const [brandFilter, setBrandFilter] = React.useState('');
  const [conditionFilter, setConditionFilter] = React.useState<
    StockCondition | ''
  >('');
  const [lowStockOnly, setLowStockOnly] = React.useState(false);
  const [balancesPage, setBalancesPage] = React.useState(1);
  const [balances, setBalances] = React.useState<ProductBalanceRowItem[]>([]);
  const [balancesMeta, setBalancesMeta] = React.useState({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });
  const [summary, setSummary] = React.useState<InventoryBalancesSummary>({
    totalFull: 0,
    totalEmpty: 0,
    totalDamagedLeak: 0,
    totalStandard: 0,
    lowStockProductsCount: 0,
    totalProductsCount: 0,
    lowStockThreshold: 5,
  });
  const [balancesLoading, setBalancesLoading] = React.useState(true);
  const [balancesError, setBalancesError] = React.useState<string | null>(null);

  // Estado pestaña Kardex
  const [kardexProductId, setKardexProductId] = React.useState('');
  const [kardexCondition, setKardexCondition] = React.useState<
    StockCondition | ''
  >('');
  const [kardexMovementType, setKardexMovementType] = React.useState<
    InventoryMovementType | ''
  >('');
  const [kardexDateFrom, setKardexDateFrom] = React.useState('');
  const [kardexDateTo, setKardexDateTo] = React.useState('');
  const [kardexPage, setKardexPage] = React.useState(1);
  const [kardexRows, setKardexRows] = React.useState<KardexMovementItem[]>([]);
  const [kardexMeta, setKardexMeta] = React.useState({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });
  const [kardexLoading, setKardexLoading] = React.useState(false);
  const [kardexError, setKardexError] = React.useState<string | null>(null);

  // Modal de ajuste (solo Administrador General)
  const [adjustOpen, setAdjustOpen] = React.useState(false);
  const [adjustDefaultProductId, setAdjustDefaultProductId] = React.useState<
    string | null
  >(null);

  React.useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setBalancesPage(1);
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  // Cargar categorías, marcas y listado completo de productos para selectores
  React.useEffect(() => {
    if (!establishmentId) return;
    const controller = new AbortController();

    void Promise.all([
      catalogApi.listCategories(
        { limit: 100, isActive: true },
        { establishmentId, signal: controller.signal },
      ),
      catalogApi.listBrands(
        { limit: 100, isActive: true },
        { establishmentId, signal: controller.signal },
      ),
      inventoryApi.listBalances(
        { limit: 100 },
        { establishmentId, signal: controller.signal },
      ),
    ])
      .then(([catRes, brandRes, allBalRes]) => {
        if (controller.signal.aborted) return;
        setCategories(catRes.data);
        setBrands(brandRes.data);
        setAllProductsForModal(allBalRes.data);
      })
      .catch((err) => {
        if (isAbortError(err)) return;
      });

    return () => controller.abort();
  }, [establishmentId, refreshTick]);

  // Cargar existencias filtradas
  React.useEffect(() => {
    if (!establishmentId) return;
    const controller = new AbortController();
    setBalancesLoading(true);
    setBalancesError(null);

    void inventoryApi
      .listBalances(
        {
          search: debouncedSearch || undefined,
          categoryId: categoryFilter || undefined,
          brandId: brandFilter || undefined,
          stockCondition: conditionFilter || undefined,
          lowStockOnly: lowStockOnly || undefined,
          page: balancesPage,
          limit: 20,
        },
        { establishmentId, signal: controller.signal },
      )
      .then((res) => {
        if (controller.signal.aborted) return;
        setBalances(res.data);
        setSummary(res.summary);
        setBalancesMeta(res.meta);
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        setBalancesError(getHumanErrorMessage(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setBalancesLoading(false);
        }
      });

    return () => controller.abort();
  }, [
    establishmentId,
    debouncedSearch,
    categoryFilter,
    brandFilter,
    conditionFilter,
    lowStockOnly,
    balancesPage,
    refreshTick,
  ]);

  // Cargar movimientos de Kardex cuando la pestaña está activa
  React.useEffect(() => {
    if (!establishmentId || activeTab !== 'kardex') return;
    const controller = new AbortController();
    setKardexLoading(true);
    setKardexError(null);

    void inventoryApi
      .listKardex(
        {
          productId: kardexProductId || undefined,
          stockCondition: kardexCondition || undefined,
          movementType: kardexMovementType || undefined,
          dateFrom: kardexDateFrom || undefined,
          dateTo: kardexDateTo || undefined,
          page: kardexPage,
          limit: 20,
        },
        { establishmentId, signal: controller.signal },
      )
      .then((res) => {
        if (controller.signal.aborted) return;
        setKardexRows(res.data);
        setKardexMeta(res.meta);
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        setKardexError(getHumanErrorMessage(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setKardexLoading(false);
        }
      });

    return () => controller.abort();
  }, [
    establishmentId,
    activeTab,
    kardexProductId,
    kardexCondition,
    kardexMovementType,
    kardexDateFrom,
    kardexDateTo,
    kardexPage,
    refreshTick,
  ]);

  function openKardexForProduct(productId: string) {
    setKardexProductId(productId);
    setKardexPage(1);
    setActiveTab('kardex');
  }

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-[-0.02em] text-[var(--foreground)]">
            Inventario y Kardex
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Existencias físicas por marca, tamaño y condición en bodega, más historial inmutable de movimientos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setRefreshTick((t) => t + 1)}
            disabled={balancesLoading || kardexLoading}
          >
            <RefreshCw
              className={cn(
                'h-4 w-4',
                (balancesLoading || kardexLoading) && 'animate-spin',
              )}
              aria-hidden="true"
            />
            <span>Actualizar</span>
          </Button>

          {canAdjust ? (
            <Button
              type="button"
              size="sm"
              data-testid="inventory-open-adjust-btn"
              onClick={() => {
                setAdjustDefaultProductId(null);
                setAdjustOpen(true);
              }}
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              <span>Registrar ajuste</span>
            </Button>
          ) : null}
        </div>
      </div>

      {successNotice ? (
        <Alert variant="success" data-testid="inventory-success-banner">
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{successNotice}</span>
        </Alert>
      ) : null}

      {/* Tarjetas resumen superiores */}
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="flex items-center justify-between gap-3 p-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                Cilindros llenos
              </p>
              <p
                data-testid="inv-kpi-full"
                className="cge-num mt-1 font-heading text-2xl font-bold text-[var(--status-success-text)]"
              >
                {summary.totalFull}
              </p>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Listos para despacho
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
                Cilindros vacíos
              </p>
              <p
                data-testid="inv-kpi-empty"
                className="cge-num mt-1 font-heading text-2xl font-bold text-[var(--foreground)]"
              >
                {summary.totalEmpty}
              </p>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Disponibles para recarga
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
                Dañados / Con fuga
              </p>
              <p
                data-testid="inv-kpi-damaged"
                className="cge-num mt-1 font-heading text-2xl font-bold text-[var(--status-danger-text)]"
              >
                {summary.totalDamagedLeak}
              </p>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                En cuarentena de bodega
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
                Alertas de stock bajo
              </p>
              <p
                data-testid="inv-kpi-low-stock"
                className="cge-num mt-1 font-heading text-2xl font-bold text-[var(--status-warning-text)]"
              >
                {summary.lowStockProductsCount}
              </p>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Estándar en bodega:{' '}
                <span className="cge-num font-semibold text-[var(--foreground)]">
                  {summary.totalStandard}
                </span>
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]">
              <Box className="h-5 w-5" aria-hidden="true" />
            </span>
          </CardContent>
        </Card>
      </div>

      {/* Pestañas */}
      <div
        role="tablist"
        aria-label="Secciones de Inventario y Kardex"
        className="flex flex-wrap gap-1 border-b border-[var(--border)]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'balances'}
          data-testid="inv-tab-balances"
          onClick={() => setActiveTab('balances')}
          className={cn(
            'inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors',
            activeTab === 'balances'
              ? 'border-[var(--primary)] text-[var(--primary)]'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--foreground)]',
          )}
        >
          <Package className="h-4 w-4" aria-hidden="true" />
          <span>Existencias actuales</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'kardex'}
          data-testid="inv-tab-kardex"
          onClick={() => setActiveTab('kardex')}
          className={cn(
            'inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors',
            activeTab === 'kardex'
              ? 'border-[var(--primary)] text-[var(--primary)]'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--foreground)]',
          )}
        >
          <History className="h-4 w-4" aria-hidden="true" />
          <span>Movimientos (Kardex)</span>
        </button>
      </div>

      {/* PESTAÑA 1: EXISTENCIAS ACTUALES */}
      {activeTab === 'balances' ? (
        <Card>
          <CardHeader className="space-y-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-base">
                Existencias por producto en bodega
              </CardTitle>
              <span className="cge-num text-xs text-[var(--text-secondary)]">
                {balancesMeta.total} producto(s)
              </span>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              <div className="relative sm:col-span-2 lg:col-span-2">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Buscar por nombre, marca o código..."
                  aria-label="Buscar producto en inventario"
                  className="pl-9"
                />
              </div>

              <Select
                aria-label="Filtrar por categoría"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setBalancesPage(1);
                }}
              >
                <option value="">Todas las categorías</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </Select>

              <Select
                aria-label="Filtrar por marca"
                value={brandFilter}
                onChange={(e) => {
                  setBrandFilter(e.target.value);
                  setBalancesPage(1);
                }}
              >
                <option value="">Todas las marcas</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>

              <Select
                aria-label="Filtrar por condición"
                value={conditionFilter}
                onChange={(e) => {
                  setConditionFilter(e.target.value as StockCondition | '');
                  setBalancesPage(1);
                }}
              >
                <option value="">Todas las condiciones</option>
                <option value="FULL">{STOCK_CONDITION_META.FULL.pluralLabel}</option>
                <option value="EMPTY">
                  {STOCK_CONDITION_META.EMPTY.pluralLabel}
                </option>
                <option value="DAMAGED_LEAK">
                  {STOCK_CONDITION_META.DAMAGED_LEAK.pluralLabel}
                </option>
                <option value="STANDARD">
                  {STOCK_CONDITION_META.STANDARD.pluralLabel}
                </option>
              </Select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--foreground)]">
                <input
                  type="checkbox"
                  checked={lowStockOnly}
                  onChange={(e) => {
                    setLowStockOnly(e.target.checked);
                    setBalancesPage(1);
                  }}
                  className="h-4 w-4 rounded border-[var(--border-control)] accent-[var(--primary)]"
                />
                <span>
                  Mostrar únicamente alertas de stock bajo (≤{' '}
                  {summary.lowStockThreshold})
                </span>
              </label>

              {(debouncedSearch ||
                categoryFilter ||
                brandFilter ||
                conditionFilter ||
                lowStockOnly) ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearchInput('');
                    setDebouncedSearch('');
                    setCategoryFilter('');
                    setBrandFilter('');
                    setConditionFilter('');
                    setLowStockOnly(false);
                    setBalancesPage(1);
                  }}
                >
                  Limpiar filtros
                </Button>
              ) : null}
            </div>
          </CardHeader>

          <CardContent className="p-0">
            {balancesError ? (
              <div className="p-4">
                <Alert variant="danger">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{balancesError}</span>
                </Alert>
              </div>
            ) : balancesLoading && balances.length === 0 ? (
              <div className="px-5 py-12 text-center text-sm text-[var(--text-secondary)]">
                Cargando existencias de bodega...
              </div>
            ) : balances.length === 0 ? (
              <div className="px-5 py-12 text-center text-sm text-[var(--text-secondary)]">
                No se encontraron productos que coincidan con los filtros aplicados.
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[780px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-y border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                        <th className="px-5 py-3">Producto</th>
                        <th className="px-3 py-3 text-right">Llenos</th>
                        <th className="px-3 py-3 text-right">Vacíos</th>
                        <th className="px-3 py-3 text-right">
                          Dañados / Con fuga
                        </th>
                        <th className="px-3 py-3 text-right">Estándar</th>
                        <th className="px-4 py-3">Estado</th>
                        <th className="px-5 py-3 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {balances.map((row) => (
                        <tr
                          key={row.productId}
                          data-testid={`inv-balance-row-${row.sku}`}
                          className="hover:bg-[var(--surface-subtle)]/60"
                        >
                          <td className="px-5 py-3.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <CylinderBrandChip
                                brandName={row.brandName ?? row.categoryName}
                                sizeLabel={row.sizeLabel}
                                colorHex={row.brandColorHex}
                              />
                              <div className="min-w-0">
                                <p className="font-medium text-[var(--foreground)]">
                                  {row.productName}
                                </p>
                                <p className="cge-num text-xs text-[var(--text-secondary)]">
                                  {row.sku} · {row.categoryName}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="cge-num px-3 py-3.5 text-right font-bold text-[var(--foreground)]">
                            {row.tracksEmptyReturn ? (
                              <span data-testid={`inv-full-${row.sku}`}>
                                {row.balances.FULL}
                              </span>
                            ) : (
                              <span className="font-normal text-[var(--muted-foreground)]">
                                —
                              </span>
                            )}
                          </td>

                          <td className="cge-num px-3 py-3.5 text-right font-semibold text-[var(--text-secondary)]">
                            {row.tracksEmptyReturn ? (
                              <span data-testid={`inv-empty-${row.sku}`}>
                                {row.balances.EMPTY}
                              </span>
                            ) : (
                              <span className="font-normal text-[var(--muted-foreground)]">
                                —
                              </span>
                            )}
                          </td>

                          <td className="cge-num px-3 py-3.5 text-right font-semibold">
                            <span
                              data-testid={`inv-damaged-${row.sku}`}
                              className={
                                row.balances.DAMAGED_LEAK > 0
                                  ? 'text-[var(--status-danger-text)]'
                                  : 'text-[var(--text-secondary)]'
                              }
                            >
                              {row.balances.DAMAGED_LEAK}
                            </span>
                          </td>

                          <td className="cge-num px-3 py-3.5 text-right font-bold text-[var(--foreground)]">
                            {!row.tracksEmptyReturn ? (
                              <span data-testid={`inv-standard-${row.sku}`}>
                                {row.balances.STANDARD}
                              </span>
                            ) : (
                              <span className="font-normal text-[var(--muted-foreground)]">
                                —
                              </span>
                            )}
                          </td>

                          <td className="px-4 py-3.5">
                            {row.isLowStock ? (
                              <Badge variant="warning">
                                <AlertTriangle
                                  className="h-3.5 w-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>Stock bajo</span>
                              </Badge>
                            ) : (
                              <Badge variant="success">
                                <CheckCircle2
                                  className="h-3.5 w-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>Disponible</span>
                              </Badge>
                            )}
                          </td>

                          <td className="px-5 py-3.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  openKardexForProduct(row.productId)
                                }
                              >
                                Ver Kardex
                              </Button>
                              {canAdjust ? (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    setAdjustDefaultProductId(row.productId);
                                    setAdjustOpen(true);
                                  }}
                                >
                                  Ajustar
                                </Button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {balancesMeta.totalPages > 1 ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-5 py-3 text-xs text-[var(--text-secondary)]">
                    <span className="cge-num">
                      Página {balancesMeta.page} de {balancesMeta.totalPages}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={balancesMeta.page <= 1}
                        onClick={() => setBalancesPage((p) => Math.max(1, p - 1))}
                      >
                        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                        <span>Anterior</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={balancesMeta.page >= balancesMeta.totalPages}
                        onClick={() =>
                          setBalancesPage((p) =>
                            Math.min(balancesMeta.totalPages, p + 1),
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
      ) : (
        /* PESTAÑA 2: MOVIMIENTOS (KARDEX INMUTABLE) */
        <Card>
          <CardHeader className="space-y-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-base">
                Historial de movimientos (Kardex)
              </CardTitle>
              <span className="cge-num text-xs text-[var(--text-secondary)]">
                {kardexMeta.total} movimiento(s)
              </span>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              <Select
                aria-label="Filtrar Kardex por producto"
                value={kardexProductId}
                onChange={(e) => {
                  setKardexProductId(e.target.value);
                  setKardexPage(1);
                }}
              >
                <option value="">Todos los productos</option>
                {allProductsForModal.map((p) => (
                  <option key={p.productId} value={p.productId}>
                    {p.productName}
                  </option>
                ))}
              </Select>

              <Select
                aria-label="Filtrar Kardex por condición"
                value={kardexCondition}
                onChange={(e) => {
                  setKardexCondition(e.target.value as StockCondition | '');
                  setKardexPage(1);
                }}
              >
                <option value="">Todas las condiciones</option>
                <option value="FULL">{STOCK_CONDITION_META.FULL.pluralLabel}</option>
                <option value="EMPTY">
                  {STOCK_CONDITION_META.EMPTY.pluralLabel}
                </option>
                <option value="DAMAGED_LEAK">
                  {STOCK_CONDITION_META.DAMAGED_LEAK.pluralLabel}
                </option>
                <option value="STANDARD">
                  {STOCK_CONDITION_META.STANDARD.pluralLabel}
                </option>
              </Select>

              <Select
                aria-label="Filtrar Kardex por tipo de movimiento"
                value={kardexMovementType}
                onChange={(e) => {
                  setKardexMovementType(
                    e.target.value as InventoryMovementType | '',
                  );
                  setKardexPage(1);
                }}
              >
                <option value="">Todos los tipos</option>
                {MOVEMENT_TYPES.map((mt) => (
                  <option key={mt} value={mt}>
                    {INVENTORY_MOVEMENT_LABELS[mt]}
                  </option>
                ))}
              </Select>

              <Input
                type="date"
                aria-label="Fecha desde"
                value={kardexDateFrom}
                onChange={(e) => {
                  setKardexDateFrom(e.target.value);
                  setKardexPage(1);
                }}
                className="cge-num"
              />

              <Input
                type="date"
                aria-label="Fecha hasta"
                value={kardexDateTo}
                onChange={(e) => {
                  setKardexDateTo(e.target.value);
                  setKardexPage(1);
                }}
                className="cge-num"
              />
            </div>

            {(kardexProductId ||
              kardexCondition ||
              kardexMovementType ||
              kardexDateFrom ||
              kardexDateTo) ? (
              <div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setKardexProductId('');
                    setKardexCondition('');
                    setKardexMovementType('');
                    setKardexDateFrom('');
                    setKardexDateTo('');
                    setKardexPage(1);
                  }}
                >
                  Limpiar filtros de Kardex
                </Button>
              </div>
            ) : null}
          </CardHeader>

          <CardContent className="p-0">
            {kardexError ? (
              <div className="p-4">
                <Alert variant="danger">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{kardexError}</span>
                </Alert>
              </div>
            ) : kardexLoading && kardexRows.length === 0 ? (
              <div className="px-5 py-12 text-center text-sm text-[var(--text-secondary)]">
                Cargando historial del Kardex...
              </div>
            ) : kardexRows.length === 0 ? (
              <div className="px-5 py-12 text-center text-sm text-[var(--text-secondary)]">
                No hay movimientos registrados en el Kardex con los filtros seleccionados.
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table
                    data-testid="kardex-table"
                    className="w-full min-w-[860px] border-collapse text-left text-sm"
                  >
                    <thead>
                      <tr className="border-y border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                        <th className="px-4 py-3">Fecha y hora</th>
                        <th className="px-4 py-3">Producto</th>
                        <th className="px-4 py-3">Condición</th>
                        <th className="px-4 py-3">Movimiento / Detalle</th>
                        <th className="px-3 py-3 text-right">Anterior</th>
                        <th className="px-3 py-3 text-right">Cambio</th>
                        <th className="px-3 py-3 text-right">Saldo nuevo</th>
                        <th className="px-4 py-3">Autor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {kardexRows.map((m) => (
                        <tr
                          key={m.id}
                          className="hover:bg-[var(--surface-subtle)]/60"
                        >
                          <td className="cge-num whitespace-nowrap px-4 py-3 text-xs text-[var(--text-secondary)]">
                            {formatOperationalDateTime(m.createdAt)}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <CylinderBrandChip
                                brandName={m.brandName ?? m.productName}
                                sizeLabel={m.sizeLabel}
                                colorHex={m.brandColorHex}
                                className="py-0 text-xs"
                              />
                              <span className="font-medium text-[var(--foreground)]">
                                {m.productName}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <StockConditionBadge condition={m.stockCondition} />
                          </td>
                          <td className="max-w-[280px] px-4 py-3">
                            <p className="font-medium text-[var(--foreground)]">
                              {INVENTORY_MOVEMENT_LABELS[m.movementType]}
                            </p>
                            {m.notes ? (
                              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                                {m.notes}
                              </p>
                            ) : null}
                          </td>
                          <td className="cge-num px-3 py-3 text-right text-[var(--text-secondary)]">
                            {m.balanceBefore}
                          </td>
                          <td className="cge-num px-3 py-3 text-right font-bold">
                            <span
                              className={
                                m.quantityDelta > 0
                                  ? 'text-[var(--status-success-text)]'
                                  : 'text-[var(--status-danger-text)]'
                              }
                            >
                              {m.quantityDelta > 0
                                ? `+${m.quantityDelta}`
                                : m.quantityDelta}
                            </span>
                          </td>
                          <td className="cge-num px-3 py-3 text-right font-bold text-[var(--foreground)]">
                            {m.balanceAfter}
                          </td>
                          <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                            {m.createdBy.fullName}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {kardexMeta.totalPages > 1 ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-5 py-3 text-xs text-[var(--text-secondary)]">
                    <span className="cge-num">
                      Página {kardexMeta.page} de {kardexMeta.totalPages}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={kardexMeta.page <= 1}
                        onClick={() => setKardexPage((p) => Math.max(1, p - 1))}
                      >
                        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                        <span>Anterior</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={kardexMeta.page >= kardexMeta.totalPages}
                        onClick={() =>
                          setKardexPage((p) =>
                            Math.min(kardexMeta.totalPages, p + 1),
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
      )}

      {/* Modal blindado de ajuste (exclusivo Administrador General) */}
      {adjustOpen && canAdjust && establishmentId ? (
        <InventoryAdjustmentModal
          open={adjustOpen}
          establishmentId={establishmentId}
          products={allProductsForModal}
          defaultProductId={adjustDefaultProductId}
          onClose={() => setAdjustOpen(false)}
          onSuccess={(movement) => {
            setAdjustOpen(false);
            setSuccessNotice(
              `Ajuste registrado en ${movement.productName} (${STOCK_CONDITION_META[movement.stockCondition].pluralLabel}): saldo actualizado a ${movement.balanceAfter}.`,
            );
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}
    </div>
  );
}
