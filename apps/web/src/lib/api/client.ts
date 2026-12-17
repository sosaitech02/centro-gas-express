import {
  ApiClientError,
  type ApiEnvelope,
  type ApiErrorResponse,
  type AssignDeliveryInput,
  type AuditLogItem,
  type AuthSessionData,
  type BrandItem,
  type CashMovementItem,
  type CashRegistersEnvelope,
  type CashSessionItem,
  type CatalogListParams,
  type CatalogProduct,
  type CloseCashSessionInput,
  type CommissionAdjustmentItem,
  type CommissionEntriesEnvelope,
  type CommissionRuleItem,
  type CommissionSettlementItem,
  type CreateBrandInput,
  type CreateCashMovementInput,
  type CreateCategoryInput,
  type CreateCommissionAdjustmentInput,
  type CreateCustomerInput,
  type CreateDriverCashSettlementInput,
  type CreateInventoryAdjustmentInput,
  type CreateLocationInput,
  type CreateNeighborhoodInput,
  type CreateOrderInput,
  type CreateOrderResponseData,
  type CreateProductInput,
  type CreatePurchaseInput,
  type CreateSizeInput,
  type CreateSupplierInput,
  type CreateUserInput,
  type CreateUserResponseData,
  type CustodyBatchResult,
  type CustomerDetailItem,
  type CustomerItem,
  type CustomerListParams,
  type DeactivateUserInput,
  type DeliveryDetailItem,
  type DriverCashSettlementItem,
  type DriverCustodyEnvelope,
  type DriverListItem,
  type DriverMyDeliveriesEnvelope,
  type EstablishmentSettingsData,
  type ExchangeRateItem,
  type InventoryBalancesEnvelope,
  type KardexMovementItem,
  type ListAuditLogsParams,
  type ListCashMovementsParams,
  type ListCashSessionsParams,
  type ListCommissionAdjustmentsParams,
  type ListCommissionEntriesParams,
  type ListCommissionSettlementsParams,
  type ListDriverCashSettlementsParams,
  type ListDriverCustodyParams,
  type ListInventoryBalancesParams,
  type ListInventoryKardexParams,
  type ListMyDeliveriesParams,
  type ListPaymentsParams,
  type ListPurchasesParams,
  type ListSuppliersParams,
  type ListUsersParams,
  type LoadDriverCustodyInput,
  type LocationDetailItem,
  type LocationItem,
  type LocationListParams,
  type LoginResponseData,
  type MatchSearchLocationsInput,
  type MatchSearchResponseData,
  type MergeLocationsInput,
  type MergeLocationsResponseData,
  type NeighborhoodItem,
  type NeighborhoodListParams,
  type OpenCashSessionInput,
  type OrderDetailItem,
  type OrderListEnvelope,
  type OrderListParams,
  type OrderStatusHistoryItem,
  type PaginatedApiEnvelope,
  type PaymentItem,
  type PrepareCommissionSettlementInput,
  type PriceHistoryParams,
  type ProductCategoryItem,
  type ProductListParams,
  type ProductPriceItem,
  type ProductSizeItem,
  type PurchaseDetailItem,
  type ReassignDeliveryInput,
  type RecordPaymentInput,
  type ResetPasswordResponseData,
  type ReturnDriverCustodyInput,
  type SupplierItem,
  type TransitionDeliveryInput,
  type UpdateBrandInput,
  type UpdateCategoryInput,
  type UpdateCustomerInput,
  type UpdateEstablishmentLogoInput,
  type UpdateGeneralSettingsInput,
  type UpdateLocationInput,
  type UpdateNeighborhoodInput,
  type UpdateProductInput,
  type UpdateSizeInput,
  type UpdateSupplierInput,
  type UpdateUserInput,
  type UserListItem,
  type VersionCommissionRuleInput,
  type VersionExchangeRateInput,
  type VersionProductPriceInput,
} from './types';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';
const DEFAULT_TIMEOUT_MS = 15_000;

interface AuthClientBridge {
  getAccessToken: () => string | null;
  onTokenRefreshed: (newToken: string) => void;
  onSessionExpired: () => void;
}

let authBridge: AuthClientBridge = {
  getAccessToken: () => null,
  onTokenRefreshed: () => undefined,
  onSessionExpired: () => undefined,
};

export function configureAuthClientBridge(bridge: AuthClientBridge): void {
  authBridge = bridge;
}

// ============================================================================
// Single-flight centralizado de refresh (compartido por SessionProvider y API)
// Garantiza que múltiples 401 simultáneos o React StrictMode disparen UNA sola
// rotación POST /auth/refresh y no activen falsamente Reuse Detection.
// ============================================================================
let inFlightRefreshToken: Promise<string | null> | null = null;

