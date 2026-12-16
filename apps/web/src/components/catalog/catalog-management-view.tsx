'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  Layers,
  Package,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  Ruler,
  Search,
  Tags,
  X,
} from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { catalogApi } from '@/lib/api/client';
import { getHumanErrorMessage, isAbortError } from '@/lib/api/error-messages';
import type {
  BrandItem,
  CatalogProduct,
  PaginationMeta,
  ProductCategoryItem,
  ProductSizeItem,
  SaleMode,
} from '@/lib/api/types';
import { useSession } from '@/lib/auth/session-context';
import { formatNio } from '@/lib/format/numbers';
import { cn } from '@/lib/utils';

const CatalogItemModal = dynamic(
  () => import('./catalog-modals').then((m) => m.CatalogItemModal),
  { ssr: false },
);
const ProductModal = dynamic(
  () => import('./catalog-modals').then((m) => m.ProductModal),
  { ssr: false },
);
const PriceModal = dynamic(
  () => import('./catalog-modals').then((m) => m.PriceModal),
  { ssr: false },
);
const ConfirmActionModal = dynamic(
  () => import('./catalog-modals').then((m) => m.ConfirmActionModal),
  { ssr: false },
);

type TabId = 'products' | 'brands' | 'categories' | 'sizes';
type StatusFilter = 'all' | 'active' | 'inactive';
type CommissionFilter = 'all' | 'yes' | 'no';

const EMPTY_META: PaginationMeta = { page: 1, limit: 10, total: 0, totalPages: 1 };
const PAGE_SIZE = 10;

const SALE_MODE_SHORT: Record<SaleMode, string> = {
  EXCHANGE: 'Int.',
  FULL_SALE: 'Venta',
  STANDARD: 'Est.',
};

function useDebouncedValue<T>(value: T, delay = 350): T {
  const [debounced, setDebounced] = React.useState(value);
  React.useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function statusToParam(status: StatusFilter): boolean | '' {
  if (status === 'active') return true;
  if (status === 'inactive') return false;
  return '';
}

function Pager({
  meta,
  onChange,
}: {
  meta: PaginationMeta;
  onChange: (page: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3 text-xs text-[var(--text-secondary)]">
      <span>
        Página {meta.page} de {meta.totalPages} · {meta.total} registro(s)
      </span>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange(meta.page - 1)}
          disabled={meta.page <= 1}
        >
          Anterior
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange(meta.page + 1)}
          disabled={meta.page >= meta.totalPages}
        >
          Siguiente
        </Button>
      </div>
    </div>
  );
}

function IconAction({
  label,
  onClick,
  children,
  disabled,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-50"
    >
      {children}
    </button>
  );
}

function CylinderChip({
  brandName,
  sizeLabel,
  color,
}: {
  brandName: string | null;
  sizeLabel: string | null;
  color: string | null;
}) {
  return (
    <span className="cge-cylinder-chip max-w-full">
      <span
        aria-hidden="true"
        className="h-4 w-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: color ?? '#94A3B8' }}
      />
      <span className="truncate">
        {brandName ?? 'Sin marca'}
        {sizeLabel ? ` · ${sizeLabel}` : ''}
      </span>
    </span>
  );
}

function ProductStatusBadges({ product }: { product: CatalogProduct }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Badge variant={product.isActive ? 'success' : 'neutral'}>
        {product.isActive ? 'Activo' : 'Inactivo'}
      </Badge>
      {product.isCommissionable ? <Badge variant="info">Comisionable</Badge> : null}
    </div>
  );
}

function ProductPrices({ product }: { product: CatalogProduct }) {
  return (
    <div className="space-y-0.5 text-right">
      {(['EXCHANGE', 'FULL_SALE', 'STANDARD'] as SaleMode[]).map((mode) => {
        const price = product.prices.find((p) => p.saleMode === mode);
        return (
          <p key={mode} className="cge-num text-xs text-[var(--foreground)]">
            <span className="mr-1 text-[var(--text-muted)]">{SALE_MODE_SHORT[mode]}</span>
            {price ? formatNio(price.unitPriceNio) : '—'}
          </p>
        );
      })}
    </div>
  );
}

