import {
  ApiClientError,
  type ApiEnvelope,
  type ApiErrorResponse,
  type AuthSessionData,
  type LoginResponseData,
} from './types';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  accessToken?: string | null;
  establishmentId?: string | null;
}

async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const { body, accessToken, establishmentId, headers: customHeaders, ...rest } =
    options;

  const headers = new Headers(customHeaders);
  headers.set('Accept', 'application/json');
  if (body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }
  if (establishmentId) {
    headers.set('X-Establishment-Id', establishmentId);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      headers,
      credentials: 'include',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiClientError({
      statusCode: 0,
      errorCode: 'NETWORK_ERROR',
      message: 'No se pudo conectar con el servidor de Centro Gas Express.',
      details: [],
      timestamp: new Date().toISOString(),
      requestId: 'client_network_error',
    });
  }

  const text = await response.text();
  const parsed: unknown = text ? JSON.parse(text) : null;

  if (!response.ok) {
    const errObj = parsed as Partial<ApiErrorResponse> | null;
    throw new ApiClientError({
      statusCode: errObj?.statusCode ?? response.status,
      errorCode: errObj?.errorCode ?? 'HTTP_ERROR',
      message: errObj?.message ?? 'Error al procesar la solicitud.',
      details: Array.isArray(errObj?.details) ? errObj.details : [],
      timestamp: errObj?.timestamp ?? new Date().toISOString(),
      requestId: errObj?.requestId ?? 'unknown',
    });
  }

  return parsed as T;
}

export const authApi = {
  login(username: string, password: string) {
    return apiRequest<ApiEnvelope<LoginResponseData>>('/auth/login', {
      method: 'POST',
      body: { username, password },
    });
  },

  refresh() {
    return apiRequest<ApiEnvelope<{ accessToken: string }>>('/auth/refresh', {
      method: 'POST',
      body: {},
    });
  },

  me(accessToken: string, establishmentId?: string | null) {
    return apiRequest<ApiEnvelope<AuthSessionData>>('/auth/me', {
      method: 'GET',
      accessToken,
      establishmentId,
    });
  },

  logout(accessToken: string) {
    return apiRequest<ApiEnvelope<{ loggedOut: boolean }>>('/auth/logout', {
      method: 'POST',
      accessToken,
      body: {},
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
      },
    );
  },
};
