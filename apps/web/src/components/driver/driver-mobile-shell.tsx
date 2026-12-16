'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Clock, LogOut, Truck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSession } from '@/lib/auth/session-context';
import { cn } from '@/lib/utils';

interface DriverMobileShellProps {
  children: React.ReactNode;
}

/**
 * Shell Móvil Operativo (375px–390px) exclusivo para el rol Motorizado (DRIVER).
 * - Modo claro de alto contraste solar (#F7F7F5 / #FFFFFF / #0F172A).
 * - Encabezado compacto de 56px y navegación inferior fija de 2 pestañas (objetivos >= 48px).
 * - Redirige sesiones no autenticadas, mustChangePassword o roles administrativos.
 */
export function DriverMobileShell({ children }: DriverMobileShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { status, session, activeEstablishment, logout } = useSession();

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
    if (session.user.role !== 'DRIVER') {
      router.replace('/dashboard');
    }
  }, [status, session, router]);

  async function handleLogout() {
    await logout();
    router.replace('/login');
  }

  if (
    status === 'loading' ||
    !session ||
    session.user.mustChangePassword ||
    session.user.role !== 'DRIVER'
  ) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[var(--background)] p-4 text-base text-[var(--text-secondary)]">
        Cargando vista de motorizado...
      </main>
    );
  }

  const isHistoryTab = pathname.startsWith('/driver/history');
  const isOrdersTab = !isHistoryTab;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-[var(--background)]">
      {/* Encabezado compacto 56px alto contraste */}
      <header
        data-testid="driver-mobile-header"
        className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--card)] px-4"
      >
        <div className="min-w-0">
          <p className="truncate font-heading text-sm font-bold leading-tight text-[var(--foreground)]">
            {session.user.fullName}{' '}
            {session.driverProfile ? (
              <span className="cge-num font-semibold text-[var(--primary)]">
                · {session.driverProfile.driverCode}
              </span>
            ) : null}
          </p>
          <p className="truncate text-xs text-[var(--text-secondary)]">
            {activeEstablishment?.name ?? 'Centro Gas Express — Sutiaba'}
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleLogout}
          aria-label="Cerrar sesión"
          className="h-11 shrink-0 px-3"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>Salir</span>
        </Button>
      </header>

      {/* Contenido principal móvil con despeje claro bajo barra superior fija y sobre navegación inferior */}
      <main className="flex-1 space-y-4 px-4 pt-5 pb-28">{children}</main>

      {/* Navegación inferior fija (2 pestañas, objetivos táctiles >= 48px) */}
      <nav
        aria-label="Navegación de motorizado"
        className="fixed bottom-0 left-1/2 z-20 flex h-16 w-full max-w-[430px] -translate-x-1/2 border-t border-[var(--border)] bg-[var(--card)] pb-[env(safe-area-inset-bottom)]"
      >
        <Link
          href="/driver"
          aria-current={isOrdersTab ? 'page' : undefined}
          data-testid="driver-tab-orders"
          className={cn(
            'flex min-h-[48px] flex-1 flex-col items-center justify-center gap-1 border-t-2 text-xs font-semibold transition-colors',
            isOrdersTab
              ? 'border-[var(--primary)] text-[var(--primary)]'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--foreground)]',
          )}
        >
          <Truck className="h-5 w-5" aria-hidden="true" />
          <span>Mis Pedidos</span>
        </Link>

        <Link
          href="/driver/history"
          aria-current={isHistoryTab ? 'page' : undefined}
          data-testid="driver-tab-history"
          className={cn(
            'flex min-h-[48px] flex-1 flex-col items-center justify-center gap-1 border-t-2 text-xs font-semibold transition-colors',
            isHistoryTab
              ? 'border-[var(--primary)] text-[var(--primary)]'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--foreground)]',
          )}
        >
          <Clock className="h-5 w-5" aria-hidden="true" />
          <span>Mi Historial</span>
        </Link>
      </nav>
    </div>
  );
}
