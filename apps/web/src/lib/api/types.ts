export type UserRole = 'GENERAL_ADMIN' | 'ACCOUNTING' | 'DRIVER';

export interface AuthUser {
  id: string;
  username: string;
  email: string | null;
  fullName: string;
  role: UserRole;
  mustChangePassword: boolean;
}

export interface EstablishmentSummary {
  id: string;
  code: string;
  name: string;
  slug: string;
  isDefault: boolean;
}

export interface DriverProfileSummary {
  id: string;
  driverCode: string;
  vehiclePlate: string | null;
  motoCylinderCapacity: number | null;
}

export interface AuthSessionData {
  user: AuthUser;
  establishments: EstablishmentSummary[];
  permissions: string[];
  driverProfile: DriverProfileSummary | null;
}

export interface LoginResponseData extends AuthSessionData {
  accessToken: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiEnvelope<T> {
  data: T;
  requestId: string;
}

export interface PaginatedApiEnvelope<T> {
  data: T[];
  meta: PaginationMeta;
  requestId: string;
}

export interface ApiErrorResponse {
  statusCode: number;
  errorCode: string;
  message: string;
  details?: unknown[];
  timestamp: string;
  requestId: string;
  retryAfterSeconds?: number;
}

export class ApiClientError extends Error {
  readonly statusCode: number;
  readonly errorCode: string;
  readonly details: unknown[];
  readonly timestamp: string;
  readonly requestId: string;
  readonly retryAfterSeconds?: number;

