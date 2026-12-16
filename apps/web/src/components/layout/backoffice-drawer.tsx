'use client';

import * as React from 'react';
import { BackofficeSidebarContent } from './backoffice-sidebar-content';

interface BackofficeDrawerProps {
  open: boolean;
  pathname: string;
  establishmentSubtitle: string;
  hasPermission: (permission: string) => boolean;
  onClose: () => void;
  onLogout: () => void;
}

/**
 * Navigation Drawer nativo (<dialog> + showModal()) para Tablet (768–1023px) y Móvil (<768px).
 * - Top-layer nativo: marca el resto de la página como inert y atrapa el foco.
 * - Cierra con Escape (evento cancel), clic en backdrop, botón cerrar y cambio de ruta.
 * - Bloqueo de scroll de fondo vía overscroll-behavior: contain en dialog:modal y ::backdrop.
 */
export function BackofficeDrawer({
  open,
  pathname,
  establishmentSubtitle,
  hasPermission,
  onClose,
  onLogout,
}: BackofficeDrawerProps) {
  const dialogRef = React.useRef<HTMLDialogElement | null>(null);
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const previouslyFocusedRef = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        previouslyFocusedRef.current =
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
        dialog.showModal();
        const closeBtn = dialog.querySelector<HTMLButtonElement>(
          'button[aria-label="Cerrar menú de navegación"]',
        );
        closeBtn?.focus({ preventScroll: true });
      }
    } else if (dialog.open) {
      dialog.close();
      previouslyFocusedRef.current?.focus({ preventScroll: true });
      previouslyFocusedRef.current = null;
    }
  }, [open]);

  function handleCancel(event: React.SyntheticEvent<HTMLDialogElement>) {
    // Mantiene el estado React sincronizado cuando el usuario presiona Escape
    event.preventDefault();
    onClose();
  }

  function handleDialogClick(event: React.MouseEvent<HTMLDialogElement>) {
    // Clic fuera del panel del drawer (sobre el área atenuada/backdrop)
    if (panelRef.current && !panelRef.current.contains(event.target as Node)) {
      onClose();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      id="cge-backoffice-drawer"
      aria-label="Menú de navegación del backoffice"
      onCancel={handleCancel}
      onClick={handleDialogClick}
      className="cge-drawer-dialog lg:hidden"
    >
      <div
        ref={panelRef}
        className="h-dvh w-[min(280px,85dvw)] border-r border-[#1e3446] bg-[var(--sidebar)] shadow-xl"
      >
        <BackofficeSidebarContent
          pathname={pathname}
          establishmentSubtitle={establishmentSubtitle}
          collapsed={false}
          isDrawer
          hasPermission={hasPermission}
          onNavigate={onClose}
          onCloseDrawer={onClose}
          onLogout={() => {
            onClose();
            onLogout();
          }}
        />
      </div>
    </dialog>
  );
}
