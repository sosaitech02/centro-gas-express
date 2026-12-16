'use client';

import * as React from 'react';
import { AlertCircle, Info } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ModalCancelButton, ModalDialog } from '@/components/ui/modal-dialog';
import { usersApi } from '@/lib/api/client';
import { getHumanErrorMessage } from '@/lib/api/error-messages';
import type {
  EstablishmentSummary,
  UpdateUserInput,
  UserListItem,
  UserRole,
} from '@/lib/api/types';

interface EditUserModalProps {
  user: UserListItem | null;
  currentUserId: string;
  establishmentId: string | null;
  establishments: EstablishmentSummary[];
  onClose: () => void;
  onUpdated: (updated: UserListItem) => void;
}

export default function EditUserModal({
  user,
  currentUserId,
  establishmentId,
  establishments,
  onClose,
  onUpdated,
}: EditUserModalProps) {
  const [fullName, setFullName] = React.useState(user?.fullName ?? '');
  const [email, setEmail] = React.useState(user?.email ?? '');
  const [role, setRole] = React.useState<UserRole>(user?.role ?? 'DRIVER');
  const [isActive, setIsActive] = React.useState<boolean>(user?.isActive ?? true);
  const [driverCode, setDriverCode] = React.useState(
    user?.driverProfile?.driverCode ?? '',
  );
  const [vehiclePlate, setVehiclePlate] = React.useState(
    user?.driverProfile?.vehiclePlate ?? '',
  );
  const [motoCapacity, setMotoCapacity] = React.useState(
    user?.driverProfile?.motoCylinderCapacity != null
      ? String(user.driverProfile.motoCylinderCapacity)
      : '',
  );
  const [selectedEstIds, setSelectedEstIds] = React.useState<string[]>(
    user?.establishments.map((e) => e.id) ??
      (establishmentId ? [establishmentId] : []),
  );

  const [formError, setFormError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  if (!user) return null;

  const isSelf = user.id === currentUserId;
  const showDriverFields = role === 'DRIVER';
  const showEstSelector = establishments.length > 1;

  const hasUnsavedChanges =
    fullName.trim() !== user.fullName ||
    (email.trim().toLowerCase() || null) !== (user.email ?? null) ||
    (!isSelf && role !== user.role) ||
    (!isSelf && isActive !== user.isActive) ||
    (showDriverFields &&
      (driverCode.trim().toUpperCase() !== (user.driverProfile?.driverCode ?? '') ||
        (vehiclePlate.trim().toUpperCase() || null) !==
          (user.driverProfile?.vehiclePlate ?? null) ||
        motoCapacity.trim() !==
          (user.driverProfile?.motoCylinderCapacity != null
            ? String(user.driverProfile.motoCylinderCapacity)
            : ''))) ||
    (showEstSelector &&
      [...user.establishments.map((e) => e.id)].sort().join(',') !==
        [...selectedEstIds].sort().join(','));

  function toggleEstablishment(estId: string) {
    setSelectedEstIds((prev) =>
      prev.includes(estId)
        ? prev.length > 1
          ? prev.filter((id) => id !== estId)
          : prev
        : [...prev, estId],
    );
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || submitting) return;

    setFormError(null);
    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (trimmedName.length < 2) {
      setFormError('Ingresa un nombre completo de al menos 2 caracteres.');
      return;
    }
    if (
      trimmedEmail.length > 0 &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)
    ) {
      setFormError('Ingresa un correo electrónico válido.');
      return;
    }

    const payload: UpdateUserInput = {};
    if (trimmedName !== user.fullName) {
      payload.fullName = trimmedName;
    }
    if ((trimmedEmail || null) !== (user.email ?? null)) {
      payload.email = trimmedEmail.length > 0 ? trimmedEmail : null;
    }
    if (!isSelf && role !== user.role) {
      payload.role = role;
    }
    if (!isSelf && isActive !== user.isActive) {
      payload.isActive = isActive;
    }

    if (showDriverFields) {
      const dp: NonNullable<UpdateUserInput['driverProfile']> = {};
      const nextCode = driverCode.trim().toUpperCase();
      const nextPlate = vehiclePlate.trim().toUpperCase();
      const nextCapStr = motoCapacity.trim();

      if (nextCapStr.length > 0) {
        const parsed = Number(nextCapStr);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 50) {
          setFormError('La capacidad de la moto debe ser un entero entre 1 y 50.');
          return;
        }
        if (parsed !== user.driverProfile?.motoCylinderCapacity) {
          dp.motoCylinderCapacity = parsed;
        }
      } else if (user.driverProfile?.motoCylinderCapacity != null) {
        dp.motoCylinderCapacity = null;
      }

      if (
        nextCode.length > 0 &&
        nextCode !== (user.driverProfile?.driverCode ?? '')
      ) {
        dp.driverCode = nextCode;
      }
      if ((nextPlate || null) !== (user.driverProfile?.vehiclePlate ?? null)) {
        dp.vehiclePlate = nextPlate.length > 0 ? nextPlate : null;
      }
      if (Object.keys(dp).length > 0) {
        payload.driverProfile = dp;
      }
    }

    if (showEstSelector) {
      const prevSorted = [...user.establishments.map((e) => e.id)].sort().join(',');
      const nextSorted = [...selectedEstIds].sort().join(',');
      if (prevSorted !== nextSorted) {
        payload.establishmentIds = selectedEstIds;
      }
    }

    if (Object.keys(payload).length === 0) {
      setFormError('Realiza al menos un cambio antes de guardar.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await usersApi.update(user.id, payload, { establishmentId });
      onUpdated(res.data);
    } catch (err: unknown) {
      setFormError(
        getHumanErrorMessage(
          err,
          'No fue posible guardar los cambios del usuario.',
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
      hasUnsavedChanges={hasUnsavedChanges}
      title="Editar usuario"
      description={`Cuenta @${user.username}`}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {formError ? (
          <Alert variant="danger">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </Alert>
        ) : null}

        {isSelf ? (
          <Alert variant="info">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Estás editando tu propia cuenta. Por seguridad no puedes cambiar tu
              rol ni desactivar tu acceso.
            </span>
          </Alert>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="edit-full-name">
            Nombre completo <span className="text-[var(--destructive)]">*</span>
          </Label>
          <Input
            id="edit-full-name"
            name="fullName"
            autoFocus
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            disabled={submitting}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-email">Correo electrónico</Label>
          <Input
            id="edit-email"
            name="email"
            type="email"
            placeholder="Sin correo registrado"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={submitting}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="edit-role">Rol operativo</Label>
            <select
              id="edit-role"
              name="role"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              disabled={submitting || isSelf}
              className="flex h-10 w-full rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] transition-colors focus-visible:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:bg-[#efefed] disabled:text-[var(--muted-foreground)]"
            >
              <option value="GENERAL_ADMIN">Administrador General</option>
              <option value="ACCOUNTING">Contabilidad</option>
              <option value="DRIVER">Motorizado</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-status">Estado de cuenta</Label>
            <select
              id="edit-status"
              name="isActive"
              value={isActive ? 'active' : 'inactive'}
              onChange={(e) => setIsActive(e.target.value === 'active')}
              disabled={submitting || isSelf}
              className="flex h-10 w-full rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] transition-colors focus-visible:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:bg-[#efefed] disabled:text-[var(--muted-foreground)]"
            >
              <option value="active">Activa</option>
              <option value="inactive">Inactiva</option>
            </select>
          </div>
        </div>

        {!isSelf && role !== user.role ? (
          <Alert variant="warning">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Al cambiar el rol, las sesiones activas de este usuario se cerrarán
              inmediatamente para aplicar los nuevos permisos.
            </span>
          </Alert>
        ) : null}

        {showDriverFields ? (
          <fieldset className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
            <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Perfil de motorizado
            </legend>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="edit-driver-code">Código</Label>
                <Input
                  id="edit-driver-code"
                  value={driverCode}
                  onChange={(e) => setDriverCode(e.target.value)}
                  placeholder="Automático"
                  disabled={submitting}
                  className="cge-num uppercase"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-vehicle-plate">Placa</Label>
                <Input
                  id="edit-vehicle-plate"
                  value={vehiclePlate}
                  onChange={(e) => setVehiclePlate(e.target.value)}
                  placeholder="Sin placa"
                  disabled={submitting}
                  className="cge-num uppercase"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-moto-capacity">Capacidad (cil.)</Label>
                <Input
                  id="edit-moto-capacity"
                  inputMode="numeric"
                  value={motoCapacity}
                  onChange={(e) => setMotoCapacity(e.target.value)}
                  placeholder="Ej. 6"
                  disabled={submitting}
                  className="cge-num"
                />
              </div>
            </div>
          </fieldset>
        ) : null}

        {showEstSelector ? (
          <fieldset className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5">
            <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Establecimientos autorizados
            </legend>
            <div className="space-y-2">
              {establishments.map((est) => (
                <label
                  key={est.id}
                  className="flex cursor-pointer items-center gap-2.5 text-sm text-[var(--foreground)]"
                >
                  <input
                    type="checkbox"
                    checked={selectedEstIds.includes(est.id)}
                    onChange={() => toggleEstablishment(est.id)}
                    disabled={submitting}
                    className="h-4 w-4 rounded border-[var(--input)] accent-[var(--primary)]"
                  />
                  <span>{est.name}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}

        <div className="flex flex-col-reverse gap-2 border-t border-[var(--border-subtle)] pt-4 sm:flex-row sm:justify-end">
          <ModalCancelButton disabled={submitting}>Cancelar</ModalCancelButton>
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Guardando...' : 'Guardar cambios'}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}