export function refreshAccessTokenSingleFlight(): Promise<string | null> {
  if (!inFlightRefreshToken) {
    inFlightRefreshToken = (async () => {
      try {
        const res = await rawApiRequest<ApiEnvelope<{ accessToken: string }>>(
          '/auth/refresh',
          {
            method: 'POST',
            body: {},
            skipAuthRefresh: true,
          },
        );
        const token = res.data.accessToken;
        authBridge.onTokenRefreshed(token);
        return token;
      } catch {
        return null;
      } finally {
        setTimeout(() => {
          inFlightRefreshToken = null;
        }, 0);
      }
    })();
  }
  return inFlightRefreshToken;
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  accessToken?: string | null;
  establishmentId?: string | null;
  idempotencyKey?: string | null;
  timeoutMs?: number;
  /** Evita ciclo infinito de refresh en endpoints de autenticación */
  skipAuthRefresh?: boolean;
}

function parseRetryAfterSeconds(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const trimmed = headerValue.trim();
  const numeric = Number(trimmed);
  if (Number.isFinite(numeric) && numeric > 0) {
    return Math.ceil(numeric);
  }
  const asDate = Date.parse(trimmed);
  if (!Number.isNaN(asDate)) {
    const diffSec = Math.ceil((asDate - Date.now()) / 1000);
    return diffSec > 0 ? diffSec : undefined;
  }
  return undefined;
}

async function rawApiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const {
    body,
    accessToken,
    establishmentId,
    idempotencyKey,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    skipAuthRefresh: _skip,
    headers: customHeaders,
    signal: callerSignal,
    ...rest
  } = options;
  void _skip;

  const headers = new Headers(customHeaders);
  headers.set('Accept', 'application/json');
  if (body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }

  const resolvedToken =
    accessToken !== undefined ? accessToken : authBridge.getAccessToken();
  if (resolvedToken) {
    headers.set('Authorization', `Bearer ${resolvedToken}`);
  }
  if (establishmentId) {
    headers.set('X-Establishment-Id', establishmentId);
  }
  if (idempotencyKey) {
    headers.set('Idempotency-Key', idempotencyKey);
  }

  const timeoutController = new AbortController();
  let timedOut = false;

  const onCallerAbort = () => {
    timeoutController.abort();
  };
  if (callerSignal) {
    if (callerSignal.aborted) {
      const abortErr = new Error('The operation was aborted.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    callerSignal.addEventListener('abort', onCallerAbort, { once: true });
  }

  const timeoutHandle = setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, timeoutMs);

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      headers,
      credentials: 'include',
      signal: timeoutController.signal,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err: unknown) {
    if (callerSignal?.aborted && !timedOut) {
      const abortErr = new Error('The operation was aborted.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    if (timedOut) {
      throw new ApiClientError({
        statusCode: 0,
        errorCode: 'TIMEOUT_ERROR',
        message: 'La consulta tardó más de lo esperado.',
        details: [],
        timestamp: new Date().toISOString(),
        requestId: 'client_timeout',
      });
    }
    void err;
    throw new ApiClientError({
      statusCode: 0,
      errorCode: 'NETWORK_ERROR',
      message: 'No se pudo conectar con el servidor de Centro Gas Express.',
      details: [],
      timestamp: new Date().toISOString(),
      requestId: 'client_network_error',
    });
  } finally {
    clearTimeout(timeoutHandle);
    if (callerSignal) {
      callerSignal.removeEventListener('abort', onCallerAbort);
    }
  }

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const errObj = parsed as Partial<ApiErrorResponse> | null;
    const retryAfterSeconds =
      response.status === 429
        ? parseRetryAfterSeconds(response.headers.get('retry-after'))
        : undefined;

    throw new ApiClientError({
      statusCode: errObj?.statusCode ?? response.status,
      errorCode:
        errObj?.errorCode ??
        (response.status === 429 ? 'TOO_MANY_REQUESTS' : 'HTTP_ERROR'),
      message: errObj?.message ?? 'Error al procesar la solicitud.',
      details: Array.isArray(errObj?.details) ? errObj.details : [],
      timestamp: errObj?.timestamp ?? new Date().toISOString(),
      requestId: errObj?.requestId ?? 'unknown',
      retryAfterSeconds,
    });
  }

  return parsed as T;
}

/**
 * Ejecuta solicitudes autenticadas con soporte single-flight para 401:
 * - Solo reanuda automáticamente lecturas (GET) una vez tras refrescar el token.
 * - NUNCA reintenta automáticamente mutaciones (POST / PATCH) ni 429.
 */
async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const canAutoResumeOn401 = !options.skipAuthRefresh && method === 'GET';

  try {
    return await rawApiRequest<T>(path, options);
  } catch (err: unknown) {
    if (
      err instanceof ApiClientError &&
      err.statusCode === 401 &&
      !options.skipAuthRefresh
    ) {
      if (canAutoResumeOn401) {
        const refreshedToken = await refreshAccessTokenSingleFlight();
        if (refreshedToken) {
          return rawApiRequest<T>(path, {
            ...options,
            accessToken: refreshedToken,
            skipAuthRefresh: true,
          });
        }
        authBridge.onSessionExpired();
      } else {
        // Mutaciones (POST/PATCH) no se reintentan automáticamente para prevenir duplicados
        authBridge.onSessionExpired();
      }
    }
    throw err;
  }
}

function buildQueryString(params: Record<string, unknown>): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    qs.set(key, String(value));
  }
  const encoded = qs.toString();
  return encoded ? `?${encoded}` : '';
}