interface ConfirmState {
  title: string;
  message: string;
  confirmLabel: string;
  critical: boolean;
  action: () => Promise<void>;
}

export function CatalogManagementView() {
  const { session, activeEstablishment } = useSession();
  const establishmentId = activeEstablishment?.id ?? null;

  const [activeTab, setActiveTab] = React.useState<TabId>('products');
  const [successNotice, setSuccessNotice] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);

  // Listas base (selects y filtros)
  const [categories, setCategories] = React.useState<ProductCategoryItem[]>([]);
  const [brands, setBrands] = React.useState<BrandItem[]>([]);
  const [sizes, setSizes] = React.useState<ProductSizeItem[]>([]);

  // Productos
  const [products, setProducts] = React.useState<CatalogProduct[]>([]);
  const [productMeta, setProductMeta] = React.useState<PaginationMeta>(EMPTY_META);
  const [productPage, setProductPage] = React.useState(1);
  const [productSearchInput, setProductSearchInput] = React.useState('');
  const debouncedProductSearch = useDebouncedValue(productSearchInput);
  const [productStatus, setProductStatus] = React.useState<StatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = React.useState('');
  const [brandFilter, setBrandFilter] = React.useState('');
  const [sizeFilter, setSizeFilter] = React.useState('');
  const [commissionFilter, setCommissionFilter] =
    React.useState<CommissionFilter>('all');
  const [productsLoading, setProductsLoading] = React.useState(true);
  const [productsStale, setProductsStale] = React.useState(false);
  const [productsError, setProductsError] = React.useState<string | null>(null);

  // Marcas / categorías / tamaños
  const [brandRows, setBrandRows] = React.useState<BrandItem[]>([]);
  const [brandMeta, setBrandMeta] = React.useState<PaginationMeta>(EMPTY_META);
  const [brandPage, setBrandPage] = React.useState(1);
  const [brandSearch, setBrandSearch] = React.useState('');
  const debouncedBrandSearch = useDebouncedValue(brandSearch);
  const [brandStatus, setBrandStatus] = React.useState<StatusFilter>('all');

  const [categoryRows, setCategoryRows] = React.useState<ProductCategoryItem[]>([]);
  const [categoryMeta, setCategoryMeta] =
    React.useState<PaginationMeta>(EMPTY_META);
  const [categoryPage, setCategoryPage] = React.useState(1);
  const [categorySearch, setCategorySearch] = React.useState('');
  const debouncedCategorySearch = useDebouncedValue(categorySearch);
  const [categoryStatus, setCategoryStatus] = React.useState<StatusFilter>('all');

  const [sizeRows, setSizeRows] = React.useState<ProductSizeItem[]>([]);
  const [sizeMeta, setSizeMeta] = React.useState<PaginationMeta>(EMPTY_META);
  const [sizePage, setSizePage] = React.useState(1);
  const [sizeSearch, setSizeSearch] = React.useState('');
  const debouncedSizeSearch = useDebouncedValue(sizeSearch);
  const [sizeStatus, setSizeStatus] = React.useState<StatusFilter>('all');

  // Modales
  const [itemModal, setItemModal] = React.useState<{
    kind: 'category' | 'brand' | 'size';
    item: ProductCategoryItem | BrandItem | ProductSizeItem | null;
  } | null>(null);
  const [productModal, setProductModal] = React.useState<{
    product: CatalogProduct | null;
  } | null>(null);
  const [priceProduct, setPriceProduct] = React.useState<CatalogProduct | null>(null);
  const [confirmState, setConfirmState] = React.useState<ConfirmState | null>(null);

  const productSeqRef = React.useRef(0);
  const productsLoadedRef = React.useRef(false);

  React.useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    Promise.all([
      catalogApi.listCategories(
        { page: 1, limit: 100, isActive: true },
        { establishmentId, signal: controller.signal },
      ),
      catalogApi.listBrands(
        { page: 1, limit: 100, isActive: true },
        { establishmentId, signal: controller.signal },
      ),
      catalogApi.listSizes(
        { page: 1, limit: 100, isActive: true },
        { establishmentId, signal: controller.signal },
      ),
    ])
      .then(([categoryRes, brandRes, sizeRes]) => {
        setCategories(categoryRes.data);
        setBrands(brandRes.data);
        setSizes(sizeRes.data);
      })
      .catch((err: unknown) => {
        if (!isAbortError(err)) {
          setCategories([]);
          setBrands([]);
          setSizes([]);
        }
      });
    return () => controller.abort();
  }, [session, establishmentId, refreshTick]);

  React.useEffect(() => {
    if (!session) return;
    const seq = ++productSeqRef.current;
    const controller = new AbortController();

    async function fetchProducts() {
      setProductsLoading(true);
      try {
        const res = await catalogApi.listProducts(
          {
            page: productPage,
            limit: PAGE_SIZE,
            search: debouncedProductSearch.trim() || undefined,
            isActive: statusToParam(productStatus),
            categoryId: categoryFilter || undefined,
            brandId: brandFilter || undefined,
            sizeId: sizeFilter || undefined,
            isCommissionable:
              commissionFilter === 'all' ? '' : commissionFilter === 'yes',
            sortBy: 'createdAt',
            sortOrder: 'desc',
          },
          { establishmentId, signal: controller.signal },
        );
        if (seq !== productSeqRef.current) return;
        setProducts(res.data);
        setProductMeta(res.meta);
        setProductsError(null);
        setProductsStale(false);
        productsLoadedRef.current = true;
      } catch (err: unknown) {
        if (isAbortError(err) || seq !== productSeqRef.current) return;
        setProductsError(
          getHumanErrorMessage(err, 'No fue posible actualizar el catálogo.'),
        );
        if (productsLoadedRef.current) setProductsStale(true);
      } finally {
        if (seq === productSeqRef.current) setProductsLoading(false);
      }
    }

    void fetchProducts();
    return () => controller.abort();
  }, [
    session,
    establishmentId,
    productPage,
    debouncedProductSearch,
    productStatus,
    categoryFilter,
    brandFilter,
    sizeFilter,
    commissionFilter,
    refreshTick,
  ]);

  React.useEffect(() => {
    if (!session || activeTab !== 'brands') return;
    const controller = new AbortController();
    catalogApi
      .listBrands(
        {
          page: brandPage,
          limit: PAGE_SIZE,
          search: debouncedBrandSearch.trim() || undefined,
          isActive: statusToParam(brandStatus),
          sortBy: 'createdAt',
          sortOrder: 'desc',
        },
        { establishmentId, signal: controller.signal },
      )
      .then((res) => {
        setBrandRows(res.data);
        setBrandMeta(res.meta);
      })
      .catch((err: unknown) => {
        if (!isAbortError(err)) {
          setBrandRows([]);
          setBrandMeta(EMPTY_META);
        }
      });
    return () => controller.abort();
  }, [session, establishmentId, activeTab, brandPage, debouncedBrandSearch, brandStatus, refreshTick]);

  React.useEffect(() => {
    if (!session || activeTab !== 'categories') return;
    const controller = new AbortController();
    catalogApi
      .listCategories(
        {
          page: categoryPage,
          limit: PAGE_SIZE,
          search: debouncedCategorySearch.trim() || undefined,
          isActive: statusToParam(categoryStatus),
          sortBy: 'createdAt',
          sortOrder: 'desc',
        },
        { establishmentId, signal: controller.signal },
      )
      .then((res) => {
        setCategoryRows(res.data);
        setCategoryMeta(res.meta);
      })
      .catch((err: unknown) => {
        if (!isAbortError(err)) {
          setCategoryRows([]);
          setCategoryMeta(EMPTY_META);
        }
      });
    return () => controller.abort();
  }, [session, establishmentId, activeTab, categoryPage, debouncedCategorySearch, categoryStatus, refreshTick]);

  React.useEffect(() => {
    if (!session || activeTab !== 'sizes') return;
    const controller = new AbortController();
    catalogApi
      .listSizes(
        {
          page: sizePage,
          limit: PAGE_SIZE,
          search: debouncedSizeSearch.trim() || undefined,
          isActive: statusToParam(sizeStatus),
          sortBy: 'createdAt',
          sortOrder: 'desc',
        },
        { establishmentId, signal: controller.signal },
      )
      .then((res) => {
        setSizeRows(res.data);
        setSizeMeta(res.meta);
      })
      .catch((err: unknown) => {
        if (!isAbortError(err)) {
          setSizeRows([]);
          setSizeMeta(EMPTY_META);
        }
      });
    return () => controller.abort();
  }, [session, establishmentId, activeTab, sizePage, debouncedSizeSearch, sizeStatus, refreshTick]);

  if (!session) return null;

  const mutationsDisabled = productsStale || productsLoading;

  function handleSaved(notice: string) {
    setSuccessNotice(notice);
    setRefreshTick((t) => t + 1);
  }

  function requestToggleProduct(product: CatalogProduct) {
    setConfirmState({
      title: product.isActive ? 'Desactivar producto' : 'Reactivar producto',
      message: product.isActive
        ? `El producto ${product.name} dejará de estar disponible para operaciones. No se borra físicamente.`
        : `El producto ${product.name} volverá a estar disponible para operaciones.`,
      confirmLabel: product.isActive ? 'Desactivar' : 'Reactivar',
      critical: product.isActive,
      action: async () => {
        if (!establishmentId) return;
        if (product.isActive) {
          await catalogApi.deactivateProduct(product.id, { establishmentId });
        } else {
          await catalogApi.updateProduct(
            product.id,
            { isActive: true },
            { establishmentId },
          );
        }
        handleSaved(
          product.isActive
            ? `Producto ${product.name} desactivado.`
            : `Producto ${product.name} reactivado.`,
        );
      },
    });
  }

  function requestToggleItem(
    kind: 'category' | 'brand' | 'size',
    item: ProductCategoryItem | BrandItem | ProductSizeItem,
  ) {
    const name =
      kind === 'size' ? (item as ProductSizeItem).label : (item as { name: string }).name;
    const isActive = item.isActive;
    setConfirmState({
      title: isActive ? 'Desactivar registro' : 'Reactivar registro',
      message: isActive
        ? `${name} quedará inactivo. No se borra físicamente.`
        : `${name} volverá a estar activo.`,
      confirmLabel: isActive ? 'Desactivar' : 'Reactivar',
      critical: isActive,
      action: async () => {
        if (!establishmentId) return;
        if (kind === 'category') {
          await catalogApi.updateCategory(
            item.id,
            { isActive: !isActive },
            { establishmentId },
          );
        } else if (kind === 'brand') {
          await catalogApi.updateBrand(
            item.id,
            { isActive: !isActive },
            { establishmentId },
          );
        } else {
          await catalogApi.updateSize(
            item.id,
            { isActive: !isActive },
            { establishmentId },
          );
        }
        handleSaved(`${name} ${isActive ? 'desactivado' : 'reactivado'}.`);
      },
    });
  }

  const tabs: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: 'products', label: 'Productos y Precios', icon: <Package className="h-4 w-4" /> },
    { id: 'brands', label: 'Marcas', icon: <Tags className="h-4 w-4" /> },
    { id: 'categories', label: 'Categorías', icon: <Layers className="h-4 w-4" /> },
    { id: 'sizes', label: 'Tamaños', icon: <Ruler className="h-4 w-4" /> },
  ];

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-heading text-2xl font-bold leading-8 tracking-[-0.02em] text-[var(--foreground)]">
            Catálogo y Precios
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Catálogo maestro aislado por establecimiento. Administración exclusiva de
            Administrador General.
          </p>
        </div>
        <Button
          type="button"
          onClick={() => {
            setSuccessNotice(null);
            if (activeTab === 'products') setProductModal({ product: null });
            else if (activeTab === 'brands') setItemModal({ kind: 'brand', item: null });
            else if (activeTab === 'categories') setItemModal({ kind: 'category', item: null });
            else setItemModal({ kind: 'size', item: null });
          }}
          disabled={mutationsDisabled}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {activeTab === 'products'
            ? 'Nuevo producto'
            : activeTab === 'brands'
              ? 'Nueva marca'
              : activeTab === 'categories'
                ? 'Nueva categoría'
                : 'Nuevo tamaño'}
        </Button>
      </div>

      {successNotice ? (
        <Alert variant="success" className="items-center justify-between">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{successNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessNotice(null)}
            aria-label="Cerrar aviso"
            className="rounded p-1 hover:bg-[#d1fae5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </Alert>
      ) : null}

      {productsStale ? (
        <Alert
          variant="warning"
          data-testid="stale-data-banner"
          className="flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">
                No fue posible actualizar la información. Estás viendo los últimos
                datos cargados.
              </p>
              {productsError ? <p className="mt-0.5 text-xs">{productsError}</p> : null}
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setRefreshTick((t) => t + 1)}
            className="shrink-0 bg-[var(--card)]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Reintentar
          </Button>
        </Alert>
      ) : null}

      {/* Pestañas */}
      <div
        role="tablist"
        aria-label="Secciones del catálogo"
        className="flex flex-wrap gap-1 rounded-xl border border-[var(--border)] bg-[var(--card)] p-1"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
                isActive
                  ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]',
              )}
            >
              {tab.icon}
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'products' ? (
        <section
          aria-labelledby="catalog-products-heading"
          className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)]"
        >
          <h2 id="catalog-products-heading" className="sr-only">
            Productos y precios vigentes
          </h2>

          <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4">
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative min-w-0 flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  aria-label="Buscar productos"
                  placeholder="Buscar por nombre o SKU…"
                  value={productSearchInput}
                  onChange={(e) => {
                    setProductSearchInput(e.target.value);
                    setProductPage(1);
                  }}
                  className="pl-9"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-10"
                onClick={() => {
                  setProductSearchInput('');
                  setProductStatus('all');
                  setCategoryFilter('');
                  setBrandFilter('');
                  setSizeFilter('');
                  setCommissionFilter('all');
                  setProductPage(1);
                }}
              >
                Limpiar filtros
              </Button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
              <select
                aria-label="Filtrar por categoría"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setProductPage(1);
                }}
                className="h-10 rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 text-sm"
              >
                <option value="">Todas las categorías</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filtrar por marca"
                value={brandFilter}
                onChange={(e) => {
                  setBrandFilter(e.target.value);
                  setProductPage(1);
                }}
                className="h-10 rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 text-sm"
              >
                <option value="">Todas las marcas</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filtrar por tamaño"
                value={sizeFilter}
                onChange={(e) => {
                  setSizeFilter(e.target.value);
                  setProductPage(1);
                }}
                className="h-10 rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 text-sm"
              >
                <option value="">Todos los tamaños</option>
                {sizes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filtrar por estado"
                value={productStatus}
                onChange={(e) => {
                  setProductStatus(e.target.value as StatusFilter);
                  setProductPage(1);
                }}
                className="h-10 rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 text-sm"
              >
                <option value="all">Todos los estados</option>
                <option value="active">Activos</option>
                <option value="inactive">Inactivos</option>
              </select>
              <select
                aria-label="Filtrar por comisionable"
                value={commissionFilter}
                onChange={(e) => {
                  setCommissionFilter(e.target.value as CommissionFilter);
                  setProductPage(1);
                }}
                className="h-10 rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 text-sm"
              >
                <option value="all">Comisionable: todos</option>
                <option value="yes">Solo comisionables</option>
                <option value="no">No comisionables</option>
              </select>
            </div>
          </div>

          {/* Tabla desktop */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[860px] text-left text-sm">
              <caption className="sr-only">
                Productos del catálogo de {activeEstablishment?.name ?? 'Sutiaba'}
              </caption>
              <thead className="bg-[var(--surface-subtle)] text-xs font-semibold text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-2.5">Producto</th>
                  <th className="px-4 py-2.5">Categoría</th>
                  <th className="px-4 py-2.5">Estado</th>
                  <th className="px-4 py-2.5 text-right">Precios vigentes</th>
                  <th className="sticky right-0 z-10 border-l border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2.5 text-right">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {productsLoading && products.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-[var(--text-secondary)]">
                      Cargando productos…
                    </td>
                  </tr>
                ) : products.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-[var(--text-secondary)]">
                      No hay productos que coincidan con los filtros.
                    </td>
                  </tr>
                ) : (
                  products.map((product) => (
                    <tr key={product.id} className="align-top">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[var(--foreground)]">{product.name}</p>
                        <p className="cge-num text-xs text-[var(--text-secondary)]">{product.sku}</p>
                        <div className="mt-1.5">
                          <CylinderChip
                            brandName={product.brand?.name ?? null}
                            sizeLabel={product.size?.label ?? null}
                            color={product.colorOverride ?? product.brand?.defaultColorHex ?? null}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                        {product.category.name}
                      </td>
                      <td className="px-4 py-3">
                        <ProductStatusBadges product={product} />
                      </td>
                      <td className="px-4 py-3">
                        <ProductPrices product={product} />
                      </td>
                      <td className="sticky right-0 z-10 border-l border-[var(--border)] bg-[var(--card)] px-3 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <IconAction
                            label={`Editar ${product.name}`}
                            onClick={() => setProductModal({ product })}
                            disabled={mutationsDisabled}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </IconAction>
                          <IconAction
                            label={`Precios de ${product.name}`}
                            onClick={() => setPriceProduct(product)}
                            disabled={mutationsDisabled}
                          >
                            <Coins className="h-3.5 w-3.5" aria-hidden="true" />
                          </IconAction>
                          <IconAction
                            label={`${product.isActive ? 'Desactivar' : 'Reactivar'} ${product.name}`}
                            onClick={() => requestToggleProduct(product)}
                            disabled={mutationsDisabled}
                          >
                            <Power className="h-3.5 w-3.5" aria-hidden="true" />
                          </IconAction>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Tarjetas móvil */}
          <ul className="divide-y divide-[var(--border-subtle)] md:hidden">
            {productsLoading && products.length === 0 ? (
              <li className="p-4 text-sm text-[var(--text-secondary)]">Cargando productos…</li>
            ) : products.length === 0 ? (
              <li className="p-4 text-sm text-[var(--text-secondary)]">
                No hay productos que coincidan con los filtros.
              </li>
            ) : (
              products.map((product) => (
                <li key={product.id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-[var(--foreground)]">{product.name}</p>
                      <p className="cge-num text-xs text-[var(--text-secondary)]">{product.sku}</p>
                    </div>
                    <ProductStatusBadges product={product} />
                  </div>
                  <CylinderChip
                    brandName={product.brand?.name ?? null}
                    sizeLabel={product.size?.label ?? null}
                    color={product.colorOverride ?? product.brand?.defaultColorHex ?? null}
                  />
                  <p className="text-xs text-[var(--text-secondary)]">
                    Categoría: {product.category.name}
                  </p>
                  <ProductPrices product={product} />
                  <div className="grid grid-cols-3 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setProductModal({ product })}
                      disabled={mutationsDisabled}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Editar
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setPriceProduct(product)}
                      disabled={mutationsDisabled}
                    >
                      <Coins className="h-3.5 w-3.5" aria-hidden="true" />
                      Precios
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => requestToggleProduct(product)}
                      disabled={mutationsDisabled}
                    >
                      <Power className="h-3.5 w-3.5" aria-hidden="true" />
                      {product.isActive ? 'Desactivar' : 'Reactivar'}
                    </Button>
                  </div>
                </li>
              ))
            )}
          </ul>

          <Pager meta={productMeta} onChange={setProductPage} />
        </section>
      ) : null}

      {activeTab === 'brands' ? (
        <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)]">
          <div className="flex flex-col gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" aria-hidden="true" />
              <Input
                type="search"
                aria-label="Buscar marcas"
                placeholder="Buscar por nombre o código…"
                value={brandSearch}
                onChange={(e) => {
                  setBrandSearch(e.target.value);
                  setBrandPage(1);
                }}
                className="pl-9"
              />
            </div>
            <select
              aria-label="Filtrar marcas por estado"
              value={brandStatus}
              onChange={(e) => {
                setBrandStatus(e.target.value as StatusFilter);
                setBrandPage(1);
              }}
              className="h-10 rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 text-sm"
            >
              <option value="all">Todos los estados</option>
              <option value="active">Activas</option>
              <option value="inactive">Inactivas</option>
            </select>
          </div>
          <ul className="divide-y divide-[var(--border-subtle)]">
            {brandRows.length === 0 ? (
              <li className="p-4 text-sm text-[var(--text-secondary)]">
                No hay marcas registradas.
              </li>
            ) : (
              brandRows.map((brand) => (
                <li key={brand.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <CylinderChip
                      brandName={brand.name}
                      sizeLabel={null}
                      color={brand.defaultColorHex}
                    />
                    <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                      <span className="cge-num">{brand.code}</span> ·{' '}
                      {brand.defaultColorName ?? 'Sin nombre de color'} ·{' '}
                      <span className="cge-num">{brand.defaultColorHex ?? '—'}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={brand.isActive ? 'success' : 'neutral'}>
                      {brand.isActive ? 'Activo' : 'Inactivo'}
                    </Badge>
                    <IconAction
                      label={`Editar ${brand.name}`}
                      onClick={() => setItemModal({ kind: 'brand', item: brand })}
                      disabled={mutationsDisabled}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </IconAction>
                    <IconAction
                      label={`${brand.isActive ? 'Desactivar' : 'Reactivar'} ${brand.name}`}
                      onClick={() => requestToggleItem('brand', brand)}
                      disabled={mutationsDisabled}
                    >
                      <Power className="h-3.5 w-3.5" aria-hidden="true" />
                    </IconAction>
                  </div>
                </li>
              ))
            )}
          </ul>
          <Pager meta={brandMeta} onChange={setBrandPage} />
        </section>
      ) : null}

      {activeTab === 'categories' ? (
        <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)]">
          <div className="flex flex-col gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" aria-hidden="true" />
              <Input
                type="search"
                aria-label="Buscar categorías"
                placeholder="Buscar por nombre o código…"
                value={categorySearch}
                onChange={(e) => {
                  setCategorySearch(e.target.value);
                  setCategoryPage(1);
                }}
                className="pl-9"
              />
            </div>
            <select
              aria-label="Filtrar categorías por estado"
              value={categoryStatus}
              onChange={(e) => {
                setCategoryStatus(e.target.value as StatusFilter);
                setCategoryPage(1);
              }}
              className="h-10 rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 text-sm"
            >
              <option value="all">Todos los estados</option>
              <option value="active">Activas</option>
              <option value="inactive">Inactivas</option>
            </select>
          </div>
          <ul className="divide-y divide-[var(--border-subtle)]">
            {categoryRows.length === 0 ? (
              <li className="p-4 text-sm text-[var(--text-secondary)]">
                No hay categorías registradas.
              </li>
            ) : (
              categoryRows.map((category) => (
                <li key={category.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--foreground)]">{category.name}</p>
                    <p className="cge-num text-xs text-[var(--text-secondary)]">{category.code}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={category.isActive ? 'success' : 'neutral'}>
                      {category.isActive ? 'Activo' : 'Inactivo'}
                    </Badge>
                    <IconAction
                      label={`Editar ${category.name}`}
                      onClick={() => setItemModal({ kind: 'category', item: category })}
                      disabled={mutationsDisabled}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </IconAction>
                    <IconAction
                      label={`${category.isActive ? 'Desactivar' : 'Reactivar'} ${category.name}`}
                      onClick={() => requestToggleItem('category', category)}
                      disabled={mutationsDisabled}
                    >
                      <Power className="h-3.5 w-3.5" aria-hidden="true" />
                    </IconAction>
                  </div>
                </li>
              ))
            )}
          </ul>
          <Pager meta={categoryMeta} onChange={setCategoryPage} />
        </section>
      ) : null}

      {activeTab === 'sizes' ? (
        <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)]">
          <div className="flex flex-col gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" aria-hidden="true" />
              <Input
                type="search"
                aria-label="Buscar tamaños"
                placeholder="Buscar presentaciones…"
                value={sizeSearch}
                onChange={(e) => {
                  setSizeSearch(e.target.value);
                  setSizePage(1);
                }}
                className="pl-9"
              />
            </div>
            <select
              aria-label="Filtrar tamaños por estado"
              value={sizeStatus}
              onChange={(e) => {
                setSizeStatus(e.target.value as StatusFilter);
                setSizePage(1);
              }}
              className="h-10 rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 text-sm"
            >
              <option value="all">Todos los estados</option>
              <option value="active">Activos</option>
              <option value="inactive">Inactivos</option>
            </select>
          </div>
          <ul className="divide-y divide-[var(--border-subtle)]">
            {sizeRows.length === 0 ? (
              <li className="p-4 text-sm text-[var(--text-secondary)]">
                No hay tamaños registrados.
              </li>
            ) : (
              sizeRows.map((size) => (
                <li key={size.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--foreground)]">{size.label}</p>
                    <p className="cge-num text-xs text-[var(--text-secondary)]">
                      {size.capacityValue} {size.capacityUnit}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={size.isActive ? 'success' : 'neutral'}>
                      {size.isActive ? 'Activo' : 'Inactivo'}
                    </Badge>
                    <IconAction
                      label={`Editar ${size.label}`}
                      onClick={() => setItemModal({ kind: 'size', item: size })}
                      disabled={mutationsDisabled}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </IconAction>
                    <IconAction
                      label={`${size.isActive ? 'Desactivar' : 'Reactivar'} ${size.label}`}
                      onClick={() => requestToggleItem('size', size)}
                      disabled={mutationsDisabled}
                    >
                      <Power className="h-3.5 w-3.5" aria-hidden="true" />
                    </IconAction>
                  </div>
                </li>
              ))
            )}
          </ul>
          <Pager meta={sizeMeta} onChange={setSizePage} />
        </section>
      ) : null}

      {itemModal ? (
        <CatalogItemModal
          open
          kind={itemModal.kind}
          item={itemModal.item}
          establishmentId={establishmentId}
          onClose={() => setItemModal(null)}
          onSaved={handleSaved}
        />
      ) : null}
      {productModal ? (
        <ProductModal
          open
          product={productModal.product}
          categories={categories}
          brands={brands}
          sizes={sizes}
          establishmentId={establishmentId}
          onClose={() => setProductModal(null)}
          onSaved={handleSaved}
        />
      ) : null}
      {priceProduct ? (
        <PriceModal
          open
          product={priceProduct}
          establishmentId={establishmentId}
          onClose={() => setPriceProduct(null)}
          onSaved={handleSaved}
        />
      ) : null}
      {confirmState ? (
        <ConfirmActionModal
          open
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          critical={confirmState.critical}
          onClose={() => setConfirmState(null)}
          onConfirm={async () => {
            await confirmState.action();
          }}
        />
      ) : null}
    </section>
  );
}