'use client';

import * as React from 'react';
import {
  AlertTriangle,
  Building2,
  MapPin,
  Phone,
  Plus,
  Star,
  Trash2,
  UserX,
} from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ModalCancelButton, ModalDialog } from '@/components/ui/modal-dialog';
import {
  createClientIdempotencyKey,
  customersApi,
  locationsApi,
} from '@/lib/api/client';
import { getHumanErrorMessage, isAbortError } from '@/lib/api/error-messages';
import type {
  CustomerDetailItem,
  CustomerItem,
  LocationItem,
  PhoneType,
} from '@/lib/api/types';
import { formatOperationalDateTime } from '@/lib/format/dates';

const selectClass =
  'h-10 w-full rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 text-sm text-[var(--foreground)] focus-visible:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]';

const textareaClass =
  'w-full rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus-visible:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]';

const PHONE_TYPE_LABELS: Record<PhoneType, string> = {
  MOBILE: 'Móvil',
  LANDLINE: 'Fijo',
  OTHER: 'Otro',
};

const ROLE_OPTIONS = [
  'TITULAR',
  'FAMILIAR',
  'ENCARGADO',
  'INQUILINO',
  'OTRO',
] as const;

interface PhoneDraftRow {
  localId: string;
  rawPhone: string;
  phoneType: PhoneType;
  isPrimary: boolean;
}

interface LocationLinkDraftRow {
  localId: string;
  locationId: string;
  roleInLocation: string;
  operationalAlias: string;
  isPrimary: boolean;
}

function normalizePhonePreview(raw: string): string | null {
  const compact = raw.trim().replace(/[\s().-]/g, '');
  const m = /^(?:\+?505)?(\d{8})$/.exec(compact);
  return m ? m[1] : null;
}

export function formatNiPhoneDisplay(normalized: string): string {
  if (/^\d{8}$/.test(normalized)) {
    return `${normalized.slice(0, 4)}-${normalized.slice(4)}`;
  }
  return normalized;
}

// ============================================================================
// Modal Crear / Editar Cliente (SCR-07)
// ============================================================================

interface CustomerFormModalProps {
  open: boolean;
  customer: CustomerItem | null;
  establishmentId: string | null;
  onClose: () => void;
  onSaved: (saved: CustomerItem, isEdit: boolean) => void;
}

