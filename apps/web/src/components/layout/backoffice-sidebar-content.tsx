'use client';

import * as React from 'react';
import Link from 'next/link';
import { LogOut, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  BACKOFFICE_NAV_GROUPS,
  isNavItemActive,
  type BackofficeNavItem,
} from '@/lib/navigation/backoffice-nav';
import { cn } from '@/lib/utils';
import { BackofficeNavIcon } from './backoffice-nav-icon';

interface BackofficeSidebarContentProps {
  pathname: string;
  establishmentSubtitle: string;
  collapsed: boolean;
  isDrawer?: boolean;
  hasPermission: (permission: string) => boolean;
  onNavigate?: () => void;
  onCloseDrawer?: () => void;
  onLogout: () => void;
}

interface FloatingTooltipState {
  label: string;
  waveLabel: string | null;
  top: number;
  left: number;
}

export function BackofficeSidebarContent({
  pathname,
  establishmentSubtitle,
  collapsed,
  isDrawer = false,
  hasPermission,
  onNavigate,
  onCloseDrawer,
  onLogout,
}: BackofficeSidebarContentProps) {
  const [tooltip, setTooltip] = React.useState<FloatingTooltipState | null>(null);

  const showTooltip = React.useCallback(
    (el: HTMLElement, label: string, waveLabel: string | null) => {
      if (!collapsed || isDrawer) return;
      const rect = el.getBoundingClientRect();
      setTooltip({
        label,
        waveLabel,
        top: rect.top + rect.height / 2,
        left: rect.right + 10,
      });
    },
    [collapsed, isDrawer],
  );

  const hideTooltip = React.useCallback(() => {
    setTooltip(null);
  }, []);

  React.useEffect(() => {
    if (!collapsed) {
      setTooltip(null);
    }
  }, [collapsed]);

  const showLabels = isDrawer || !collapsed;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--sidebar)] text-[var(--sidebar-foreground)]">
      {/* Cabecera fija del sidebar (independiente del scroll de navegación) */}
      <div
        className={cn(
          'shrink-0 border-b border-[#1e3446]',
          showLabels ? 'px-4 py-3.5' : 'flex flex-col items-center px-2 py-3.5',
        )}
      >
        {showLabels ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div
                aria-hidden="true"
                className="flex h-8 flex-1 items-center justify-center rounded-md border border-dashed border-[#38536a] bg-[#142a3d] px-2.5 text-[11px] font-semibold tracking-wide text-[#cbd5e1] whitespace-nowrap"
              >
                [Logotipo CGE]
              </div>

              {isDrawer && onCloseDrawer ? (
                <button
                  type="button"
                  onClick={onCloseDrawer}
                  autoFocus
                  aria-label="Cerrar menú de navegación"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#2a455c] text-[#e2e8f0] transition-colors hover:bg-[#1b4965] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0f2130]"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <div className="min-w-0">
              <p className="truncate font-heading text-sm font-bold leading-5 text-white">
                Centro Gas Express
              </p>
              <p className="truncate text-xs leading-4 text-[#94a3b8]">
                {establishmentSubtitle}
              </p>
            </div>
          </div>
        ) : (
          <div
            title="Centro Gas Express — Sutiaba"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-dashed border-[#38536a] bg-[#142a3d] font-heading text-xs font-bold tracking-wide text-white"
          >
            CGE
          </div>
        )}
      </div>

      {/* Navegación scrollable */}
      <nav
        aria-label="Navegación principal del backoffice"
        className={cn(
          'cge-sidebar-scroll min-h-0 flex-1 overflow-y-auto py-4',
          showLabels ? 'space-y-5 px-3' : 'space-y-3 px-2',
        )}
      >
        {BACKOFFICE_NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) =>
            hasPermission(item.requiredPermission),
          );
          if (visibleItems.length === 0) return null;

          return (
            <div key={group.id}>
              {showLabels ? (
                <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8]">
                  {group.label}
                </p>
              ) : (
                <div
                  role="separator"
                  aria-label={group.label}
                  className="mx-auto mb-2 h-px w-7 bg-[#1e3446]"
                />
              )}

              <ul className="space-y-1">
                {visibleItems.map((item) => (
                  <SidebarNavRow
                    key={item.id}
                    item={item}
                    active={isNavItemActive(item.href, pathname)}
                    showLabels={showLabels}
                    onNavigate={onNavigate}
                    onShowTooltip={showTooltip}
                    onHideTooltip={hideTooltip}
                  />
                ))}
              </ul>
            </div>
          );
        })}
      </nav>

      {/* Footer fijo del sidebar (independiente del scroll) */}
      <div className="shrink-0 border-t border-[#1e3446] p-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onLogout}
          aria-label="Cerrar sesión"
          title={showLabels ? undefined : 'Cerrar sesión'}
          onMouseEnter={(e) => showTooltip(e.currentTarget, 'Cerrar sesión', null)}
          onMouseLeave={hideTooltip}
          onFocus={(e) => showTooltip(e.currentTarget, 'Cerrar sesión', null)}
          onBlur={hideTooltip}
          className={cn(
            'border-[#38536a] bg-transparent text-[#f1f5f9] hover:bg-[#1b4965] hover:text-white focus-visible:ring-[#38bdf8] focus-visible:ring-offset-[#0f2130]',
            showLabels ? 'h-10 w-full justify-start px-3' : 'mx-auto h-10 w-10 px-0',
          )}
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          {showLabels ? <span className="truncate">Cerrar sesión</span> : null}
        </Button>
      </div>

      {/* Tooltip flotante no recortado para modo icon-rail colapsado (72px) */}
      {tooltip && !showLabels ? (
        <div
          role="tooltip"
          style={{ top: tooltip.top, left: tooltip.left }}
          className="pointer-events-none fixed z-50 -translate-y-1/2 rounded-md border border-[#2a455c] bg-[#0f2130] px-2.5 py-1.5 text-xs font-medium text-white shadow-lg whitespace-nowrap"
        >
          <span>{tooltip.label}</span>
          {tooltip.waveLabel ? (
            <span className="ml-2 rounded-full bg-[#1b4965] px-1.5 py-0.5 text-[10px] font-semibold text-[#e2e8f0]">
              {tooltip.waveLabel}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function SidebarNavRow({
  item,
  active,
  showLabels,
  onNavigate,
  onShowTooltip,
  onHideTooltip,
}: {
  item: BackofficeNavItem;
  active: boolean;
  showLabels: boolean;
  onNavigate?: () => void;
  onShowTooltip: (el: HTMLElement, label: string, waveLabel: string | null) => void;
  onHideTooltip: () => void;
}) {
  const accessibleTitle = item.waveLabel
    ? `${item.label} (${item.waveLabel})`
    : item.label;

  if (item.navigable) {
    return (
      <li>
        <Link
          href={item.href}
          onClick={onNavigate}
          aria-current={active ? 'page' : undefined}
          aria-label={showLabels ? undefined : accessibleTitle}
          title={showLabels ? undefined : accessibleTitle}
          onMouseEnter={(e) => onShowTooltip(e.currentTarget, item.label, item.waveLabel)}
          onMouseLeave={onHideTooltip}
          onFocus={(e) => onShowTooltip(e.currentTarget, item.label, item.waveLabel)}
          onBlur={onHideTooltip}
          className={cn(
            'group flex items-center rounded-lg text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0f2130]',
            showLabels
              ? 'min-h-[40px] justify-between gap-2 px-2.5 py-2'
              : 'mx-auto h-10 w-10 justify-center p-0',
            active
              ? showLabels
                ? 'border-l-[3px] border-[var(--sidebar-accent)] bg-[var(--sidebar-active)] font-semibold text-white'
                : 'bg-[var(--sidebar-active)] text-white ring-1 ring-inset ring-[var(--sidebar-accent)]'
              : 'text-[#cbd5e1] hover:bg-[#173247] hover:text-white',
          )}
        >
          <span
            className={cn(
              'flex min-w-0 items-center',
              showLabels ? 'gap-2.5' : 'justify-center',
            )}
          >
            <BackofficeNavIcon name={item.icon} className="h-4 w-4 shrink-0" />
            {showLabels ? <span className="truncate">{item.label}</span> : null}
          </span>

          {showLabels && item.waveLabel ? (
            <span className="shrink-0 whitespace-nowrap rounded-full border border-[#2d4a63] bg-[#142a3d] px-2 py-0.5 text-[11px] font-medium leading-none text-[#cbd5e1]">
              {item.waveLabel}
            </span>
          ) : null}
        </Link>
      </li>
    );
  }

  // Módulos planificados de olas futuras (visibles por RBAC, no navegables aún)
  return (
    <li>
      <div
        role="link"
        aria-disabled="true"
        aria-label={accessibleTitle}
        tabIndex={showLabels ? undefined : 0}
        title={showLabels ? `${item.label} — programado en ${item.waveLabel}` : accessibleTitle}
        onMouseEnter={(e) => onShowTooltip(e.currentTarget, item.label, item.waveLabel)}
        onMouseLeave={onHideTooltip}
        onFocus={(e) => onShowTooltip(e.currentTarget, item.label, item.waveLabel)}
        onBlur={onHideTooltip}
        className={cn(
          'flex cursor-not-allowed items-center rounded-lg text-sm text-[#94a3b8] opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8]',
          showLabels
            ? 'min-h-[38px] justify-between gap-2 px-2.5 py-1.5'
            : 'mx-auto h-10 w-10 justify-center p-0',
        )}
      >
        <span
          className={cn(
            'flex min-w-0 items-center',
            showLabels ? 'gap-2.5' : 'justify-center',
          )}
        >
          <BackofficeNavIcon name={item.icon} className="h-4 w-4 shrink-0" />
          {showLabels ? <span className="truncate">{item.label}</span> : null}
        </span>

        {showLabels && item.waveLabel ? (
          <span className="shrink-0 whitespace-nowrap rounded-full border border-[#243d52] bg-[#122638] px-2 py-0.5 text-[11px] font-medium leading-none text-[#94a3b8]">
            {item.waveLabel}
          </span>
        ) : null}
      </div>
    </li>
  );
}
