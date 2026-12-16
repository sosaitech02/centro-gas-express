'use client';

import Link from 'next/link';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { PERMISSIONS, ROLE_LABELS } from '@/lib/auth/permissions';
import { useSession } from '@/lib/auth/session-context';
import { cn } from '@/lib/utils';

/**
 * Vista base del Dashboard Operativo (SCR-03) dentro del BackofficeShell (Ola 1A.1).
 * Muestra exclusivamente información real devuelta por GET /api/v1/auth/me.
 * Cero métricas inventadas, cero mapas GPS, cero gráficos decorativos.
 */
export function DashboardOverview() {
  const { session, activeEstablishment, hasPermission } = useSession();

  if (!session) return null;

  const canReadUsers = hasPermission(PERMISSIONS.IAM_USERS_READ);
  const canReadAudit = hasPermission(PERMISSIONS.AUDIT_LOGS_READ);
  const canManageCatalog = hasPermission(PERMISSIONS.CATALOG_MANAGE);
  const canManageSettings = hasPermission(PERMISSIONS.SETTINGS_GENERAL_MANAGE);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-heading text-2xl font-bold leading-8 tracking-[-0.02em] text-[var(--foreground)]">
            Dashboard Operativo
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Espacio administrativo de{' '}
            <strong className="font-semibold text-[var(--foreground)]">
              {activeEstablishment?.name ?? 'Centro Gas Express — Sutiaba'}
            </strong>
            . Los indicadores operativos en vivo se conectarán en las siguientes olas.
          </p>
        </div>
        <Badge variant="success">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Sesión verificada</span>
        </Badge>
      </div>

      {/* Resumen real de contexto autenticado (sin métricas inventadas) */}
      <section aria-label="Contexto operativo autenticado" className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs font-semibold uppercase tracking-wide">
              Establecimiento activo
            </CardDescription>
            <CardTitle className="text-base">
              {activeEstablishment?.name ?? 'Centro Gas Express — Sutiaba'}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <p className="cge-num text-xs text-[var(--muted-foreground)]">
              {activeEstablishment?.code ?? 'CGE-SUTIABA'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs font-semibold uppercase tracking-wide">
              Rol RBAC autenticado
            </CardDescription>
            <CardTitle className="text-base">
              {ROLE_LABELS[session.user.role] ?? session.user.role}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <p className="cge-num text-xs text-[var(--muted-foreground)]">
              {session.user.username}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs font-semibold uppercase tracking-wide">
              Permisos efectivos
            </CardDescription>
            <CardTitle className="cge-num text-2xl font-bold text-[var(--primary)]">
              {session.permissions.length}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <p className="text-xs text-[var(--muted-foreground)]">
              Evaluados en servidor (NestJS RBAC)
            </p>
          </CardContent>
        </Card>
      </section>

      {/* Accesos directos de Ola 1 estrictamente filtrados por permisos reales */}
      <Card>
        <CardHeader>
          <CardTitle>Rutas de Ola 1 autorizadas para tu rol</CardTitle>
          <CardDescription>
            La navegación y la protección de rutas usan los permisos devueltos por{' '}
            <span className="cge-num text-xs font-medium text-[var(--foreground)]">
              /api/v1/auth/me
            </span>
            .
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <ul className="divide-y divide-[var(--border-subtle)]">
            {canReadUsers ? (
              <QuickModuleRow
                href="/users"
                title="Usuarios"
                subtitle="SCR-16 · Ola 1A.3"
                note={
                  session.user.role === 'ACCOUNTING'
                    ? 'Alta restringida a Motorizado'
                    : 'Gestión de cuentas y roles'
                }
              />
            ) : null}

            {canReadAudit ? (
              <QuickModuleRow
                href="/audit"
                title="Auditoría"
                subtitle="SCR-16 · Ola 1A.3"
                note="Bitácora inmutable de solo lectura"
              />
            ) : null}

            {canManageCatalog ? (
              <QuickModuleRow
                href="/catalog"
                title="Catálogo y Precios"
                subtitle="SCR-09 · Ola 1"
                note="Productos, marcas y vigencias"
              />
            ) : null}

            {canManageSettings ? (
              <QuickModuleRow
                href="/settings"
                title="Configuraciones"
                subtitle="SCR-17 · Ola 1"
                note="Comisiones, TC y umbrales"
              />
            ) : null}
          </ul>
        </CardContent>
      </Card>

      {/* Referencia del sistema de diseño de 3 capas (DESIGN.md v1.0.0) */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Sistema de Diseño Operativo — 3 Capas (DESIGN.md v1.0.0)
          </CardTitle>
          <CardDescription>
            Separación estricta entre interfaz neutra, píldoras semánticas de estado y chips rectangulares de marca de cilindro.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center gap-2">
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
        </CardContent>
      </Card>
    </div>
  );
}

function QuickModuleRow({
  href,
  title,
  subtitle,
  note,
}: {
  href: string;
  title: string;
  subtitle: string;
  note: string;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-[var(--surface-subtle)]">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-heading text-sm font-semibold text-[var(--foreground)]">
            {title}
          </p>
          <Badge variant="neutral">{subtitle}</Badge>
        </div>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{note}</p>
      </div>
      <Link
        href={href}
        className={cn(
          buttonVariants({ variant: 'outline', size: 'sm' }),
          'shrink-0',
        )}
      >
        <span>Abrir ruta</span>
        <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      </Link>
    </li>
  );
}
