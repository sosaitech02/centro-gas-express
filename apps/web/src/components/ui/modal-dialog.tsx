'use client';

import * as React from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { Button, type ButtonProps } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface ModalDialogContextValue {
  requestClose: () => void;
  preventClose: boolean;
}

const ModalDialogContext = React.createContext<ModalDialogContextValue | null>(
  null,
);

export function useModalDialogClose() {
  return React.useContext(ModalDialogContext);
}

export function ModalCancelButton({
  children = 'Cancelar',
  variant = 'outline',
  disabled,
  onClick,
  ...props
}: Omit<ButtonProps, 'type'>) {
  const ctx = React.useContext(ModalDialogContext);
  return (
    <Button
      type="button"
      variant={variant}
      disabled={disabled || ctx?.preventClose}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) {
          ctx?.requestClose();
        }
      }}
      {...props}
    >
      {children}
    </Button>
  );
}

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  variant?: 'modal' | 'drawer-right';
  size?: 'sm' | 'md' | 'lg';
  preventClose?: boolean;
  closeOnBackdropClick?: boolean;
  hasUnsavedChanges?: boolean;
  children: React.ReactNode;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'max-w-[440px]',
  md: 'max-w-[560px]',
  lg: 'max-w-[680px]',
};

/**
 * Primitivo accesible basado en <dialog> nativo + showModal() (modern-web-guidance: dialog).
 * - Sin role="dialog", aria-modal ni trampas de foco manuales redundantes.
 * - Top-layer nativo, manejo de Escape y retorno automático de foco al invocador.
 * - Cierre por clic en backdrop deshabilitado por defecto (closeOnBackdropClick = false).
 * - Protección opcional contra pérdida de cambios sin guardar (hasUnsavedChanges).
 */