  constructor(err: ApiErrorResponse) {
    super(err.message);
    this.name = 'ApiClientError';
    this.statusCode = err.statusCode;
    this.errorCode = err.errorCode;
    this.details = err.details ?? [];
    this.timestamp = err.timestamp;
    this.requestId = err.requestId;
    this.retryAfterSeconds = err.retryAfterSeconds;
  }
}

// ============================================================================
// Contratos IAM — Gestión de Usuarios (1A.2 -> 1A.3)
// ============================================================================

export type UserSortField = 'createdAt' | 'fullName' | 'username' | 'role';
export type SortOrder = 'asc' | 'desc';

export interface UserDriverProfileItem {
  id: string;
  establishmentId: string;
  driverCode: string;
  vehiclePlate: string | null;
  motoCylinderCapacity: number | null;
  isActive: boolean;
}

export interface UserListItem {
  id: string;
  username: string;
  email: string | null;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  mustChangePassword: boolean;
  deactivatedAt: string | null;
  createdAt: string;
  updatedAt: string;
  establishments: EstablishmentSummary[];
  driverProfile: UserDriverProfileItem | null;
}

export interface ListUsersParams {
  page?: number;
  limit?: number;
  search?: string;
  role?: UserRole | '';
  isActive?: boolean | '';
  sortBy?: UserSortField;
  sortOrder?: SortOrder;
}

export interface DriverProfileInput {
  driverCode?: string;
  vehiclePlate?: string | null;
  motoCylinderCapacity?: number | null;
}

export interface CreateUserInput {
  username: string;
  email?: string | null;
  fullName: string;
  role: UserRole;
  temporaryPassword?: string;
  driverProfile?: DriverProfileInput;
  establishmentIds?: string[];
}

export interface CreateUserResponseData {
  user: UserListItem;
  temporaryPassword: string | null;
  mustChangePassword: boolean;
  replayed: boolean;
  temporaryPasswordNote: string | null;
}

export interface UpdateUserInput {
  fullName?: string;
  email?: string | null;
  role?: UserRole;
  isActive?: boolean;
  driverProfile?: DriverProfileInput;
  establishmentIds?: string[];
}

export interface DeactivateUserInput {
  reason?: string;
}

export interface ResetPasswordResponseData {
  userId: string;
  username: string;
  mustChangePassword: boolean;
  sessionsRevoked: number;
  temporaryPassword: string | null;
  replayed: boolean;
  temporaryPasswordNote: string | null;
}

// ============================================================================
// Contratos Auditoría — Solo Lectura (1A.2 -> 1A.3)
// ============================================================================

export type AuditEventCategory = 'SECURITY' | 'OPERATIONAL';

export interface AuditActorSummary {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
}

export interface AuditEstablishmentSummary {
  id: string;
  code: string;
  name: string;
}

export interface AuditLogItem {
  id: string;
  createdAt: string;
  category: AuditEventCategory;
  module: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actorUserId: string | null;
  actorRole: string;
  actor: AuditActorSummary | null;
  establishmentId: string | null;
  establishment: AuditEstablishmentSummary | null;
  result: string | null;
  requestId: string;
  beforeData: Record<string, unknown> | null;
  afterData: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
}

export interface ListAuditLogsParams {
  page?: number;
  limit?: number;
  module?: string;
  action?: string;
  entityType?: string;
  entityId?: string;
  actorUserId?: string;
  actorRole?: string;
  category?: AuditEventCategory | '';
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  sortOrder?: SortOrder;
}

// ============================================================================
// Ola 1B — Configuraciones del establecimiento (SCR-17)
// ============================================================================

export interface CommissionWeights {
  PRINCIPAL: string;
  SUPPORT: string;
}

export type SplitPolicy = 'EQUAL_50_50' | 'CUSTOM_WEIGHTS' | string;

export interface CommissionRuleItem {
  id: string;
  rate: string;
  splitPolicy: SplitPolicy;
  defaultTwoDriverWeights: CommissionWeights;
  effectiveFrom: string;
  effectiveTo: string | null;
  createdAt: string;
  createdByUser: {
    id: string;
    username: string;
    fullName: string;
  };
}

export interface ExchangeRateItem {
  id: string;
  fromCurrency: string;
  toCurrency: string;
  rate: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  createdAt: string;
  createdByUser: {
    id: string;
    username: string;
    fullName: string;
  };
}

export interface EstablishmentSettingsData {
  establishment: {
    id: string;
    code: string;
    name: string;
    slug: string;
    logoAssetPath: string | null;
    isActive: boolean;
  };
  general: {
    defaultCurrency: string;
    locationProbableThreshold: string;
    locationSuggestedThreshold: string;
    updatedAt: string;
    updatedBy: {
      id: string;
      username: string;
      fullName: string;
    };
  } | null;
  commissionRule: CommissionRuleItem | null;
  exchangeRate: ExchangeRateItem | null;
}

export interface VersionCommissionRuleInput {
  rate: string;
  splitPolicy?: string;
  defaultTwoDriverWeights?: CommissionWeights;
}

export interface VersionExchangeRateInput {
  rate: string;
}

export interface UpdateGeneralSettingsInput {
  locationProbableThreshold?: string;
  locationSuggestedThreshold?: string;
}

export interface UpdateEstablishmentLogoInput {
  logoAssetPath: string;
}

// ============================================================================
// Ola 1B — Catálogo maestro (SCR-09)
// ============================================================================

export type SaleMode = 'EXCHANGE' | 'FULL_SALE' | 'STANDARD';

export interface ProductCategoryItem {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BrandItem {
  id: string;
  name: string;
  code: string;
  defaultColorName: string | null;
  defaultColorHex: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductSizeItem {
  id: string;
  label: string;
  capacityValue: string;
  capacityUnit: string;
  isActive: boolean;
  createdAt: string;
}

export interface ProductPriceItem {
  id: string;
  saleMode: SaleMode;
  unitPriceNio: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  createdAt: string;
  createdByUser: {
    id: string;
    username: string;
    fullName: string;
  };
}

export interface CatalogProduct {
  id: string;
  sku: string;
  name: string;
  colorOverride: string | null;
  isCommissionable: boolean;
  tracksEmptyReturn: boolean;
  consumesMotoCapacity: boolean;
  isActive: boolean;
  deactivatedAt: string | null;
  createdAt: string;
  updatedAt: string;
  category: {
    id: string;
    name: string;
    code: string;
    isActive: boolean;
  };
  brand: {
    id: string;
    name: string;
    code: string;
    defaultColorName: string | null;
    defaultColorHex: string | null;
    isActive: boolean;
  } | null;
  size: {
    id: string;
    label: string;
    capacityValue: string;
    capacityUnit: string;
    isActive: boolean;
  } | null;
  prices: ProductPriceItem[];
}

export interface CatalogListParams {
  page?: number;
  limit?: number;
  search?: string;
  isActive?: boolean | '';
  sortBy?: string;
  sortOrder?: SortOrder;
}

export interface ProductListParams extends CatalogListParams {
  categoryId?: string;
  brandId?: string;
  sizeId?: string;
  isCommissionable?: boolean | '';
}

export interface PriceHistoryParams {
  page?: number;
  limit?: number;
  saleMode?: SaleMode | '';
}

export interface CreateCategoryInput {
  name: string;
  code: string;
  isActive?: boolean;
}

export interface UpdateCategoryInput {
  name?: string;
  code?: string;
  isActive?: boolean;
}

export interface CreateBrandInput {
  name: string;
  code: string;
  defaultColorName?: string | null;
  defaultColorHex?: string | null;
  isActive?: boolean;
}

export interface UpdateBrandInput {
  name?: string;
  code?: string;
  defaultColorName?: string | null;
  defaultColorHex?: string | null;
  isActive?: boolean;
}

export interface CreateSizeInput {
  label: string;
  capacityValue: string;
  capacityUnit: string;
  isActive?: boolean;
}

export interface UpdateSizeInput {
  label?: string;
  capacityValue?: string;
  capacityUnit?: string;
  isActive?: boolean;
}

export interface CreateProductInput {
  sku: string;
  name: string;
  categoryId: string;
  brandId?: string | null;
  sizeId?: string | null;
  colorOverride?: string | null;
  isCommissionable?: boolean;
  tracksEmptyReturn?: boolean;
  consumesMotoCapacity?: boolean;
  isActive?: boolean;
}

export interface UpdateProductInput {
  sku?: string;
  name?: string;
  categoryId?: string;
  brandId?: string | null;
  sizeId?: string | null;
  colorOverride?: string | null;
  isCommissionable?: boolean;
  tracksEmptyReturn?: boolean;
  consumesMotoCapacity?: boolean;
  isActive?: boolean;
}

export interface VersionProductPriceInput {
  saleMode: SaleMode;
  unitPriceNio: string;
}

// ============================================================================
// Ola 2A — Clientes, Teléfonos, Barrios y Ubicaciones (SCR-07, SCR-08)
// ============================================================================

export type PhoneType = 'MOBILE' | 'LANDLINE' | 'OTHER';
export type LocationStatus = 'ACTIVE' | 'INACTIVE' | 'MERGED';
export type LocationMatchLevel =
  | 'EXACTA'
  | 'PROBABLE'
  | 'SUGERIDA'
  | 'POSIBLE_DUPLICADO'
  | 'SIN_COINCIDENCIA';

export interface NeighborhoodItem {
  id: string;
  name: string;
  normalizedName: string;
  municipality: string;
  aliases: string[];
  isActive: boolean;
  activeLocationsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface NeighborhoodListParams {
  page?: number;
  limit?: number;
  search?: string;
  isActive?: boolean | '';
  sortOrder?: SortOrder;
}

export interface CreateNeighborhoodInput {
  name: string;
  municipality?: string;
  aliases?: string[];
}

export interface UpdateNeighborhoodInput {
  name?: string;
  municipality?: string;
  aliases?: string[];
  isActive?: boolean;
}

export interface LocationCustomerAssociation {
  customerId: string;
  customerCode: string;
  fullName: string;
  primaryPhone: string | null;
  roleInLocation: string;
  operationalAlias: string | null;
  isPrimary: boolean;
}

export interface LocationItem {
  id: string;
  locationCode: string;
  neighborhoodId: string | null;
  neighborhood: { id: string; name: string; municipality: string } | null;
  primaryAddress: string;
  additionalReferences: string | null;
  normalizedPrimaryAddress: string;
  normalizedReferences: string | null;
  searchTextCanonical: string;
  latitude: string | null;
  longitude: string | null;
  contactName: string | null;
  contactPhone: string | null;
  contactRole: string | null;
  status: LocationStatus;
  mergedIntoLocationId: string | null;
  mergedIntoLocation: {
    id: string;
    locationCode: string;
    primaryAddress: string;
  } | null;
  mergedByUser: { id: string; username: string; fullName: string } | null;
  mergedAt: string | null;
  associatedCustomers: LocationCustomerAssociation[];
  createdAt: string;
  updatedAt: string;
}

export interface LocationDetailItem extends LocationItem {
  mergedFromLocations: Array<{
    id: string;
    locationCode: string;
    primaryAddress: string;
    mergedAt: string | null;
  }>;
}

export interface LocationListParams {
  page?: number;
  limit?: number;
  search?: string;
  neighborhoodId?: string;
  status?: LocationStatus | '';
  sortOrder?: SortOrder;
}

export interface MatchSearchLocationsInput {
  phone?: string | null;
  neighborhoodId?: string | null;
  primaryAddress?: string | null;
  additionalReferences?: string | null;
  latitude?: string | null;
  longitude?: string | null;
  limit?: number;
}

export interface MatchCandidateItem {
  locationId: string;
  locationCode: string;
  neighborhoodId: string | null;
  neighborhoodName: string | null;
  primaryAddress: string;
  additionalReferences: string | null;
  latitude: string | null;
  longitude: string | null;
  score: number;
  matchLevel: Exclude<LocationMatchLevel, 'SIN_COINCIDENCIA'>;
  requiresExplicitConfirmation: boolean;
  matchedByPhone: boolean;
  associatedCustomers: LocationCustomerAssociation[];
}

export interface MatchSearchResponseData {
  sharedPhoneWarning: boolean;
  matchedCustomers: Array<{
    customerId: string;
    customerCode: string;
    fullName: string;
    phone: string;
  }>;
  thresholdsApplied: {
    probable: string;
    suggested: string;
  };
  overallMatchLevel: LocationMatchLevel;
  candidates: MatchCandidateItem[];
}

export interface CreateLocationInput {
  neighborhoodId?: string | null;
  primaryAddress: string;
  additionalReferences?: string | null;
  latitude?: string | null;
  longitude?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  contactRole?: string | null;
  confirmCreateDespiteDuplicate?: boolean;
}

export interface UpdateLocationInput {
  neighborhoodId?: string | null;
  primaryAddress?: string;
  additionalReferences?: string | null;
  latitude?: string | null;
  longitude?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  contactRole?: string | null;
  status?: 'ACTIVE' | 'INACTIVE';
}

export interface MergeLocationsInput {
  sourceLocationId: string;
  targetLocationId: string;
  reason: string;
}

export interface MergeLocationsResponseData {
  sourceLocation: LocationItem;
  targetLocation: LocationItem;
  reason: string;
  transferredLinksCount: number;
  deduplicatedLinksCount: number;
  affectedOrdersCount: number;
}

export interface CustomerPhoneItem {
  id: string;
  rawPhone: string;
  normalizedPhone: string;
  phoneType: PhoneType;
  isPrimary: boolean;
}

export interface CustomerLocationLinkItem {
  linkId: string;
  locationId: string;
  locationCode: string;
  neighborhood: { id: string; name: string; municipality: string } | null;
  primaryAddress: string;
  additionalReferences: string | null;
  locationStatus: LocationStatus;
  roleInLocation: string;
  operationalAlias: string | null;
  isPrimary: boolean;
}

export interface SharedPhoneMatchItem {
  normalizedPhone: string;
  otherCustomers: Array<{
    customerId: string;
    customerCode: string;
    fullName: string;
  }>;
}

export interface CustomerItem {
  id: string;
  customerCode: string;
  fullName: string;
  notes: string | null;
  isActive: boolean;
  deactivatedAt: string | null;
  phones: CustomerPhoneItem[];
  locations: CustomerLocationLinkItem[];
  sharedPhoneWarning: boolean;
  sharedPhoneMatches: SharedPhoneMatchItem[];
  createdAt: string;
  updatedAt: string;
}

export interface CustomerDetailItem extends CustomerItem {
  recentOrders: Array<{
    id: string;
    orderNumber: string;
    status: string;
    totalNio: string;
    snapshotPrimaryAddress: string;
    createdAt: string;
  }>;
}

export interface CustomerListParams {
  page?: number;
  limit?: number;
  search?: string;
  isActive?: boolean | '';
  sortBy?: 'fullName' | 'customerCode' | 'createdAt';
  sortOrder?: SortOrder;
}

export interface CustomerPhoneInput {
  rawPhone: string;
  phoneType?: PhoneType;
  isPrimary?: boolean;
}

export interface CustomerLocationLinkInput {
  locationId: string;
  roleInLocation?: string;
  operationalAlias?: string | null;
  isPrimary?: boolean;
}

export interface CreateCustomerInput {
  fullName: string;
  notes?: string | null;
  phones?: CustomerPhoneInput[];
  locations?: CustomerLocationLinkInput[];
}

export interface UpdateCustomerInput {
  fullName?: string;
  notes?: string | null;
  phones?: CustomerPhoneInput[];
  locations?: CustomerLocationLinkInput[];
}