export function CustomerFormModal({
  open,
  customer,
  establishmentId,
  onClose,
  onSaved,
}: CustomerFormModalProps) {
  const isEdit = customer !== null;
  const nameInputId = React.useId();
  const notesInputId = React.useId();
  const errorAlertId = React.useId();

  const [fullName, setFullName] = React.useState('');
  const [notes, setNotes] = React.useState('');
  const [phones, setPhones] = React.useState<PhoneDraftRow[]>([]);
  const [links, setLinks] = React.useState<LocationLinkDraftRow[]>([]);
  const [availableLocations, setAvailableLocations] = React.useState<LocationItem[]>(
    [],
  );
  const [loadingLocations, setLoadingLocations] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [initialSnapshot, setInitialSnapshot] = React.useState('');
  const idempotencyKeyRef = React.useRef<string | null>(null);

  const serializeDraft = React.useCallback(
    (
      nextName: string,
      nextNotes: string,
      nextPhones: PhoneDraftRow[],
      nextLinks: LocationLinkDraftRow[],
    ) =>
      JSON.stringify({
        fullName: nextName,
        notes: nextNotes,
        phones: nextPhones.map((p) => ({
          rawPhone: p.rawPhone,
          phoneType: p.phoneType,
          isPrimary: p.isPrimary,
        })),
        links: nextLinks.map((l) => ({
          locationId: l.locationId,
          roleInLocation: l.roleInLocation,
          operationalAlias: l.operationalAlias,
          isPrimary: l.isPrimary,
        })),
      }),
    [],
  );

  React.useEffect(() => {
    if (!open) {
      setInitialSnapshot('');
      return;
    }
    setError(null);
    idempotencyKeyRef.current = createClientIdempotencyKey('cust-create');

    if (customer) {
      const nextName = customer.fullName;
      const nextNotes = customer.notes ?? '';
      const nextPhones: PhoneDraftRow[] =
        customer.phones.length > 0
          ? customer.phones.map((p, i) => ({
              localId: p.id || `p-${i}`,
              rawPhone: formatNiPhoneDisplay(p.normalizedPhone),
              phoneType: p.phoneType,
              isPrimary: p.isPrimary,
            }))
          : [
              {
                localId: 'p-0',
                rawPhone: '',
                phoneType: 'MOBILE',
                isPrimary: true,
              },
            ];
      const nextLinks: LocationLinkDraftRow[] = customer.locations
        .filter((l) => l.locationStatus === 'ACTIVE')
        .map((l, i) => ({
          localId: l.linkId || `l-${i}`,
          locationId: l.locationId,
          roleInLocation: l.roleInLocation,
          operationalAlias: l.operationalAlias ?? '',
          isPrimary: l.isPrimary,
        }));
      setFullName(nextName);
      setNotes(nextNotes);
      setPhones(nextPhones);
      setLinks(nextLinks);
      setInitialSnapshot(serializeDraft(nextName, nextNotes, nextPhones, nextLinks));
    } else {
      const nextPhones: PhoneDraftRow[] = [
        {
          localId: 'p-init',
          rawPhone: '',
          phoneType: 'MOBILE',
          isPrimary: true,
        },
      ];
      setFullName('');
      setNotes('');
      setPhones(nextPhones);
      setLinks([]);
      setInitialSnapshot(serializeDraft('', '', nextPhones, []));
    }
  }, [open, customer, serializeDraft]);

  const hasUnsavedChanges = React.useMemo(() => {
    if (!open || !initialSnapshot) return false;
    return serializeDraft(fullName, notes, phones, links) !== initialSnapshot;
  }, [open, initialSnapshot, fullName, notes, phones, links, serializeDraft]);

  React.useEffect(() => {
    if (!open || !establishmentId) return;
    const controller = new AbortController();
    setLoadingLocations(true);
    locationsApi
      .list(
        { status: 'ACTIVE', limit: 100, sortOrder: 'desc' },
        { establishmentId, signal: controller.signal },
      )
      .then((res) => {
        setAvailableLocations(res.data);
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
      })
      .finally(() => {
        setLoadingLocations(false);
      });
    return () => controller.abort();
  }, [open, establishmentId]);

  function addPhoneRow() {
    setPhones((prev) => [
      ...prev,
      {
        localId: `p-${Date.now()}-${prev.length}`,
        rawPhone: '',
        phoneType: 'MOBILE',
        isPrimary: prev.length === 0,
      },
    ]);
  }

  function updatePhoneRow(localId: string, patch: Partial<PhoneDraftRow>) {
    setPhones((prev) =>
      prev.map((row) => {
        if (patch.isPrimary === true) {
          return row.localId === localId
            ? { ...row, ...patch, isPrimary: true }
            : { ...row, isPrimary: false };
        }
        return row.localId === localId ? { ...row, ...patch } : row;
      }),
    );
  }

  function removePhoneRow(localId: string) {
    setPhones((prev) => {
      const next = prev.filter((r) => r.localId !== localId);
      if (next.length > 0 && !next.some((r) => r.isPrimary)) {
        next[0] = { ...next[0], isPrimary: true };
      }
      return next;
    });
  }

  function addLocationRow() {
    setLinks((prev) => [
      ...prev,
      {
        localId: `l-${Date.now()}-${prev.length}`,
        locationId: '',
        roleInLocation: 'TITULAR',
        operationalAlias: '',
        isPrimary: prev.length === 0,
      },
    ]);
  }

  function updateLocationRow(
    localId: string,
    patch: Partial<LocationLinkDraftRow>,
  ) {
    setLinks((prev) =>
      prev.map((row) => {
        if (patch.isPrimary === true) {
          return row.localId === localId
            ? { ...row, ...patch, isPrimary: true }
            : { ...row, isPrimary: false };
        }
        return row.localId === localId ? { ...row, ...patch } : row;
      }),
    );
  }

  function removeLocationRow(localId: string) {
    setLinks((prev) => {
      const next = prev.filter((r) => r.localId !== localId);
      if (next.length > 0 && !next.some((r) => r.isPrimary)) {
        next[0] = { ...next[0], isPrimary: true };
      }
      return next;
    });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!establishmentId) return;

    const cleanName = fullName.trim();
    if (!cleanName) {
      setError('Ingresa el nombre completo del cliente.');
      return;
    }

    // Validar teléfonos no vacíos
    const nonEmptyPhones = phones.filter((p) => p.rawPhone.trim().length > 0);
    const seenPhones = new Set<string>();
    for (const p of nonEmptyPhones) {
      const norm = normalizePhonePreview(p.rawPhone);
      if (!norm) {
        setError(
          `El teléfono "${p.rawPhone}" no tiene un formato válido de 8 dígitos en Nicaragua.`,
        );
        return;
      }
      if (seenPhones.has(norm)) {
        setError(`El teléfono ${formatNiPhoneDisplay(norm)} está repetido.`);
        return;
      }
      seenPhones.add(norm);
    }

    // Validar ubicaciones seleccionadas sin duplicar
    const nonEmptyLinks = links.filter((l) => l.locationId.trim().length > 0);
    const seenLocs = new Set<string>();
    for (const l of nonEmptyLinks) {
      if (seenLocs.has(l.locationId)) {
        setError('No puedes asociar la misma ubicación dos veces al mismo cliente.');
        return;
      }
      seenLocs.add(l.locationId);
    }

    const phonePayload = nonEmptyPhones.map((p, idx) => ({
      rawPhone: p.rawPhone.trim(),
      phoneType: p.phoneType,
      isPrimary: nonEmptyPhones.some((row) => row.isPrimary)
        ? p.isPrimary
        : idx === 0,
    }));

    const linkPayload = nonEmptyLinks.map((l, idx) => ({
      locationId: l.locationId,
      roleInLocation: l.roleInLocation.trim() || 'TITULAR',
      operationalAlias: l.operationalAlias.trim() || null,
      isPrimary: nonEmptyLinks.some((row) => row.isPrimary)
        ? l.isPrimary
        : idx === 0,
    }));

    setSubmitting(true);
    setError(null);
    try {
      if (isEdit && customer) {
        const res = await customersApi.update(
          customer.id,
          {
            fullName: cleanName,
            notes: notes.trim() || null,
            phones: phonePayload,
            locations: linkPayload,
          },
          { establishmentId },
        );
        onSaved(res.data, true);
      } else {
        const res = await customersApi.create(
          {
            fullName: cleanName,
            notes: notes.trim() || null,
            phones: phonePayload,
            locations: linkPayload,
          },
          {
            establishmentId,
            idempotencyKey:
              idempotencyKeyRef.current ?? createClientIdempotencyKey('cust-create'),
          },
        );
        onSaved(res.data, false);
      }
    } catch (err: unknown) {
      setError(getHumanErrorMessage(err));
      // Renovar clave si falló por validación para permitir corregir y reenviar
      idempotencyKeyRef.current = createClientIdempotencyKey('cust-create');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={isEdit ? `Editar cliente · ${customer.customerCode}` : 'Registrar nuevo cliente'}
      description="Administra los datos de contacto, teléfonos y domicilios asociados dentro de este establecimiento."
      size="lg"
      preventClose={submitting}
      hasUnsavedChanges={hasUnsavedChanges}
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        {error ? (
          <Alert id={errorAlertId} variant="danger" className="text-xs">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </Alert>
        ) : null}

        {/* Datos generales */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor={nameInputId}>
              Nombre completo <span className="text-[var(--destructive)]">*</span>
            </Label>
            <Input
              id={nameInputId}
              name="fullName"
              autoComplete="name"
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Ej. María Elena López"
              required
              maxLength={160}
              aria-invalid={Boolean(error && !fullName.trim())}
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor={notesInputId}>Notas operativas (opcional)</Label>
            <textarea
              id={notesInputId}
              name="notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Prefiere llamadas en la mañana o timbre en portón lateral"
              maxLength={1000}
              className={textareaClass}
            />
          </div>
        </div>

        {/* Teléfonos múltiples */}
        <fieldset className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <legend className="flex items-center gap-1.5 text-sm font-semibold text-[var(--foreground)]">
              <Phone className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
              Teléfonos de contacto (8 dígitos NI)
            </legend>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addPhoneRow}
              disabled={phones.length >= 10}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Agregar teléfono
            </Button>
          </div>
          <p className="text-xs text-[var(--muted-foreground)]">
            Acepta 8 dígitos, espacios, guiones o prefijo +505. Si el número pertenece a otro cliente, el sistema mostrará una advertencia sin bloquear el registro.
          </p>

          <div className="space-y-2.5">
            {phones.map((row, idx) => (
              <div
                key={row.localId}
                className="grid gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--card)] p-2.5 sm:grid-cols-[1fr_120px_auto_auto]"
              >
                <div>
                  <Label
                    htmlFor={`phone-raw-${row.localId}`}
                    className="sr-only"
                  >
                    Teléfono #{idx + 1}
                  </Label>
                  <Input
                    id={`phone-raw-${row.localId}`}
                    name={`phone_${idx}`}
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={row.rawPhone}
                    onChange={(e) => {
                      updatePhoneRow(row.localId, { rawPhone: e.target.value });
                      if (error) setError(null);
                    }}
                    placeholder="Ej. +505 8888-1234"
                    className="cge-num"
                  />
                </div>
                <div>
                  <Label
                    htmlFor={`phone-type-${row.localId}`}
                    className="sr-only"
                  >
                    Tipo de teléfono #{idx + 1}
                  </Label>
                  <select
                    id={`phone-type-${row.localId}`}
                    value={row.phoneType}
                    onChange={(e) =>
                      updatePhoneRow(row.localId, {
                        phoneType: e.target.value as PhoneType,
                      })
                    }
                    className={selectClass}
                  >
                    {(Object.keys(PHONE_TYPE_LABELS) as PhoneType[]).map((t) => (
                      <option key={t} value={t}>
                        {PHONE_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <Button
                  type="button"
                  variant={row.isPrimary ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => updatePhoneRow(row.localId, { isPrimary: true })}
                  aria-pressed={row.isPrimary}
                  className="h-10"
                >
                  <Star className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{row.isPrimary ? 'Principal' : 'Marcar'}</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => removePhoneRow(row.localId)}
                  disabled={phones.length <= 1}
                  aria-label={`Quitar teléfono ${idx + 1}`}
                  className="h-10 text-[var(--text-secondary)]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            ))}
          </div>
        </fieldset>

        {/* Asociaciones de ubicaciones */}
        <fieldset className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <legend className="flex items-center gap-1.5 text-sm font-semibold text-[var(--foreground)]">
              <MapPin className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
              Ubicaciones asociadas
            </legend>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addLocationRow}
              disabled={links.length >= 20 || availableLocations.length === 0}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Asociar ubicación
            </Button>
          </div>

          {loadingLocations ? (
            <p className="text-xs text-[var(--muted-foreground)]">
              Cargando ubicaciones activas del establecimiento...
            </p>
          ) : availableLocations.length === 0 ? (
            <p className="text-xs text-[var(--muted-foreground)]">
              Aún no hay ubicaciones activas registradas. Puedes crear el cliente y vincular su domicilio después desde Ubicaciones.
            </p>
          ) : links.length === 0 ? (
            <p className="text-xs text-[var(--muted-foreground)]">
              Sin ubicaciones vinculadas todavía. Usa «Asociar ubicación» para conectar un domicilio existente (con rol y alias).
            </p>
          ) : (
            <div className="space-y-2.5">
              {links.map((link, idx) => (
                <div
                  key={link.localId}
                  className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--card)] p-3"
                >
                  <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                    <div>
                      <Label
                        htmlFor={`link-loc-${link.localId}`}
                        className="mb-1 block text-xs"
                      >
                        Ubicación #{idx + 1}
                      </Label>
                      <select
                        id={`link-loc-${link.localId}`}
                        value={link.locationId}
                        onChange={(e) =>
                          updateLocationRow(link.localId, {
                            locationId: e.target.value,
                          })
                        }
                        className={selectClass}
                      >
                        <option value="">Selecciona una ubicación activa...</option>
                        {availableLocations.map((loc) => (
                          <option key={loc.id} value={loc.id}>
                            {loc.locationCode} ·{' '}
                            {loc.neighborhood ? `${loc.neighborhood.name} — ` : ''}
                            {loc.primaryAddress}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-end gap-1.5">
                      <Button
                        type="button"
                        variant={link.isPrimary ? 'default' : 'outline'}
                        size="sm"
                        onClick={() =>
                          updateLocationRow(link.localId, { isPrimary: true })
                        }
                        aria-pressed={link.isPrimary}
                        className="h-10"
                      >
                        <Star className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{link.isPrimary ? 'Principal' : 'Marcar'}</span>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => removeLocationRow(link.localId)}
                        aria-label={`Desvincular ubicación ${idx + 1}`}
                        className="h-10 text-[var(--text-secondary)]"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <Label
                        htmlFor={`link-role-${link.localId}`}
                        className="mb-1 block text-xs"
                      >
                        Rol en el domicilio
                      </Label>
                      <select
                        id={`link-role-${link.localId}`}
                        value={link.roleInLocation}
                        onChange={(e) =>
                          updateLocationRow(link.localId, {
                            roleInLocation: e.target.value,
                          })
                        }
                        className={selectClass}
                      >
                        {ROLE_OPTIONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <Label
                        htmlFor={`link-alias-${link.localId}`}
                        className="mb-1 block text-xs"
                      >
                        Alias operativo (opcional)
                      </Label>
                      <Input
                        id={`link-alias-${link.localId}`}
                        value={link.operationalAlias}
                        onChange={(e) =>
                          updateLocationRow(link.localId, {
                            operationalAlias: e.target.value,
                          })
                        }
                        placeholder="Ej. Casa principal, Pulpería"
                        maxLength={120}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </fieldset>

        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton disabled={submitting}>Cancelar</ModalCancelButton>
          <Button type="submit" disabled={submitting}>
            {submitting
              ? 'Guardando...'
              : isEdit
                ? 'Guardar cambios'
                : 'Registrar cliente'}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}

// ============================================================================
// Modal Detalle de Cliente (SCR-07)
// ============================================================================

interface CustomerDetailModalProps {
  open: boolean;
  customerId: string | null;
  establishmentId: string | null;
  onClose: () => void;
  onEdit: (customer: CustomerItem) => void;
}

export function CustomerDetailModal({
  open,
  customerId,
  establishmentId,
  onClose,
  onEdit,
}: CustomerDetailModalProps) {
  const [detail, setDetail] = React.useState<CustomerDetailItem | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open || !customerId || !establishmentId) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    customersApi
      .getById(customerId, { establishmentId, signal: controller.signal })
      .then((res) => setDetail(res.data))
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setError(getHumanErrorMessage(err));
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [open, customerId, establishmentId]);

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={detail ? `${detail.fullName} · ${detail.customerCode}` : 'Detalle de cliente'}
      description="Teléfonos registrados, domicilios asociados (dirección principal y referencias separadas) e historial operativo."
      size="lg"
    >
      {loading ? (
        <p className="py-6 text-sm text-[var(--muted-foreground)]">
          Cargando expediente del cliente...
        </p>
      ) : error ? (
        <Alert variant="danger" className="text-xs">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </Alert>
      ) : detail ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={detail.isActive ? 'success' : 'neutral'}>
                {detail.isActive ? 'Activo' : 'Inactivo'}
              </Badge>
              <span className="cge-num text-xs text-[var(--muted-foreground)]">
                Creado {formatOperationalDateTime(detail.createdAt)}
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                onClose();
                onEdit(detail);
              }}
            >
              Editar cliente
            </Button>
          </div>

          {detail.sharedPhoneWarning ? (
            <Alert variant="warning" className="text-xs">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-semibold">Teléfono compartido detectado</p>
                {detail.sharedPhoneMatches.map((m) => (
                  <p key={m.normalizedPhone}>
                    <span className="cge-num font-semibold">
                      {formatNiPhoneDisplay(m.normalizedPhone)}
                    </span>{' '}
                    también está asociado a:{' '}
                    {m.otherCustomers
                      .map((c) => `${c.fullName} (${c.customerCode})`)
                      .join(', ')}
                    .
                  </p>
                ))}
              </div>
            </Alert>
          ) : null}

          {detail.notes ? (
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3 text-sm text-[var(--text-secondary)]">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                Notas
              </p>
              <p>{detail.notes}</p>
            </div>
          ) : null}

          <section className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
              Teléfonos ({detail.phones.length})
            </h2>
            {detail.phones.length === 0 ? (
              <p className="text-xs text-[var(--muted-foreground)]">
                Sin teléfonos activos registrados.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {detail.phones.map((p) => (
                  <div
                    key={p.id}
                    className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-sm"
                  >
                    <span className="cge-num font-semibold text-[var(--foreground)]">
                      {formatNiPhoneDisplay(p.normalizedPhone)}
                    </span>
                    <span className="text-xs text-[var(--muted-foreground)]">
                      {PHONE_TYPE_LABELS[p.phoneType]}
                    </span>
                    {p.isPrimary ? <Badge variant="info">Principal</Badge> : null}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
              Ubicaciones asociadas ({detail.locations.length})
            </h2>
            {detail.locations.length === 0 ? (
              <p className="text-xs text-[var(--muted-foreground)]">
                Este cliente aún no tiene ubicaciones asociadas.
              </p>
            ) : (
              <div className="space-y-2">
                {detail.locations.map((loc) => (
                  <div
                    key={loc.linkId}
                    className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-3 text-sm"
                  >
                    <div className="mb-1.5 flex flex-wrap items-center gap-2">
                      <span className="cge-num font-semibold text-[var(--primary)]">
                        {loc.locationCode}
                      </span>
                      {loc.neighborhood ? (
                        <Badge variant="neutral">
                          <Building2 className="h-3 w-3" aria-hidden="true" />
                          {loc.neighborhood.name}
                        </Badge>
                      ) : null}
                      <Badge variant="info">{loc.roleInLocation}</Badge>
                      {loc.operationalAlias ? (
                        <span className="text-xs text-[var(--text-secondary)]">
                          «{loc.operationalAlias}»
                        </span>
                      ) : null}
                      {loc.isPrimary ? <Badge variant="success">Principal</Badge> : null}
                    </div>
                    <p className="font-medium text-[var(--foreground)]">
                      {loc.primaryAddress}
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                      <span className="font-semibold text-[var(--muted-foreground)]">
                        Referencias:
                      </span>{' '}
                      {loc.additionalReferences ?? 'Sin referencias adicionales'}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-1.5 border-t border-[var(--border-subtle)] pt-3">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
              Pedidos recientes ({detail.recentOrders.length})
            </h2>
            {detail.recentOrders.length === 0 ? (
              <p className="text-xs text-[var(--muted-foreground)]">
                Sin pedidos registrados todavía para este cliente.
              </p>
            ) : (
              <ul className="space-y-1 text-xs">
                {detail.recentOrders.map((o) => (
                  <li
                    key={o.id}
                    className="flex items-center justify-between rounded border border-[var(--border-subtle)] px-2.5 py-1.5"
                  >
                    <span className="cge-num font-semibold">{o.orderNumber}</span>
                    <span className="text-[var(--text-secondary)]">{o.status}</span>
                    <span className="cge-num font-semibold">C$ {o.totalNio}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : null}
    </ModalDialog>
  );
}

// ============================================================================
// Modal Confirmar Desactivación Lógica (Solo GENERAL_ADMIN)
// ============================================================================

interface DeactivateCustomerModalProps {
  open: boolean;
  customer: CustomerItem | null;
  establishmentId: string | null;
  onClose: () => void;
  onDeactivated: (updated: CustomerItem) => void;
}

export function DeactivateCustomerModal({
  open,
  customer,
  establishmentId,
  onClose,
  onDeactivated,
}: DeactivateCustomerModalProps) {
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) setError(null);
  }, [open]);

  async function handleConfirm() {
    if (!customer || !establishmentId) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await customersApi.deactivate(customer.id, { establishmentId });
      onDeactivated(res.data);
    } catch (err: unknown) {
      setError(getHumanErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Desactivar cliente"
      description="Desactivación lógica sin borrado físico. El cliente y su historial permanecerán trazables en el sistema."
      size="sm"
      preventClose={submitting}
    >
      <div className="space-y-4">
        {error ? (
          <Alert variant="danger" className="text-xs">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </Alert>
        ) : null}

        <Alert variant="warning" className="text-xs">
          <UserX className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            ¿Confirmas desactivar a{' '}
            <strong className="text-[var(--foreground)]">
              {customer?.fullName}
            </strong>{' '}
            (<span className="cge-num">{customer?.customerCode}</span>)? No se eliminará ningún registro histórico.
          </span>
        </Alert>

        <div className="flex justify-end gap-2">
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
            variant="critical"
            onClick={handleConfirm}
            disabled={submitting}
          >
            {submitting ? 'Desactivando...' : 'Desactivar cliente'}
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}
