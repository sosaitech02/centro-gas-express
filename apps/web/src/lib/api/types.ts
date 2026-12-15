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

export interface ApiEnvelope<T> {
  data: T;
  requestId: string;
}

export interface ApiErrorResponse {
  statusCode: number;
  errorCode: string;
  message: string;
  details?: unknown[];
  timestamp: string;
  requestId: string;
}

export class ApiClientError extends Error {
  readonly statusCode: number;
  readonly errorCode: string;
  readonly details: unknown[];
  readonly requestId: string;

  constructor(err: ApiErrorResponse) {
    super(err.message);
    this.name = 'ApiClientError';
    this.statusCode = err.statusCode;
    this.errorCode = err.errorCode;
    this.details = err.details ?? [];
    this.requestId = err.requestId;
  }
}
