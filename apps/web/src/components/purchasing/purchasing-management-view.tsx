'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  XCircle,
} from 'lucide-react';
import {
  formatCalendarDateDisplay,
  PurchaseStatusBadge,
} from '@/components/inventory/inventory-presentation';
import { CylinderBrandChip } from '@/components/orders/order-presentation';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import {
  catalogApi,
  inventoryApi,
  purchasesApi,
  suppliersApi,
} from '@/lib/api/client';
import { getHumanErrorMessage, isAbortError } from '@/lib/api/error-messages';
import type {
  BrandItem,
  ProductBalanceRowItem,
  PurchaseDetailItem,
  PurchaseStatus,
  SupplierItem,
} from '@/lib/api/types';
import { PERMISSIONS } from '@/lib/auth/permissions';
import { useSession } from '@/lib/auth/session-context';
import { formatNio } from '@/lib/format/numbers';
import { cn } from '@/lib/utils';

const CreatePurchaseModal = dynamic(
  () => import('./purchasing-modals').then((m) => m.CreatePurchaseModal),
  { ssr: false },
);
const ConfirmPurchaseModal = dynamic(
  () => import('./purchasing-modals').then((m) => m.ConfirmPurchaseModal),
  { ssr: false },
);
const CancelPurchaseModal = dynamic(
  () => import('./purchasing-modals').then((m) => m.CancelPurchaseModal),
  { ssr: false },
);
const PurchaseDetailModal = dynamic(
  () => import('./purchasing-modals').then((m) => m.PurchaseDetailModal),
  { ssr: false },
);
const SupplierFormModal = dynamic(
  () => import('./purchasing-modals').then((m) => m.SupplierFormModal),
  { ssr: false },
);
const DeactivateSupplierModal = dynamic(
  () => import('./purchasing-modals').then((m) => m.DeactivateSupplierModal),
  { ssr: false },
);

/**
 * SCR-11 — Compras y Abastecimiento (/purchasing).
 * - Pestaña 1: Compras (Contabilidad y Administrador General crean, confirman entrada a Kardex y anulan borradores).
 * - Pestaña 2: Proveedores (Lectura para Contabilidad; alta/edición/desactivación exclusiva Administrador General).
 */
