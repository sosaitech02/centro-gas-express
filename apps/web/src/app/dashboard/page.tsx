'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  Building2,
  ClipboardList,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  MapPin,
  Package,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useSession } from '@/lib/auth/session-context';

interface NavItem {
  label: string;
  wave: string;
  requiredPermission: string;
  icon: React.ComponentType<{ className?: string }>;
  active?: boolean;
}

const BACKOFFICE_NAV: Array<{ group: string; items: NavItem[] }> = [
  {
    group: 'Operación',
    items: [
      { label: 'Dashboard Operativo', wave: 'Fundación', requiredPermission: 'dashboard.read', icon: LayoutDashboard, active: true },
      { label: 'Recepción Rápida', wave: 'Ola 2', requiredPermission: 'orders.create', icon: ClipboardList },
      { label: 'Tablero de Despacho', wave: 'Ola 2', requiredPermission: 'deliveries.assign', icon: Truck },
      { label: 'Clientes', wave: 'Ola 2', requiredPermission: 'customers.read', icon: Users },
      { label: 'Ubicaciones', wave: 'Ola 2', requiredPermission: 'locations.read', icon: MapPin },
    ],
  },
  {
    group: 'Inventario y Abastecimiento',
    items: [
      { label: 'Catálogo y Precios', wave: 'Ola 1', requiredPermission: 'catalog.manage', icon: Package },
      { label: 'Inventario Dual y Kardex', wave: 'Ola 3', requiredPermission: 'inventory.read', icon: Package },
      { label: 'Compras y Abastecimiento', wave: 'Ola 3', requiredPermission: 'purchasing.orders.read', icon: ShoppingCart },
    ],
  },
  {
    group: 'Finanzas y Reportes',
    items: [
      { label: 'Caja Multimoneda y Cierre', wave: 'Ola 3', requiredPermission: 'cash.sessions.open', icon: Wallet },
      { label: 'Comisiones y Liquidaciones', wave: 'Ola 3', requiredPermission: 'commissions.read', icon: ClipboardList },
      { label: 'Centro de Reportes', wave: 'Ola 4', requiredPermission: 'reports.sales.export', icon: FileSpreadsheet },
    ],
  },
  {
    group: 'Administración',
    items: [
      { label: 'Usuarios', wave: 'Ola 1', requiredPermission: 'iam.users.read', icon: ShieldCheck },
      { label: 'Auditoría', wave: 'Ola 1', requiredPermission: 'audit.logs.read', icon: ShieldCheck },
      { label: 'Configuraciones', wave: 'Ola 1', requiredPermission: 'settings.general.manage', icon: Settings },
    ],
  },
];

const ROLE_LABELS: Record<string, string> = {
  GENERAL_ADMIN: 'Administrador General',
  ACCOUNTING: 'Contabilidad',
  DRIVER: 'Motorizado',
};

/**
 * Shell base Backoffice protegido para GENERAL_ADMIN y ACCOUNTING.
 * Sidebar #0F2130 filtrado dinámicamente por permisos reales de GET /api/v1/auth/me.
 * Cero métricas inventadas, cero mapas GPS, cero botones de borrado físico.
 */