export const authApi = {
  login(username: string, password: string) {
    return apiRequest<ApiEnvelope<LoginResponseData>>('/auth/login', {
      method: 'POST',
      body: { username, password },
      skipAuthRefresh: true,
    });
  },

  refresh() {
    return apiRequest<ApiEnvelope<{ accessToken: string }>>('/auth/refresh', {
      method: 'POST',
      body: {},
      skipAuthRefresh: true,
    });
  },

  me(accessToken: string, establishmentId?: string | null) {
    return apiRequest<ApiEnvelope<AuthSessionData>>('/auth/me', {
      method: 'GET',
      accessToken,
      establishmentId,
      skipAuthRefresh: true,
    });
  },

  logout(accessToken: string) {
    return apiRequest<ApiEnvelope<{ loggedOut: boolean }>>('/auth/logout', {
      method: 'POST',
      accessToken,
      body: {},
      skipAuthRefresh: true,
    });
  },

  changePassword(
    accessToken: string,
    currentPassword: string,
    newPassword: string,
  ) {
    return apiRequest<ApiEnvelope<{ passwordChanged: boolean }>>(
      '/auth/change-password',
      {
        method: 'POST',
        accessToken,
        body: { currentPassword, newPassword },
        skipAuthRefresh: true,
      },
    );
  },
};

export const usersApi = {
  list(
    params: ListUsersParams,
    opts?: { establishmentId?: string | null; signal?: AbortSignal },
  ) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<PaginatedApiEnvelope<UserListItem>>(`/users${query}`, {
      method: 'GET',
      establishmentId: opts?.establishmentId,
      signal: opts?.signal,
    });
  },

  create(
    input: CreateUserInput,
    opts?: { establishmentId?: string | null; idempotencyKey?: string | null },
  ) {
    return apiRequest<ApiEnvelope<CreateUserResponseData>>('/users', {
      method: 'POST',
      body: input,
      establishmentId: opts?.establishmentId,
      idempotencyKey: opts?.idempotencyKey,
    });
  },

  update(
    userId: string,
    input: UpdateUserInput,
    opts?: { establishmentId?: string | null },
  ) {
    return apiRequest<ApiEnvelope<UserListItem>>(`/users/${userId}`, {
      method: 'PATCH',
      body: input,
      establishmentId: opts?.establishmentId,
    });
  },

  deactivate(
    userId: string,
    input: DeactivateUserInput,
    opts?: { establishmentId?: string | null },
  ) {
    return apiRequest<ApiEnvelope<UserListItem>>(`/users/${userId}/deactivate`, {
      method: 'PATCH',
      body: input,
      establishmentId: opts?.establishmentId,
    });
  },

  resetPassword(
    userId: string,
    opts?: { establishmentId?: string | null; idempotencyKey?: string | null },
  ) {
    return apiRequest<ApiEnvelope<ResetPasswordResponseData>>(
      `/users/${userId}/reset-password`,
      {
        method: 'POST',
        body: {},
        establishmentId: opts?.establishmentId,
        idempotencyKey: opts?.idempotencyKey,
      },
    );
  },
};

export const auditApi = {
  listLogs(
    params: ListAuditLogsParams,
    opts?: { establishmentId?: string | null; signal?: AbortSignal },
  ) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<PaginatedApiEnvelope<AuditLogItem>>(
      `/audit/logs${query}`,
      {
        method: 'GET',
        establishmentId: opts?.establishmentId,
        signal: opts?.signal,
      },
    );
  },
};

// ============================================================================
// Ola 1B — Configuraciones del establecimiento (SCR-17)
// ============================================================================

interface SettingsQuery {
  page?: number;
  limit?: number;
  sortOrder?: 'asc' | 'desc';
}

type GeneralSettingsUpdateResult = NonNullable<
  EstablishmentSettingsData['general']
> & { establishmentId: string };

