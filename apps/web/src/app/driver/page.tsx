'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Clock, LogOut, Truck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useSession } from '@/lib/auth/session-context';

/**
 * Shell Móvil Operativo (375px–390px) para el rol DRIVER (Motorizado).
 * Modo claro de alto contraste solar por defecto (León, Nicaragua).
 * Cero finanzas globales, cero mapas GPS, cero edición administrativa.
 */
export default function DriverShellPage() {
  const router = useRouter();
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

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-[var(--background)]">
      {/* Header compacto móvil 56px alto contraste solar */}
      <header className="flex h-14 items-center justify-between border-b border-[var(--border)] bg-[var(--card)] px-4">
        <div>
          <p className="font-heading text-sm font-bold leading-tight text-[var(--foreground)]">
            {session.user.fullName}{' '}
            {session.driverProfile ? (
              <span className="cge-num font-semibold text-[var(--primary)]">
                · {session.driverProfile.driverCode}
              </span>
            ) : null}
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            {activeEstablishment?.name ?? 'Sutiaba'} · En línea
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleLogout}
          aria-label="Cerrar sesión"
          className="h-11 px-3"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>Salir</span>
        </Button>
      </header>

      {/* Área principal móvil */}
      <main className="flex-1 space-y-4 p-4 pb-24">
        <Card className="border-[1.5px]">
          <CardHeader className="p-4">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Mis Pedidos Asignados</CardTitle>
              <Badge variant="info">Motorizado</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 p-4 text-base leading-6">
            <p className="text-sm text-[var(--text-secondary)]">
              Sesión móvil autenticada correctamente en{' '}
              <strong className="text-[var(--foreground)]">
                {activeEstablishment?.name ?? 'Centro Gas Express — Sutiaba'}
              </strong>
              .
            </p>
            {session.driverProfile ? (
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-sm">
                <p>
                  Código:{' '}
                  <span className="cge-num font-semibold">
                    {session.driverProfile.driverCode}
                  </span>
                </p>
                <p>
                  Placa:{' '}
                  <span className="cge-num font-semibold">
                    {session.driverProfile.vehiclePlate ?? 'Sin placa'}
                  </span>
                </p>
                <p>
                  Capacidad de moto:{' '}
                  <span className="cge-num font-semibold">
                    {session.driverProfile.motoCylinderCapacity ?? '—'} cilindros
                  </span>
                </p>
              </div>
            ) : null}
            <p className="text-xs text-[var(--muted-foreground)]">
              La bandeja de entregas en vivo (SCR-18, SCR-19 y SCR-20) se conectará en la Ola 2.
            </p>
          </CardContent>
        </Card>
      </main>

      {/* Bottom navigation bar fija (2 pestañas, objetivos táctiles >= 48px) */}
      <nav
        aria-label="Navegación de motorizado"
        className="fixed bottom-0 left-1/2 flex h-16 w-full max-w-[430px] -translate-x-1/2 border-t border-[var(--border)] bg-[var(--card)] pb-[env(safe-area-inset-bottom)]"
      >
        <button
          type="button"
          className="flex flex-1 flex-col items-center justify-center gap-1 border-t-2 border-[var(--primary)] text-xs font-semibold text-[var(--primary)]"
        >
          <Truck className="h-5 w-5" aria-hidden="true" />
          <span>Mis Pedidos</span>
        </button>
        <button
          type="button"
          disabled
          className="flex flex-1 flex-col items-center justify-center gap-1 text-xs font-semibold text-[var(--muted-foreground)] opacity-70"
        >
          <Clock className="h-5 w-5" aria-hidden="true" />
          <span>Mi Historial (Ola 2)</span>
        </button>
      </nav>
    </div>
  );
}
