'use client';

import * as React from 'react';
import { AlertCircle, KeyRound } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ModalDialog } from '@/components/ui/modal-dialog';
import { usersApi } from '@/lib/api/client';
import { getHumanErrorMessage } from '@/lib/api/error-messages';
import type { UserListItem } from '@/lib/api/types';
import type { TemporaryPasswordOutcome } from './temporary-password-modal';

interface ResetPasswordModalProps {
  user: UserListItem | null;
  establishmentId: string | null;
  onClose: () => void;
  onResetSuccess: (outcome: TemporaryPasswordOutcome) => void;
}

function generateResetKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rst_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

export default function ResetPasswordModal({
  user,
  establishmentId,
  onClose,
  onResetSuccess,
}: ResetPasswordModalProps) {
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const idempotencyKeyRef = React.useRef<string>(generateResetKey());

  if (!user) return null;

  async function handleConfirm() {
    if (!user || submitting) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await usersApi.resetPassword(user.id, {
        establishmentId,
        idempotencyKey: idempotencyKeyRef.current,
      });
      onResetSuccess({
        mode: 'reset',
        fullName: user.fullName,
        username: user.username,
        temporaryPassword: res.data.temporaryPassword,
        replayed: res.data.replayed,
      });
    } catch (err: unknown) {
      setErrorMsg(
        getHumanErrorMessage(
          err,
          'No fue posible restablecer la contraseña en este momento.',
        ),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={Boolean(user)}
      onClose={onClose}
      preventClose={submitting}
      title="Restablecer contraseña"
      description={`${user.fullName} (@${user.username})`}
      size="sm"
    >
      <div className="space-y-4">
        {errorMsg ? (
          <Alert variant="danger">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </Alert>
        ) : null}

        <Alert variant="info">
          <KeyRound className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Se generará una nueva contraseña temporal para{' '}
            <strong>{user.fullName}</strong>. Sus sesiones activas se cerrarán de
            inmediato y deberá definir una nueva contraseña al volver a ingresar.
          </span>
        </Alert>

        <div className="flex flex-col-reverse gap-2 border-t border-[var(--border-subtle)] pt-4 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            autoFocus
            onClick={onClose}
            disabled={submitting}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={submitting}
          >
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? 'Generando clave...' : 'Restablecer contraseña'}</span>
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}
