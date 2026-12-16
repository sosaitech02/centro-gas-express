'use client';

import * as React from 'react';
import {
  authApi,
  configureAuthClientBridge,
  refreshAccessTokenSingleFlight,
} from '@/lib/api/client';
import type { AuthSessionData, EstablishmentSummary } from '@/lib/api/types';

interface SessionContextValue {
  status: 'loading' | 'authenticated' | 'unauthenticated';
  accessToken: string | null;
  session: AuthSessionData | null;
  activeEstablishment: EstablishmentSummary | null;
  login: (username: string, password: string) => Promise<AuthSessionData>;
  logout: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  hasPermission: (permission: string) => boolean;
}

const SessionContext = React.createContext<SessionContextValue | null>(null);

let inFlightHydration: Promise<{
  token: string;
  session: AuthSessionData;
} | null> | null = null;

function hydrateSessionOnce(): Promise<{
  token: string;
  session: AuthSessionData;
} | null> {
  if (!inFlightHydration) {
    inFlightHydration = (async () => {
      try {
        const token = await refreshAccessTokenSingleFlight();
        if (!token) return null;
        const meRes = await authApi.me(token);
        return { token, session: meRes.data };
      } catch {
        return null;
      } finally {
        setTimeout(() => {
          inFlightHydration = null;
        }, 0);
      }
    })();
  }
  return inFlightHydration;
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = React.useState<
    'loading' | 'authenticated' | 'unauthenticated'
  >('loading');
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [session, setSession] = React.useState<AuthSessionData | null>(null);

  const tokenRef = React.useRef<string | null>(null);
  tokenRef.current = accessToken;

  // Conecta el cliente HTTP al estado en memoria de SessionProvider (único mecanismo de refresh)
  React.useEffect(() => {
    configureAuthClientBridge({
      getAccessToken: () => tokenRef.current,
      onTokenRefreshed: (newToken) => {
        tokenRef.current = newToken;
        setAccessToken(newToken);
      },
      onSessionExpired: () => {
        tokenRef.current = null;
        setAccessToken(null);
        setSession(null);
        setStatus('unauthenticated');
      },
    });
  }, []);

  // Hidrata la sesión mediante cookie HttpOnly refresh_token (sin secretos en localStorage).
  React.useEffect(() => {
    let active = true;
    async function hydrate() {
      const result = await hydrateSessionOnce();
      if (!active) return;
      if (result) {
        tokenRef.current = result.token;
        setAccessToken(result.token);
        setSession(result.session);
        setStatus('authenticated');
      } else {
        tokenRef.current = null;
        setAccessToken(null);
        setSession(null);
        setStatus('unauthenticated');
      }
    }
    void hydrate();
    return () => {
      active = false;
    };
  }, []);

  const login = React.useCallback(async (username: string, password: string) => {
    const res = await authApi.login(username, password);
    const nextSession: AuthSessionData = {
      user: res.data.user,
      establishments: res.data.establishments,
      permissions: res.data.permissions,
      driverProfile: res.data.driverProfile,
    };
    tokenRef.current = res.data.accessToken;
    setAccessToken(res.data.accessToken);
    setSession(nextSession);
    setStatus('authenticated');
    return nextSession;
  }, []);

  const logout = React.useCallback(async () => {
    try {
      if (tokenRef.current) {
        await authApi.logout(tokenRef.current);
      }
    } finally {
      tokenRef.current = null;
      setAccessToken(null);
      setSession(null);
      setStatus('unauthenticated');
    }
  }, []);

  const changePassword = React.useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!tokenRef.current) {
        throw new Error('Sesión no autenticada.');
      }
      await authApi.changePassword(tokenRef.current, currentPassword, newPassword);
      tokenRef.current = null;
      setAccessToken(null);
      setSession(null);
      setStatus('unauthenticated');
    },
    [],
  );

  const hasPermission = React.useCallback(
    (permission: string) => {
      return session?.permissions.includes(permission) ?? false;
    },
    [session],
  );

  const activeEstablishment = React.useMemo(() => {
    if (!session || session.establishments.length === 0) return null;
    return (
      session.establishments.find((e) => e.isDefault) ??
      session.establishments[0]
    );
  }, [session]);

  const value = React.useMemo<SessionContextValue>(
    () => ({
      status,
      accessToken,
      session,
      activeEstablishment,
      login,
      logout,
      changePassword,
      hasPermission,
    }),
    [
      status,
      accessToken,
      session,
      activeEstablishment,
      login,
      logout,
      changePassword,
      hasPermission,
    ],
  );

  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const ctx = React.useContext(SessionContext);
  if (!ctx) {
    throw new Error('useSession debe utilizarse dentro de SessionProvider.');
  }
  return ctx;
}
