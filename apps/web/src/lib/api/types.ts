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
