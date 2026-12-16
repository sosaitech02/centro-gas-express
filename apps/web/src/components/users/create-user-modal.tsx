'use client';

import * as React from 'react';
import { AlertCircle, Info } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ModalDialog } from '@/components/ui/modal-dialog';
import { usersApi } from '@/lib/api/client';
import { getHumanErrorMessage } from '@/lib/api/error-messages';
import type {
  CreateUserInput,
  EstablishmentSummary,
  UserRole,
} from '@/lib/api/types';
import type { TemporaryPasswordOutcome } from './temporary-password-modal';

interface CreateUserModalProps {
  open: boolean;
  actorRole: UserRole;
  establishmentId: string | null;
  establishments: EstablishmentSummary[];
  onClose: () => void;
  onSuccess: (outcome: TemporaryPasswordOutcome) => void;
}

interface FieldErrors {
  fullName?: string;
  username?: string;
  email?: string;
  driverCode?: string;
  motoCylinderCapacity?: string;
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `usr_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

export default function CreateUserModal({
  open,
  actorRole,
  establishmentId,
  establishments,
  onClose,
  onSuccess,
}: CreateUserModalProps) {
  const isAccounting = actorRole === 'ACCOUNTING';

  const [fullName, setFullName] = React.useState('');
  const [username, setUsername] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [role, setRole] = React.useState<UserRole>(
    isAccounting ? 'DRIVER' : 'DRIVER',
  );
  const [driverCode, setDriverCode] = React.useState('');
  const [vehiclePlate, setVehiclePlate] = React.useState('');
  const [motoCapacity, setMotoCapacity] = React.useState('');
  const [selectedEstIds, setSelectedEstIds] = React.useState<string[]>(
    establishmentId ? [establishmentId] : [],
  );

  const [fieldErrors, setFieldErrors] = React.useState<FieldErrors>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  // Clave estable por intento lógico del formulario (nunca se auto-reintenta)
  const idempotencyKeyRef = React.useRef<string>(generateIdempotencyKey());

  const effectiveRole: UserRole = isAccounting ? 'DRIVER' : role;
  const showDriverFields = effectiveRole === 'DRIVER';
  const showEstSelector = !isAccounting && establishments.length > 1;

  function validate(): FieldErrors {
    const errors: FieldErrors = {};
    const trimmedName = fullName.trim();
    const trimmedUsername = username.trim().toLowerCase();
    const trimmedEmail = email.trim();

    if (trimmedName.length < 2) {
      errors.fullName = 'Ingresa el nombre completo (mínimo 2 caracteres).';
    }
    if (trimmedUsername.length < 3) {
      errors.username = 'Ingresa un nombre de usuario de al menos 3 caracteres.';
    } else if (!/^[a-zA-Z0-9._-]+$/.test(trimmedUsername)) {
      errors.username =
        'Usa solo letras, números, puntos, guiones o guion bajo (sin espacios).';
    }
    if (
      trimmedEmail.length > 0 &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)
    ) {
      errors.email = 'Ingresa un correo electrónico válido.';
    }
    if (showDriverFields) {
      const trimmedCode = driverCode.trim();
      if (trimmedCode.length > 0 && trimmedCode.length < 2) {
        errors.driverCode = 'El código debe tener al menos 2 caracteres.';
      }
      if (motoCapacity.trim().length > 0) {
        const parsed = Number(motoCapacity.trim());
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 50) {
          errors.motoCylinderCapacity =
            'Ingresa un número entero entre 1 y 50 cilindros.';
        }
      }
    }

    return errors;
  }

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
    if (submitting) return;

    setFormError(null);
    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const payload: CreateUserInput = {
      fullName: fullName.trim(),
      username: username.trim().toLowerCase(),
      role: effectiveRole,
    };

    if (email.trim().length > 0) {
      payload.email = email.trim().toLowerCase();
    }

    if (showDriverFields) {
      const dp: NonNullable<CreateUserInput['driverProfile']> = {};
      if (driverCode.trim().length > 0) {
        dp.driverCode = driverCode.trim().toUpperCase();
      }
      if (vehiclePlate.trim().length > 0) {
        dp.vehiclePlate = vehiclePlate.trim().toUpperCase();
      }
      if (motoCapacity.trim().length > 0) {
        dp.motoCylinderCapacity = Number(motoCapacity.trim());
      }
      if (Object.keys(dp).length > 0) {
        payload.driverProfile = dp;
      }
    }

    if (showEstSelector && selectedEstIds.length > 0) {
      payload.establishmentIds = selectedEstIds;
    }

    setSubmitting(true);
    try {
      const res = await usersApi.create(payload, {
        establishmentId,
        idempotencyKey: idempotencyKeyRef.current,
      });

      onSuccess({
        mode: 'create',
        fullName: res.data.user.fullName,
        username: res.data.user.username,
        temporaryPassword: res.data.temporaryPassword,
        replayed: res.data.replayed,
      });
    } catch (err: unknown) {
      setFormError(
        getHumanErrorMessage(
          err,
          'No fue posible registrar el usuario. Revisa los datos e intenta nuevamente.',
        ),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      preventClose={submitting}
      title={isAccounting ? 'Registrar nuevo motorizado' : 'Crear nuevo usuario'}
      description={
        isAccounting
          ? 'La nueva cuenta quedará activa como Motorizado y solicitará cambio de contraseña en el primer acceso.'
          : 'Define los datos de acceso y el rol operativo. El sistema generará una contraseña temporal de un solo uso.'
      }
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {formError ? (
          <Alert variant="danger">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </Alert>
        ) : null}

        {isAccounting ? (
          <Alert variant="info">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <strong>Rol asignado: Motorizado.</strong> Tu perfil está autorizado
              para registrar cuentas de repartidores en este establecimiento.
            </span>
          </Alert>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="create-full-name">
            Nombre completo <span className="text-[var(--destructive)]">*</span>
          </Label>
          <Input
            id="create-full-name"
            name="fullName"
            autoFocus
            placeholder="Ej. Carlos Mendoza"
            value={fullName}
            onChange={(e) => {
              setFullName(e.target.value);
              if (fieldErrors.fullName) {
                setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
              }
            }}
            aria-invalid={Boolean(fieldErrors.fullName)}
            aria-describedby={fieldErrors.fullName ? 'create-full-name-error' : undefined}
            disabled={submitting}
            required
          />
          {fieldErrors.fullName ? (
            <p id="create-full-name-error" className="text-xs text-[var(--destructive)]">
              {fieldErrors.fullName}
            </p>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="create-username">
              Nombre de usuario <span className="text-[var(--destructive)]">*</span>
            </Label>
            <Input
              id="create-username"
              name="username"
              autoCapitalize="none"
              autoCorrect="off"
              placeholder="Ej. c.mendoza"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                if (fieldErrors.username) {
                  setFieldErrors((prev) => ({ ...prev, username: undefined }));
                }
              }}
              aria-invalid={Boolean(fieldErrors.username)}
              aria-describedby={fieldErrors.username ? 'create-username-error' : undefined}
              disabled={submitting}
              required
            />
            {fieldErrors.username ? (
              <p id="create-username-error" className="text-xs text-[var(--destructive)]">
                {fieldErrors.username}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="create-email">Correo electrónico (opcional)</Label>
            <Input
              id="create-email"
              name="email"
              type="email"
              placeholder="usuario@centrogas.ni"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) {
                  setFieldErrors((prev) => ({ ...prev, email: undefined }));
                }
              }}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? 'create-email-error' : undefined}
              disabled={submitting}
            />
            {fieldErrors.email ? (
              <p id="create-email-error" className="text-xs text-[var(--destructive)]">
                {fieldErrors.email}
              </p>
            ) : null}
          </div>
        </div>

        {/* Regla estricta RBAC: el selector de rol NO existe en el DOM para ACCOUNTING */}
        {!isAccounting ? (
          <div className="space-y-1.5">
            <Label htmlFor="create-role">
              Rol operativo <span className="text-[var(--destructive)]">*</span>
            </Label>
            <select
              id="create-role"
              name="role"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              disabled={submitting}
              className="flex h-10 w-full rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] transition-colors focus-visible:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:bg-[#efefed]"
            >
              <option value="DRIVER">Motorizado</option>
              <option value="ACCOUNTING">Contabilidad</option>
              <option value="GENERAL_ADMIN">Administrador General</option>
            </select>
          </div>
        ) : null}

        {showDriverFields ? (
          <fieldset className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
            <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Datos de motorizado (opcionales)
            </legend>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="create-driver-code">Código</Label>
                <Input
                  id="create-driver-code"
                  name="driverCode"
                  placeholder="Automático"
                  value={driverCode}
                  onChange={(e) => {
                    setDriverCode(e.target.value);
                    if (fieldErrors.driverCode) {
                      setFieldErrors((prev) => ({ ...prev, driverCode: undefined }));
                    }
                  }}
                  aria-invalid={Boolean(fieldErrors.driverCode)}
                  disabled={submitting}
                  className="cge-num uppercase"
                />
                {fieldErrors.driverCode ? (
                  <p className="text-xs text-[var(--destructive)]">
                    {fieldErrors.driverCode}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="create-vehicle-plate">Placa</Label>
                <Input
                  id="create-vehicle-plate"
                  name="vehiclePlate"
                  placeholder="Ej. LE-12345"
                  value={vehiclePlate}
                  onChange={(e) => setVehiclePlate(e.target.value)}
                  disabled={submitting}
                  className="cge-num uppercase"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="create-moto-capacity">Capacidad (cil.)</Label>
                <Input
                  id="create-moto-capacity"
                  name="motoCylinderCapacity"
                  inputMode="numeric"
                  placeholder="Ej. 6"
                  value={motoCapacity}
                  onChange={(e) => {
                    setMotoCapacity(e.target.value);
                    if (fieldErrors.motoCylinderCapacity) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        motoCylinderCapacity: undefined,
                      }));
                    }
                  }}
                  aria-invalid={Boolean(fieldErrors.motoCylinderCapacity)}
                  disabled={submitting}
                  className="cge-num"
                />
                {fieldErrors.motoCylinderCapacity ? (
                  <p className="text-xs text-[var(--destructive)]">
                    {fieldErrors.motoCylinderCapacity}
                  </p>
                ) : null}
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
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={submitting}
          >
            Cancelar
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting
              ? 'Registrando...'
              : isAccounting
                ? 'Registrar motorizado'
                : 'Crear usuario'}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}
