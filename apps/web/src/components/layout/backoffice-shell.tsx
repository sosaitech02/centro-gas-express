'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ShieldAlert } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { canAccessBackoffice, ROLE_LABELS } from '@/lib/auth/permissions';
import { useSession } from '@/lib/auth/session-context';
import { findBackofficeRouteMeta } from '@/lib/navigation/backoffice-nav';
import { cn } from '@/lib/utils';
import { BackofficeDrawer } from './backoffice-drawer';
import { BackofficeSidebarContent } from './backoffice-sidebar-content';
import { BackofficeTopbar } from './backoffice-topbar';

/**
 * Shell administrativo responsive para GENERAL_ADMIN y ACCOUNTING.
 * - Root: h-dvh overflow-hidden (sin scroll global innecesario).
 * - Desktop (>= 1280px): Sidebar 260px expandido por defecto, colapsable a 72px.
 * - Laptop (1024–1279px): Sidebar inicia en icon-rail 72px, expandible a 260px.
 * - Tablet (768–1023px) y Móvil (< 768px): Navigation Drawer nativo (<dialog>).
 * - Protección centralizada: sesión, mustChangePassword, bloqueo DRIVER y permisos reales de ruta.
 */
export function BackofficeShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { status, session, activeEstablishment, hasPermission, logout } = useSession();

  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const [drawerOpen, setDrawerOpen] = React.useState(false);

  // Sincronización de breakpoints responsive:
  // >= 1280px -> expandido (260px); 1024–1279px -> icon-rail (72px); < 1024px -> drawer.
  React.useEffect(() => {
    const xlQuery = window.matchMedia('(min-width: 1280px)');
    const lgQuery = window.matchMedia('(min-width: 1024px)');

    const syncViewportState = () => {
      if (lgQuery.matches) {
        setDrawerOpen(false);
        setSidebarCollapsed(!xlQuery.matches);
      }
    };

    syncViewportState();
    xlQuery.addEventListener('change', syncViewportState);
    lgQuery.addEventListener('change', syncViewportState);
    return () => {
      xlQuery.removeEventListener('change', syncViewportState);
      lgQuery.removeEventListener('change', syncViewportState);
    };
  }, []);

  // Cierra el drawer automáticamente al cambiar de ruta
  React.useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  // Protección centralizada de acceso al backoffice
  React.useEffect(() => {
    if (status === 'loading') return;
    if (status === 'unauthenticated' || !session) {
      router.replace('/login');
      return;
    }
    if (session.user.mustChangePassword) {
      router.replace('/change-password');
      return;
    }
    if (!canAccessBackoffice(session.user.role)) {
      router.replace('/driver');
    }
  }, [status, session, router]);

  const handleLogout = React.useCallback(async () => {
    await logout();
    router.replace('/login');
  }, [logout, router]);

  // Bloquea renderizado de cualquier contenido administrativo mientras valida o redirige
  if (
    status === 'loading' ||
    !session ||
    session.user.mustChangePassword ||
    !canAccessBackoffice(session.user.role)
  ) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[var(--background)] p-4 text-sm text-[var(--text-secondary)]">
        Verificando acceso autorizado al backoffice...
      </main>
    );
  }

  const routeMeta = findBackofficeRouteMeta(pathname);
  const routeAuthorized =
    !routeMeta || hasPermission(routeMeta.requiredPermission);
  const establishmentSubtitle =
    activeEstablishment?.code === 'CGE-SUTIABA'
      ? 'Sutiaba · León'
      : (activeEstablishment?.name ?? 'Sutiaba · León');

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[var(--background)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-[var(--primary)] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
      >
        Saltar al contenido principal
      </a>

      {/* Sidebar persistente Desktop (>=1280px: 260px) y Laptop (1024–1279px: 72px) */}
      <aside
        id="cge-backoffice-sidebar"
        aria-label="Barra lateral de navegación"
        className={cn(
          'hidden h-full shrink-0 flex-col border-r border-[#1e3446] bg-[var(--sidebar)] transition-[width] duration-150 ease-out lg:flex',
          sidebarCollapsed ? 'w-[72px]' : 'w-[260px]',
        )}
      >
        <BackofficeSidebarContent
          pathname={pathname}
          establishmentSubtitle={establishmentSubtitle}
          collapsed={sidebarCollapsed}
          hasPermission={hasPermission}
          onLogout={() => void handleLogout()}
        />
      </aside>

      {/* Navigation Drawer modal (< 1024px: Tablet y Móvil) */}
      <BackofficeDrawer
        open={drawerOpen}
        pathname={pathname}
        establishmentSubtitle={establishmentSubtitle}
        hasPermission={hasPermission}
        onClose={() => setDrawerOpen(false)}
        onLogout={() => void handleLogout()}
      />

      {/* Columna derecha: Topbar persistente + Área principal flexible */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <BackofficeTopbar
          routeMeta={routeMeta}
          session={session}
          activeEstablishment={activeEstablishment}
          sidebarCollapsed={sidebarCollapsed}
          drawerOpen={drawerOpen}
          hasPermission={hasPermission}
          onToggleSidebar={() => setSidebarCollapsed((prev) => !prev)}
          onOpenDrawer={() => setDrawerOpen(true)}
        />

        <main
          id="main-content"
          tabIndex={-1}
          className={cn(
            'min-w-0 flex-1 p-4 focus:outline-none sm:p-6',
            drawerOpen ? 'overflow-hidden' : 'overflow-y-auto',
          )}
        >
          <div className="mx-auto w-full max-w-[1440px] min-w-0">
            {routeAuthorized ? (
              children
            ) : (
              <AccessDeniedPanel
                routeLabel={routeMeta?.label ?? pathname}
                requiredPermission={routeMeta?.requiredPermission ?? ''}
                roleLabel={ROLE_LABELS[session.user.role] ?? session.user.role}
              />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

function AccessDeniedPanel({
  routeLabel,
  requiredPermission,
  roleLabel,
}: {
  routeLabel: string;
  requiredPermission: string;
  roleLabel: string;
}) {
  return (
    <Card className="mx-auto max-w-xl border-[var(--status-danger-border)]">
      <CardHeader>
        <div className="flex items-center gap-2.5 text-[var(--status-danger-text)]">
          <ShieldAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
          <CardTitle className="text-[var(--status-danger-text)]">
            Acceso restringido (403)
          </CardTitle>
        </div>
        <CardDescription>
          Tu rol actual (<strong>{roleLabel}</strong>) no cuenta con permisos para
          acceder a <strong>{routeLabel}</strong>.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs text-[var(--text-secondary)]">
          Permiso requerido:{' '}
          <span className="cge-num font-semibold text-[var(--foreground)]">
            {requiredPermission}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/dashboard" className={buttonVariants({ size: 'sm' })}>
            Volver al Dashboard Operativo
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
