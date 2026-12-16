'use client';

import * as React from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  variant?: 'modal' | 'drawer-right';
  size?: 'sm' | 'md' | 'lg';
  preventClose?: boolean;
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
 * - Light-dismiss seguro validando pointerdown + pointerup fuera del panel.
 */
export function ModalDialog({
  open,
  onClose,
  title,
  description,
  variant = 'modal',
  size = 'md',
  preventClose = false,
  children,
}: ModalDialogProps) {
  const titleId = React.useId();
  const descId = React.useId();
  const dialogRef = React.useRef<HTMLDialogElement | null>(null);
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const pressedOutsideRef = React.useRef(false);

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

  function handleCancel(event: React.SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    if (!preventClose) {
      onClose();
    }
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
    pressedOutsideRef.current = isOutsidePanel(event.clientX, event.clientY);
  }

  function handlePointerUp(event: React.PointerEvent<HTMLDialogElement>) {
    if (
      !preventClose &&
      pressedOutsideRef.current &&
      isOutsidePanel(event.clientX, event.clientY)
    ) {
      onClose();
    }
    pressedOutsideRef.current = false;
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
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
            type="button"
            onClick={onClose}
            disabled={preventClose}
            aria-label="Cerrar ventana"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </dialog>
  );
}
