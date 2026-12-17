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

// ============================================================================
// Ola 2B — Pedidos (SCR-04..06), Despacho y Operación Móvil (SCR-18..20)
// ============================================================================

export type OrderSourceChannel = 'PHONE' | 'COUNTER' | 'OTHER';

export type PaymentMethod =
  | 'CASH_NIO'
  | 'CASH_USD'
  | 'DEBIT_POS_NIO'
  | 'DEBIT_POS_USD';

export type OrderStatus =
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'ASSIGNED'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'FAILED'
  | 'CANCELLED';

export type DeliveryType = 'STANDARD_ORDER' | 'DAMAGED_REPLACEMENT';

export type DeliveryStatus =
  | 'ASSIGNED'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'FAILED'
  | 'CANCELLED';

export type ParticipantRole = 'PRINCIPAL' | 'SUPPORT' | 'SUBSTITUTE';

export type DriverAvailabilityStatus =
  | 'AVAILABLE'
  | 'PARTIAL'
  | 'AT_CAPACITY'
  | 'INACTIVE';

export interface DriverListItem {
  id: string;
  userId: string;
  driverCode: string;
  fullName: string;
  username: string;
  vehiclePlate: string | null;
  motoCylinderCapacity: number | null;
  maxCylinderCapacity: number | null;
  isActive: boolean;
  userIsActive: boolean;
  activeDeliveriesCount: number;
  activeCylinderLoad: number;
  availableCapacity: number | null;
  availabilityStatus: DriverAvailabilityStatus;
  createdAt: string;
  updatedAt: string;
}

export interface OrderItemView {
  id: string;
  productId: string;
  sku: string;
  productName: string;
  categoryName: string;
  brandName: string | null;
  brandColorName: string | null;
  brandColorHex: string | null;
  sizeLabel: string | null;
  fulfillmentMode: SaleMode;
  quantity: number;
  consumesMotoCapacity: boolean;
  tracksEmptyReturn: boolean;
  unitPriceNioSnapshot: string;
  lineTotalNio: string;
  isCommissionableSnapshot: boolean;
}

export interface DeliveryParticipantView {
  id: string;
  driverId: string;
  driverCode: string;
  fullName: string;
  vehiclePlate: string | null;
  participantRole: ParticipantRole;
  weight: string;
}

export interface DeliveryReplacementItemView {
  productId: string;
  sku: string;
  productName: string;
  brandName: string | null;
  brandColorHex: string | null;
  sizeLabel: string | null;
  quantity: number;
}

export interface OrderDeliverySummaryView {
  id: string;
  deliveryType: DeliveryType;
  status: DeliveryStatus;
  assignedAt: string;
  inTransitAt: string | null;
  deliveredAt: string | null;
  failureReason: string | null;
  participants: DeliveryParticipantView[];
  replacementItems?: DeliveryReplacementItemView[] | null;
}

export interface OrderStatusHistoryItem {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  reason: string | null;
  changedAt: string;
  changedByUser: {
    id: string;
    fullName: string;
    role: UserRole;
  };
}

export type Currency = 'NIO' | 'USD';

export type PaymentStatus = 'RECORDED' | 'VOIDED';

export interface OrderRecordedPaymentSummary {
  id: string;
  cashSessionId: string | null;
  paymentMethod: PaymentMethod;
  currency: Currency;
  amountOriginal: string;
  exchangeRateApplied: string | null;
  amountNio: string;
  changeNio: string;
  posReference: string | null;
  status: PaymentStatus;
  recordedAt: string;
  recordedByUser: { id: string; fullName: string; role: UserRole };
}