export function PurchasingManagementView() {
  const { activeEstablishment, hasPermission } = useSession();
  const establishmentId = activeEstablishment?.id ?? null;

  const canCreatePurchase = hasPermission(PERMISSIONS.PURCHASING_ORDERS_CREATE);
  const canConfirmPurchase = hasPermission(
    PERMISSIONS.PURCHASING_ORDERS_CONFIRM,
  );
  const canManageSuppliers = hasPermission(
    PERMISSIONS.PURCHASING_SUPPLIERS_MANAGE,
  );

  const [activeTab, setActiveTab] = React.useState<'purchases' | 'suppliers'>(
    'purchases',
  );
  const [refreshTick, setRefreshTick] = React.useState(0);
  const [successNotice, setSuccessNotice] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);

  // Catálogos auxiliares
  const [brands, setBrands] = React.useState<BrandItem[]>([]);
  const [products, setProducts] = React.useState<ProductBalanceRowItem[]>([]);
  const [allSuppliers, setAllSuppliers] = React.useState<SupplierItem[]>([]);

  // Pestaña Compras
  const [purSearchInput, setPurSearchInput] = React.useState('');
  const [purDebouncedSearch, setPurDebouncedSearch] = React.useState('');
  const [purStatus, setPurStatus] = React.useState<PurchaseStatus | ''>('');
  const [purSupplierId, setPurSupplierId] = React.useState('');
  const [purDateFrom, setPurDateFrom] = React.useState('');
  const [purDateTo, setPurDateTo] = React.useState('');
  const [purPage, setPurPage] = React.useState(1);
  const [purchases, setPurchases] = React.useState<PurchaseDetailItem[]>([]);
  const [purMeta, setPurMeta] = React.useState({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });
  const [purLoading, setPurLoading] = React.useState(true);
  const [purError, setPurError] = React.useState<string | null>(null);

  // Pestaña Proveedores
  const [supSearchInput, setSupSearchInput] = React.useState('');
  const [supDebouncedSearch, setSupDebouncedSearch] = React.useState('');
  const [supStatusFilter, setSupStatusFilter] = React.useState<
    '' | 'true' | 'false'
  >('');
  const [suppliers, setSuppliers] = React.useState<SupplierItem[]>([]);
  const [supLoading, setSupLoading] = React.useState(false);
  const [supError, setSupError] = React.useState<string | null>(null);

  // Modales
  const [createPurchaseOpen, setCreatePurchaseOpen] = React.useState(false);
  const [confirmTarget, setConfirmTarget] =
    React.useState<PurchaseDetailItem | null>(null);
  const [cancelTarget, setCancelTarget] =
    React.useState<PurchaseDetailItem | null>(null);
  const [detailTarget, setDetailTarget] =
    React.useState<PurchaseDetailItem | null>(null);
  const [supplierModalOpen, setSupplierModalOpen] = React.useState(false);
  const [editingSupplier, setEditingSupplier] =
    React.useState<SupplierItem | null>(null);
  const [deactivateSupplierTarget, setDeactivateSupplierTarget] =
    React.useState<SupplierItem | null>(null);

  React.useEffect(() => {
    const t = window.setTimeout(() => {
      setPurDebouncedSearch(purSearchInput.trim());
      setPurPage(1);
    }, 300);
    return () => window.clearTimeout(t);
  }, [purSearchInput]);

  React.useEffect(() => {
    const t = window.setTimeout(() => {
      setSupDebouncedSearch(supSearchInput.trim());
    }, 300);
    return () => window.clearTimeout(t);
  }, [supSearchInput]);

  // Cargar datos auxiliares (marcas, productos con saldos y lista de proveedores)
  React.useEffect(() => {
    if (!establishmentId) return;
    const controller = new AbortController();

    void Promise.all([
      catalogApi.listBrands(
        { limit: 100, isActive: true },
        { establishmentId, signal: controller.signal },
      ),
      inventoryApi.listBalances(
        { limit: 100 },
        { establishmentId, signal: controller.signal },
      ),
      suppliersApi.list(
        { limit: 100 },
        { establishmentId, signal: controller.signal },
      ),
    ])
      .then(([brandRes, prodRes, supRes]) => {
        if (controller.signal.aborted) return;
        setBrands(brandRes.data);
        setProducts(prodRes.data);
        setAllSuppliers(supRes.data);
      })
      .catch((err) => {
        if (isAbortError(err)) return;
      });

    return () => controller.abort();
  }, [establishmentId, refreshTick]);

  // Cargar Compras
  React.useEffect(() => {
    if (!establishmentId) return;
    const controller = new AbortController();
    setPurLoading(true);
    setPurError(null);

    void purchasesApi
      .list(
        {
          search: purDebouncedSearch || undefined,
          status: purStatus || undefined,
          supplierId: purSupplierId || undefined,
          dateFrom: purDateFrom || undefined,
          dateTo: purDateTo || undefined,
          page: purPage,
          limit: 20,
        },
        { establishmentId, signal: controller.signal },
      )
      .then((res) => {
        if (controller.signal.aborted) return;
        setPurchases(res.data);
        setPurMeta(res.meta);
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        setPurError(getHumanErrorMessage(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setPurLoading(false);
        }
      });

    return () => controller.abort();
  }, [
    establishmentId,
    purDebouncedSearch,
    purStatus,
    purSupplierId,
    purDateFrom,
    purDateTo,
    purPage,
    refreshTick,
  ]);

  // Cargar Proveedores filtrados cuando la pestaña está activa
  React.useEffect(() => {
    if (!establishmentId || activeTab !== 'suppliers') return;
    const controller = new AbortController();
    setSupLoading(true);
    setSupError(null);

    void suppliersApi
      .list(
        {
          search: supDebouncedSearch || undefined,
          isActive:
            supStatusFilter === ''
              ? undefined
              : supStatusFilter === 'true',
          limit: 100,
        },
        { establishmentId, signal: controller.signal },
      )
      .then((res) => {
        if (controller.signal.aborted) return;
        setSuppliers(res.data);
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        setSupError(getHumanErrorMessage(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setSupLoading(false);
        }
      });

    return () => controller.abort();
  }, [
    establishmentId,
    activeTab,
    supDebouncedSearch,
    supStatusFilter,
    refreshTick,
  ]);

  async function handleReactivateSupplier(supplier: SupplierItem) {
    if (!establishmentId || !canManageSuppliers) return;
    setActionError(null);
    setSuccessNotice(null);
    try {
      await suppliersApi.update(
        supplier.id,
        { isActive: true },
        { establishmentId },
      );
      setSuccessNotice(`Proveedor "${supplier.name}" reactivado correctamente.`);
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setActionError(getHumanErrorMessage(err));
    }
  }

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-[-0.02em] text-[var(--foreground)]">
            Compras y Abastecimiento
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Registro de abastecimientos de cilindros llenos, devolución de vacíos a proveedores e ingreso directo al Kardex.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setRefreshTick((t) => t + 1)}
            disabled={purLoading || supLoading}
          >
            <RefreshCw
              className={cn(
                'h-4 w-4',
                (purLoading || supLoading) && 'animate-spin',
              )}
              aria-hidden="true"
            />
            <span>Actualizar</span>
          </Button>

          {activeTab === 'suppliers' && canManageSuppliers ? (
            <Button
              type="button"
              size="sm"
              data-testid="purchasing-new-supplier-btn"
              onClick={() => {
                setEditingSupplier(null);
                setSupplierModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Nuevo proveedor</span>
            </Button>
          ) : null}

          {activeTab === 'purchases' && canCreatePurchase ? (
            <Button
              type="button"
              size="sm"
              data-testid="purchasing-new-order-btn"
              onClick={() => setCreatePurchaseOpen(true)}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Nueva compra</span>
            </Button>
          ) : null}
        </div>
      </div>

      {successNotice ? (
        <Alert variant="success" data-testid="purchasing-success-banner">
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{successNotice}</span>
        </Alert>
      ) : null}

      {actionError ? (
        <Alert variant="danger">
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{actionError}</span>
        </Alert>
      ) : null}

      {/* Pestañas */}
      <div
        role="tablist"
        aria-label="Secciones de Compras y Proveedores"
        className="flex flex-wrap gap-1 border-b border-[var(--border)]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'purchases'}
          data-testid="pur-tab-orders"
          onClick={() => setActiveTab('purchases')}
          className={cn(
            'inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors',
            activeTab === 'purchases'
              ? 'border-[var(--primary)] text-[var(--primary)]'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--foreground)]',
          )}
        >
          <ShoppingBag className="h-4 w-4" aria-hidden="true" />
          <span>Compras</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'suppliers'}
          data-testid="pur-tab-suppliers"
          onClick={() => setActiveTab('suppliers')}
          className={cn(
            'inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors',
            activeTab === 'suppliers'
              ? 'border-[var(--primary)] text-[var(--primary)]'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--foreground)]',
          )}
        >
          <Building2 className="h-4 w-4" aria-hidden="true" />
          <span>Proveedores</span>
        </button>
      </div>

      {/* PESTAÑA 1: COMPRAS */}
      {activeTab === 'purchases' ? (
        <Card>
          <CardHeader className="space-y-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-base">
                Registro de abastecimientos
              </CardTitle>
              <span className="cge-num text-xs text-[var(--text-secondary)]">
                {purMeta.total} compra(s)
              </span>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
              <div className="relative lg:col-span-3">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={purSearchInput}
                  onChange={(e) => setPurSearchInput(e.target.value)}
                  placeholder="N.° compra o proveedor..."
                  aria-label="Buscar compra"
                  className="pl-9"
                />
              </div>

              <Select
                aria-label="Filtrar por estado de compra"
                value={purStatus}
                onChange={(e) => {
                  setPurStatus(e.target.value as PurchaseStatus | '');
                  setPurPage(1);
                }}
                className="lg:col-span-2"
              >
                <option value="">Todos los estados</option>
                <option value="DRAFT">Borrador</option>
                <option value="CONFIRMED">Confirmada</option>
                <option value="VOIDED">Anulada</option>
              </Select>

              <Select
                aria-label="Filtrar por proveedor"
                value={purSupplierId}
                onChange={(e) => {
                  setPurSupplierId(e.target.value);
                  setPurPage(1);
                }}
                className="lg:col-span-3"
              >
                <option value="">Todos los proveedores</option>
                {allSuppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>

              <Input
                type="date"
                aria-label="Compra desde"
                value={purDateFrom}
                onChange={(e) => {
                  setPurDateFrom(e.target.value);
                  setPurPage(1);
                }}
                className="cge-num lg:col-span-2"
              />

              <Input
                type="date"
                aria-label="Compra hasta"
                value={purDateTo}
                onChange={(e) => {
                  setPurDateTo(e.target.value);
                  setPurPage(1);
                }}
                className="cge-num lg:col-span-2"
              />
            </div>
          </CardHeader>

          <CardContent className="p-0">
            {purError ? (
              <div className="p-4">
                <Alert variant="danger">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{purError}</span>
                </Alert>
              </div>
            ) : purLoading && purchases.length === 0 ? (
              <div className="px-5 py-12 text-center text-sm text-[var(--text-secondary)]">
                Cargando compras registradas...
              </div>
            ) : purchases.length === 0 ? (
              <div className="px-5 py-12 text-center text-sm text-[var(--text-secondary)]">
                Aún no hay compras registradas con los filtros actuales.
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-y border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                        <th className="px-4 py-3">Compra / Fecha</th>
                        <th className="px-4 py-3">Proveedor</th>
                        <th className="px-4 py-3">Detalle</th>
                        <th className="px-4 py-3">Estado</th>
                        <th className="px-4 py-3 text-right">Total (C$)</th>
                        <th className="px-4 py-3 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {purchases.map((pur) => (
                        <tr
                          key={pur.id}
                          data-testid={`purchase-row-${pur.purchaseNumber}`}
                          className="hover:bg-[var(--surface-subtle)]/60"
                        >
                          <td className="px-4 py-3.5">
                            <p className="cge-num font-bold text-[var(--foreground)]">
                              {pur.purchaseNumber}
                            </p>
                            <p className="cge-num text-xs text-[var(--text-secondary)]">
                              {formatCalendarDateDisplay(pur.purchaseDate)}
                            </p>
                          </td>

                          <td className="px-4 py-3.5">
                            <p className="font-medium text-[var(--foreground)]">
                              {pur.supplierName}
                            </p>
                            {pur.supplierBrandName ? (
                              <div className="mt-1">
                                <CylinderBrandChip
                                  brandName={pur.supplierBrandName}
                                  colorHex={pur.supplierBrandColorHex}
                                  className="py-0 text-xs"
                                />
                              </div>
                            ) : null}
                          </td>

                          <td className="px-4 py-3.5">
                            <div className="space-y-1 text-xs">
                              {pur.items.slice(0, 2).map((item) => (
                                <p
                                  key={item.id}
                                  className="text-[var(--foreground)]"
                                >
                                  <span className="cge-num font-bold">
                                    {item.quantityReceived}×
                                  </span>{' '}
                                  {item.productName}
                                  {item.emptiesReturnedToSupplier > 0 ? (
                                    <span className="ml-1 text-[var(--text-secondary)]">
                                      (vacíos dev.:{' '}
                                      <span className="cge-num font-semibold">
                                        {item.emptiesReturnedToSupplier}
                                      </span>
                                      )
                                    </span>
                                  ) : null}
                                </p>
                              ))}
                              {pur.items.length > 2 ? (
                                <p className="text-[var(--text-secondary)]">
                                  +{pur.items.length - 2} línea(s) más
                                </p>
                              ) : null}
                            </div>
                          </td>

                          <td className="px-4 py-3.5">
                            <PurchaseStatusBadge status={pur.status} />
                          </td>

                          <td className="cge-num whitespace-nowrap px-4 py-3.5 text-right font-bold text-[var(--foreground)]">
                            {formatNio(pur.totalCostNio)}
                          </td>

                          <td className="px-4 py-3.5 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setDetailTarget(pur)}
                              >
                                <Eye
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                <span>Ver</span>
                              </Button>

                              {pur.status === 'DRAFT' && canConfirmPurchase ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  data-testid={`purchase-confirm-btn-${pur.purchaseNumber}`}
                                  onClick={() => setConfirmTarget(pur)}
                                >
                                  <CheckCircle2
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>Confirmar entrada</span>
                                </Button>
                              ) : null}

                              {pur.status === 'DRAFT' && canCreatePurchase ? (
                                <Button
                                  type="button"
                                  variant="critical"
                                  size="sm"
                                  data-testid={`purchase-cancel-btn-${pur.purchaseNumber}`}
                                  onClick={() => setCancelTarget(pur)}
                                >
                                  <XCircle
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>Anular</span>
                                </Button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {purMeta.totalPages > 1 ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-5 py-3 text-xs text-[var(--text-secondary)]">
                    <span className="cge-num">
                      Página {purMeta.page} de {purMeta.totalPages}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={purMeta.page <= 1}
                        onClick={() => setPurPage((p) => Math.max(1, p - 1))}
                      >
                        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                        <span>Anterior</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={purMeta.page >= purMeta.totalPages}
                        onClick={() =>
                          setPurPage((p) => Math.min(purMeta.totalPages, p + 1))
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
        /* PESTAÑA 2: PROVEEDORES */
        <Card>
          <CardHeader className="space-y-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-base">
                Catálogo de proveedores
              </CardTitle>
              <span className="cge-num text-xs text-[var(--text-secondary)]">
                {suppliers.length} proveedor(es)
              </span>
            </div>

            {!canManageSuppliers ? (
              <Alert variant="info">
                <span>
                  Vista de solo consulta. La creación, edición o desactivación de proveedores corresponde exclusivamente al Administrador General.
                </span>
              </Alert>
            ) : null}

            <div className="grid gap-2.5 sm:grid-cols-3">
              <div className="relative sm:col-span-2">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={supSearchInput}
                  onChange={(e) => setSupSearchInput(e.target.value)}
                  placeholder="Buscar por nombre, marca o teléfono..."
                  aria-label="Buscar proveedor"
                  className="pl-9"
                />
              </div>

              <Select
                aria-label="Filtrar estado de proveedor"
                value={supStatusFilter}
                onChange={(e) =>
                  setSupStatusFilter(e.target.value as '' | 'true' | 'false')
                }
              >
                <option value="">Todos los estados</option>
                <option value="true">Activos</option>
                <option value="false">Inactivos</option>
              </Select>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            {supError ? (
              <div className="p-4">
                <Alert variant="danger">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{supError}</span>
                </Alert>
              </div>
            ) : supLoading && suppliers.length === 0 ? (
              <div className="px-5 py-12 text-center text-sm text-[var(--text-secondary)]">
                Cargando proveedores...
              </div>
            ) : suppliers.length === 0 ? (
              <div className="px-5 py-12 text-center text-sm text-[var(--text-secondary)]">
                No hay proveedores registrados con los filtros actuales.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-y border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                      <th className="px-5 py-3">Proveedor</th>
                      <th className="px-4 py-3">Marca</th>
                      <th className="px-4 py-3">Teléfono</th>
                      <th className="px-4 py-3">Estado</th>
                      {canManageSuppliers ? (
                        <th className="px-5 py-3 text-right">Acciones</th>
                      ) : null}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {suppliers.map((sup) => (
                      <tr
                        key={sup.id}
                        data-testid={`supplier-row-${sup.id}`}
                        className="hover:bg-[var(--surface-subtle)]/60"
                      >
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-[var(--foreground)]">
                            {sup.name}
                          </p>
                          {sup.notes ? (
                            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                              {sup.notes}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3.5">
                          {sup.brandName ? (
                            <CylinderBrandChip
                              brandName={sup.brandName}
                              colorHex={sup.brandColorHex}
                              className="py-0 text-xs"
                            />
                          ) : (
                            <span className="text-xs text-[var(--muted-foreground)]">
                              Multimarca / General
                            </span>
                          )}
                        </td>
                        <td className="cge-num px-4 py-3.5 text-xs text-[var(--text-secondary)]">
                          {sup.phone || '—'}
                        </td>
                        <td className="px-4 py-3.5">
                          <Badge variant={sup.isActive ? 'success' : 'neutral'}>
                            {sup.isActive ? 'Activo' : 'Inactivo'}
                          </Badge>
                        </td>
                        {canManageSuppliers ? (
                          <td className="px-5 py-3.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setEditingSupplier(sup);
                                  setSupplierModalOpen(true);
                                }}
                              >
                                Editar
                              </Button>
                              {sup.isActive ? (
                                <Button
                                  type="button"
                                  variant="critical"
                                  size="sm"
                                  onClick={() =>
                                    setDeactivateSupplierTarget(sup)
                                  }
                                >
                                  Desactivar
                                </Button>
                              ) : (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() =>
                                    void handleReactivateSupplier(sup)
                                  }
                                >
                                  Reactivar
                                </Button>
                              )}
                            </div>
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
      )}

      {/* Modales blindados bajo demanda */}
      {createPurchaseOpen && canCreatePurchase && establishmentId ? (
        <CreatePurchaseModal
          open={createPurchaseOpen}
          establishmentId={establishmentId}
          suppliers={allSuppliers}
          products={products}
          onClose={() => setCreatePurchaseOpen(false)}
          onSuccess={(created) => {
            setCreatePurchaseOpen(false);
            setSuccessNotice(
              `Compra ${created.purchaseNumber} guardada en borrador. Confírmala para acreditar el stock en Inventario.`,
            );
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}

      {confirmTarget && canConfirmPurchase && establishmentId ? (
        <ConfirmPurchaseModal
          open={Boolean(confirmTarget)}
          establishmentId={establishmentId}
          purchase={confirmTarget}
          onClose={() => setConfirmTarget(null)}
          onSuccess={(confirmed) => {
            setConfirmTarget(null);
            setSuccessNotice(
              `Compra ${confirmed.purchaseNumber} confirmada e ingresada al Inventario y Kardex.`,
            );
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}

      {cancelTarget && canCreatePurchase && establishmentId ? (
        <CancelPurchaseModal
          open={Boolean(cancelTarget)}
          establishmentId={establishmentId}
          purchase={cancelTarget}
          onClose={() => setCancelTarget(null)}
          onSuccess={(voided) => {
            setCancelTarget(null);
            setSuccessNotice(`Compra ${voided.purchaseNumber} anulada.`);
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}

      {detailTarget ? (
        <PurchaseDetailModal
          open={Boolean(detailTarget)}
          purchase={detailTarget}
          onClose={() => setDetailTarget(null)}
        />
      ) : null}

      {supplierModalOpen && canManageSuppliers && establishmentId ? (
        <SupplierFormModal
          open={supplierModalOpen}
          establishmentId={establishmentId}
          brands={brands}
          editing={editingSupplier}
          onClose={() => {
            setSupplierModalOpen(false);
            setEditingSupplier(null);
          }}
          onSuccess={(sup) => {
            setSupplierModalOpen(false);
            setEditingSupplier(null);
            setSuccessNotice(
              editingSupplier
                ? `Proveedor "${sup.name}" actualizado correctamente.`
                : `Proveedor "${sup.name}" creado correctamente.`,
            );
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}

      {deactivateSupplierTarget && canManageSuppliers && establishmentId ? (
        <DeactivateSupplierModal
          open={Boolean(deactivateSupplierTarget)}
          establishmentId={establishmentId}
          supplier={deactivateSupplierTarget}
          onClose={() => setDeactivateSupplierTarget(null)}
          onSuccess={(sup) => {
            setDeactivateSupplierTarget(null);
            setSuccessNotice(`Proveedor "${sup.name}" desactivado.`);
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}
    </div>
  );
}
