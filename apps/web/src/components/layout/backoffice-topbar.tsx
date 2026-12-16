'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Building2,
  ChevronRight,
  KeyRound,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { AuthSessionData, EstablishmentSummary } from '@/lib/api/types';
import {
  PERMISSIONS,
  ROLE_LABELS,
  ROLE_SHORT_LABELS,
} from '@/lib/auth/permissions';
import type { BackofficeNavItem } from '@/lib/navigation/backoffice-nav';

interface BackofficeTopbarProps {
  routeMeta: BackofficeNavItem | null;
  session: AuthSessionData;
  activeEstablishment: EstablishmentSummary | null;
  sidebarCollapsed: boolean;
  drawerOpen: boolean;
  hasPermission: (permission: string) => boolean;
  onToggleSidebar: () => void;
  onOpenDrawer: () => void;
}

export function BackofficeTopbar({
  routeMeta,
  session,
  activeEstablishment,
  sidebarCollapsed,
  drawerOpen,
  hasPermission,
  onToggleSidebar,
  onOpenDrawer,
}: BackofficeTopbarProps) {
  const currentTitle = routeMeta?.label ?? 'Backoffice';
  const currentGroup = routeMeta?.group ?? null;
  const fullEstName = activeEstablishment?.name ?? 'Centro Gas Express — Sutiaba';
  const compactEstLabel = activeEstablishment?.code === 'CGE-SUTIABA'
    ? 'Sutiaba'
    : (activeEstablishment?.code ?? 'Sutiaba');
  const fullRoleLabel = ROLE_LABELS[session.user.role] ?? session.user.role;
  const shortRoleLabel = ROLE_SHORT_LABELS[session.user.role] ?? session.user.role;
  const canChangeOwnPassword = hasPermission(PERMISSIONS.IAM_AUTH_CHANGE_OWN_PASSWORD);

  return (
    <header className="flex h-[60px] shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--card)] px-3 sm:gap-3 sm:px-5 lg:px-6">
      {/* Izquierda: Trigger de navegación + Breadcrumb */}
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
        {/* Botón Drawer (< 1024px: tablet y móvil) */}
        <button
          type="button"
          onClick={onOpenDrawer}
          aria-label="Abrir menú de navegación"
          aria-expanded={drawerOpen}
          aria-controls="cge-backoffice-drawer"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] transition-colors hover:bg-[var(--surface-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 lg:hidden"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        {/* Botón Colapsar / Expandir Sidebar (>= 1024px: laptop y desktop) */}
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={
            sidebarCollapsed ? 'Expandir barra lateral' : 'Colapsar barra lateral'
          }
          aria-expanded={!sidebarCollapsed}
          aria-controls="cge-backoffice-sidebar"
          title={sidebarCollapsed ? 'Expandir barra lateral' : 'Colapsar barra lateral'}
          className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--card)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 lg:inline-flex"
        >
          {sidebarCollapsed ? (
            <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
          ) : (
            <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
          )}
        </button>

        {/* Breadcrumb semántico */}
        <nav aria-label="Ruta de navegación" className="min-w-0 flex-1">
          <ol className="flex min-w-0 items-center gap-1.5 text-sm">
            <li className="hidden shrink-0 items-center md:flex">
              <Link
                href="/dashboard"
                className="rounded px-1 py-0.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                CGE
              </Link>
              <ChevronRight
                className="ml-1 h-3.5 w-3.5 text-[var(--muted-foreground)]"
                aria-hidden="true"
              />
            </li>

            {currentGroup ? (
              <li className="hidden shrink-0 items-center sm:flex">
                <span className="whitespace-nowrap text-xs font-medium text-[var(--text-secondary)]">
                  {currentGroup}
                </span>
                <ChevronRight
                  className="ml-1 h-3.5 w-3.5 text-[var(--muted-foreground)]"
                  aria-hidden="true"
                />
              </li>
            ) : null}

            <li className="min-w-0">
              <span
                aria-current="page"
                className="block truncate font-heading text-sm font-bold text-[var(--foreground)] sm:text-base"
              >
                {currentTitle}
              </span>
            </li>
          </ol>
        </nav>
      </div>

      {/* Derecha: Establecimiento actual + Contexto de usuario y rol + Acción autorizada */}
      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <Badge
          variant="info"
          title={fullEstName}
          className="max-w-[140px] sm:max-w-[240px]"
        >
          <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate md:hidden">{compactEstLabel}</span>
          <span className="hidden truncate md:inline">{fullEstName}</span>
        </Badge>

        {/* Contexto de rol compacto en móvil */}
        <Badge variant="neutral" className="sm:hidden">
          {shortRoleLabel}
        </Badge>

        {/* Contexto completo de usuario y rol en sm+ */}
        <div className="hidden min-w-0 border-l border-[var(--border-subtle)] pl-3 text-right sm:block">
          <p className="max-w-[180px] truncate text-sm font-semibold leading-4 text-[var(--foreground)]">
            {session.user.fullName}
          </p>
          <p className="mt-0.5 whitespace-nowrap text-xs leading-4 text-[var(--text-secondary)]">
            {fullRoleLabel}
          </p>
        </div>

        {/* Acción autorizada real (SCR-02 cambiar propia contraseña) */}
        {canChangeOwnPassword ? (
          <Link
            href="/change-password"
            aria-label="Cambiar mi contraseña"
            title="Cambiar mi contraseña"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--card)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2"
          >
            <KeyRound className="h-4 w-4" aria-hidden="true" />
          </Link>
        ) : null}
      </div>
    </header>
  );
}