export interface OrderDetailItem {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  sourceChannel: OrderSourceChannel;
  totalNio: string;
  expectedPaymentMethod: PaymentMethod | null;
  expectedTenderAmount: string | null;
  expectedExchangeRateSnapshot: string | null;
  expectedChangeNio: string | null;
  isPaid: boolean;
  payment: OrderRecordedPaymentSummary | null;
  cylinderLoad: number;
  customerId: string;
  locationId: string;
  customer: {
    id: string;
    customerCode: string;
    fullName: string;
    snapshotName: string;
    phones: Array<{
      id: string;
      normalizedPhone: string;
      rawPhone: string;
      phoneType: string;
      isPrimary: boolean;
    }>;
  };
  location: {
    id: string;
    locationCode: string;
    status: LocationStatus;
    neighborhoodId: string | null;
    neighborhoodName: string | null;
    primaryAddress: string;
    additionalReferences: string | null;
  };
  items: OrderItemView[];
  activeDelivery: OrderDeliverySummaryView | null;
  deliveries: OrderDeliverySummaryView[];
  statusHistory: OrderStatusHistoryItem[];
  approvedAt: string | null;
  approvedByUser: { id: string; fullName: string; role: UserRole } | null;
  assignedAt: string | null;
  inTransitAt: string | null;
  deliveredAt: string | null;
  saleConfirmedAt: string | null;
  totalDurationSeconds: number | null;
  transitDurationSeconds: number | null;
  assignedToDeliveredSeconds: number | null;
  inTransitToDeliveredSeconds: number | null;
  createdByUser: { id: string; fullName: string; role: UserRole };
  createdAt: string;
  updatedAt: string;
}

export interface CreateOrderResponseData extends OrderDetailItem {
  sharedPhoneWarning: boolean;
  sharedPhoneMatches: SharedPhoneMatchItem[];
  createdCustomerInline: boolean;
  createdLocationInline: boolean;
}

export interface OrderListEnvelope extends PaginatedApiEnvelope<OrderDetailItem> {
  statusCounts: Record<OrderStatus, number>;
}

export interface OrderListParams {
  page?: number;
  limit?: number;
  status?: OrderStatus | '';
  driverId?: string;
  customerId?: string;
  sourceChannel?: OrderSourceChannel | '';
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  paymentStatus?: 'PAID' | 'UNPAID' | '';
}

export interface CreateOrderInput {
  customerId?: string;
  inlineCustomer?: {
    fullName: string;
    phone?: string | null;
    phoneType?: 'MOBILE' | 'LANDLINE';
    notes?: string | null;
  };
  locationId?: string;
  inlineLocation?: {
    neighborhoodId?: string | null;
    primaryAddress: string;
    additionalReferences?: string | null;
    confirmDuplicate?: boolean;
  };
  sourceChannel?: OrderSourceChannel;
  items: Array<{
    productId: string;
    fulfillmentMode: SaleMode;
    quantity: number;
  }>;
  autoApprove?: boolean;
  assignDriverIds?: string[];
  confirmCapacityOverride?: boolean;
  locationRole?: string | null;
  locationAlias?: string | null;
  expectedPaymentMethod?: PaymentMethod | null;
  expectedTenderAmount?: string | null;
}

export interface DeliveryParticipantInput {
  driverId: string;
  participantRole?: ParticipantRole;
  weight?: string;
}

export interface AssignDeliveryInput {
  orderId: string;
  deliveryType?: DeliveryType;
  participants?: DeliveryParticipantInput[];
  driverIds?: string[];
  reason?: string | null;
  replacementItems?: Array<{
    productId: string;
    quantity: number;
  }>;
  confirmCapacityOverride?: boolean;
}

export interface ReassignDeliveryInput {
  participants?: DeliveryParticipantInput[];
  driverIds?: string[];
  reason?: string | null;
  confirmCapacityOverride?: boolean;
}

export interface TransitionDeliveryInput {
  toStatus: 'IN_TRANSIT' | 'DELIVERED' | 'FAILED';
  failureReason?: string | null;
  notes?: string | null;
}

export interface DeliveryDetailItem {
  id: string;
  deliveryId: string;
  orderId: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  deliveryType: DeliveryType;
  status: DeliveryStatus;
  assignedAt: string;
  inTransitAt: string | null;
  deliveredAt: string | null;
  failureReason: string | null;
  totalDurationSeconds: number | null;
  transitDurationSeconds: number | null;
  assignedToDeliveredSeconds: number | null;
  inTransitToDeliveredSeconds: number | null;
  customer: {
    id: string;
    customerCode: string;
    fullName: string;
    primaryPhone: string | null;
  };
  location: {
    neighborhoodName: string | null;
    primaryAddress: string;
    additionalReferences: string | null;
  };
  totalNio: string;
  expectedPaymentMethod: PaymentMethod | null;
  expectedTenderAmount: string | null;
  expectedExchangeRateSnapshot: string | null;
  expectedChangeNio: string | null;
  cylinderLoad: number;
  items: Array<{
    id: string;
    productId: string;
    sku: string;
    productName: string;
    brandName: string | null;
    brandColorHex: string | null;
    sizeLabel: string | null;
    fulfillmentMode: SaleMode;
    quantity: number;
    consumesMotoCapacity: boolean;
    unitPriceNioSnapshot: string;
    lineTotalNio: string;
  }>;
  participants: DeliveryParticipantView[];
  replacementItems?: DeliveryReplacementItemView[] | null;
  myCommission?: {
    id: string;
    amountNio: string;
    status: CommissionEntryStatus;
    rateSnapshot: string;
    weightSnapshot: string;
  } | null;
  updatedAt: string;
}

