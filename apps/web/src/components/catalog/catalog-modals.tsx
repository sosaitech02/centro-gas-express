'use client';

import * as React from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ModalCancelButton, ModalDialog } from '@/components/ui/modal-dialog';
import { catalogApi } from '@/lib/api/client';
import { getHumanErrorMessage, isAbortError } from '@/lib/api/error-messages';
import type {
  BrandItem,
  CatalogProduct,
  ProductCategoryItem,
  ProductPriceItem,
  ProductSizeItem,
  SaleMode,
} from '@/lib/api/types';
import { formatOperationalDateTime } from '@/lib/format/dates';
import { formatNio, parseNioAmountInput } from '@/lib/format/numbers';

export type CatalogItemKind = 'category' | 'brand' | 'size';

const selectClass =
  'h-10 w-full rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 text-sm text-[var(--foreground)] focus-visible:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]';

const CODE_PATTERN = /^[A-Za-z0-9_-]{2,40}$/;
const HEX_PATTERN = /^#[0-9A-Fa-f]{6}$/;
const SKU_PATTERN = /^[A-Za-z0-9._-]{2,60}$/;

function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Alert variant="danger" className="text-xs">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </Alert>
  );
}

// ============================================================================
// Categorías / Marcas / Tamaños
// ============================================================================

interface CatalogItemModalProps {
  open: boolean;
  kind: CatalogItemKind;
  item: ProductCategoryItem | BrandItem | ProductSizeItem | null;
  establishmentId: string | null;
  onClose: () => void;
  onSaved: (notice: string) => void;
}