export const settingsApi = {
  get(opts?: { establishmentId?: string | null; signal?: AbortSignal }) {
    return apiRequest<ApiEnvelope<EstablishmentSettingsData>>('/settings', {
      method: 'GET',
      establishmentId: opts?.establishmentId,
      signal: opts?.signal,
    });
  },

  listCommissionRules(
    params: SettingsQuery,
    opts?: { establishmentId?: string | null; signal?: AbortSignal },
  ) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<PaginatedApiEnvelope<CommissionRuleItem>>(
      `/settings/commission-rules${query}`,
      {
        method: 'GET',
        establishmentId: opts?.establishmentId,
        signal: opts?.signal,
      },
    );
  },

  versionCommissionRule(
    input: VersionCommissionRuleInput,
    opts?: { establishmentId?: string | null },
  ) {
    return apiRequest<ApiEnvelope<CommissionRuleItem>>(
      '/settings/commission-rules',
      {
        method: 'POST',
        body: input,
        establishmentId: opts?.establishmentId,
      },
    );
  },

  listExchangeRates(
    params: SettingsQuery,
    opts?: { establishmentId?: string | null; signal?: AbortSignal },
  ) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<PaginatedApiEnvelope<ExchangeRateItem>>(
      `/settings/exchange-rates${query}`,
      {
        method: 'GET',
        establishmentId: opts?.establishmentId,
        signal: opts?.signal,
      },
    );
  },

  versionExchangeRate(
    input: VersionExchangeRateInput,
    opts?: { establishmentId?: string | null },
  ) {
    return apiRequest<ApiEnvelope<ExchangeRateItem>>(
      '/settings/exchange-rates',
      {
        method: 'POST',
        body: input,
        establishmentId: opts?.establishmentId,
      },
    );
  },

  updateGeneral(
    input: UpdateGeneralSettingsInput,
    opts?: { establishmentId?: string | null },
  ) {
    return apiRequest<ApiEnvelope<GeneralSettingsUpdateResult>>(
      '/settings/general',
      {
        method: 'PATCH',
        body: input,
        establishmentId: opts?.establishmentId,
      },
    );
  },

  updateLogo(
    input: UpdateEstablishmentLogoInput,
    opts?: { establishmentId?: string | null },
  ) {
    return apiRequest<ApiEnvelope<EstablishmentSettingsData['establishment']>>(
      '/settings/establishment-logo',
      {
        method: 'PATCH',
        body: input,
        establishmentId: opts?.establishmentId,
      },
    );
  },
};

// ============================================================================
// Ola 1B — Catálogo maestro (SCR-09)
// ============================================================================

type CatalogReadOpts = { establishmentId?: string | null; signal?: AbortSignal };
type CatalogWriteOpts = { establishmentId?: string | null };

export const catalogApi = {
  listCategories(params: CatalogListParams, opts?: CatalogReadOpts) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<PaginatedApiEnvelope<ProductCategoryItem>>(
      `/catalog/categories${query}`,
      {
        method: 'GET',
        establishmentId: opts?.establishmentId,
        signal: opts?.signal,
      },
    );
  },

  createCategory(input: CreateCategoryInput, opts?: CatalogWriteOpts) {
    return apiRequest<ApiEnvelope<ProductCategoryItem>>('/catalog/categories', {
      method: 'POST',
      body: input,
      establishmentId: opts?.establishmentId,
    });
  },

  updateCategory(id: string, input: UpdateCategoryInput, opts?: CatalogWriteOpts) {
    return apiRequest<ApiEnvelope<ProductCategoryItem>>(
      `/catalog/categories/${id}`,
      {
        method: 'PATCH',
        body: input,
        establishmentId: opts?.establishmentId,
      },
    );
  },

  listBrands(params: CatalogListParams, opts?: CatalogReadOpts) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<PaginatedApiEnvelope<BrandItem>>(`/catalog/brands${query}`, {
      method: 'GET',
      establishmentId: opts?.establishmentId,
      signal: opts?.signal,
    });
  },

  createBrand(input: CreateBrandInput, opts?: CatalogWriteOpts) {
    return apiRequest<ApiEnvelope<BrandItem>>('/catalog/brands', {
      method: 'POST',
      body: input,
      establishmentId: opts?.establishmentId,
    });
  },

  updateBrand(id: string, input: UpdateBrandInput, opts?: CatalogWriteOpts) {
    return apiRequest<ApiEnvelope<BrandItem>>(`/catalog/brands/${id}`, {
      method: 'PATCH',
      body: input,
      establishmentId: opts?.establishmentId,
    });
  },

  listSizes(params: CatalogListParams, opts?: CatalogReadOpts) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<PaginatedApiEnvelope<ProductSizeItem>>(`/catalog/sizes${query}`, {
      method: 'GET',
      establishmentId: opts?.establishmentId,
      signal: opts?.signal,
    });
  },

  createSize(input: CreateSizeInput, opts?: CatalogWriteOpts) {
    return apiRequest<ApiEnvelope<ProductSizeItem>>('/catalog/sizes', {
      method: 'POST',
      body: input,
      establishmentId: opts?.establishmentId,
    });
  },

  updateSize(id: string, input: UpdateSizeInput, opts?: CatalogWriteOpts) {
    return apiRequest<ApiEnvelope<ProductSizeItem>>(`/catalog/sizes/${id}`, {
      method: 'PATCH',
      body: input,
      establishmentId: opts?.establishmentId,
    });
  },

  listProducts(params: ProductListParams, opts?: CatalogReadOpts) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<PaginatedApiEnvelope<CatalogProduct>>(
      `/catalog/products${query}`,
      {
        method: 'GET',
        establishmentId: opts?.establishmentId,
        signal: opts?.signal,
      },
    );
  },

  createProduct(input: CreateProductInput, opts?: CatalogWriteOpts) {
    return apiRequest<ApiEnvelope<CatalogProduct>>('/catalog/products', {
      method: 'POST',
      body: input,
      establishmentId: opts?.establishmentId,
    });
  },

  updateProduct(id: string, input: UpdateProductInput, opts?: CatalogWriteOpts) {
    return apiRequest<ApiEnvelope<CatalogProduct>>(`/catalog/products/${id}`, {
      method: 'PATCH',
      body: input,
      establishmentId: opts?.establishmentId,
    });
  },

  deactivateProduct(id: string, opts?: CatalogWriteOpts) {
    return apiRequest<ApiEnvelope<CatalogProduct>>(
      `/catalog/products/${id}/deactivate`,
      {
        method: 'PATCH',
        body: {},
        establishmentId: opts?.establishmentId,
      },
    );
  },

  listPrices(productId: string, params: PriceHistoryParams, opts?: CatalogReadOpts) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<PaginatedApiEnvelope<ProductPriceItem>>(
      `/catalog/products/${productId}/prices${query}`,
      {
        method: 'GET',
        establishmentId: opts?.establishmentId,
        signal: opts?.signal,
      },
    );
  },

  versionPrice(
    productId: string,
    input: VersionProductPriceInput,
    opts?: CatalogWriteOpts,
  ) {
    return apiRequest<ApiEnvelope<ProductPriceItem>>(
      `/catalog/products/${productId}/prices`,
      {
        method: 'POST',
        body: input,
        establishmentId: opts?.establishmentId,
      },
    );
  },
};