export function ModalDialog({
  open,
  onClose,
  title,
  description,
  variant = 'modal',
  size = 'md',
  preventClose = false,
  closeOnBackdropClick = false,
  hasUnsavedChanges = false,
  children,
}: ModalDialogProps) {
  const titleId = React.useId();
  const descId = React.useId();
  const discardNoticeId = React.useId();
  const dialogRef = React.useRef<HTMLDialogElement | null>(null);
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const closeBtnRef = React.useRef<HTMLButtonElement | null>(null);
  const keepEditingBtnRef = React.useRef<HTMLButtonElement | null>(null);
  const lastFocusedRef = React.useRef<HTMLElement | null>(null);
  const pressedOutsideRef = React.useRef(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = React.useState(false);

  React.useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  React.useEffect(() => {
    if (!open || !hasUnsavedChanges) {
      setShowDiscardConfirm(false);
    }
  }, [open, hasUnsavedChanges]);

  React.useEffect(() => {
    if (showDiscardConfirm) {
      keepEditingBtnRef.current?.focus();
    }
  }, [showDiscardConfirm]);

  const openDiscardConfirm = React.useCallback(() => {
    const dialog = dialogRef.current;
    const active = document.activeElement;
    if (
      dialog &&
      active instanceof HTMLElement &&
      dialog.contains(active) &&
      active !== keepEditingBtnRef.current
    ) {
      lastFocusedRef.current = active;
    }
    setShowDiscardConfirm(true);
  }, []);

  const handleKeepEditing = React.useCallback(() => {
    setShowDiscardConfirm(false);
    const dialog = dialogRef.current;
    const target = lastFocusedRef.current;
    queueMicrotask(() => {
      if (target && dialog && dialog.contains(target) && target.isConnected) {
        target.focus();
      } else {
        closeBtnRef.current?.focus();
      }
    });
  }, []);

  const requestClose = React.useCallback(() => {
    if (preventClose) return;
    if (hasUnsavedChanges) {
      openDiscardConfirm();
      return;
    }
    setShowDiscardConfirm(false);
    onClose();
  }, [preventClose, hasUnsavedChanges, openDiscardConfirm, onClose]);

  const confirmDiscardAndClose = React.useCallback(() => {
    if (preventClose) return;
    setShowDiscardConfirm(false);
    onClose();
  }, [preventClose, onClose]);

  React.useEffect(() => {
    if (!open || (!preventClose && !hasUnsavedChanges)) return;

    function onDocumentKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      const dialog = dialogRef.current;
      if (!dialog || !dialog.open) return;
      event.preventDefault();
      if (preventClose) return;
      if (showDiscardConfirm) {
        keepEditingBtnRef.current?.focus();
      } else {
        openDiscardConfirm();
      }
    }

    document.addEventListener('keydown', onDocumentKeyDown);
    return () => document.removeEventListener('keydown', onDocumentKeyDown);
  }, [open, preventClose, hasUnsavedChanges, showDiscardConfirm, openDiscardConfirm]);

  const contextValue = React.useMemo(
    () => ({ requestClose, preventClose }),
    [requestClose, preventClose],
  );

  function handleCancel(event: React.SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    requestClose();
  }

  function isOutsidePanel(clientX: number, clientY: number): boolean {
    const panel = panelRef.current;
    if (!panel) return false;
    const rect = panel.getBoundingClientRect();
    return (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    );
  }

  function handlePointerDown(event: React.PointerEvent<HTMLDialogElement>) {
    if (!closeOnBackdropClick) {
      pressedOutsideRef.current = false;
      return;
    }
    pressedOutsideRef.current = isOutsidePanel(event.clientX, event.clientY);
  }

  function handlePointerUp(event: React.PointerEvent<HTMLDialogElement>) {
    if (
      closeOnBackdropClick &&
      !preventClose &&
      pressedOutsideRef.current &&
      isOutsidePanel(event.clientX, event.clientY)
    ) {
      requestClose();
    }
    pressedOutsideRef.current = false;
  }

  // En navegadores compatibles con <dialog closedby>, "none" impide que Escape
  // repetido omita preventDefault() en formularios sucios o en envío;
  // onCancel actúa como respaldo completo donde closedby no está disponible.
  const closedBy = preventClose || hasUnsavedChanges ? 'none' : 'closerequest';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      {...({ closedby: closedBy } as Record<string, string>)}
      onCancel={handleCancel}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      className={cn(
        'cge-modal-dialog',
        variant === 'modal'
          ? 'items-center justify-center p-4 sm:p-6'
          : 'items-stretch justify-end p-0',
      )}
    >
      <ModalDialogContext.Provider value={contextValue}>
        <div
          ref={panelRef}
          className={cn(
            'flex flex-col border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] shadow-[0_6px_16px_-4px_rgba(15,23,42,0.12),0_2px_6px_-2px_rgba(15,23,42,0.06)]',
            variant === 'modal'
              ? cn('max-h-[90dvh] w-full rounded-xl', SIZE_CLASSES[size])
              : 'h-dvh w-full max-w-[560px] rounded-none border-y-0 border-r-0 sm:border-l',
          )}
        >
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
            <div className="min-w-0">
              <h1
                id={titleId}
                className="font-heading text-lg font-semibold leading-6 tracking-[-0.01em] text-[var(--foreground)]"
              >
                {title}
              </h1>
              {description ? (
                <p
                  id={descId}
                  className="mt-1 text-sm leading-5 text-[var(--text-secondary)]"
                >
                  {description}
                </p>
              ) : null}
            </div>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={requestClose}
              disabled={preventClose}
              aria-label="Cerrar ventana"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {showDiscardConfirm ? (
            <div
              role="alert"
              data-testid="modal-unsaved-confirm"
              className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-5 py-3 text-xs text-[var(--status-warning-text)]"
            >
              <div className="flex items-center gap-2 font-medium">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span id={discardNoticeId}>
                  Tienes cambios sin guardar. ¿Deseas salir y descartarlos?
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  ref={keepEditingBtnRef}
                  type="button"
                  variant="outline"
                  size="sm"
                  autoFocus
                  aria-describedby={discardNoticeId}
                  onClick={handleKeepEditing}
                  className="bg-[var(--card)]"
                >
                  Seguir editando
                </Button>
                <Button
                  type="button"
                  variant="critical"
                  size="sm"
                  aria-describedby={discardNoticeId}
                  onClick={confirmDiscardAndClose}
                >
                  Descartar y salir
                </Button>
              </div>
            </div>
          ) : null}

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        </div>
      </ModalDialogContext.Provider>
    </dialog>
  );
}
