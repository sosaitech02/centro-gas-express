'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Banknote,
  Check,
  CheckCircle2,
  CreditCard,
  MapPin,
  Minus,
  Package,
  PackageCheck,
  Phone,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  Truck,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { formatNiPhoneDisplay } from '@/components/customers/customer-modals';
import { resolveOrderCustodyStatus } from '@/components/inventory/custody-guidance';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  catalogApi,
  createClientIdempotencyKey,
  custodyApi,
  customersApi,
  driversApi,
  inventoryApi,
  locationsApi,
  neighborhoodsApi,
  ordersApi,
  settingsApi,
} from '@/lib/api/client';
import { getHumanErrorMessage, isAbortError } from '@/lib/api/error-messages';
import {
  ApiClientError,
  type BrandItem,
  type CatalogProduct,
  type CreateOrderInput,
  type CreateOrderResponseData,
  type CustomerItem,
  type CustomerLocationLinkItem,
  type DriverCustodySummaryItem,
  type DriverListItem,
  type MatchCandidateItem,
  type NeighborhoodItem,
  type OrderSourceChannel,
  type PaymentMethod,
  type ProductBalanceRowItem,
  type ProductCategoryItem,
  type SaleMode,
} from '@/lib/api/types';
import { PERMISSIONS } from '@/lib/auth/permissions';
import { useSession } from '@/lib/auth/session-context';
import {
  convertUsdToNioExact,
  formatExchangeRate,
  formatNio,
  isDecimalGreaterOrEqual,
  multiplyNioAmount,
  parseNioAmountInput,
  subtractDecimalAmounts,
  sumNioAmounts,
} from '@/lib/format/numbers';
import { cn } from '@/lib/utils';
import {
  CylinderBrandChip,
  DriverAvailabilityBadge,
  formatExpectedTenderAmount,
  getProductModeOptions,
  isCashPaymentMethod,
  isPosPaymentMethod,
  ORDER_CHANNEL_LABELS,
  OrderStatusBadge,
  PAYMENT_METHOD_LABELS,
  SALE_MODE_LABELS,
} from './order-presentation';

const LoadCustodyModal = dynamic(
  () =>
    import('@/components/inventory/custody-modals').then(
      (m) => m.LoadCustodyModal,
    ),
  { ssr: false },
);

interface CartLine {
  key: string;
  product: CatalogProduct;
  fulfillmentMode: SaleMode;
  quantity: number;
  unitPriceNio: string;
}

interface SelectedLocationSummary {
  id: string;
  locationCode: string;
  neighborhoodId: string | null;
  neighborhoodName: string | null;
  primaryAddress: string;
  additionalReferences: string | null;
}

interface DuplicateCandidateDetail {
  locationId: string;
  locationCode: string;
  neighborhoodName: string | null;
  primaryAddress: string;
  additionalReferences: string | null;
  score: number;
  matchLevel: string;
}

interface CapacityConflictDetail {
  orderCylinderLoad: number;
  combinedAvailableCapacity: number;
}

function extractDuplicateCandidates(
  details?: unknown[],
): DuplicateCandidateDetail[] {
  if (!details || details.length === 0) return [];
  const first = details[0];
  if (!first || typeof first !== 'object') return [];
  const raw = (first as Record<string, unknown>).candidates;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      locationId: String(item.locationId ?? ''),
      locationCode: String(item.locationCode ?? ''),
      neighborhoodName:
        typeof item.neighborhoodName === 'string' ? item.neighborhoodName : null,
      primaryAddress: String(item.primaryAddress ?? ''),
      additionalReferences:
        typeof item.additionalReferences === 'string'
          ? item.additionalReferences
          : null,
      score: typeof item.score === 'number' ? item.score : 0,
      matchLevel: String(item.matchLevel ?? 'POSIBLE_DUPLICADO'),
    }))
    .filter((item) => item.locationId.length > 0);
}

function extractCapacityConflict(
  details?: unknown[],
): CapacityConflictDetail | null {
  if (!details || details.length === 0) return null;
  const raw = details[0];
  if (!raw || typeof raw !== 'object') return null;
  const first = raw as Record<string, unknown>;
  if (
    typeof first.orderCylinderLoad === 'number' &&
    typeof first.combinedAvailableCapacity === 'number'
  ) {
    return {
      orderCylinderLoad: first.orderCylinderLoad,
      combinedAvailableCapacity: first.combinedAvailableCapacity,
    };
  }
  return null;
}

/**
 * SCR-04 — Consola plana de Recepción Rápida de Pedidos en 1 sola pantalla.
 * - Zona 1 (Qué pide): usable desde el segundo 0, chips de marca, modalidad controlada y medidor de carga.
 * - Zona 2 (Quién pide y dónde): captura en línea (teléfono opcional, dirección principal y referencias separadas)
 *   con sugerencias asistidas sin auto-fusión.
 * - Pie (1 acción): asignación opcional de 1 o 2 motorizados + Registrar pedido / Registrar y asignar.
 */