export default function DashboardShellPage() {
  const router = useRouter();
  const { status, session, activeEstablishment, hasPermission, logout } = useSession();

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
    if (session.user.role === 'DRIVER') {
      router.replace('/driver');
    }
  }, [status, session, router]);

  async function handleLogout() {
    await logout();
    router.replace('/login');
  }

  if (status === 'loading' || !session || session.user.role === 'DRIVER') {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[var(--background)] p-4 text-sm text-[var(--text-secondary)]">
        Cargando espacio operativo...
      </main>
    );
  }

  return (
    <div className="flex min-h-dvh bg-[var(--background)]">
      {/* Sidebar fija Midnight Slate #0F2130 filtrada por RBAC real */}
      <aside className="hidden w-[248px] shrink-0 flex-col border-r border-[#1e3446] bg-[var(--sidebar)] text-[var(--sidebar-foreground)] md:flex">
        <div className="border-b border-[#1e3446] px-4 py-4">
          <div className="mb-2 flex h-9 items-center justify-center rounded-md border border-dashed border-[#38536a] bg-[#142a3d] text-xs font-semibold text-[#cbd5e1]">
            [Logotipo CGE]
          </div>
          <p className="font-heading text-sm font-bold text-white">Centro Gas Express</p>
          <p className="text-xs text-[#94a3b8]">Sutiaba · León</p>
        </div>

        <nav aria-label="Navegación principal" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {BACKOFFICE_NAV.map((section) => {
            const visibleItems = section.items.filter((item) =>
              hasPermission(item.requiredPermission),
            );
            if (visibleItems.length === 0) return null;

            return (
              <div key={section.group}>
                <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8]">
                  {section.group}
                </p>
                <ul className="space-y-1">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.label}>
                        <div
                          className={
                            item.active
                              ? 'flex items-center justify-between rounded-lg border-l-[3px] border-[var(--sidebar-accent)] bg-[var(--sidebar-active)] px-2.5 py-2 text-sm font-semibold text-white'
                              : 'flex items-center justify-between rounded-lg px-2.5 py-2 text-sm text-[#cbd5e1]'
                          }
                        >
                          <span className="flex items-center gap-2.5">
                            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>{item.label}</span>
                          </span>
                          {!item.active ? (
                            <span className="text-[11px] text-[#94a3b8]">{item.wave}</span>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>

        <div className="border-t border-[#1e3446] p-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleLogout}
            className="w-full border-[#38536a] bg-transparent text-[#f1f5f9] hover:bg-[#1b4965] hover:text-white"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Cerrar sesión</span>
          </Button>
        </div>
      </aside>

      {/* Contenido principal */}
      <div className="flex flex-1 flex-col">
        <header className="flex h-[60px] items-center justify-between border-b border-[var(--border)] bg-[var(--card)] px-6">
          <div className="flex items-center gap-3">
            <h1 className="font-heading text-lg font-bold text-[var(--foreground)]">
              Panel Operativo — Fundación MVP
            </h1>
            <Badge variant="info">
              <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{activeEstablishment?.name ?? 'Centro Gas Express — Sutiaba'}</span>
            </Badge>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-sm font-semibold text-[var(--foreground)]">
                {session.user.fullName}
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                {ROLE_LABELS[session.user.role] ?? session.user.role}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleLogout}
              className="md:hidden"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Salir</span>
            </Button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1200px] flex-1 space-y-6 p-6">
          <Card>
            <CardHeader>
              <CardTitle>Sesión autenticada y aislamiento verificados (GATE-04C.2)</CardTitle>
              <CardDescription>
                Los módulos funcionales del MVP se activarán progresivamente en las Olas 1 a 4 sobre esta base.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
                  <p className="text-xs font-semibold text-[var(--text-secondary)]">
                    Establecimiento activo
                  </p>
                  <p className="mt-1 font-heading text-base font-bold text-[var(--foreground)]">
                    {activeEstablishment?.name ?? 'Sutiaba'}
                  </p>
                  <p className="cge-num mt-0.5 text-xs text-[var(--muted-foreground)]">
                    {activeEstablishment?.code ?? 'CGE-SUTIABA'}
                  </p>
                </div>

                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
                  <p className="text-xs font-semibold text-[var(--text-secondary)]">
                    Rol RBAC autenticado
                  </p>
                  <p className="mt-1 font-heading text-base font-bold text-[var(--foreground)]">
                    {ROLE_LABELS[session.user.role] ?? session.user.role}
                  </p>
                  <p className="cge-num mt-0.5 text-xs text-[var(--muted-foreground)]">
                    {session.user.username}
                  </p>
                </div>

                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
                  <p className="text-xs font-semibold text-[var(--text-secondary)]">
                    Permisos efectivos cargados
                  </p>
                  <p className="cge-num mt-1 text-2xl font-bold text-[var(--primary)]">
                    {session.permissions.length}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                    Validados en servidor (NestJS)
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--card)] p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  Referencia visual de 3 capas (DESIGN.md v1.0.0)
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Badge variant="success">Entregado / Lleno</Badge>
                  <Badge variant="info">En camino</Badge>
                  <Badge variant="warning">Pendiente asignación</Badge>
                  <Badge variant="danger">Dañado / Con Fuga</Badge>
                  <Badge variant="neutral">Vacío</Badge>
                  <span className="cge-cylinder-chip">
                    <span className="h-3.5 w-1 rounded-sm bg-[#ea580c]" aria-hidden="true" />
                    <span>TropiGas · 25 lb</span>
                  </span>
                  <span className="cge-cylinder-chip">
                    <span className="h-3.5 w-1 rounded-sm bg-[#ca8a04]" aria-hidden="true" />
                    <span>Gas Z · 25 lb</span>
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
        </main>
      </div>
    </div>
  );
}
