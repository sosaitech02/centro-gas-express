'use client';

import * as React from 'react';
import { Check, Copy, Info, KeyRound, ShieldAlert } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ModalDialog } from '@/components/ui/modal-dialog';

export interface TemporaryPasswordOutcome {
  mode: 'create' | 'reset';
  fullName: string;
  username: string;
  temporaryPassword: string | null;
  replayed: boolean;
}

interface TemporaryPasswordModalProps {
  outcome: TemporaryPasswordOutcome | null;
  onClose: () => void;
}

/**
 * Muestra la contraseña temporal UNA SOLA VEZ en memoria y limpia su estado al desmontar.
 * Si el backend devuelve temporaryPassword: null (operación ya procesada), muestra el
 * mensaje operativo correspondiente sin renderizar ningún cuadro vacío ni contraseña falsa.
 */
export default function TemporaryPasswordModal({
  outcome,
  onClose,
}: TemporaryPasswordModalProps) {
  const [copied, setCopied] = React.useState(false);
  const [copyError, setCopyError] = React.useState(false);

  React.useEffect(() => {
    return () => {
      setCopied(false);
      setCopyError(false);
    };
  }, []);

  if (!outcome) return null;

  const hasPassword =
    typeof outcome.temporaryPassword === 'string' &&
    outcome.temporaryPassword.trim().length > 0;

  async function handleCopy() {
    if (!outcome?.temporaryPassword) return;
    setCopyError(false);
    try {
      await navigator.clipboard.writeText(outcome.temporaryPassword);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopyError(true);
    }
  }

  const title =
    outcome.mode === 'create'
      ? hasPassword
        ? 'Usuario registrado correctamente'
        : 'Usuario ya registrado'
      : hasPassword
        ? 'Contraseña restablecida'
        : 'Restablecimiento ya procesado';

  return (
    <ModalDialog
      open={Boolean(outcome)}
      onClose={onClose}
      title={title}
      description={`${outcome.fullName} (${outcome.username})`}
      size="sm"
    >
      <div className="space-y-4">
        {hasPassword ? (
          <>
            <Alert variant="warning">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Esta contraseña temporal se muestra una sola vez. Entrégala de
                forma segura; la persona deberá cambiarla en su próximo inicio de
                sesión.
              </span>
            </Alert>

            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  Contraseña temporal
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#047857]" aria-hidden="true" />
                      <span>Copiada</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copiar</span>
                    </>
                  )}
                </Button>
              </div>
              <p
                data-testid="temporary-password-value"
                className="cge-num mt-2.5 select-all break-all rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2.5 text-base font-semibold tracking-wide text-[var(--foreground)]"
              >
                {outcome.temporaryPassword}
              </p>
              {copyError ? (
                <p className="mt-2 text-xs text-[var(--text-secondary)]">
                  No fue posible copiar automáticamente. Selecciona el texto para
                  copiarlo manualmente.
                </p>
              ) : null}
            </div>
          </>
        ) : (
          <Alert variant="info">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {outcome.mode === 'create'
                ? 'El usuario ya fue registrado en el intento anterior. Por seguridad la contraseña temporal no se vuelve a mostrar; si no la guardaste, utiliza Restablecer contraseña.'
                : 'El restablecimiento ya fue procesado en el intento anterior. Por seguridad la contraseña temporal no se vuelve a mostrar; si no la guardaste, realiza un nuevo restablecimiento.'}
            </span>
          </Alert>
        )}

        <div className="flex justify-end border-t border-[var(--border-subtle)] pt-4">
          <Button type="button" onClick={onClose} autoFocus>
            Entendido, cerrar
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}