export interface DriverMyDeliveriesSummary {
  driverId: string;
  driverCode: string;
  motoCylinderCapacity: number | null;
  activeDeliveriesCount: number;
  completedDeliveriesCount: number;
  failedDeliveriesCount: number;
  deliveredCylindersCount: number;
  deliveredItemsCount: number;
  avgTotalDurationSeconds: number | null;
  avgTransitDurationSeconds: number | null;
  pendingCommissionNio: string;
  settledCommissionNio: string;
  totalCommissionNio: string;
}

export interface DriverMyDeliveriesEnvelope
  extends PaginatedApiEnvelope<DeliveryDetailItem> {
  summary: DriverMyDeliveriesSummary;
}

export interface ListMyDeliveriesParams {
  scope?: 'active' | 'completed' | 'all';
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}

// ============================================================================
// Ola 3A — Inventario/Kardex Dual (SCR-10), Compras (SCR-11) y Custodia (SCR-12)
// ============================================================================

export type StockCondition = 'FULL' | 'EMPTY' | 'DAMAGED_LEAK' | 'STANDARD';

export type InventoryMovementType =
  | 'PURCHASE_IN'
  | 'SUPPLIER_EMPTY_OUT'
  | 'DISPATCH_OUT'
  | 'DRIVER_RETURN_IN'
  | 'COUNTER_SALE_OUT'
  | 'COUNTER_EMPTY_IN'
  | 'DAMAGED_REPLACEMENT_OUT'
  | 'DAMAGED_RECEIVE_IN'
  | 'AUTHORIZED_ADJUSTMENT';

export type DriverCustodyMovementType =
  | 'LOADED_FROM_STORE'
  | 'DELIVERED_TO_CUSTOMER'
  | 'EMPTY_COLLECTED'
  | 'DAMAGED_COLLECTED'
  | 'RETURNED_TO_STORE';

export type PurchaseStatus = 'DRAFT' | 'CONFIRMED' | 'VOIDED';

export interface ProductBalanceRowItem {
  productId: string;
  sku: string;
  productName: string;
  categoryId: string;
  categoryName: string;
  categoryCode: string;
  brandId: string | null;
  brandName: string | null;
  brandColorName: string | null;
  brandColorHex: string | null;
  sizeId: string | null;
  sizeLabel: string | null;
  tracksEmptyReturn: boolean;
  consumesMotoCapacity: boolean;
  isActive: boolean;
  balances: Record<StockCondition, number>;
  primaryAvailable: number;
  isLowStock: boolean;
  updatedAt: string | null;
}

export interface InventoryBalancesSummary {
  totalFull: number;
  totalEmpty: number;
  totalDamagedLeak: number;
  totalStandard: number;
  lowStockProductsCount: number;
  totalProductsCount: number;
  lowStockThreshold: number;
}

export interface InventoryBalancesEnvelope
  extends PaginatedApiEnvelope<ProductBalanceRowItem> {
  summary: InventoryBalancesSummary;
}

export interface ListInventoryBalancesParams {
  search?: string;
  categoryId?: string;
  brandId?: string;
  sizeId?: string;
  stockCondition?: StockCondition | '';
  lowStockOnly?: boolean;
  lowStockThreshold?: number;
  includeInactive?: boolean;
  page?: number;
  limit?: number;
}

export interface KardexMovementItem {
  id: string;
  productId: string;
  sku: string;
  productName: string;
  brandName: string | null;
  brandColorHex: string | null;
  sizeLabel: string | null;
  tracksEmptyReturn: boolean;
  stockCondition: StockCondition;
  movementType: InventoryMovementType;
  quantityDelta: number;
  balanceBefore: number;
  balanceAfter: number;
  referenceType: string;
  referenceId: string;
  notes: string | null;
  createdBy: {
    id: string;
    fullName: string;
    role: UserRole;
  };
  createdAt: string;
}