export function QuickOrderConsole() {
  const { activeEstablishment, hasPermission } = useSession();
  const establishmentId = activeEstablishment?.id ?? null;

  const canCreateOrder = hasPermission(PERMISSIONS.ORDERS_CREATE);
  const canApproveOrder = hasPermission(PERMISSIONS.ORDERS_APPROVE);
  const canAssignDelivery = hasPermission(PERMISSIONS.DELIVERIES_ASSIGN);
  const canDispatchCustodyLoad = hasPermission(
    PERMISSIONS.INVENTORY_DISPATCH_LOAD,
  );

  // Catálogos iniciales
  const [categories, setCategories] = React.useState<ProductCategoryItem[]>([]);
  const [brands, setBrands] = React.useState<BrandItem[]>([]);
  const [products, setProducts] = React.useState<CatalogProduct[]>([]);
  const [neighborhoods, setNeighborhoods] = React.useState<NeighborhoodItem[]>([]);
  const [drivers, setDrivers] = React.useState<DriverListItem[]>([]);
  const [activeUsdRate, setActiveUsdRate] = React.useState<string | null>(null);
  const [bootLoading, setBootLoading] = React.useState(true);
  const [bootError, setBootError] = React.useState<string | null>(null);

  // Zona 1: Selector de productos y canasta
  const [selectedCategoryId, setSelectedCategoryId] = React.useState<string>('');
  const [selectedBrandId, setSelectedBrandId] = React.useState<string>('');
  const [activeProductId, setActiveProductId] = React.useState<string>('');
  const [selectedMode, setSelectedMode] = React.useState<SaleMode>('EXCHANGE');
  const [quantityInput, setQuantityInput] = React.useState<number>(1);
  const [cart, setCart] = React.useState<CartLine[]>([]);

  // Zona 2: Cliente y Domicilio
  const [sourceChannel, setSourceChannel] =
    React.useState<OrderSourceChannel>('PHONE');
  const [selectedCustomer, setSelectedCustomer] =
    React.useState<CustomerItem | null>(null);
  const [customerFullName, setCustomerFullName] = React.useState('');
  const [customerPhone, setCustomerPhone] = React.useState('');
  const [customerPhoneType, setCustomerPhoneType] = React.useState<
    'MOBILE' | 'LANDLINE'
  >('MOBILE');

  const [selectedLocation, setSelectedLocation] =
    React.useState<SelectedLocationSummary | null>(null);
  const [neighborhoodId, setNeighborhoodId] = React.useState('');
  const [primaryAddress, setPrimaryAddress] = React.useState('');
  const [additionalReferences, setAdditionalReferences] = React.useState('');

  // Sugerencias asistidas en vivo (debounce 350ms + AbortController)
  const [suggestionsLoading, setSuggestionsLoading] = React.useState(false);
  const [suggestedCustomers, setSuggestedCustomers] = React.useState<
    CustomerItem[]
  >([]);
  const [suggestedLocations, setSuggestedLocations] = React.useState<
    MatchCandidateItem[]
  >([]);
  const [liveSharedPhoneWarning, setLiveSharedPhoneWarning] =
    React.useState(false);
  const [liveSharedPhoneNames, setLiveSharedPhoneNames] = React.useState<
    string[]
  >([]);

  // Pie: Forma de pago prevista (opcional), asignación y envío
  const [expectedPaymentMethod, setExpectedPaymentMethod] = React.useState<
    PaymentMethod | ''
  >('');
  const [expectedTenderInput, setExpectedTenderInput] = React.useState('');
  const [selectedDriverIds, setSelectedDriverIds] = React.useState<string[]>([]);
  const [autoApprove, setAutoApprove] = React.useState(false);
  const [confirmDuplicate, setConfirmDuplicate] = React.useState(false);
  const [duplicateCandidates, setDuplicateCandidates] = React.useState<
    DuplicateCandidateDetail[]
  >([]);
  const [confirmCapacityOverride, setConfirmCapacityOverride] =
    React.useState(false);
  const [capacityConflict, setCapacityConflict] =
    React.useState<CapacityConflictDetail | null>(null);

  const [submitting, setSubmitting] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [createdOrder, setCreatedOrder] =
    React.useState<CreateOrderResponseData | null>(null);

  // Atajo directo de carga a custodia en pantalla de confirmación (Ola 3A.3)
  const [custodyDrivers, setCustodyDrivers] = React.useState<
    DriverCustodySummaryItem[]
  >([]);
  const [warehouseBalances, setWarehouseBalances] = React.useState<
    ProductBalanceRowItem[]
  >([]);
  const [custodyModalOpen, setCustodyModalOpen] = React.useState(false);
  const [custodyLoadedNotice, setCustodyLoadedNotice] = React.useState<
    string | null
  >(null);
  const [custodyRefreshTick, setCustodyRefreshTick] = React.useState(0);

  // Clave de idempotencia estable por intento; se invalida automáticamente ante cambios del formulario.
  const idempotencyKeyRef = React.useRef<string | null>(null);

  const invalidateIdempotencyKey = React.useCallback(() => {
    idempotencyKeyRef.current = null;
  }, []);

  // Consultar estado real de custodia cuando el pedido queda inmediatamente asignado
  React.useEffect(() => {
    if (
      !establishmentId ||
      !canDispatchCustodyLoad ||
      !createdOrder ||
      createdOrder.status !== 'ASSIGNED' ||
      createdOrder.activeDelivery?.deliveryType !== 'STANDARD_ORDER'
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
  }, [
    createdOrder,
    establishmentId,
    canDispatchCustodyLoad,
    custodyRefreshTick,
  ]);

  const createdOrderCustody = React.useMemo(
    () => resolveOrderCustodyStatus(createdOrder, custodyDrivers),
    [createdOrder, custodyDrivers],
  );

  // Carga inicial paralela de catálogos, barrios y motorizados
  const loadBootstrapData = React.useCallback(
    async (signal?: AbortSignal) => {
      if (!establishmentId) return;
      setBootLoading(true);
      setBootError(null);

      try {
        const [catRes, brandRes, prodRes, neighRes, drvRes, settingsRes] =
          await Promise.all([
            catalogApi.listCategories(
              { isActive: true, limit: 50 },
              { establishmentId, signal },
            ),
            catalogApi.listBrands(
              { isActive: true, limit: 50 },
              { establishmentId, signal },
            ),
            catalogApi.listProducts(
              { isActive: true, limit: 100 },
              { establishmentId, signal },
            ),
            neighborhoodsApi.list(
              { isActive: true, limit: 100 },
              { establishmentId, signal },
            ),
            canAssignDelivery
              ? driversApi.list({ isActive: true }, { establishmentId, signal })
              : Promise.resolve({ data: [] as DriverListItem[] }),
            settingsApi
              .get({ establishmentId, signal })
              .catch(() => null),
          ]);

        if (signal?.aborted) return;

        setCategories(catRes.data);
        setBrands(brandRes.data);
        setProducts(prodRes.data);
        setNeighborhoods(neighRes.data);
        setDrivers(drvRes.data);
        setActiveUsdRate(settingsRes?.data.exchangeRate?.rate ?? null);

        // Seleccionar primer producto con precio vigente al cargar para agilidad inmediata
        if (prodRes.data.length > 0) {
          const preferred =
            prodRes.data.find((p) => p.tracksEmptyReturn && p.prices.length > 0) ??
            prodRes.data[0];
          setActiveProductId((prev) => prev || preferred.id);
        }
      } catch (err) {
        if (isAbortError(err)) return;
        setBootError(getHumanErrorMessage(err));
      } finally {
        if (!signal?.aborted) {
          setBootLoading(false);
        }
      }
    },
    [establishmentId, canAssignDelivery],
  );

  React.useEffect(() => {
    const controller = new AbortController();
    void loadBootstrapData(controller.signal);
    return () => controller.abort();
  }, [loadBootstrapData]);

  // Marcas disponibles para el filtro: unión de marcas activas del catálogo
  // y marcas realmente presentes en los productos activos (evita omitir marcas con cilindros activos).
  const filterBrands = React.useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        defaultColorHex: string | null;
        hasCylinderProduct: boolean;
      }
    >();

    const scopedProducts = selectedCategoryId
      ? products.filter((p) => p.category.id === selectedCategoryId)
      : products;

    for (const product of scopedProducts) {
      if (!product.brand) continue;
      const existing = map.get(product.brand.id);
      if (existing) {
        if (product.tracksEmptyReturn) {
          existing.hasCylinderProduct = true;
        }
      } else {
        map.set(product.brand.id, {
          id: product.brand.id,
          name: product.brand.name,
          defaultColorHex: product.brand.defaultColorHex,
          hasCylinderProduct: product.tracksEmptyReturn,
        });
      }
    }

    if (!selectedCategoryId) {
      for (const brand of brands) {
        if (!map.has(brand.id)) {
          map.set(brand.id, {
            id: brand.id,
            name: brand.name,
            defaultColorHex: brand.defaultColorHex,
            hasCylinderProduct: false,
          });
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.hasCylinderProduct !== b.hasCylinderProduct) {
        return a.hasCylinderProduct ? -1 : 1;
      }
      return a.name.localeCompare(b.name, 'es');
    });
  }, [brands, products, selectedCategoryId]);

  // Productos filtrados por categoría y marca (cilindros primero para agilidad telefónica)
  const filteredProducts = React.useMemo(() => {
    return products
      .filter((p) => {
        if (selectedCategoryId && p.category.id !== selectedCategoryId) {
          return false;
        }
        if (selectedBrandId && p.brand?.id !== selectedBrandId) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.tracksEmptyReturn !== b.tracksEmptyReturn) {
          return a.tracksEmptyReturn ? -1 : 1;
        }
        return a.name.localeCompare(b.name, 'es');
      });
  }, [products, selectedCategoryId, selectedBrandId]);

  const activeProduct = React.useMemo(() => {
    return (
      filteredProducts.find((p) => p.id === activeProductId) ??
      filteredProducts[0] ??
      null
    );
  }, [filteredProducts, activeProductId]);

  const activeProductModes = React.useMemo(() => {
    return activeProduct ? getProductModeOptions(activeProduct) : [];
  }, [activeProduct]);

  // Sincronizar modalidad seleccionada cuando cambia el producto activo
  React.useEffect(() => {
    if (!activeProduct) return;
    const currentOpt = activeProductModes.find(
      (opt) => opt.mode === selectedMode && opt.enabled,
    );
    if (!currentOpt) {
      const firstEnabled = activeProductModes.find((opt) => opt.enabled);
      if (firstEnabled) {
        setSelectedMode(firstEnabled.mode);
      }
    }
  }, [activeProduct, activeProductModes, selectedMode]);

  const activeModeOption = React.useMemo(() => {
    return activeProductModes.find((opt) => opt.mode === selectedMode) ?? null;
  }, [activeProductModes, selectedMode]);

  // Cálculos en vivo de la canasta (centavos exactos + capacidad de cilindros)
  const cartSummary = React.useMemo(() => {
    const lineTotals = cart.map((line) =>
      multiplyNioAmount(line.unitPriceNio, line.quantity),
    );
    const totalNio = sumNioAmounts(lineTotals);
    const cylinderLoad = cart.reduce(
      (acc, line) =>
        acc + (line.product.consumesMotoCapacity ? line.quantity : 0),
      0,
    );
    const totalItems = cart.reduce((acc, line) => acc + line.quantity, 0);
    return { totalNio, cylinderLoad, totalItems };
  }, [cart]);

  // Vista previa exacta en vivo del cambio previsto en córdobas (centavos BigInt, cero float)
  const expectedPaymentPreview = React.useMemo(() => {
    if (!expectedPaymentMethod) {
      return {
        status: 'none' as const,
        parsedTender: null as string | null,
        nioEquivalent: null as string | null,
        changeNio: null as string | null,
        errorText: null as string | null,
      };
    }

    if (isPosPaymentMethod(expectedPaymentMethod)) {
      return {
        status: 'pos' as const,
        parsedTender: null,
        nioEquivalent: null,
        changeNio: null,
        errorText: null,
      };
    }

    const raw = expectedTenderInput.trim();
    if (!raw) {
      return {
        status: 'cash_empty' as const,
        parsedTender: null,
        nioEquivalent: null,
        changeNio: null,
        errorText: null,
      };
    }

    const parsedTender = parseNioAmountInput(raw);
    if (!parsedTender || parsedTender === '0.00') {
      return {
        status: 'invalid' as const,
        parsedTender: null,
        nioEquivalent: null,
        changeNio: null,
        errorText: 'Ingresa un monto válido mayor a cero (hasta 2 decimales).',
      };
    }

    if (expectedPaymentMethod === 'CASH_NIO') {
      if (cart.length === 0) {
        return {
          status: 'waiting_cart' as const,
          parsedTender,
          nioEquivalent: parsedTender,
          changeNio: null,
          errorText: null,
        };
      }
      if (!isDecimalGreaterOrEqual(parsedTender, cartSummary.totalNio)) {
        return {
          status: 'insufficient' as const,
          parsedTender,
          nioEquivalent: parsedTender,
          changeNio: null,
          errorText: `El monto ingresado (${formatNio(parsedTender)}) no cubre el total del pedido (${formatNio(cartSummary.totalNio)}).`,
        };
      }
      const changeNio = subtractDecimalAmounts(parsedTender, cartSummary.totalNio);
      return {
        status: changeNio === '0.00' ? ('exact' as const) : ('change' as const),
        parsedTender,
        nioEquivalent: parsedTender,
        changeNio,
        errorText: null,
      };
    }

    // CASH_USD: convertir con tipo de cambio vigente para vista previa en C$
    if (!activeUsdRate) {
      return {
        status: 'no_rate' as const,
        parsedTender,
        nioEquivalent: null,
        changeNio: null,
        errorText:
          'No hay tipo de cambio vigente configurado para calcular el cambio en córdobas.',
      };
    }

    const nioEquivalent = convertUsdToNioExact(parsedTender, activeUsdRate);
    if (!nioEquivalent) {
      return {
        status: 'invalid' as const,
        parsedTender: null,
        nioEquivalent: null,
        changeNio: null,
        errorText: 'Ingresa un monto en dólares válido.',
      };
    }

    if (cart.length === 0) {
      return {
        status: 'waiting_cart' as const,
        parsedTender,
        nioEquivalent,
        changeNio: null,
        errorText: null,
      };
    }

    if (!isDecimalGreaterOrEqual(nioEquivalent, cartSummary.totalNio)) {
      return {
        status: 'insufficient' as const,
        parsedTender,
        nioEquivalent,
        changeNio: null,
        errorText: `El equivalente (${formatNio(nioEquivalent)}) no cubre el total del pedido (${formatNio(cartSummary.totalNio)}).`,
      };
    }

    const changeNio = subtractDecimalAmounts(nioEquivalent, cartSummary.totalNio);
    return {
      status: changeNio === '0.00' ? ('exact' as const) : ('change' as const),
      parsedTender,
      nioEquivalent,
      changeNio,
      errorText: null,
    };
  }, [
    expectedPaymentMethod,
    expectedTenderInput,
    cart.length,
    cartSummary.totalNio,
    activeUsdRate,
  ]);

  // Capacidad combinada de los motorizados seleccionados
  const selectedDrivers = React.useMemo(() => {
    return selectedDriverIds
      .map((id) => drivers.find((d) => d.id === id))
      .filter((d): d is DriverListItem => Boolean(d));
  }, [selectedDriverIds, drivers]);

  const capacityCheck = React.useMemo(() => {
    if (selectedDrivers.length === 0) {
      return {
        hasSelection: false,
        hasCapacityLimit: false,
        combinedAvailable: null as number | null,
        exceeds: false,
      };
    }
    const unlimited = selectedDrivers.some((d) => d.availableCapacity === null);
    if (unlimited) {
      return {
        hasSelection: true,
        hasCapacityLimit: false,
        combinedAvailable: null as number | null,
        exceeds: false,
      };
    }
    const combinedAvailable = selectedDrivers.reduce(
      (sum, d) => sum + Math.max(0, d.availableCapacity ?? 0),
      0,
    );
    return {
      hasSelection: true,
      hasCapacityLimit: true,
      combinedAvailable,
      exceeds: cartSummary.cylinderLoad > combinedAvailable,
    };
  }, [selectedDrivers, cartSummary.cylinderLoad]);

  // Búsqueda asistida en vivo (debounce 350ms + AbortController)
  React.useEffect(() => {
    if (!establishmentId) return;

    const cleanName = customerFullName.trim();
    const cleanPhoneDigits = customerPhone.replace(/\D/g, '');
    const cleanAddress = primaryAddress.trim();
    const cleanRefs = additionalReferences.trim();

    const shouldSearchCustomers =
      !selectedCustomer &&
      (cleanName.length >= 2 || cleanPhoneDigits.length >= 4);

    const shouldSearchLocations =
      !selectedLocation &&
      (cleanPhoneDigits.length >= 4 || cleanAddress.length >= 4);

    if (!shouldSearchCustomers && !shouldSearchLocations) {
      setSuggestedCustomers([]);
      setSuggestedLocations([]);
      setLiveSharedPhoneWarning(false);
      setLiveSharedPhoneNames([]);
      setSuggestionsLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSuggestionsLoading(true);
      try {
        const searchTerm =
          cleanPhoneDigits.length >= 4 ? cleanPhoneDigits : cleanName;

        const [custRes, matchRes] = await Promise.all([
          shouldSearchCustomers
            ? customersApi.list(
                { search: searchTerm, isActive: true, limit: 5 },
                { establishmentId, signal: controller.signal },
              )
            : Promise.resolve(null),
          shouldSearchLocations
            ? locationsApi.matchSearch(
                {
                  phone: cleanPhoneDigits.length >= 4 ? cleanPhoneDigits : null,
                  neighborhoodId: neighborhoodId || null,
                  primaryAddress: cleanAddress.length >= 3 ? cleanAddress : null,
                  additionalReferences: cleanRefs.length >= 3 ? cleanRefs : null,
                  limit: 5,
                },
                { establishmentId, signal: controller.signal },
              )
            : Promise.resolve(null),
        ]);

        if (controller.signal.aborted) return;

        if (custRes) {
          setSuggestedCustomers(custRes.data);
        } else {
          setSuggestedCustomers([]);
        }

        if (matchRes) {
          setSuggestedLocations(matchRes.data.candidates);
          setLiveSharedPhoneWarning(
            matchRes.data.sharedPhoneWarning ||
              (cleanPhoneDigits.length >= 8 &&
                matchRes.data.matchedCustomers.length > 0),
          );
          setLiveSharedPhoneNames(
            matchRes.data.matchedCustomers.map((c) => c.fullName),
          );
        } else {
          setSuggestedLocations([]);
          setLiveSharedPhoneWarning(false);
          setLiveSharedPhoneNames([]);
        }
      } catch (err) {
        if (isAbortError(err)) return;
        // Sugerencias asistidas no bloquean la captura manual
      } finally {
        if (!controller.signal.aborted) {
          setSuggestionsLoading(false);
        }
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    establishmentId,
    selectedCustomer,
    selectedLocation,
    customerFullName,
    customerPhone,
    neighborhoodId,
    primaryAddress,
    additionalReferences,
  ]);

  // Handlers de Canasta
  function handleAddToCart() {
    if (!activeProduct || !activeModeOption || !activeModeOption.enabled) return;
    if (!activeModeOption.unitPriceNio) return;

    const safeQty = Math.max(1, Math.min(100, Math.floor(quantityInput || 1)));
    const key = `${activeProduct.id}:${activeModeOption.mode}`;

    invalidateIdempotencyKey();
    setCapacityConflict(null);
    setSubmitError(null);

    setCart((prev) => {
      const existing = prev.find((line) => line.key === key);
      if (existing) {
        return prev.map((line) =>
          line.key === key
            ? { ...line, quantity: Math.min(100, line.quantity + safeQty) }
            : line,
        );
      }
      return [
        ...prev,
        {
          key,
          product: activeProduct,
          fulfillmentMode: activeModeOption.mode,
          quantity: safeQty,
          unitPriceNio: activeModeOption.unitPriceNio!,
        },
      ];
    });

    setQuantityInput(1);
  }

  function handleUpdateLineQty(key: string, delta: number) {
    invalidateIdempotencyKey();
    setCapacityConflict(null);
    setCart((prev) =>
      prev
        .map((line) =>
          line.key === key
            ? { ...line, quantity: Math.min(100, line.quantity + delta) }
            : line,
        )
        .filter((line) => line.quantity > 0),
    );
  }

  function handleRemoveLine(key: string) {
    invalidateIdempotencyKey();
    setCapacityConflict(null);
    setCart((prev) => prev.filter((line) => line.key !== key));
  }

  // Selección asistida de cliente y/o domicilio (1 clic, sin auto-fusión)
  function applyCustomerSelection(
    customer: CustomerItem,
    alsoApplyPrimaryLocation: boolean,
  ) {
    invalidateIdempotencyKey();
    setSelectedCustomer(customer);
    setCustomerFullName(customer.fullName);
    const primaryPhone =
      customer.phones.find((p) => p.isPrimary) ?? customer.phones[0];
    setCustomerPhone(primaryPhone ? primaryPhone.normalizedPhone : '');
    setSuggestedCustomers([]);

    if (alsoApplyPrimaryLocation && customer.locations.length > 0) {
      const activeLocs = customer.locations.filter(
        (loc) => loc.locationStatus === 'ACTIVE',
      );
      const chosen = activeLocs.find((l) => l.isPrimary) ?? activeLocs[0];
      if (chosen) {
        applyLinkedLocationSelection(chosen);
      }
    }
  }

  function applyLinkedLocationSelection(loc: CustomerLocationLinkItem) {
    invalidateIdempotencyKey();
    setSelectedLocation({
      id: loc.locationId,
      locationCode: loc.locationCode,
      neighborhoodId: loc.neighborhood?.id ?? null,
      neighborhoodName: loc.neighborhood?.name ?? null,
      primaryAddress: loc.primaryAddress,
      additionalReferences: loc.additionalReferences,
    });
    setNeighborhoodId(loc.neighborhood?.id ?? '');
    setPrimaryAddress(loc.primaryAddress);
    setAdditionalReferences(loc.additionalReferences ?? '');
    setDuplicateCandidates([]);
    setConfirmDuplicate(false);
    setSuggestedLocations([]);
  }

  function applyMatchCandidateLocation(candidate: {
    locationId: string;
    locationCode: string;
    neighborhoodId?: string | null;
    neighborhoodName: string | null;
    primaryAddress: string;
    additionalReferences: string | null;
  }) {
    invalidateIdempotencyKey();
    setSelectedLocation({
      id: candidate.locationId,
      locationCode: candidate.locationCode,
      neighborhoodId: candidate.neighborhoodId ?? null,
      neighborhoodName: candidate.neighborhoodName,
      primaryAddress: candidate.primaryAddress,
      additionalReferences: candidate.additionalReferences,
    });
    if (candidate.neighborhoodId) {
      setNeighborhoodId(candidate.neighborhoodId);
    }
    setPrimaryAddress(candidate.primaryAddress);
    setAdditionalReferences(candidate.additionalReferences ?? '');
    setDuplicateCandidates([]);
    setConfirmDuplicate(false);
    setSuggestedLocations([]);
    setSubmitError(null);
  }

  function clearSelectedCustomer() {
    invalidateIdempotencyKey();
    setSelectedCustomer(null);
  }

  function clearSelectedLocation() {
    invalidateIdempotencyKey();
    setSelectedLocation(null);
  }

  function toggleDriverSelection(driverId: string) {
    invalidateIdempotencyKey();
    setCapacityConflict(null);
    setConfirmCapacityOverride(false);
    setSubmitError(null);

    setSelectedDriverIds((prev) => {
      if (prev.includes(driverId)) {
        return prev.filter((id) => id !== driverId);
      }
      if (prev.length >= 2) {
        return [prev[0], driverId];
      }
      return [...prev, driverId];
    });
  }

  function resetFormForNewOrder() {
    invalidateIdempotencyKey();
    setCart([]);
    setQuantityInput(1);
    setSourceChannel('PHONE');
    setSelectedCustomer(null);
    setCustomerFullName('');
    setCustomerPhone('');
    setCustomerPhoneType('MOBILE');
    setSelectedLocation(null);
    setNeighborhoodId('');
    setPrimaryAddress('');
    setAdditionalReferences('');
    setSuggestedCustomers([]);
    setSuggestedLocations([]);
    setLiveSharedPhoneWarning(false);
    setLiveSharedPhoneNames([]);
    setExpectedPaymentMethod('');
    setExpectedTenderInput('');
    setSelectedDriverIds([]);
    setAutoApprove(false);
    setConfirmDuplicate(false);
    setDuplicateCandidates([]);
    setConfirmCapacityOverride(false);
    setCapacityConflict(null);
    setSubmitError(null);
    setCreatedOrder(null);
    setCustodyDrivers([]);
    setWarehouseBalances([]);
    setCustodyModalOpen(false);
    setCustodyLoadedNotice(null);
    // Refrescar carga actual de motorizados para el siguiente pedido
    void loadBootstrapData();
  }

  async function handleSubmitOrder(event: React.FormEvent) {
    event.preventDefault();
    if (!establishmentId || !canCreateOrder || submitting) return;

    setSubmitError(null);

    if (cart.length === 0) {
      setSubmitError('Agrega al menos un producto al pedido antes de registrar.');
      return;
    }

    if (!selectedCustomer && customerFullName.trim().length < 2) {
      setSubmitError(
        'Ingresa el nombre completo del cliente o selecciona uno existente.',
      );
      return;
    }

    if (!selectedLocation && primaryAddress.trim().length < 4) {
      setSubmitError(
        'Ingresa la dirección principal de entrega (mínimo 4 caracteres) o selecciona un domicilio existente.',
      );
      return;
    }

    if (
      expectedPaymentPreview.status === 'invalid' ||
      expectedPaymentPreview.status === 'insufficient' ||
      expectedPaymentPreview.status === 'no_rate'
    ) {
      setSubmitError(
        expectedPaymentPreview.errorText ??
          'Verifica el monto previsto de pago antes de registrar el pedido.',
      );
      return;
    }

    const payload: CreateOrderInput = {
      sourceChannel,
      items: cart.map((line) => ({
        productId: line.product.id,
        fulfillmentMode: line.fulfillmentMode,
        quantity: line.quantity,
      })),
    };

    if (expectedPaymentMethod) {
      payload.expectedPaymentMethod = expectedPaymentMethod;
      if (
        isCashPaymentMethod(expectedPaymentMethod) &&
        expectedPaymentPreview.parsedTender
      ) {
        payload.expectedTenderAmount = expectedPaymentPreview.parsedTender;
      }
    }

    if (selectedCustomer) {
      payload.customerId = selectedCustomer.id;
    } else {
      const cleanPhone = customerPhone.trim();
      payload.inlineCustomer = {
        fullName: customerFullName.trim(),
        phone: cleanPhone.length > 0 ? cleanPhone : null,
        phoneType: customerPhoneType,
      };
    }

    if (selectedLocation) {
      payload.locationId = selectedLocation.id;
    } else {
      payload.inlineLocation = {
        neighborhoodId: neighborhoodId || null,
        primaryAddress: primaryAddress.trim(),
        additionalReferences: additionalReferences.trim() || null,
        confirmDuplicate,
      };
    }

    if (selectedDriverIds.length > 0 && canAssignDelivery) {
      payload.assignDriverIds = selectedDriverIds;
      if (confirmCapacityOverride) {
        payload.confirmCapacityOverride = true;
      }
    } else if (autoApprove && canApproveOrder) {
      payload.autoApprove = true;
    }

    const key =
      idempotencyKeyRef.current ?? createClientIdempotencyKey('order-create');
    idempotencyKeyRef.current = key;

    setSubmitting(true);
    try {
      const res = await ordersApi.create(payload, {
        establishmentId,
        idempotencyKey: key,
      });
      setCreatedOrder(res.data);
      setDuplicateCandidates([]);
      setCapacityConflict(null);
      idempotencyKeyRef.current = null;
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.errorCode === 'POSSIBLE_DUPLICATE') {
          setDuplicateCandidates(extractDuplicateCandidates(err.details));
          setSubmitError(
            'Encontramos domicilios muy similares al ingresado. Puedes seleccionar uno existente o confirmar manualmente que es un domicilio distinto.',
          );
          invalidateIdempotencyKey();
          return;
        }
        if (err.errorCode === 'DRIVER_CAPACITY_EXCEEDED') {
          setCapacityConflict(extractCapacityConflict(err.details));
          setSubmitError(getHumanErrorMessage(err));
          invalidateIdempotencyKey();
          return;
        }
      }
      setSubmitError(getHumanErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  const submitButtonLabel =
    selectedDriverIds.length > 0 ? 'Registrar y asignar' : 'Registrar pedido';

  if (createdOrder) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-heading text-2xl font-bold tracking-[-0.02em] text-[var(--foreground)]">
              Pedido registrado correctamente
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              El pedido quedó guardado en {activeEstablishment?.name ?? 'el establecimiento'}.
            </p>
          </div>
          <Link
            href="/orders"
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Ir a Pedidos y Despacho</span>
          </Link>
        </div>

        <Card>
          <CardContent className="space-y-5 p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--status-success-bg)] text-[var(--status-success-text)]">
                  <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      data-testid="created-order-number"
                      className="cge-num text-xl font-bold text-[var(--foreground)]"
                    >
                      {createdOrder.orderNumber}
                    </span>
                    <OrderStatusBadge status={createdOrder.status} />
                  </div>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">
                    Cliente:{' '}
                    <strong className="text-[var(--foreground)]">
                      {createdOrder.customer.snapshotName}
                    </strong>{' '}
                    · Canal: {ORDER_CHANNEL_LABELS[createdOrder.sourceChannel]}
                  </p>
                </div>
              </div>

              <div className="text-left sm:text-right">
                <p className="text-xs font-medium uppercase tracking-wide text-[var(--muted-foreground)]">
                  Total del pedido
                </p>
                <p className="cge-num text-2xl font-bold text-[var(--primary)]">
                  {formatNio(createdOrder.totalNio)}
                </p>
              </div>
            </div>

            {createdOrder.sharedPhoneWarning ? (
              <Alert variant="warning" data-testid="created-shared-phone-warning">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-semibold">
                    Teléfono compartido detectado
                  </p>
                  <p className="mt-0.5 text-xs">
                    El número registrado también aparece asociado a otro cliente. Los registros se mantienen separados para evitar mezclas de historial.
                  </p>
                </div>
              </Alert>
            ) : null}

            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                  Dirección principal
                </p>
                <p className="mt-1 text-sm font-medium text-[var(--foreground)]">
                  {createdOrder.location.neighborhoodName
                    ? `${createdOrder.location.neighborhoodName} · `
                    : ''}
                  {createdOrder.location.primaryAddress}
                </p>
                <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                  Referencias adicionales
                </p>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">
                  {createdOrder.location.additionalReferences ||
                    'Sin referencias adicionales registradas.'}
                </p>
              </div>

              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                  Productos y despacho
                </p>
                <ul className="mt-2 space-y-1.5 text-sm">
                  {createdOrder.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2"
                    >
                      <span className="flex items-center gap-2">
                        <span className="cge-num font-semibold">
                          {item.quantity}×
                        </span>
                        <span>{item.productName}</span>
                        <span className="text-xs text-[var(--text-secondary)]">
                          ({SALE_MODE_LABELS[item.fulfillmentMode]})
                        </span>
                      </span>
                      <span className="cge-num font-semibold">
                        {formatNio(item.lineTotalNio)}
                      </span>
                    </li>
                  ))}
                </ul>
                {createdOrder.activeDelivery ? (
                  <p className="mt-3 border-t border-[var(--border-subtle)] pt-2.5 text-xs text-[var(--text-secondary)]">
                    Motorizado(s) asignado(s):{' '}
                    <strong className="text-[var(--foreground)]">
                      {createdOrder.activeDelivery.participants
                        .map((p) => `${p.fullName} (${p.driverCode})`)
                        .join(', ')}
                    </strong>
                  </p>
                ) : (
                  <p className="mt-3 border-t border-[var(--border-subtle)] pt-2.5 text-xs text-[var(--text-secondary)]">
                    Pendiente de asignación en el tablero de despacho.
                  </p>
                )}
                {createdOrder.expectedPaymentMethod ? (
                  <div className="mt-2.5 rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs">
                    <span className="font-semibold text-[var(--foreground)]">
                      Pago previsto:{' '}
                      {PAYMENT_METHOD_LABELS[createdOrder.expectedPaymentMethod]}
                    </span>
                    {isPosPaymentMethod(createdOrder.expectedPaymentMethod) ? (
                      <span className="ml-2 font-semibold text-[var(--primary)]">
                        · Llevar datáfono POS
                      </span>
                    ) : createdOrder.expectedChangeNio !== null ? (
                      <span className="ml-2">
                        · Paga con{' '}
                        <strong className="cge-num">
                          {formatExpectedTenderAmount(
                            createdOrder.expectedPaymentMethod,
                            createdOrder.expectedTenderAmount,
                          )}
                        </strong>
                        {' · '}
                        {createdOrder.expectedChangeNio === '0.00' ? (
                          <strong className="text-[var(--status-success-text)]">
                            Pago exacto (sin cambio)
                          </strong>
                        ) : (
                          <strong className="cge-num text-[var(--primary)]">
                            Llevar cambio: {formatNio(createdOrder.expectedChangeNio)}
                          </strong>
                        )}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>

            {custodyLoadedNotice ? (
              <Alert
                variant="success"
                data-testid="created-order-custody-loaded-banner"
              >
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{custodyLoadedNotice}</span>
              </Alert>
            ) : null}

            {canDispatchCustodyLoad &&
            createdOrderCustody.applicable &&
            !createdOrderCustody.isCovered ? (
              <div
                data-testid="created-order-custody-shortfall-box"
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]/80 px-4 py-3 text-xs"
              >
                <div className="space-y-1">
                  <p className="font-semibold text-[var(--status-warning-text)]">
                    Falta entregar carga física desde bodega al motorizado
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {createdOrderCustody.shortfallItems.map((si) => (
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
                  data-testid="created-order-load-custody-btn"
                  onClick={() => setCustodyModalOpen(true)}
                >
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  <span>Entregar carga a moto</span>
                </Button>
              </div>
            ) : canDispatchCustodyLoad &&
              createdOrderCustody.applicable &&
              createdOrderCustody.isCovered ? (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--status-success-border)] bg-[var(--status-success-bg)]/70 px-4 py-2.5 text-xs">
                <Badge
                  variant="success"
                  data-testid="created-order-custody-ready-badge"
                >
                  <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Carga lista en moto</span>
                </Badge>
                <span className="text-[var(--status-success-text)]">
                  El motorizado ya cuenta con las unidades necesarias para este pedido.
                </span>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button type="button" onClick={resetFormForNewOrder}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Registrar otro pedido</span>
              </Button>
              <Link
                href={`/orders/${createdOrder.id}`}
                className={buttonVariants({ variant: 'outline' })}
              >
                Ver detalle del pedido
              </Link>
              <Link
                href="/orders"
                className={buttonVariants({ variant: 'ghost' })}
              >
                Ir al tablero de despacho
              </Link>
            </div>
          </CardContent>
        </Card>

        {custodyModalOpen &&
        establishmentId &&
        createdOrderCustody.applicable ? (
          <LoadCustodyModal
            open={custodyModalOpen}
            establishmentId={establishmentId}
            drivers={custodyDrivers}
            products={warehouseBalances}
            initialDriverId={createdOrderCustody.primaryDriverId}
            prefillItems={createdOrderCustody.prefillItems}
            prefillNotes={createdOrderCustody.prefillNotes}
            contextOrderNumber={createdOrder.orderNumber}
            onClose={() => setCustodyModalOpen(false)}
            onSuccess={() => {
              setCustodyModalOpen(false);
              setCustodyLoadedNotice(
                'Carga entregada al motorizado. Listo para salir a ruta.',
              );
              setCustodyRefreshTick((t) => t + 1);
            }}
          />
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Encabezado compacto de pantalla */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-[-0.02em] text-[var(--foreground)]">
            Recepción rápida de pedidos
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Agrega lo que pide el cliente desde el inicio de la llamada, identifica el domicilio y asigna motorizado en una sola pantalla.
          </p>
        </div>

        <Link
          href="/orders"
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Pedidos y Despacho</span>
        </Link>
      </div>

      {bootError ? (
        <Alert variant="danger">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="flex flex-1 flex-wrap items-center justify-between gap-2">
            <span>{bootError}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void loadBootstrapData()}
            >
              Reintentar
            </Button>
          </div>
        </Alert>
      ) : null}

      <form onSubmit={handleSubmitOrder} className="space-y-5" noValidate>
        <div className="grid gap-5 xl:grid-cols-12">
          {/* ================================================================
              ZONA 1 — QUÉ PIDE (PRODUCTOS Y CANASTA)
              ================================================================ */}
          <Card className="xl:col-span-7">
            <CardHeader className="p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Package
                    className="h-4 w-4 text-[var(--primary)]"
                    aria-hidden="true"
                  />
                  <CardTitle className="text-base">
                    1. Qué pide el cliente
                  </CardTitle>
                </div>
                <span className="cge-num text-xs font-medium text-[var(--text-secondary)]">
                  {cartSummary.totalItems}{' '}
                  {cartSummary.totalItems === 1 ? 'unidad' : 'unidades'} en pedido
                </span>
              </div>
            </CardHeader>

            <CardContent className="space-y-4 p-4 sm:p-5">
              {bootLoading ? (
                <div className="space-y-3 py-6 text-center text-sm text-[var(--text-secondary)]">
                  Cargando catálogo de productos y precios vigentes...
                </div>
              ) : (
                <>
                  {/* Filtros rápidos de Categoría */}
                  <div className="space-y-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                      Categoría
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCategoryId('');
                          setSelectedBrandId('');
                        }}
                        className={cn(
                          'rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors',
                          selectedCategoryId === ''
                            ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)]'
                            : 'border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:bg-[var(--surface-subtle)]',
                        )}
                      >
                        Todas
                      </button>
                      {categories.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => {
                            setSelectedCategoryId(cat.id);
                            setSelectedBrandId('');
                          }}
                          className={cn(
                            'rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors',
                            selectedCategoryId === cat.id
                              ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)]'
                              : 'border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:bg-[var(--surface-subtle)]',
                          )}
                        >
                          {cat.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Filtro rápido de Marca con chips rectangulares */}
                  {filterBrands.length > 0 ? (
                    <div className="space-y-2" data-testid="brand-filter-bar">
                      <span className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                        Marca de cilindro
                      </span>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedBrandId('')}
                          className={cn(
                            'rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors',
                            selectedBrandId === ''
                              ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                              : 'border-[var(--border)] bg-[var(--card)] text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]',
                          )}
                        >
                          Todas las marcas
                        </button>
                        {filterBrands.map((brand) => {
                          const isSelected = selectedBrandId === brand.id;
                          return (
                            <button
                              key={brand.id}
                              type="button"
                              data-testid={`brand-filter-${brand.name}`}
                              onClick={() =>
                                setSelectedBrandId(isSelected ? '' : brand.id)
                              }
                              className={cn(
                                'rounded-md transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
                                isSelected
                                  ? 'ring-2 ring-[var(--primary)] ring-offset-1'
                                  : 'opacity-90 hover:opacity-100',
                              )}
                            >
                              <CylinderBrandChip
                                brandName={brand.name}
                                colorHex={brand.defaultColorHex}
                              />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  {/* Selector rápido de Producto / Presentación */}
                  <div className="space-y-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                      Producto y presentación
                    </span>
                    {filteredProducts.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-[var(--border)] p-4 text-center text-sm text-[var(--text-secondary)]">
                        No hay productos activos para este filtro.
                      </p>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {filteredProducts.map((product) => {
                          const isSelected = activeProduct?.id === product.id;
                          const opts = getProductModeOptions(product);
                          const primaryOpt = opts.find((o) => o.enabled);
                          return (
                            <button
                              key={product.id}
                              type="button"
                              data-testid={`product-option-${product.sku}`}
                              onClick={() => setActiveProductId(product.id)}
                              className={cn(
                                'flex flex-col items-start gap-1.5 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
                                isSelected
                                  ? 'border-[var(--primary)] bg-[var(--primary-soft)]'
                                  : 'border-[var(--border)] bg-[var(--card)] hover:bg-[var(--surface-subtle)]',
                              )}
                            >
                              <div className="flex w-full items-center justify-between gap-2">
                                <CylinderBrandChip
                                  brandName={product.brand?.name ?? product.category.name}
                                  sizeLabel={product.size?.label ?? null}
                                  colorHex={
                                    product.colorOverride ??
                                    product.brand?.defaultColorHex ??
                                    null
                                  }
                                />
                                {primaryOpt?.unitPriceNio ? (
                                  <span className="cge-num text-sm font-bold text-[var(--foreground)]">
                                    {formatNio(primaryOpt.unitPriceNio)}
                                  </span>
                                ) : (
                                  <span className="text-xs text-[var(--status-danger-text)]">
                                    Sin precio
                                  </span>
                                )}
                              </div>
                              <p className="text-xs font-medium text-[var(--foreground)]">
                                {product.name}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Barra de modalidad, cantidad y agregar */}
                  {activeProduct ? (
                    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-[var(--foreground)]">
                          {activeProduct.name}
                        </p>
                        {activeProduct.consumesMotoCapacity ? (
                          <span className="text-xs text-[var(--text-secondary)]">
                            Cuenta en capacidad de moto
                          </span>
                        ) : (
                          <span className="text-xs text-[var(--text-secondary)]">
                            Accesorio · No ocupa espacio de cilindro
                          </span>
                        )}
                      </div>

                      <div className="mt-3 grid gap-3 sm:grid-cols-12 sm:items-end">
                        {/* Modalidad */}
                        <div className="space-y-1.5 sm:col-span-6">
                          <span className="block text-xs font-medium text-[var(--text-secondary)]">
                            Modalidad de venta
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {activeProductModes.map((opt) => {
                              const isChosen =
                                opt.enabled && selectedMode === opt.mode;
                              return (
                                <button
                                  key={opt.mode}
                                  type="button"
                                  disabled={!opt.enabled}
                                  title={opt.disabledReason ?? undefined}
                                  data-testid={`mode-option-${opt.mode}`}
                                  onClick={() => setSelectedMode(opt.mode)}
                                  className={cn(
                                    'flex flex-col items-start rounded-lg border px-3 py-1.5 text-left text-xs transition-colors',
                                    !opt.enabled
                                      ? 'cursor-not-allowed border-[var(--border-subtle)] bg-[var(--secondary)] text-[var(--muted-foreground)] opacity-60'
                                      : isChosen
                                        ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)]'
                                        : 'border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:bg-[var(--primary-soft)]',
                                  )}
                                >
                                  <span className="font-semibold">
                                    {opt.label}
                                  </span>
                                  <span
                                    className={cn(
                                      'cge-num text-[11px]',
                                      isChosen
                                        ? 'text-[var(--primary-foreground)]/90'
                                        : 'text-[var(--text-secondary)]',
                                    )}
                                  >
                                    {opt.unitPriceNio
                                      ? formatNio(opt.unitPriceNio)
                                      : 'No disponible'}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                          {!activeProduct.tracksEmptyReturn ? (
                            <p className="text-[11px] text-[var(--text-secondary)]">
                              La modalidad Intercambio está deshabilitada porque este artículo no requiere retorno de envase.
                            </p>
                          ) : null}
                        </div>

                        {/* Cantidad */}
                        <div className="space-y-1.5 sm:col-span-3">
                          <Label htmlFor="quick-order-qty" className="text-xs">
                            Cantidad
                          </Label>
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              aria-label="Disminuir cantidad"
                              onClick={() =>
                                setQuantityInput((q) => Math.max(1, q - 1))
                              }
                              className="h-10 w-10 px-0"
                            >
                              <Minus className="h-4 w-4" aria-hidden="true" />
                            </Button>
                            <Input
                              id="quick-order-qty"
                              type="number"
                              min={1}
                              max={100}
                              value={quantityInput}
                              onChange={(e) => {
                                const parsed = Number.parseInt(e.target.value, 10);
                                setQuantityInput(
                                  Number.isNaN(parsed)
                                    ? 1
                                    : Math.max(1, Math.min(100, parsed)),
                                );
                              }}
                              className="cge-num h-10 text-center"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              aria-label="Aumentar cantidad"
                              onClick={() =>
                                setQuantityInput((q) => Math.min(100, q + 1))
                              }
                              className="h-10 w-10 px-0"
                            >
                              <Plus className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          </div>
                        </div>

                        {/* Botón agregar */}
                        <div className="sm:col-span-3">
                          <Button
                            type="button"
                            onClick={handleAddToCart}
                            disabled={
                              !activeModeOption ||
                              !activeModeOption.enabled ||
                              !activeModeOption.unitPriceNio
                            }
                            className="w-full"
                            data-testid="add-item-btn"
                          >
                            <Plus className="h-4 w-4" aria-hidden="true" />
                            <span>Agregar</span>
                          </Button>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {/* Canasta en vivo */}
                  <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <ShoppingCart
                          className="h-4 w-4 text-[var(--primary)]"
                          aria-hidden="true"
                        />
                        <h3 className="text-sm font-semibold text-[var(--foreground)]">
                          Detalle del pedido
                        </h3>
                      </div>

                      {/* Medidor de capacidad de moto */}
                      <div
                        data-testid="moto-capacity-meter"
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold',
                          capacityCheck.exceeds
                            ? 'border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]'
                            : 'border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--foreground)]',
                        )}
                      >
                        <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="cge-num">
                          {cartSummary.cylinderLoad}{' '}
                          {cartSummary.cylinderLoad === 1
                            ? 'cilindro'
                            : 'cilindros'}
                        </span>
                        {capacityCheck.hasCapacityLimit &&
                        capacityCheck.combinedAvailable !== null ? (
                          <span className="cge-num text-[var(--text-secondary)]">
                            / {capacityCheck.combinedAvailable} disp.
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {cart.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-5 text-center text-sm text-[var(--text-secondary)]">
                        Aún no has agregado productos. Selecciona un cilindro o accesorio arriba y presiona <strong>Agregar</strong>.
                      </p>
                    ) : (
                      <div className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border)] bg-[var(--card)]">
                        {cart.map((line) => {
                          const lineTotal = multiplyNioAmount(
                            line.unitPriceNio,
                            line.quantity,
                          );
                          return (
                            <div
                              key={line.key}
                              data-testid={`cart-line-${line.product.sku}-${line.fulfillmentMode}`}
                              className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <CylinderBrandChip
                                    brandName={
                                      line.product.brand?.name ??
                                      line.product.category.name
                                    }
                                    sizeLabel={line.product.size?.label ?? null}
                                    colorHex={
                                      line.product.colorOverride ??
                                      line.product.brand?.defaultColorHex ??
                                      null
                                    }
                                  />
                                  <Badge variant="neutral">
                                    {SALE_MODE_LABELS[line.fulfillmentMode]}
                                  </Badge>
                                </div>
                                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                                  {line.product.name} ·{' '}
                                  <span className="cge-num">
                                    {formatNio(line.unitPriceNio)}
                                  </span>{' '}
                                  c/u
                                </p>
                              </div>

                              <div className="flex items-center gap-2">
                                <div className="flex items-center rounded-lg border border-[var(--border)]">
                                  <button
                                    type="button"
                                    aria-label={`Restar uno de ${line.product.name}`}
                                    onClick={() =>
                                      handleUpdateLineQty(line.key, -1)
                                    }
                                    className="inline-flex h-8 w-8 items-center justify-center text-[var(--foreground)] hover:bg-[var(--surface-subtle)]"
                                  >
                                    <Minus className="h-3.5 w-3.5" />
                                  </button>
                                  <span className="cge-num w-8 text-center text-sm font-semibold">
                                    {line.quantity}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={`Sumar uno de ${line.product.name}`}
                                    onClick={() =>
                                      handleUpdateLineQty(line.key, 1)
                                    }
                                    className="inline-flex h-8 w-8 items-center justify-center text-[var(--foreground)] hover:bg-[var(--surface-subtle)]"
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                  </button>
                                </div>

                                <span className="cge-num min-w-[92px] text-right text-sm font-bold text-[var(--foreground)]">
                                  {formatNio(lineTotal)}
                                </span>

                                <button
                                  type="button"
                                  aria-label={`Quitar ${line.product.name}`}
                                  onClick={() => handleRemoveLine(line.key)}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-text)]"
                                >
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                          );
                        })}

                        <div className="flex items-center justify-between bg-[var(--surface-subtle)] px-3.5 py-3">
                          <span className="text-sm font-semibold text-[var(--foreground)]">
                            Total estimado del pedido
                          </span>
                          <span
                            data-testid="quick-order-total"
                            className="cge-num text-lg font-bold text-[var(--primary)]"
                          >
                            {formatNio(cartSummary.totalNio)}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          {/* ================================================================
              ZONA 2 — QUIÉN PIDE Y DÓNDE SE ENTREGA
              ================================================================ */}
          <Card className="xl:col-span-5">
            <CardHeader className="p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MapPin
                    className="h-4 w-4 text-[var(--primary)]"
                    aria-hidden="true"
                  />
                  <CardTitle className="text-base">
                    2. Cliente y dirección de entrega
                  </CardTitle>
                </div>

                <div className="flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-0.5">
                  {(['PHONE', 'COUNTER'] as OrderSourceChannel[]).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => {
                        invalidateIdempotencyKey();
                        setSourceChannel(ch);
                      }}
                      className={cn(
                        'rounded-md px-2.5 py-1 text-xs font-semibold transition-colors',
                        sourceChannel === ch
                          ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--foreground)]',
                      )}
                    >
                      {ORDER_CHANNEL_LABELS[ch]}
                    </button>
                  ))}
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-4 p-4 sm:p-5">
              {/* Bloque Cliente */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                    <User className="h-3.5 w-3.5" aria-hidden="true" />
                    Datos del cliente
                  </span>
                  {selectedCustomer ? (
                    <button
                      type="button"
                      onClick={clearSelectedCustomer}
                      className="text-xs font-semibold text-[var(--primary)] hover:underline"
                    >
                      Cambiar a cliente nuevo
                    </button>
                  ) : null}
                </div>

                {selectedCustomer ? (
                  <div
                    data-testid="selected-customer-banner"
                    className="rounded-lg border border-[var(--status-info-border)] bg-[var(--status-info-bg)] p-3 text-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[var(--foreground)]">
                          {selectedCustomer.fullName}
                        </p>
                        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                          <span className="cge-num font-semibold">
                            {selectedCustomer.customerCode}
                          </span>
                          {selectedCustomer.phones.length > 0
                            ? ` · ${selectedCustomer.phones
                                .map((p) =>
                                  formatNiPhoneDisplay(p.normalizedPhone),
                                )
                                .join(', ')}`
                            : ' · Sin teléfono registrado'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={clearSelectedCustomer}
                        aria-label="Quitar cliente seleccionado"
                        className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--card)]"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>

                    {/* Domicilios registrados del cliente seleccionado */}
                    {selectedCustomer.locations.filter(
                      (l) => l.locationStatus === 'ACTIVE',
                    ).length > 0 && !selectedLocation ? (
                      <div className="mt-2.5 space-y-1.5 border-t border-[var(--status-info-border)] pt-2.5">
                        <p className="text-xs font-semibold text-[var(--status-info-text)]">
                          Domicilios registrados de este cliente:
                        </p>
                        {selectedCustomer.locations
                          .filter((l) => l.locationStatus === 'ACTIVE')
                          .map((loc) => (
                            <button
                              key={loc.linkId}
                              type="button"
                              onClick={() => applyLinkedLocationSelection(loc)}
                              className="flex w-full items-center justify-between gap-2 rounded-md border border-[var(--border)] bg-[var(--card)] px-2.5 py-2 text-left text-xs hover:bg-[var(--surface-subtle)]"
                            >
                              <span className="min-w-0 flex-1">
                                <span className="font-semibold text-[var(--foreground)]">
                                  {loc.neighborhood?.name
                                    ? `${loc.neighborhood.name}: `
                                    : ''}
                                  {loc.primaryAddress}
                                </span>
                                {loc.additionalReferences ? (
                                  <span className="block truncate text-[var(--text-secondary)]">
                                    Ref: {loc.additionalReferences}
                                  </span>
                                ) : null}
                              </span>
                              <span className="shrink-0 font-semibold text-[var(--primary)]">
                                Usar
                              </span>
                            </button>
                          ))}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-12">
                    <div className="space-y-1.5 sm:col-span-7">
                      <Label htmlFor="quick-customer-name">
                        Nombre completo <span className="text-[var(--destructive)]">*</span>
                      </Label>
                      <Input
                        id="quick-customer-name"
                        placeholder="Ej. María Auxiliadora López"
                        value={customerFullName}
                        onChange={(e) => {
                          invalidateIdempotencyKey();
                          setCustomerFullName(e.target.value);
                        }}
                        autoComplete="off"
                      />
                    </div>

                    <div className="space-y-1.5 sm:col-span-5">
                      <Label htmlFor="quick-customer-phone">
                        Teléfono{' '}
                        <span className="font-normal text-[var(--muted-foreground)]">
                          (opcional)
                        </span>
                      </Label>
                      <div className="flex gap-1.5">
                        <Input
                          id="quick-customer-phone"
                          type="tel"
                          inputMode="numeric"
                          placeholder="8888-1234"
                          value={customerPhone}
                          onChange={(e) => {
                            invalidateIdempotencyKey();
                            setCustomerPhone(e.target.value);
                          }}
                          className="cge-num"
                          autoComplete="off"
                        />
                        <select
                          aria-label="Tipo de teléfono"
                          value={customerPhoneType}
                          onChange={(e) => {
                            invalidateIdempotencyKey();
                            setCustomerPhoneType(
                              e.target.value as 'MOBILE' | 'LANDLINE',
                            );
                          }}
                          className="h-10 rounded-lg border border-[var(--input)] bg-[var(--card)] px-2 text-xs text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
                        >
                          <option value="MOBILE">Cel</option>
                          <option value="LANDLINE">Fijo</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {liveSharedPhoneWarning && !selectedCustomer ? (
                  <Alert variant="warning">
                    <Phone className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <div className="text-xs">
                      <p className="font-semibold">
                        Número encontrado en otro cliente
                      </p>
                      <p className="mt-0.5">
                        Coincide con:{' '}
                        <strong>{liveSharedPhoneNames.join(', ')}</strong>. Puedes seleccionarlo abajo o continuar como cliente independiente.
                      </p>
                    </div>
                  </Alert>
                ) : null}
              </div>

              {/* Bloque Domicilio (Dirección principal y Referencias separadas) */}
              <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    Domicilio de entrega
                  </span>
                  {selectedLocation ? (
                    <button
                      type="button"
                      onClick={clearSelectedLocation}
                      className="text-xs font-semibold text-[var(--primary)] hover:underline"
                    >
                      Cambiar a domicilio nuevo
                    </button>
                  ) : null}
                </div>

                {selectedLocation ? (
                  <div
                    data-testid="selected-location-banner"
                    className="space-y-2 rounded-lg border border-[var(--status-info-border)] bg-[var(--status-info-bg)] p-3 text-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-[var(--status-info-text)]">
                          <span className="cge-num">
                            {selectedLocation.locationCode}
                          </span>
                          {selectedLocation.neighborhoodName
                            ? ` · ${selectedLocation.neighborhoodName}`
                            : ''}
                        </p>
                        <div>
                          <span className="block text-[11px] font-semibold uppercase text-[var(--muted-foreground)]">
                            Dirección principal
                          </span>
                          <p className="font-medium text-[var(--foreground)]">
                            {selectedLocation.primaryAddress}
                          </p>
                        </div>
                        <div>
                          <span className="block text-[11px] font-semibold uppercase text-[var(--muted-foreground)]">
                            Referencias adicionales
                          </span>
                          <p className="text-xs text-[var(--text-secondary)]">
                            {selectedLocation.additionalReferences ||
                              'Sin referencias adicionales.'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={clearSelectedLocation}
                        aria-label="Quitar ubicación seleccionada"
                        className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--card)]"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="quick-neighborhood">Barrio / Sector</Label>
                      <select
                        id="quick-neighborhood"
                        value={neighborhoodId}
                        onChange={(e) => {
                          invalidateIdempotencyKey();
                          setNeighborhoodId(e.target.value);
                          setDuplicateCandidates([]);
                          setConfirmDuplicate(false);
                        }}
                        className="flex h-10 w-full rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 text-sm text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
                      >
                        <option value="">Seleccionar barrio (opcional)</option>
                        {neighborhoods.map((n) => (
                          <option key={n.id} value={n.id}>
                            {n.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="quick-primary-address">
                        Dirección principal{' '}
                        <span className="text-[var(--destructive)]">*</span>
                      </Label>
                      <Input
                        id="quick-primary-address"
                        placeholder="Ej. De la iglesia de Sutiaba, 2 cuadras al oeste, media al norte"
                        value={primaryAddress}
                        onChange={(e) => {
                          invalidateIdempotencyKey();
                          setPrimaryAddress(e.target.value);
                          setDuplicateCandidates([]);
                          setConfirmDuplicate(false);
                        }}
                        autoComplete="off"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="quick-additional-references">
                        Referencias adicionales{' '}
                        <span className="font-normal text-[var(--muted-foreground)]">
                          (color de casa, portón, negocio cercano)
                        </span>
                      </Label>
                      <textarea
                        id="quick-additional-references"
                        rows={2}
                        placeholder="Ej. Casa esquinera verde con portón negro, frente a pulpería"
                        value={additionalReferences}
                        onChange={(e) => {
                          invalidateIdempotencyKey();
                          setAdditionalReferences(e.target.value);
                        }}
                        className="w-full rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
                      />
                    </div>
                  </div>
                )}

                {/* Alerta interactiva si el servidor devuelve posible duplicado */}
                {duplicateCandidates.length > 0 && !selectedLocation ? (
                  <Alert variant="warning" data-testid="duplicate-location-alert">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <div className="flex-1 space-y-2.5 text-xs">
                      <p className="font-semibold">
                        Posible domicilio duplicado detectado
                      </p>
                      <p>
                        Puedes reutilizar uno de los domicilios existentes o confirmar manualmente que deseas crear uno nuevo:
                      </p>
                      <div className="space-y-1.5">
                        {duplicateCandidates.map((cand) => (
                          <div
                            key={cand.locationId}
                            className="flex items-start justify-between gap-2 rounded-md border border-[var(--border)] bg-[var(--card)] p-2 text-[var(--foreground)]"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold">
                                <span className="cge-num">
                                  {cand.locationCode}
                                </span>
                                {cand.neighborhoodName
                                  ? ` · ${cand.neighborhoodName}`
                                  : ''}
                              </p>
                              <p>{cand.primaryAddress}</p>
                              {cand.additionalReferences ? (
                                <p className="text-[var(--text-secondary)]">
                                  Ref: {cand.additionalReferences}
                                </p>
                              ) : null}
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => applyMatchCandidateLocation(cand)}
                            >
                              Usar este
                            </Button>
                          </div>
                        ))}
                      </div>

                      <label className="flex cursor-pointer items-start gap-2 rounded-md bg-[var(--card)] p-2 font-medium text-[var(--foreground)]">
                        <input
                          type="checkbox"
                          checked={confirmDuplicate}
                          onChange={(e) => {
                            invalidateIdempotencyKey();
                            setConfirmDuplicate(e.target.checked);
                          }}
                          className="mt-0.5 h-4 w-4 rounded border-[var(--input)]"
                        />
                        <span>
                          Confirmo manualmente que esta dirección corresponde a un domicilio distinto y deseo registrarla como nueva.
                        </span>
                      </label>
                    </div>
                  </Alert>
                ) : null}
              </div>

              {/* Panel de sugerencias asistidas en vivo (clientes y domicilios) */}
              {suggestionsLoading ||
              suggestedCustomers.length > 0 ||
              suggestedLocations.length > 0 ? (
                <div
                  data-testid="live-suggestions-panel"
                  className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-semibold text-[var(--foreground)]">
                      <Search className="h-3.5 w-3.5" aria-hidden="true" />
                      Coincidencias sugeridas
                    </span>
                    {suggestionsLoading ? (
                      <span className="text-[var(--text-secondary)]">
                        Buscando...
                      </span>
                    ) : (
                      <span className="text-[var(--muted-foreground)]">
                        Selección manual (sin mezcla automática)
                      </span>
                    )}
                  </div>

                  {suggestedCustomers.length > 0 && !selectedCustomer ? (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                        Clientes encontrados
                      </p>
                      {suggestedCustomers.map((cust) => {
                        const hasActiveLoc = cust.locations.some(
                          (l) => l.locationStatus === 'ACTIVE',
                        );
                        return (
                          <div
                            key={cust.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--card)] p-2.5 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-[var(--foreground)]">
                                {cust.fullName}{' '}
                                <span className="cge-num font-normal text-[var(--text-secondary)]">
                                  ({cust.customerCode})
                                </span>
                              </p>
                              <p className="text-[var(--text-secondary)]">
                                {cust.phones.length > 0
                                  ? cust.phones
                                      .map((p) =>
                                        formatNiPhoneDisplay(p.normalizedPhone),
                                      )
                                      .join(', ')
                                  : 'Sin teléfono'}
                              </p>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  applyCustomerSelection(cust, false)
                                }
                              >
                                <UserCheck
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                <span>Usar cliente</span>
                              </Button>
                              {hasActiveLoc && !selectedLocation ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() =>
                                    applyCustomerSelection(cust, true)
                                  }
                                >
                                  Usar cliente y domicilio
                                </Button>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}

                  {suggestedLocations.length > 0 && !selectedLocation ? (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                        Domicilios similares
                      </p>
                      {suggestedLocations.map((cand) => (
                        <div
                          key={cand.locationId}
                          className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--card)] p-2.5 text-xs"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="cge-num font-semibold text-[var(--foreground)]">
                                {cand.locationCode}
                              </span>
                              <Badge
                                variant={
                                  cand.matchLevel === 'EXACTA' ||
                                  cand.matchLevel === 'PROBABLE' ||
                                  cand.matchLevel === 'POSIBLE_DUPLICADO'
                                    ? 'warning'
                                    : 'info'
                                }
                              >
                                {cand.matchLevel === 'EXACTA'
                                  ? 'Coincidencia exacta'
                                  : cand.matchLevel === 'PROBABLE' ||
                                      cand.matchLevel === 'POSIBLE_DUPLICADO'
                                    ? 'Coincidencia probable'
                                    : 'Sugerencia'}
                              </Badge>
                            </div>
                            <p className="font-medium text-[var(--foreground)]">
                              {cand.neighborhoodName
                                ? `${cand.neighborhoodName} · `
                                : ''}
                              {cand.primaryAddress}
                            </p>
                            {cand.additionalReferences ? (
                              <p className="text-[var(--text-secondary)]">
                                Ref: {cand.additionalReferences}
                              </p>
                            ) : null}
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => applyMatchCandidateLocation(cand)}
                          >
                            Usar domicilio
                          </Button>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>

        {/* ================================================================
            PIE DE CONSOLA — PAGO PREVISTO, ASIGNACIÓN OPCIONAL Y CIERRE
            ================================================================ */}
        <Card>
          <CardContent className="space-y-5 p-4 sm:p-5">
            {/* Bloque 3: Forma de pago prevista y cambio (opcional) */}
            <div
              className="space-y-3"
              data-testid="expected-payment-section"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-1.5 font-heading text-sm font-semibold text-[var(--foreground)]">
                    <Banknote
                      className="h-4 w-4 text-[var(--primary)]"
                      aria-hidden="true"
                    />
                    <span>3. Forma de pago prevista y cambio (opcional)</span>
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Indica cómo pagará el cliente para calcular el cambio exacto que debe llevar el motorizado o si requiere datáfono POS.
                  </p>
                </div>
                {expectedPaymentMethod ? (
                  <button
                    type="button"
                    onClick={() => {
                      invalidateIdempotencyKey();
                      setExpectedPaymentMethod('');
                      setExpectedTenderInput('');
                      setSubmitError(null);
                    }}
                    className="text-xs font-semibold text-[var(--primary)] hover:underline"
                  >
                    Limpiar pago previsto
                  </button>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { value: '', label: 'Sin especificar' },
                    { value: 'CASH_NIO', label: PAYMENT_METHOD_LABELS.CASH_NIO },
                    { value: 'CASH_USD', label: PAYMENT_METHOD_LABELS.CASH_USD },
                    {
                      value: 'DEBIT_POS_NIO',
                      label: PAYMENT_METHOD_LABELS.DEBIT_POS_NIO,
                    },
                    {
                      value: 'DEBIT_POS_USD',
                      label: PAYMENT_METHOD_LABELS.DEBIT_POS_USD,
                    },
                  ] as Array<{ value: PaymentMethod | ''; label: string }>
                ).map((opt) => {
                  const isActive = expectedPaymentMethod === opt.value;
                  return (
                    <button
                      key={opt.value || 'NONE'}
                      type="button"
                      data-testid={`expected-payment-opt-${opt.value || 'NONE'}`}
                      onClick={() => {
                        invalidateIdempotencyKey();
                        setExpectedPaymentMethod(opt.value);
                        setExpectedTenderInput('');
                        setSubmitError(null);
                      }}
                      className={cn(
                        'rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors',
                        isActive
                          ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)]'
                          : 'border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:bg-[var(--surface-subtle)]',
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {expectedPaymentMethod &&
              isPosPaymentMethod(expectedPaymentMethod) ? (
                <Alert variant="info" data-testid="expected-payment-pos-notice">
                  <CreditCard
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <div className="text-xs">
                    <p className="font-semibold">Llevar datáfono POS</p>
                    <p className="mt-0.5">
                      Se indicará al motorizado llevar datáfono POS para cobrar{' '}
                      <strong className="cge-num">
                        {formatNio(cartSummary.totalNio)}
                      </strong>{' '}
                      con {PAYMENT_METHOD_LABELS[expectedPaymentMethod]}.
                    </p>
                  </div>
                </Alert>
              ) : null}

              {expectedPaymentMethod &&
              isCashPaymentMethod(expectedPaymentMethod) ? (
                <div className="grid gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 sm:grid-cols-12 sm:items-end">
                  <div className="space-y-1.5 sm:col-span-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label
                        htmlFor="quick-expected-tender"
                        className="text-xs"
                      >
                        {expectedPaymentMethod === 'CASH_USD'
                          ? 'Cliente paga con (USD)'
                          : 'Cliente paga con (C$)'}
                      </Label>
                      {expectedPaymentMethod === 'CASH_USD' && activeUsdRate ? (
                        <span className="cge-num text-[11px] font-semibold text-[var(--text-secondary)]">
                          TC ref. {formatExchangeRate(activeUsdRate)}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        id="quick-expected-tender"
                        type="text"
                        inputMode="decimal"
                        placeholder={
                          expectedPaymentMethod === 'CASH_USD'
                            ? 'Ej. 20.00'
                            : 'Ej. 1000.00'
                        }
                        value={expectedTenderInput}
                        onChange={(e) => {
                          invalidateIdempotencyKey();
                          setExpectedTenderInput(e.target.value);
                          setSubmitError(null);
                        }}
                        className="cge-num max-w-[160px]"
                        autoComplete="off"
                      />
                      {expectedPaymentMethod === 'CASH_NIO' ? (
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={cart.length === 0}
                            data-testid="quick-tender-exact"
                            onClick={() => {
                              invalidateIdempotencyKey();
                              setExpectedTenderInput(cartSummary.totalNio);
                              setSubmitError(null);
                            }}
                          >
                            Exacto
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            data-testid="quick-tender-500"
                            onClick={() => {
                              invalidateIdempotencyKey();
                              setExpectedTenderInput('500.00');
                              setSubmitError(null);
                            }}
                          >
                            C$ 500
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            data-testid="quick-tender-1000"
                            onClick={() => {
                              invalidateIdempotencyKey();
                              setExpectedTenderInput('1000.00');
                              setSubmitError(null);
                            }}
                          >
                            C$ 1,000
                          </Button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            data-testid="quick-tender-usd-20"
                            onClick={() => {
                              invalidateIdempotencyKey();
                              setExpectedTenderInput('20.00');
                              setSubmitError(null);
                            }}
                          >
                            $20
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            data-testid="quick-tender-usd-50"
                            onClick={() => {
                              invalidateIdempotencyKey();
                              setExpectedTenderInput('50.00');
                              setSubmitError(null);
                            }}
                          >
                            $50
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="sm:col-span-6">
                    {expectedPaymentPreview.status === 'change' &&
                    expectedPaymentPreview.changeNio ? (
                      <div
                        data-testid="expected-change-preview"
                        className="rounded-lg border border-[var(--status-info-border)] bg-[var(--status-info-bg)] px-3.5 py-2.5"
                      >
                        {expectedPaymentMethod === 'CASH_USD' &&
                        expectedPaymentPreview.nioEquivalent ? (
                          <p className="text-xs text-[var(--text-secondary)]">
                            Equivale a{' '}
                            <strong className="cge-num text-[var(--foreground)]">
                              {formatNio(expectedPaymentPreview.nioEquivalent)}
                            </strong>
                          </p>
                        ) : null}
                        <p className="text-sm font-bold text-[var(--primary)]">
                          Llevar cambio:{' '}
                          <span className="cge-num">
                            {formatNio(expectedPaymentPreview.changeNio)}
                          </span>
                        </p>
                      </div>
                    ) : expectedPaymentPreview.status === 'exact' ? (
                      <div
                        data-testid="expected-change-preview"
                        className="rounded-lg border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-3.5 py-2.5 text-sm font-semibold text-[var(--status-success-text)]"
                      >
                        Pago exacto (sin cambio)
                      </div>
                    ) : expectedPaymentPreview.errorText ? (
                      <Alert
                        variant="danger"
                        data-testid="expected-payment-inline-error"
                        className="py-2 text-xs"
                      >
                        <AlertTriangle
                          className="mt-0.5 h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{expectedPaymentPreview.errorText}</span>
                      </Alert>
                    ) : (
                      <p className="text-xs text-[var(--text-secondary)]">
                        Opcional: puedes dejar el billete en blanco si el cliente aún no indica con cuánto pagará.
                      </p>
                    )}
                  </div>
                </div>
              ) : null}
            </div>

            {canAssignDelivery ? (
              <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-heading text-sm font-semibold text-[var(--foreground)]">
                      4. Asignación inmediata de motorizado (opcional)
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Selecciona 1 o 2 motorizados para aprobar y despachar en un solo paso, o déjalo sin selección para enviarlo al tablero.
                    </p>
                  </div>
                  {selectedDriverIds.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        invalidateIdempotencyKey();
                        setSelectedDriverIds([]);
                        setCapacityConflict(null);
                        setConfirmCapacityOverride(false);
                      }}
                      className="text-xs font-semibold text-[var(--primary)] hover:underline"
                    >
                      Quitar selección
                    </button>
                  ) : null}
                </div>

                {drivers.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[var(--border)] p-3 text-xs text-[var(--text-secondary)]">
                    No hay motorizados activos disponibles en este momento. Puedes registrar el pedido y asignarlo más tarde.
                  </p>
                ) : (
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {drivers.map((driver) => {
                      const selIdx = selectedDriverIds.indexOf(driver.id);
                      const isSelected = selIdx >= 0;
                      const roleHint =
                        selIdx === 0
                          ? 'Principal'
                          : selIdx === 1
                            ? 'Apoyo (50 %)'
                            : null;
                      return (
                        <button
                          key={driver.id}
                          type="button"
                          data-testid={`driver-card-${driver.driverCode}`}
                          onClick={() => toggleDriverSelection(driver.id)}
                          className={cn(
                            'flex flex-col gap-1.5 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
                            isSelected
                              ? 'border-[var(--primary)] bg-[var(--primary-soft)]'
                              : 'border-[var(--border)] bg-[var(--card)] hover:bg-[var(--surface-subtle)]',
                          )}
                        >
                          <div className="flex w-full items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 font-semibold text-[var(--foreground)]">
                              {isSelected ? (
                                <Check
                                  className="h-4 w-4 text-[var(--primary)]"
                                  aria-hidden="true"
                                />
                              ) : null}
                              <span>{driver.fullName}</span>
                            </span>
                            <DriverAvailabilityBadge
                              status={driver.availabilityStatus}
                            />
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                            <span className="cge-num">
                              {driver.driverCode}
                              {driver.vehiclePlate
                                ? ` · ${driver.vehiclePlate}`
                                : ''}
                            </span>
                            <span className="cge-num font-semibold text-[var(--foreground)]">
                              Carga:{' '}
                              {driver.motoCylinderCapacity !== null
                                ? `${driver.activeCylinderLoad}/${driver.motoCylinderCapacity} cil.`
                                : `${driver.activeCylinderLoad} cil.`}
                            </span>
                          </div>
                          {roleHint ? (
                            <span className="text-[11px] font-semibold text-[var(--primary)]">
                              Seleccionado como {roleHint}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Aviso de capacidad excedida + confirmación explícita */}
                {capacityCheck.exceeds || capacityConflict ? (
                  <Alert variant="warning" data-testid="capacity-warning-alert">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <div className="space-y-2 text-xs">
                      <p className="font-semibold">
                        La carga del pedido ({cartSummary.cylinderLoad}{' '}
                        {cartSummary.cylinderLoad === 1
                          ? 'cilindro'
                          : 'cilindros'}
                        ) supera la capacidad disponible seleccionada (
                        {capacityConflict?.combinedAvailableCapacity ??
                          capacityCheck.combinedAvailable ??
                          0}{' '}
                        disp.).
                      </p>
                      <p>
                        Puedes agregar un segundo motorizado de apoyo o confirmar la asignación excepcional si se realizará en más de un viaje.
                      </p>
                      <label className="flex cursor-pointer items-start gap-2 rounded-md bg-[var(--card)] p-2 font-medium text-[var(--foreground)]">
                        <input
                          type="checkbox"
                          checked={confirmCapacityOverride}
                          onChange={(e) => {
                            invalidateIdempotencyKey();
                            setConfirmCapacityOverride(e.target.checked);
                          }}
                          className="mt-0.5 h-4 w-4 rounded border-[var(--input)]"
                        />
                        <span>
                          Confirmo autorizar esta asignación por encima de la capacidad habitual de la moto.
                        </span>
                      </label>
                    </div>
                  </Alert>
                ) : null}
              </div>
            ) : null}

            {submitError ? (
              <Alert variant="danger" data-testid="quick-order-error">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{submitError}</span>
              </Alert>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-subtle)] pt-4">
              <div className="space-y-1">
                {selectedDriverIds.length === 0 && canApproveOrder ? (
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--foreground)]">
                    <input
                      type="checkbox"
                      checked={autoApprove}
                      onChange={(e) => {
                        invalidateIdempotencyKey();
                        setAutoApprove(e.target.checked);
                      }}
                      className="h-4 w-4 rounded border-[var(--input)]"
                    />
                    <span>Dejar pedido aprobado al registrar</span>
                  </label>
                ) : (
                  <p className="text-xs text-[var(--text-secondary)]">
                    {selectedDriverIds.length > 0
                      ? 'El pedido se aprobará y asignará de inmediato en una sola operación.'
                      : 'El pedido se registrará como pendiente de aprobación.'}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="text-right">
                  <span className="block text-[11px] font-medium uppercase tracking-wide text-[var(--muted-foreground)]">
                    Total
                  </span>
                  <span className="cge-num text-lg font-bold text-[var(--foreground)]">
                    {formatNio(cartSummary.totalNio)}
                  </span>
                </div>
                <Button
                  type="submit"
                  size="lg"
                  disabled={!canCreateOrder || submitting || cart.length === 0}
                  data-testid="submit-quick-order-btn"
                >
                  <Truck className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {submitting ? 'Registrando...' : submitButtonLabel}
                  </span>
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