// ============================================================================
// Ola 2A — Clientes, Teléfonos, Barrios y Ubicaciones (SCR-07, SCR-08)
// ============================================================================

interface ScopedReadOpts {
  establishmentId?: string | null;
  signal?: AbortSignal;
}

interface ScopedWriteOpts {
  establishmentId?: string | null;
  idempotencyKey?: string | null;
}

export function createClientIdempotencyKey(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}-${randomPart}`.slice(0, 120);
}

export const customersApi = {
  list(params: CustomerListParams, opts?: ScopedReadOpts) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<PaginatedApiEnvelope<CustomerItem>>(`/customers${query}`, {
      method: 'GET',
      establishmentId: opts?.establishmentId,
      signal: opts?.signal,
    });
  },

  getById(id: string, opts?: ScopedReadOpts) {
    return apiRequest<ApiEnvelope<CustomerDetailItem>>(`/customers/${id}`, {
      method: 'GET',
      establishmentId: opts?.establishmentId,
      signal: opts?.signal,
    });
  },

  create(input: CreateCustomerInput, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<CustomerItem>>('/customers', {
      method: 'POST',
      body: input,
      establishmentId: opts?.establishmentId,
      idempotencyKey: opts?.idempotencyKey,
    });
  },

  update(id: string, input: UpdateCustomerInput, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<CustomerItem>>(`/customers/${id}`, {
      method: 'PATCH',
      body: input,
      establishmentId: opts?.establishmentId,
    });
  },

  deactivate(id: string, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<CustomerItem>>(`/customers/${id}/deactivate`, {
      method: 'PATCH',
      body: {},
      establishmentId: opts?.establishmentId,
    });
  },
};

export const neighborhoodsApi = {
  list(params: NeighborhoodListParams, opts?: ScopedReadOpts) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<PaginatedApiEnvelope<NeighborhoodItem>>(
      `/neighborhoods${query}`,
      {
        method: 'GET',
        establishmentId: opts?.establishmentId,
        signal: opts?.signal,
      },
    );
  },

  create(input: CreateNeighborhoodInput, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<NeighborhoodItem>>('/neighborhoods', {
      method: 'POST',
      body: input,
      establishmentId: opts?.establishmentId,
      idempotencyKey: opts?.idempotencyKey,
    });
  },

  update(id: string, input: UpdateNeighborhoodInput, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<NeighborhoodItem>>(`/neighborhoods/${id}`, {
      method: 'PATCH',
      body: input,
      establishmentId: opts?.establishmentId,
    });
  },
};

export const locationsApi = {
  list(params: LocationListParams, opts?: ScopedReadOpts) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<PaginatedApiEnvelope<LocationItem>>(`/locations${query}`, {
      method: 'GET',
      establishmentId: opts?.establishmentId,
      signal: opts?.signal,
    });
  },

  getById(id: string, opts?: ScopedReadOpts) {
    return apiRequest<ApiEnvelope<LocationDetailItem>>(`/locations/${id}`, {
      method: 'GET',
      establishmentId: opts?.establishmentId,
      signal: opts?.signal,
    });
  },

  matchSearch(input: MatchSearchLocationsInput, opts?: ScopedReadOpts) {
    return apiRequest<ApiEnvelope<MatchSearchResponseData>>(
      '/locations/match-search',
      {
        method: 'POST',
        body: input,
        establishmentId: opts?.establishmentId,
        signal: opts?.signal,
      },
    );
  },

  create(input: CreateLocationInput, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<LocationItem>>('/locations', {
      method: 'POST',
      body: input,
      establishmentId: opts?.establishmentId,
      idempotencyKey: opts?.idempotencyKey,
    });
  },

  update(id: string, input: UpdateLocationInput, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<LocationItem>>(`/locations/${id}`, {
      method: 'PATCH',
      body: input,
      establishmentId: opts?.establishmentId,
    });
  },

  merge(input: MergeLocationsInput, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<MergeLocationsResponseData>>(
      '/locations/merge',
      {
        method: 'POST',
        body: input,
        establishmentId: opts?.establishmentId,
        idempotencyKey: opts?.idempotencyKey,
      },
    );
  },
};

// ============================================================================
// Ola 2B — Pedidos (SCR-04..06), Motorizados y Entregas (SCR-18..20)
// ============================================================================

export const ordersApi = {
  list(params: OrderListParams, opts?: ScopedReadOpts) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<OrderListEnvelope>(`/orders${query}`, {
      method: 'GET',
      establishmentId: opts?.establishmentId,
      signal: opts?.signal,
    });
  },

  getById(id: string, opts?: ScopedReadOpts) {
    return apiRequest<ApiEnvelope<OrderDetailItem>>(`/orders/${id}`, {
      method: 'GET',
      establishmentId: opts?.establishmentId,
      signal: opts?.signal,
    });
  },

  getHistory(id: string, opts?: ScopedReadOpts) {
    return apiRequest<
      ApiEnvelope<{
        orderId: string;
        orderNumber: string;
        history: OrderStatusHistoryItem[];
      }>
    >(`/orders/${id}/history`, {
      method: 'GET',
      establishmentId: opts?.establishmentId,
      signal: opts?.signal,
    });
  },

  create(input: CreateOrderInput, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<CreateOrderResponseData>>('/orders', {
      method: 'POST',
      body: input,
      establishmentId: opts?.establishmentId,
      idempotencyKey: opts?.idempotencyKey,
    });
  },

  approve(id: string, notes?: string | null, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<OrderDetailItem>>(`/orders/${id}/approve`, {
      method: 'POST',
      body: notes ? { notes } : {},
      establishmentId: opts?.establishmentId,
      idempotencyKey: opts?.idempotencyKey,
    });
  },

  cancel(id: string, reason: string, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<OrderDetailItem>>(`/orders/${id}/cancel`, {
      method: 'POST',
      body: { reason },
      establishmentId: opts?.establishmentId,
      idempotencyKey: opts?.idempotencyKey,
    });
  },
};

export const driversApi = {
  list(params?: { isActive?: boolean; search?: string }, opts?: ScopedReadOpts) {
    const query = buildQueryString((params ?? {}) as Record<string, unknown>);
    return apiRequest<ApiEnvelope<DriverListItem[]>>(`/drivers${query}`, {
      method: 'GET',
      establishmentId: opts?.establishmentId,
      signal: opts?.signal,
    });
  },
};

export const deliveriesApi = {
  assign(input: AssignDeliveryInput, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<DeliveryDetailItem>>('/deliveries', {
      method: 'POST',
      body: input,
      establishmentId: opts?.establishmentId,
      idempotencyKey: opts?.idempotencyKey,
    });
  },

  reassign(id: string, input: ReassignDeliveryInput, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<DeliveryDetailItem>>(
      `/deliveries/${id}/reassign`,
      {
        method: 'PATCH',
        body: input,
        establishmentId: opts?.establishmentId,
        idempotencyKey: opts?.idempotencyKey,
      },
    );
  },

  listMy(params: ListMyDeliveriesParams, opts?: ScopedReadOpts) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<DriverMyDeliveriesEnvelope>(`/deliveries/my${query}`, {
      method: 'GET',
      establishmentId: opts?.establishmentId,
      signal: opts?.signal,
    });
  },

  getById(id: string, opts?: ScopedReadOpts) {
    return apiRequest<ApiEnvelope<DeliveryDetailItem>>(`/deliveries/${id}`, {
      method: 'GET',
      establishmentId: opts?.establishmentId,
      signal: opts?.signal,
    });
  },

  transition(
    id: string,
    input: TransitionDeliveryInput,
    opts?: ScopedWriteOpts,
  ) {
    return apiRequest<ApiEnvelope<DeliveryDetailItem>>(
      `/deliveries/${id}/transition`,
      {
        method: 'POST',
        body: input,
        establishmentId: opts?.establishmentId,
        idempotencyKey: opts?.idempotencyKey,
      },
    );
  },
};

// ============================================================================
// Ola 3A — Inventario/Kardex Dual (SCR-10), Compras (SCR-11) y Custodia (SCR-12)
// ============================================================================

export const inventoryApi = {
  listBalances(params: ListInventoryBalancesParams, opts?: ScopedReadOpts) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<InventoryBalancesEnvelope>(
      `/inventory/balances${query}`,
      {
        method: 'GET',
        establishmentId: opts?.establishmentId,
        signal: opts?.signal,
      },
    );
  },

  listKardex(params: ListInventoryKardexParams, opts?: ScopedReadOpts) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<PaginatedApiEnvelope<KardexMovementItem>>(
      `/inventory/kardex${query}`,
      {
        method: 'GET',
        establishmentId: opts?.establishmentId,
        signal: opts?.signal,
      },
    );
  },

  recordAdjustment(
    input: CreateInventoryAdjustmentInput,
    opts?: ScopedWriteOpts,
  ) {
    return apiRequest<ApiEnvelope<KardexMovementItem>>(
      '/inventory/adjustments',
      {
        method: 'POST',
        body: input,
        establishmentId: opts?.establishmentId,
        idempotencyKey: opts?.idempotencyKey,
      },
    );
  },
};

export const custodyApi = {
  list(params: ListDriverCustodyParams, opts?: ScopedReadOpts) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<DriverCustodyEnvelope>(
      `/inventory/driver-custody${query}`,
      {
        method: 'GET',
        establishmentId: opts?.establishmentId,
        signal: opts?.signal,
      },
    );
  },

  load(input: LoadDriverCustodyInput, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<CustodyBatchResult>>(
      '/inventory/driver-custody/load',
      {
        method: 'POST',
        body: input,
        establishmentId: opts?.establishmentId,
        idempotencyKey: opts?.idempotencyKey,
      },
    );
  },

  returnItems(input: ReturnDriverCustodyInput, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<CustodyBatchResult>>(
      '/inventory/driver-custody/return',
      {
        method: 'POST',
        body: input,
        establishmentId: opts?.establishmentId,
        idempotencyKey: opts?.idempotencyKey,
      },
    );
  },
};

export const suppliersApi = {
  list(params: ListSuppliersParams, opts?: ScopedReadOpts) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<PaginatedApiEnvelope<SupplierItem>>(
      `/purchasing/suppliers${query}`,
      {
        method: 'GET',
        establishmentId: opts?.establishmentId,
        signal: opts?.signal,
      },
    );
  },

  create(input: CreateSupplierInput, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<SupplierItem>>('/purchasing/suppliers', {
      method: 'POST',
      body: input,
      establishmentId: opts?.establishmentId,
      idempotencyKey: opts?.idempotencyKey,
    });
  },

  update(id: string, input: UpdateSupplierInput, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<SupplierItem>>(
      `/purchasing/suppliers/${id}`,
      {
        method: 'PATCH',
        body: input,
        establishmentId: opts?.establishmentId,
      },
    );
  },

  deactivate(id: string, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<SupplierItem>>(
      `/purchasing/suppliers/${id}/deactivate`,
      {
        method: 'PATCH',
        establishmentId: opts?.establishmentId,
      },
    );
  },
};

export const purchasesApi = {
  list(params: ListPurchasesParams, opts?: ScopedReadOpts) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<PaginatedApiEnvelope<PurchaseDetailItem>>(
      `/purchasing/orders${query}`,
      {
        method: 'GET',
        establishmentId: opts?.establishmentId,
        signal: opts?.signal,
      },
    );
  },

  getById(id: string, opts?: ScopedReadOpts) {
    return apiRequest<ApiEnvelope<PurchaseDetailItem>>(
      `/purchasing/orders/${id}`,
      {
        method: 'GET',
        establishmentId: opts?.establishmentId,
        signal: opts?.signal,
      },
    );
  },

  create(input: CreatePurchaseInput, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<PurchaseDetailItem>>('/purchasing/orders', {
      method: 'POST',
      body: input,
      establishmentId: opts?.establishmentId,
      idempotencyKey: opts?.idempotencyKey,
    });
  },

  confirm(id: string, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<PurchaseDetailItem>>(
      `/purchasing/orders/${id}/confirm`,
      {
        method: 'POST',
        body: {},
        establishmentId: opts?.establishmentId,
        idempotencyKey: opts?.idempotencyKey,
      },
    );
  },

  cancel(id: string, reason: string, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<PurchaseDetailItem>>(
      `/purchasing/orders/${id}/cancel`,
      {
        method: 'POST',
        body: { reason },
        establishmentId: opts?.establishmentId,
        idempotencyKey: opts?.idempotencyKey,
      },
    );
  },
};

// ============================================================================
// Ola 3B — Comisiones y Liquidaciones (SCR-13) + Caja Multimoneda y Cierre (SCR-14A/14B)
// ============================================================================

export const commissionsApi = {
  listEntries(params: ListCommissionEntriesParams, opts?: ScopedReadOpts) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<CommissionEntriesEnvelope>(
      `/commissions/entries${query}`,
      {
        method: 'GET',
        establishmentId: opts?.establishmentId,
        signal: opts?.signal,
      },
    );
  },

  listSettlements(
    params: ListCommissionSettlementsParams,
    opts?: ScopedReadOpts,
  ) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<PaginatedApiEnvelope<CommissionSettlementItem>>(
      `/commissions/settlements${query}`,
      {
        method: 'GET',
        establishmentId: opts?.establishmentId,
        signal: opts?.signal,
      },
    );
  },

  listAdjustments(
    params: ListCommissionAdjustmentsParams,
    opts?: ScopedReadOpts,
  ) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<PaginatedApiEnvelope<CommissionAdjustmentItem>>(
      `/commissions/adjustments${query}`,
      {
        method: 'GET',
        establishmentId: opts?.establishmentId,
        signal: opts?.signal,
      },
    );
  },

  prepareSettlement(
    input: PrepareCommissionSettlementInput,
    opts?: ScopedWriteOpts,
  ) {
    return apiRequest<ApiEnvelope<CommissionSettlementItem>>(
      '/commissions/settlements',
      {
        method: 'POST',
        body: input,
        establishmentId: opts?.establishmentId,
        idempotencyKey: opts?.idempotencyKey,
      },
    );
  },

  settleSettlement(id: string, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<CommissionSettlementItem>>(
      `/commissions/settlements/${id}/settle`,
      {
        method: 'POST',
        body: { confirmSettlement: true },
        establishmentId: opts?.establishmentId,
        idempotencyKey: opts?.idempotencyKey,
      },
    );
  },

  voidDraftSettlement(
    id: string,
    reason?: string | null,
    opts?: ScopedWriteOpts,
  ) {
    return apiRequest<ApiEnvelope<CommissionSettlementItem>>(
      `/commissions/settlements/${id}/void`,
      {
        method: 'POST',
        body: reason ? { reason } : {},
        establishmentId: opts?.establishmentId,
        idempotencyKey: opts?.idempotencyKey,
      },
    );
  },

  createAdjustment(
    input: CreateCommissionAdjustmentInput,
    opts?: ScopedWriteOpts,
  ) {
    return apiRequest<ApiEnvelope<CommissionAdjustmentItem>>(
      '/commissions/adjustments',
      {
        method: 'POST',
        body: input,
        establishmentId: opts?.establishmentId,
        idempotencyKey: opts?.idempotencyKey,
      },
    );
  },
};

export const cashApi = {
  listRegisters(opts?: ScopedReadOpts) {
    return apiRequest<CashRegistersEnvelope>('/cash/registers', {
      method: 'GET',
      establishmentId: opts?.establishmentId,
      signal: opts?.signal,
    });
  },

  getCurrentSession(cashRegisterId?: string, opts?: ScopedReadOpts) {
    const query = buildQueryString(cashRegisterId ? { cashRegisterId } : {});
    return apiRequest<ApiEnvelope<CashSessionItem>>(
      `/cash/sessions/current${query}`,
      {
        method: 'GET',
        establishmentId: opts?.establishmentId,
        signal: opts?.signal,
      },
    );
  },

  listSessions(params: ListCashSessionsParams, opts?: ScopedReadOpts) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<PaginatedApiEnvelope<CashSessionItem>>(
      `/cash/sessions${query}`,
      {
        method: 'GET',
        establishmentId: opts?.establishmentId,
        signal: opts?.signal,
      },
    );
  },

  openSession(input: OpenCashSessionInput, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<CashSessionItem>>('/cash/sessions/open', {
      method: 'POST',
      body: input,
      establishmentId: opts?.establishmentId,
      idempotencyKey: opts?.idempotencyKey,
    });
  },

  closeSession(
    id: string,
    input: CloseCashSessionInput,
    opts?: ScopedWriteOpts,
  ) {
    return apiRequest<ApiEnvelope<CashSessionItem>>(
      `/cash/sessions/${id}/close`,
      {
        method: 'POST',
        body: input,
        establishmentId: opts?.establishmentId,
        idempotencyKey: opts?.idempotencyKey,
      },
    );
  },

  listMovements(params: ListCashMovementsParams, opts?: ScopedReadOpts) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<PaginatedApiEnvelope<CashMovementItem>>(
      `/cash/movements${query}`,
      {
        method: 'GET',
        establishmentId: opts?.establishmentId,
        signal: opts?.signal,
      },
    );
  },

  createMovement(input: CreateCashMovementInput, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<CashMovementItem>>('/cash/movements', {
      method: 'POST',
      body: input,
      establishmentId: opts?.establishmentId,
      idempotencyKey: opts?.idempotencyKey,
    });
  },

  listDriverSettlements(
    params: ListDriverCashSettlementsParams,
    opts?: ScopedReadOpts,
  ) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<PaginatedApiEnvelope<DriverCashSettlementItem>>(
      `/cash/driver-settlements${query}`,
      {
        method: 'GET',
        establishmentId: opts?.establishmentId,
        signal: opts?.signal,
      },
    );
  },

  createDriverSettlement(
    input: CreateDriverCashSettlementInput,
    opts?: ScopedWriteOpts,
  ) {
    return apiRequest<ApiEnvelope<DriverCashSettlementItem>>(
      '/cash/driver-settlements',
      {
        method: 'POST',
        body: input,
        establishmentId: opts?.establishmentId,
        idempotencyKey: opts?.idempotencyKey,
      },
    );
  },
};

export const paymentsApi = {
  list(params: ListPaymentsParams, opts?: ScopedReadOpts) {
    const query = buildQueryString(params as Record<string, unknown>);
    return apiRequest<PaginatedApiEnvelope<PaymentItem>>(`/payments${query}`, {
      method: 'GET',
      establishmentId: opts?.establishmentId,
      signal: opts?.signal,
    });
  },

  record(input: RecordPaymentInput, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<PaymentItem>>('/payments', {
      method: 'POST',
      body: input,
      establishmentId: opts?.establishmentId,
      idempotencyKey: opts?.idempotencyKey,
    });
  },

  voidPayment(id: string, reason: string, opts?: ScopedWriteOpts) {
    return apiRequest<ApiEnvelope<PaymentItem>>(`/payments/${id}/void`, {
      method: 'POST',
      body: { reason },
      establishmentId: opts?.establishmentId,
      idempotencyKey: opts?.idempotencyKey,
    });
  },
};