export function CatalogItemModal({
  open,
  kind,
  item,
  establishmentId,
  onClose,
  onSaved,
}: CatalogItemModalProps) {
  const [name, setName] = React.useState('');
  const [code, setCode] = React.useState('');
  const [colorName, setColorName] = React.useState('');
  const [colorHex, setColorHex] = React.useState('#1B4965');
  const [label, setLabel] = React.useState('');
  const [capacityValue, setCapacityValue] = React.useState('');
  const [capacityUnit, setCapacityUnit] = React.useState('LB');
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setError(null);
    if (kind === 'category') {
      const it = item as ProductCategoryItem | null;
      setName(it?.name ?? '');
      setCode(it?.code ?? '');
    } else if (kind === 'brand') {
      const it = item as BrandItem | null;
      setName(it?.name ?? '');
      setCode(it?.code ?? '');
      setColorName(it?.defaultColorName ?? '');
      setColorHex(it?.defaultColorHex ?? '#1B4965');
    } else {
      const it = item as ProductSizeItem | null;
      setLabel(it?.label ?? '');
      setCapacityValue(it?.capacityValue ?? '');
      setCapacityUnit(it?.capacityUnit ?? 'LB');
    }
  }, [open, kind, item]);

  const capacityValid =
    /^\d+(\.\d{1,2})?$/.test(capacityValue.trim()) &&
    Number(capacityValue) > 0;

  const valid =
    Boolean(establishmentId) &&
    (kind === 'category' || kind === 'brand'
      ? name.trim().length >= 2 &&
        CODE_PATTERN.test(code.trim()) &&
        (kind === 'brand' ? colorHex.trim() === '' || HEX_PATTERN.test(colorHex.trim()) : true)
      : label.trim().length >= 1 && capacityValid && capacityUnit.trim().length >= 1);

  const titles: Record<CatalogItemKind, string> = {
    category: item ? 'Editar categoría' : 'Nueva categoría',
    brand: item ? 'Editar marca' : 'Nueva marca',
    size: item ? 'Editar tamaño' : 'Nuevo tamaño',
  };

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!valid || submitting || !establishmentId) return;
    setSubmitting(true);
    setError(null);
    try {
      if (kind === 'category') {
        if (item) {
          await catalogApi.updateCategory(
            (item as ProductCategoryItem).id,
            { name: name.trim(), code: code.trim().toUpperCase() },
            { establishmentId },
          );
          onSaved('Categoría actualizada.');
        } else {
          await catalogApi.createCategory(
            { name: name.trim(), code: code.trim().toUpperCase() },
            { establishmentId },
          );
          onSaved('Categoría creada.');
        }
      } else if (kind === 'brand') {
        const payload = {
          name: name.trim(),
          code: code.trim().toUpperCase(),
          defaultColorName: colorName.trim() || null,
          defaultColorHex: colorHex.trim() || null,
        };
        if (item) {
          await catalogApi.updateBrand((item as BrandItem).id, payload, {
            establishmentId,
          });
          onSaved('Marca actualizada.');
        } else {
          await catalogApi.createBrand(payload, { establishmentId });
          onSaved('Marca creada.');
        }
      } else {
        const payload = {
          label: label.trim(),
          capacityValue: capacityValue.trim(),
          capacityUnit: capacityUnit.trim().toUpperCase(),
        };
        if (item) {
          await catalogApi.updateSize((item as ProductSizeItem).id, payload, {
            establishmentId,
          });
          onSaved('Tamaño actualizado.');
        } else {
          await catalogApi.createSize(payload, { establishmentId });
          onSaved('Tamaño creado.');
        }
      }
      onClose();
    } catch (err: unknown) {
      setError(getHumanErrorMessage(err, 'No fue posible guardar el registro.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={titles[kind]}
      description="Los registros se aíslan por establecimiento y nunca se borran físicamente."
      preventClose={submitting}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {kind === 'category' || kind === 'brand' ? (
          <>
            <div>
              <Label htmlFor="catalog-item-name">
                {kind === 'brand' ? 'Nombre de la marca' : 'Nombre de la categoría'}
              </Label>
              <Input
                id="catalog-item-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1"
                placeholder={kind === 'brand' ? 'TropiGas' : 'Cilindros de gas'}
              />
            </div>
            <div>
              <Label htmlFor="catalog-item-code">Código</Label>
              <Input
                id="catalog-item-code"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                className="cge-num mt-1"
                placeholder={kind === 'brand' ? 'TROPIGAS' : 'GAS'}
              />
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                2-40 caracteres alfanuméricos, guion o guion bajo.
              </p>
            </div>
          </>
        ) : (
          <>
            <div>
              <Label htmlFor="size-label">Etiqueta / presentación</Label>
              <Input
                id="size-label"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="mt-1"
                placeholder="25 lb"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="size-capacity">Capacidad</Label>
                <Input
                  id="size-capacity"
                  inputMode="decimal"
                  value={capacityValue}
                  onChange={(e) => setCapacityValue(e.target.value)}
                  className="cge-num mt-1"
                  placeholder="25.00"
                />
              </div>
              <div>
                <Label htmlFor="size-unit">Unidad</Label>
                <Input
                  id="size-unit"
                  value={capacityUnit}
                  onChange={(e) => setCapacityUnit(e.target.value.toUpperCase())}
                  className="cge-num mt-1"
                  placeholder="LB"
                />
              </div>
            </div>
          </>
        )}

        {kind === 'brand' ? (
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
            <p className="text-xs font-semibold text-[var(--foreground)]">
              Color de marca (Capa 3 — chip de cilindro)
            </p>
            <div className="mt-2 flex flex-wrap items-end gap-3">
              <div>
                <Label htmlFor="brand-color-picker">Selector</Label>
                <input
                  id="brand-color-picker"
                  type="color"
                  value={HEX_PATTERN.test(colorHex) ? colorHex : '#1B4965'}
                  onChange={(e) => setColorHex(e.target.value.toUpperCase())}
                  aria-label="Selector de color de marca"
                  className="mt-1 h-10 w-14 cursor-pointer rounded-lg border border-[var(--input)] bg-[var(--card)]"
                />
              </div>
              <div className="min-w-[140px] flex-1">
                <Label htmlFor="brand-color-hex">HEX (#RRGGBB)</Label>
                <Input
                  id="brand-color-hex"
                  value={colorHex}
                  onChange={(e) => setColorHex(e.target.value.toUpperCase())}
                  className="cge-num mt-1"
                  placeholder="#1B4965"
                />
              </div>
              <div className="pb-1">
                <span className="cge-cylinder-chip">
                  <span
                    aria-hidden="true"
                    className="h-4 w-1.5 rounded-full"
                    style={{ backgroundColor: HEX_PATTERN.test(colorHex) ? colorHex : '#1B4965' }}
                  />
                  {name.trim() || 'Marca'} · 25 lb
                </span>
              </div>
            </div>
            <p className="mt-2 text-xs text-[var(--text-secondary)]">
              El color pertenece a la capa de marca; no altera la paleta de interfaz de CGE.
            </p>
          </div>
        ) : null}

        {kind === 'size' && capacityValue.trim() !== '' && !capacityValid ? (
          <p className="text-xs text-[var(--status-danger-text)]">
            La capacidad debe ser mayor que 0 con hasta 2 decimales.
          </p>
        ) : null}

        <FormError message={error} />

        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button type="submit" disabled={!valid || submitting}>
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {submitting ? 'Guardando…' : 'Guardar'}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}

// ============================================================================
// Producto
// ============================================================================

interface ProductModalProps {
  open: boolean;
  product: CatalogProduct | null;
  categories: ProductCategoryItem[];
  brands: BrandItem[];
  sizes: ProductSizeItem[];
  establishmentId: string | null;
  onClose: () => void;
  onSaved: (notice: string) => void;
}

export function ProductModal({
  open,
  product,
  categories,
  brands,
  sizes,
  establishmentId,
  onClose,
  onSaved,
}: ProductModalProps) {
  const [sku, setSku] = React.useState('');
  const [name, setName] = React.useState('');
  const [categoryId, setCategoryId] = React.useState('');
  const [brandId, setBrandId] = React.useState('');
  const [sizeId, setSizeId] = React.useState('');
  const [colorOverride, setColorOverride] = React.useState('');
  const [isCommissionable, setIsCommissionable] = React.useState(false);
  const [tracksEmptyReturn, setTracksEmptyReturn] = React.useState(false);
  const [consumesMotoCapacity, setConsumesMotoCapacity] = React.useState(false);
  const [isActive, setIsActive] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [initialSnapshot, setInitialSnapshot] = React.useState('');
  const wasOpenRef = React.useRef(false);

  React.useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      setInitialSnapshot('');
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    const nextDraft = {
      sku: product?.sku ?? '',
      name: product?.name ?? '',
      categoryId: product?.category.id ?? categories[0]?.id ?? '',
      brandId: product?.brand?.id ?? '',
      sizeId: product?.size?.id ?? '',
      colorOverride: product?.colorOverride ?? '',
      isCommissionable: product?.isCommissionable ?? false,
      tracksEmptyReturn: product?.tracksEmptyReturn ?? false,
      consumesMotoCapacity: product?.consumesMotoCapacity ?? false,
      isActive: product?.isActive ?? true,
    };
    setError(null);
    setSku(nextDraft.sku);
    setName(nextDraft.name);
    setCategoryId(nextDraft.categoryId);
    setBrandId(nextDraft.brandId);
    setSizeId(nextDraft.sizeId);
    setColorOverride(nextDraft.colorOverride);
    setIsCommissionable(nextDraft.isCommissionable);
    setTracksEmptyReturn(nextDraft.tracksEmptyReturn);
    setConsumesMotoCapacity(nextDraft.consumesMotoCapacity);
    setIsActive(nextDraft.isActive);
    setInitialSnapshot(JSON.stringify(nextDraft));
  }, [open, product, categories]);

  const hasUnsavedChanges = React.useMemo(() => {
    if (!open || !initialSnapshot) return false;
    return (
      JSON.stringify({
        sku,
        name,
        categoryId,
        brandId,
        sizeId,
        colorOverride,
        isCommissionable,
        tracksEmptyReturn,
        consumesMotoCapacity,
        isActive,
      }) !== initialSnapshot
    );
  }, [
    open,
    initialSnapshot,
    sku,
    name,
    categoryId,
    brandId,
    sizeId,
    colorOverride,
    isCommissionable,
    tracksEmptyReturn,
    consumesMotoCapacity,
    isActive,
  ]);

  const valid =
    Boolean(establishmentId) &&
    SKU_PATTERN.test(sku.trim()) &&
    name.trim().length >= 2 &&
    categoryId.length > 0 &&
    (colorOverride.trim() === '' || HEX_PATTERN.test(colorOverride.trim()));

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!valid || submitting || !establishmentId) return;
    setSubmitting(true);
    setError(null);
    const base = {
      sku: sku.trim().toUpperCase(),
      name: name.trim(),
      categoryId,
      brandId: brandId || null,
      sizeId: sizeId || null,
      colorOverride: colorOverride.trim() || null,
      isCommissionable,
      tracksEmptyReturn,
      consumesMotoCapacity,
    };
    try {
      if (product) {
        await catalogApi.updateProduct(
          product.id,
          { ...base, isActive },
          { establishmentId },
        );
        onSaved('Producto actualizado.');
      } else {
        await catalogApi.createProduct(base, { establishmentId });
        onSaved('Producto creado.');
      }
      onClose();
    } catch (err: unknown) {
      setError(getHumanErrorMessage(err, 'No fue posible guardar el producto.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={product ? 'Editar producto' : 'Nuevo producto'}
      description="Categoría, marca y tamaño deben pertenecer al mismo establecimiento."
      size="lg"
      preventClose={submitting}
      hasUnsavedChanges={hasUnsavedChanges}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="product-name">Nombre</Label>
            <Input
              id="product-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1"
              placeholder="Cilindro TropiGas 25 lb"
            />
          </div>
          <div>
            <Label htmlFor="product-sku">SKU</Label>
            <Input
              id="product-sku"
              value={sku}
              onChange={(e) => setSku(e.target.value.toUpperCase())}
              className="cge-num mt-1"
              placeholder="TROP-25"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <Label htmlFor="product-category">Categoría</Label>
            <select
              id="product-category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className={`${selectClass} mt-1`}
            >
              <option value="">Selecciona…</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="product-brand">Marca</Label>
            <select
              id="product-brand"
              value={brandId}
              onChange={(e) => setBrandId(e.target.value)}
              className={`${selectClass} mt-1`}
            >
              <option value="">Sin marca</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="product-size">Tamaño</Label>
            <select
              id="product-size"
              value={sizeId}
              onChange={(e) => setSizeId(e.target.value)}
              className={`${selectClass} mt-1`}
            >
              <option value="">Sin tamaño</option>
              {sizes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <Label htmlFor="product-color">Color personalizado (opcional)</Label>
          <Input
            id="product-color"
            value={colorOverride}
            onChange={(e) => setColorOverride(e.target.value.toUpperCase())}
            className="cge-num mt-1 max-w-[180px]"
            placeholder="#0F2130"
          />
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex items-center gap-2 text-sm text-[var(--foreground)]">
            <input
              type="checkbox"
              checked={isCommissionable}
              onChange={(e) => setIsCommissionable(e.target.checked)}
              className="h-4 w-4 accent-[var(--primary)]"
            />
            Comisionable
          </label>
          <label className="flex items-center gap-2 text-sm text-[var(--foreground)]">
            <input
              type="checkbox"
              checked={tracksEmptyReturn}
              onChange={(e) => setTracksEmptyReturn(e.target.checked)}
              className="h-4 w-4 accent-[var(--primary)]"
            />
            Rastrea retorno de vacío
          </label>
          <label className="flex items-center gap-2 text-sm text-[var(--foreground)]">
            <input
              type="checkbox"
              checked={consumesMotoCapacity}
              onChange={(e) => setConsumesMotoCapacity(e.target.checked)}
              className="h-4 w-4 accent-[var(--primary)]"
            />
            Consume capacidad de moto
          </label>
          {product ? (
            <label className="flex items-center gap-2 text-sm text-[var(--foreground)]">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 accent-[var(--primary)]"
              />
              Producto activo
            </label>
          ) : null}
        </div>

        <FormError message={error} />

        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton disabled={submitting}>Cancelar</ModalCancelButton>
          <Button type="submit" disabled={!valid || submitting}>
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {submitting ? 'Guardando…' : 'Guardar producto'}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}

// ============================================================================
// Precios e historial
// ============================================================================

interface PriceModalProps {
  open: boolean;
  product: CatalogProduct | null;
  establishmentId: string | null;
  onClose: () => void;
  onSaved: (notice: string) => void;
}

const SALE_MODE_LABEL: Record<SaleMode, string> = {
  EXCHANGE: 'Intercambio',
  FULL_SALE: 'Venta completa',
  STANDARD: 'Estándar',
};

export function PriceModal({
  open,
  product,
  establishmentId,
  onClose,
  onSaved,
}: PriceModalProps) {
  const [saleMode, setSaleMode] = React.useState<SaleMode>('STANDARD');
  const [price, setPrice] = React.useState('');
  const [history, setHistory] = React.useState<ProductPriceItem[]>([]);
  const [historyLoading, setHistoryLoading] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [savedNotice, setSavedNotice] = React.useState<string | null>(null);
  const [historyTick, setHistoryTick] = React.useState(0);

  const exchangeAllowed = product?.tracksEmptyReturn === true;

  React.useEffect(() => {
    if (!open || !product) return;
    setError(null);
    setSavedNotice(null);
    setPrice('');
    setSaleMode(exchangeAllowed ? 'EXCHANGE' : 'STANDARD');
  }, [open, product, exchangeAllowed]);

  React.useEffect(() => {
    if (!open || !product || !establishmentId) return;
    const controller = new AbortController();
    setHistoryLoading(true);
    catalogApi
      .listPrices(product.id, { page: 1, limit: 50 }, { establishmentId, signal: controller.signal })
      .then((res) => setHistory(res.data))
      .catch((err: unknown) => {
        if (!isAbortError(err)) setHistory([]);
      })
      .finally(() => setHistoryLoading(false));
    return () => controller.abort();
  }, [open, product, establishmentId, historyTick]);

  const normalizedPrice = parseNioAmountInput(price);
  const valid =
    Boolean(establishmentId) &&
    Boolean(product) &&
    normalizedPrice !== null &&
    (saleMode !== 'EXCHANGE' || exchangeAllowed);

  const activeByMode = React.useMemo(() => {
    const map = new Map<SaleMode, ProductPriceItem>();
    for (const item of history) {
      if (item.effectiveTo === null) map.set(item.saleMode, item);
    }
    return map;
  }, [history]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!valid || !normalizedPrice || !product || !establishmentId || submitting) return;
    setSubmitting(true);
    setError(null);
    setSavedNotice(null);
    try {
      await catalogApi.versionPrice(
        product.id,
        { saleMode, unitPriceNio: normalizedPrice },
        { establishmentId },
      );
      const notice = `Precio de ${SALE_MODE_LABEL[saleMode].toLowerCase()} actualizado. La vigencia anterior fue cerrada.`;
      setSavedNotice(notice);
      onSaved(notice);
      setPrice('');
      setHistoryTick((t) => t + 1);
    } catch (err: unknown) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  function getErrorMessage(err: unknown): string {
    return getHumanErrorMessage(err, 'No fue posible registrar el precio.');
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={product ? `Precios · ${product.name}` : 'Precios'}
      description="Cada modalidad conserva su historial. Fijar un precio cierra la vigencia anterior de esa modalidad."
      size="lg"
      preventClose={submitting}
      hasUnsavedChanges={price.trim().length > 0}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div>
            <Label htmlFor="price-mode">Modalidad</Label>
            <select
              id="price-mode"
              value={saleMode}
              onChange={(e) => setSaleMode(e.target.value as SaleMode)}
              className={`${selectClass} mt-1`}
            >
              <option value="EXCHANGE" disabled={!exchangeAllowed}>
                Intercambio (EXCHANGE){exchangeAllowed ? '' : ' — requiere retorno de vacío'}
              </option>
              <option value="FULL_SALE">Venta completa (FULL_SALE)</option>
              <option value="STANDARD">Estándar (STANDARD)</option>
            </select>
          </div>
          <div>
            <Label htmlFor="price-amount">Nuevo precio (C$)</Label>
            <Input
              id="price-amount"
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="cge-num mt-1"
              placeholder="520.00"
            />
          </div>
          <Button type="submit" disabled={!valid || submitting}>
            {submitting ? 'Guardando…' : 'Fijar precio'}
          </Button>
        </div>

        {!exchangeAllowed ? (
          <Alert variant="info" className="text-xs">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              La modalidad Intercambio está deshabilitada porque este producto no
              rastrea retorno de envase vacío.
            </span>
          </Alert>
        ) : null}

        {savedNotice ? (
          <Alert variant="success" className="text-xs" data-testid="price-saved-notice">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{savedNotice}</span>
          </Alert>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-3">
          {(['EXCHANGE', 'FULL_SALE', 'STANDARD'] as SaleMode[]).map((mode) => {
            const active = activeByMode.get(mode);
            return (
              <div
                key={mode}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3"
              >
                <p className="text-xs font-semibold text-[var(--text-secondary)]">
                  {SALE_MODE_LABEL[mode]}
                </p>
                <p className="cge-num mt-1 text-lg font-bold text-[var(--foreground)]">
                  {active ? formatNio(active.unitPriceNio) : '—'}
                </p>
              </div>
            );
          })}
        </div>

        <FormError message={error} />

        <div>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--foreground)]">
              Historial de precios
            </h3>
            <Badge variant="neutral">{history.length} registro(s)</Badge>
          </div>
          <div className="mt-2 overflow-x-auto rounded-lg border border-[var(--border)]">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="bg-[var(--surface-subtle)] text-xs font-semibold text-[var(--text-secondary)]">
                <tr>
                  <th className="px-3 py-2">Modalidad</th>
                  <th className="px-3 py-2 text-right">Precio</th>
                  <th className="px-3 py-2">Vigencia</th>
                  <th className="px-3 py-2">Registrado por</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {historyLoading ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-4 text-[var(--text-secondary)]">
                      Cargando historial…
                    </td>
                  </tr>
                ) : history.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-4 text-[var(--text-secondary)]">
                      Este producto aún no tiene precios registrados.
                    </td>
                  </tr>
                ) : (
                  history.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2">
                        {SALE_MODE_LABEL[item.saleMode]}
                        {item.effectiveTo === null ? (
                          <Badge variant="success" className="ml-2">
                            Activo
                          </Badge>
                        ) : null}
                      </td>
                      <td className="cge-num px-3 py-2 text-right">
                        {formatNio(item.unitPriceNio)}
                      </td>
                      <td className="cge-num px-3 py-2 text-xs">
                        {formatOperationalDateTime(item.effectiveFrom)}
                        {item.effectiveTo ? ` → ${formatOperationalDateTime(item.effectiveTo)}` : ''}
                      </td>
                      <td className="px-3 py-2 text-xs">{item.createdByUser.fullName}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton disabled={submitting}>Cerrar</ModalCancelButton>
        </div>
      </form>
    </ModalDialog>
  );
}

// ============================================================================
// Confirmación de baja / alta lógica
// ============================================================================

interface ConfirmActionModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  critical?: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export function ConfirmActionModal({
  open,
  title,
  message,
  confirmLabel,
  critical = false,
  onClose,
  onConfirm,
}: ConfirmActionModalProps) {
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) setError(null);
  }, [open]);

  async function handleConfirm() {
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (err: unknown) {
      setError(getHumanErrorMessage(err, 'No fue posible completar la acción.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={title}
      description="Sin borrado físico: la operación solo cambia el estado lógico."
      preventClose={submitting}
    >
      <div className="space-y-4">
        <p className="text-sm text-[var(--text-secondary)]">{message}</p>
        <FormError message={error} />
        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button
            type="button"
            variant={critical ? 'critical' : 'default'}
            onClick={() => void handleConfirm()}
            disabled={submitting}
          >
            {submitting ? 'Procesando…' : confirmLabel}
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}