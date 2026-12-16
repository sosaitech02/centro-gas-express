'use client';

import * as React from 'react';
import { AlertCircle, UserX } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { ModalDialog } from '@/components/ui/modal-dialog';
import { usersApi } from '@/lib/api/client';
import { getHumanErrorMessage } from '@/lib/api/error-messages';
import type { UserListItem } from '@/lib/api/types';

interface DeactivateUserModalProps {
  user: UserListItem | null;
  establishmentId: string | null;
  onClose: () => void;
  onDeactivated: (updated: UserListItem) => void;
}

export default function DeactivateUserModal({
  user,
  establishmentId,
  onClose,
  onDeactivated,
}: DeactivateUserModalProps) {
  const [reason, setReason] = React.useState('');
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  if (!user) return null;

  async function handleConfirm(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || submitting) return;

    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await usersApi.deactivate(
        user.id,
        reason.trim().length > 0 ? { reason: reason.trim() } : {},
        { establishmentId },
      );
      onDeactivated(res.data);
    } catch (err: unknown) {
      setErrorMsg(
        getHumanErrorMessage(
          err,
          'No fue posible desactivar la cuenta en este momento.',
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
      title="Desactivar cuenta de usuario"
      description={`${user.fullName} (@${user.username})`}
      size="sm"
    >
      <form onSubmit={handleConfirm} className="space-y-4">
        {errorMsg ? (
          <Alert variant="danger">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </Alert>
        ) : null}

        <Alert variant="warning">
          <UserX className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Al desactivar a <strong>{user.fullName}</strong>, sus sesiones activas
            se cerrarán de inmediato y no podrá ingresar al sistema hasta que un
            administrador reactive su cuenta. Su historial de operaciones se
            conservará intacto.
          </span>
        </Alert>

        <div className="space-y-1.5">
          <Label htmlFor="deactivate-reason">Motivo (opcional)</Label>
          <textarea
            id="deactivate-reason"
            rows={3}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={submitting}
            placeholder="Ej. Fin de contrato o cambio de turno"
            className="w-full rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus-visible:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:bg-[#efefed]"
          />
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-[var(--border-subtle)] pt-4 sm:flex-row sm:justify-end">
          {/* Acción segura recibe foco inicial (modern-web-guidance: dialog) */}
          <Button
            type="button"
            variant="outline"
            autoFocus
            onClick={onClose}
            disabled={submitting}
          >
            Cancelar
          </Button>
          <Button type="submit" variant="critical" disabled={submitting}>
            <UserX className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? 'Desactivando...' : 'Desactivar cuenta'}</span>
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}