export interface ListInventoryKardexParams {
  productId?: string;
  stockCondition?: StockCondition | '';
  movementType?: InventoryMovementType | '';
  createdByUserId?: string;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface CreateInventoryAdjustmentInput {
  productId: string;
  stockCondition: StockCondition;
  quantityDelta: number;
  reason: string;
}

export interface DriverCustodyProductBalanceItem {
  productId: string;
  sku: string;
  productName: string;
  brandName: string | null;
  brandColorHex: string | null;
  sizeLabel: string | null;
  tracksEmptyReturn: boolean;
  consumesMotoCapacity: boolean;
  balances: Record<StockCondition, number>;
  updatedAt: string | null;
}

export interface DriverPendingDeliveryCoDriver {
  driverId: string;
  driverCode: string;
  fullName: string;
}

export interface DriverPendingDeliveryItem {
  productId: string;
  sku: string;
  productName: string;
  brandName: string | null;
  brandColorHex: string | null;
  sizeName: string | null;
  tracksEmptyReturn: boolean;
  consumesMotoCapacity: boolean;
  stockCondition: StockCondition;
  requiredQty: number;
  currentCustodyQty: number;
  shortfallQty: number;
  warehouseAvailableQty: number;
}

export interface DriverPendingDelivery {
  deliveryId: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  deliveryStatus: DeliveryStatus;
  assignedAt: string;
  isSharedDelivery: boolean;
  coDrivers: DriverPendingDeliveryCoDriver[];
  items: DriverPendingDeliveryItem[];
  remainingCombinedItems: DriverPendingDeliveryItem[];
}

export interface SuggestedCustodyLoadItem {
  productId: string;
  sku: string;
  productName: string;
  brandName: string | null;
  brandColorHex: string | null;
  sizeName: string | null;
  tracksEmptyReturn: boolean;
  consumesMotoCapacity: boolean;
  stockCondition: StockCondition;
  requiredQty: number;
  currentCustodyQty: number;
  suggestedLoadQty: number;
  warehouseAvailableQty: number;
  hasWarehouseShortage: boolean;
}

export interface SharedPendingDeliverySummary {
  deliveryId: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  deliveryStatus: DeliveryStatus;
  assignedAt: string;
  coDrivers: DriverPendingDeliveryCoDriver[];
  remainingCombinedItems: DriverPendingDeliveryItem[];
  hasWarehouseShortage: boolean;
}

export interface DriverSuggestedLoadSummary {
  isLoadCovered: boolean;
  totalRequiredCylinders: number;
  totalShortfallUnits: number;
  hasSharedDeliveries: boolean;
  hasWarehouseShortage: boolean;
  items: SuggestedCustodyLoadItem[];
  sharedPendingDeliveries: SharedPendingDeliverySummary[];
}

export interface DriverCustodySummaryItem {
  driverId: string;
  driverCode: string;
  fullName: string;
  vehiclePlate: string | null;
  motoCylinderCapacity: number | null;
  isActive: boolean;
  totals: {
    FULL: number;
    EMPTY: number;
    DAMAGED_LEAK: number;
    STANDARD: number;
    motoCylindersFull: number;
  };
  items: DriverCustodyProductBalanceItem[];
  pendingDeliveries: DriverPendingDelivery[];
  suggestedLoad: DriverSuggestedLoadSummary;
}

export interface DriverCustodyMovementItem {
  id: string;
  driverId: string;
  driverCode: string;
  driverFullName: string;
  productId: string;
  sku: string;
  productName: string;
  brandName: string | null;
  brandColorHex: string | null;
  sizeLabel: string | null;
  stockCondition: StockCondition;
  movementType: DriverCustodyMovementType;
  quantityDelta: number;
  balanceBefore: number;
  balanceAfter: number;
  deliveryId: string | null;
  orderNumber: string | null;
  createdBy: {
    id: string;
    fullName: string;
    role: UserRole;
  };
  createdAt: string;
}

export interface DriverCustodyEnvelope {
  data: DriverCustodySummaryItem[];
  summary: {
    totalFull: number;
    totalEmpty: number;
    totalDamagedLeak: number;
    totalStandard: number;
    driversWithCustodyCount: number;
  };
  movements: {
    data: DriverCustodyMovementItem[];
    meta: PaginationMeta;
  };
  requestId: string;
}

export interface ListDriverCustodyParams {
  driverId?: string;
  productId?: string;
  stockCondition?: StockCondition | '';
  movementsPage?: number;
  movementsLimit?: number;
}

export interface LoadDriverCustodyInput {
  driverId: string;
  items: Array<{
    productId: string;
    stockCondition?: StockCondition;
    quantity: number;
  }>;
  confirmCapacityOverride?: boolean;
  notes?: string | null;
}

export interface ReturnDriverCustodyInput {
  driverId: string;
  items: Array<{
    productId: string;
    stockCondition: StockCondition;
    quantity: number;
  }>;
  notes?: string | null;
}

export interface CustodyBatchResult {
  operationId: string;
  driverId: string;
  driverCode: string;
  driverFullName: string;
  notes: string | null;
}

export interface SupplierItem {
  id: string;
  name: string;
  brandId: string | null;
  brandName: string | null;
  brandColorHex: string | null;
  phone: string | null;
  notes: string | null;
  isActive: boolean;
  deactivatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ListSuppliersParams {
  search?: string;
  brandId?: string;
  isActive?: boolean | '';
  page?: number;
  limit?: number;
}

export interface CreateSupplierInput {
  name: string;
  brandId?: string | null;
  phone?: string | null;
  notes?: string | null;
}

export interface UpdateSupplierInput {
  name?: string;
  brandId?: string | null;
  phone?: string | null;
  notes?: string | null;
  isActive?: boolean;
}

export interface PurchaseLineItemView {
  id: string;
  productId: string;
  sku: string;
  productName: string;
  brandName: string | null;
  brandColorHex: string | null;
  sizeLabel: string | null;
  tracksEmptyReturn: boolean;
  quantityReceived: number;
  emptiesReturnedToSupplier: number;
  unitCostNio: string;
  lineTotalNio: string;
}

export interface PurchaseDetailItem {
  id: string;
  purchaseNumber: string;
  supplierId: string;
  supplierName: string;
  supplierBrandName: string | null;
  supplierBrandColorHex: string | null;
  purchaseDate: string;
  status: PurchaseStatus;
  totalCostNio: string;
  notes: string | null;
  createdBy: { id: string; fullName: string; role: UserRole };
  confirmedBy: { id: string; fullName: string; role: UserRole } | null;
  confirmedAt: string | null;
  items: PurchaseLineItemView[];
  createdAt: string;
  updatedAt: string;
}

export interface ListPurchasesParams {
  status?: PurchaseStatus | '';
  supplierId?: string;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface CreatePurchaseInput {
  supplierId: string;
  purchaseDate: string;
  notes?: string | null;
  items: Array<{
    productId: string;
    quantityReceived: number;
    emptiesReturnedToSupplier?: number;
    unitCostNio: string;
  }>;
}

// ============================================================================
// Ola 3B — Comisiones y Liquidaciones (SCR-13) + Caja Multimoneda y Cierre Físico (SCR-14A/14B)
// ============================================================================

export type CommissionEntryStatus =
  | 'ACCRUED'
  | 'PENDING'
  | 'SETTLED'
  | 'ADJUSTED'
  | 'VOIDED';

export type CommissionSettlementStatus = 'DRAFT' | 'SETTLED' | 'VOIDED';

export type CashSessionStatus = 'OPEN' | 'CLOSED';

export type CashMovementType =
  | 'PAYMENT_IN'
  | 'DRIVER_SETTLEMENT_IN'
  | 'COMMISSION_PAYOUT_OUT'
  | 'EXPENSE_OUT'
  | 'AUTHORIZED_ADJUSTMENT';

export type CashDirection = 'IN' | 'OUT';

export interface CommissionEntryItem {
  id: string;
  deliveryId: string;
  orderId: string;
  orderNumber: string;
  orderTotalNio: string;
  customerName: string;
  deliveredAt: string | null;
  driverId: string;
  driverCode: string;
  driverFullName: string;
  commissionRuleId: string;
  participantRole: ParticipantRole;
  rateSnapshot: string;
  commissionableBaseNio: string;
  poolAmountNio: string;
  weightSnapshot: string;
  amountNio: string;
  status: CommissionEntryStatus;
  settlementId: string | null;
  settlementNumber: string | null;
  settlementStatus: CommissionSettlementStatus | null;
  accruedAt: string;
}

export interface CommissionEntriesSummary {
  pendingToSettleCount: number;
  pendingToSettleNio: string;
  inDraftCount: number;
  inDraftNio: string;
  unsettledEntriesCount: number;
  unsettledTotalNio: string;
  settledEntriesCount: number;
  settledTotalNio: string;
  draftSettlementsCount: number | null;
  adjustmentsCount: number;
  adjustmentsTotalNio: string;
  activeRule: {
    id: string;
    rate: string;
    splitPolicy: string;
    effectiveFrom: string;
  } | null;
}

export interface CommissionEntriesEnvelope
  extends PaginatedApiEnvelope<CommissionEntryItem> {
  summary: CommissionEntriesSummary;
}

export interface ListCommissionEntriesParams {
  driverId?: string;
  status?: CommissionEntryStatus | '';
  settlementId?: string;
  unsettledOnly?: boolean;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}

export interface CommissionSettlementAdjustmentSummary {
  id: string;
  driverId: string;
  commissionEntryId: string | null;
  settlementId: string | null;
  amountNio: string;
  reason: string;
  approvedByUser: { id: string; fullName: string; role: UserRole };
  createdAt: string;
}

export interface CommissionSettlementItem {
  id: string;
  settlementNumber: string;
  driverId: string;
  driver: {
    id: string;
    driverCode: string;
    fullName: string;
  };
  periodStart: string;
  periodEnd: string;
  totalEntriesNio: string;
  totalAdjustmentsNio: string;
  netPayableNio: string;
  status: CommissionSettlementStatus;
  preparedByUser: { id: string; fullName: string; role: UserRole };
  preparedAt: string;
  settledByUser: { id: string; fullName: string; role: UserRole } | null;
  settledAt: string | null;
  entriesCount: number;
  entries: CommissionEntryItem[];
  adjustments: CommissionSettlementAdjustmentSummary[];
}

export interface ListCommissionSettlementsParams {
  driverId?: string;
  status?: CommissionSettlementStatus | '';
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}

export interface CommissionAdjustmentItem {
  id: string;
  driverId: string;
  driver: {
    id: string;
    driverCode: string;
    fullName: string;
  };
  commissionEntryId: string | null;
  commissionEntry: {
    id: string;
    orderId: string;
    orderNumber: string;
    amountNio: string;
  } | null;
  settlementId: string | null;
  settlement: {
    id: string;
    settlementNumber: string;
    status: CommissionSettlementStatus;
  } | null;
  amountNio: string;
  reason: string;
  approvedByUser: { id: string; fullName: string; role: UserRole };
  createdAt: string;
}

export interface ListCommissionAdjustmentsParams {
  driverId?: string;
  settlementId?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}

export interface PrepareCommissionSettlementInput {
  driverId: string;
  periodStart: string;
  periodEnd: string;
  entryIds?: string[];
  adjustmentIds?: string[];
}

export interface CreateCommissionAdjustmentInput {
  driverId: string;
  commissionEntryId?: string;
  settlementId?: string;
  amountNio: string;
  reason: string;
}

export interface CashRegisterItem {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  openSession: {
    id: string;
    status: CashSessionStatus;
    openingCashNio: string;
    openingCashUsd: string;
    openedAt: string;
    openedByUser: { id: string; fullName: string; role: UserRole };
  } | null;
}

export interface CashRegistersEnvelope {
  data: CashRegisterItem[];
  activeExchangeRate: {
    id: string;
    fromCurrency: string;
    toCurrency: string;
    rate: string;
    effectiveFrom: string;
  } | null;
  requestId?: string;
}

export interface CashSessionItem {
  id: string;
  cashRegisterId: string;
  cashRegister: {
    id: string;
    code: string;
    name: string;
    isActive: boolean;
  };
  status: CashSessionStatus;
  openingCashNio: string;
  openingCashUsd: string;
  expectedCashNio: string;
  expectedCashUsd: string;
  expectedDebitPosNio: string;
  expectedDebitPosUsd: string;
  expectedConsolidatedNio: string | null;
  countedCashNio: string | null;
  countedCashUsd: string | null;
  countedDebitPosNio: string | null;
  countedDebitPosUsd: string | null;
  closingExchangeRateSnapshot: string | null;
  consolidatedTotalNio: string | null;
  differenceNio: string | null;
  differenceCashNio: string | null;
  differenceCashUsd: string | null;
  differenceDebitPosNio: string | null;
  differenceDebitPosUsd: string | null;
  activeExchangeRate: {
    id: string;
    rate: string;
    effectiveFrom: string;
  } | null;
  openedByUser: { id: string; fullName: string; role: UserRole };
  closedByUser: { id: string; fullName: string; role: UserRole } | null;
  openedAt: string;
  closedAt: string | null;
  notes: string | null;
  counts: {
    paymentsCount: number;
    voidedPaymentsCount: number;
    movementsCount: number;
    driverSettlementsCount: number;
  };
  pendingUnpaidDeliveredOrdersCount?: number;
}

export interface OpenCashSessionInput {
  cashRegisterId: string;
  openingCashNio: string;
  openingCashUsd: string;
  notes?: string | null;
}

export interface CloseCashSessionInput {
  countedCashNio: string;
  countedCashUsd: string;
  countedDebitPosNio: string;
  countedDebitPosUsd: string;
  notes?: string | null;
}

export interface ListCashSessionsParams {
  cashRegisterId?: string;
  status?: CashSessionStatus | '';
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}

export interface PaymentItem {
  id: string;
  paymentId: string;
  orderId: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  customerName: string;
  orderTotalNio: string;
  cashSessionId: string | null;
  driverCashSettlementId: string | null;
  paymentMethod: PaymentMethod;
  currency: Currency;
  amountOriginal: string;
  exchangeRateId: string | null;
  exchangeRateApplied: string | null;
  amountNio: string;
  changeNio: string;
  posReference: string | null;
  status: PaymentStatus;
  recordedByUser: { id: string; fullName: string; role: UserRole };
  recordedAt: string;
}

export interface RecordPaymentInput {
  orderId: string;
  cashSessionId: string;
  paymentMethod: PaymentMethod;
  currency?: Currency;
  amountOriginal?: string;
  posReference?: string | null;
  driverCashSettlementId?: string;
}

export interface ListPaymentsParams {
  cashSessionId?: string;
  orderId?: string;
  paymentMethod?: PaymentMethod | '';
  status?: PaymentStatus | '';
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface CashMovementItem {
  id: string;
  cashSessionId: string;
  movementType: CashMovementType;
  currency: Currency;
  amountOriginal: string;
  exchangeRateApplied: string | null;
  amountNio: string;
  direction: CashDirection;
  referenceType: string | null;
  referenceId: string | null;
  notes: string | null;
  createdByUser: { id: string; fullName: string; role: UserRole };
  createdAt: string;
}

export interface CreateCashMovementInput {
  cashSessionId: string;
  movementType: Exclude<CashMovementType, 'PAYMENT_IN'>;
  currency: Currency;
  direction: CashDirection;
  amountOriginal: string;
  notes: string;
}

export interface ListCashMovementsParams {
  cashSessionId?: string;
  movementType?: CashMovementType | '';
  currency?: Currency | '';
  page?: number;
  limit?: number;
}

export interface DriverCashSettlementItem {
  id: string;
  cashSessionId: string;
  driverId: string;
  driver: {
    id: string;
    driverCode: string;
    fullName: string;
  };
  receivedCashNio: string;
  receivedCashUsd: string;
  receivedPosVouchersNio: string;
  receivedPosVouchersUsd: string;
  settledByUser: { id: string; fullName: string; role: UserRole };
  settledAt: string;
  notes: string | null;
  payments: Array<{
    id: string;
    orderId: string;
    orderNumber: string;
    paymentMethod: PaymentMethod;
    amountOriginal: string;
    amountNio: string;
  }>;
}

export interface CreateDriverCashSettlementInput {
  cashSessionId: string;
  driverId: string;
  receivedCashNio: string;
  receivedCashUsd: string;
  receivedPosVouchersNio: string;
  receivedPosVouchersUsd: string;
  paymentIds?: string[];
  notes?: string | null;
}

export interface ListDriverCashSettlementsParams {
  cashSessionId?: string;
  driverId?: string;
  page?: number;
  limit?: number;
}
