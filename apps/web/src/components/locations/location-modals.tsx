'use client';

import * as React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  GitMerge,
  ShieldAlert,
} from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ModalCancelButton, ModalDialog } from '@/components/ui/modal-dialog';
import {
  createClientIdempotencyKey,
  locationsApi,
  neighborhoodsApi,
} from '@/lib/api/client';
import { getHumanErrorMessage } from '@/lib/api/error-messages';
import {
  ApiClientError,
  type LocationItem,
  type MergeLocationsResponseData,
  type NeighborhoodItem,
} from '@/lib/api/types';

const selectClass =
  'h-10 w-full rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 text-sm text-[var(--foreground)] focus-visible:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]';

const textareaClass =
  'w-full rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus-visible:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]';

interface DuplicateCandidateDetail {
  locationId: string;
  locationCode: string;
  neighborhoodName: string | null;
  primaryAddress: string;
  additionalReferences: string | null;
  score: number;
  matchLevel: string;
}

export interface LocationPrefill {
  neighborhoodId?: string;
  primaryAddress?: string;
  additionalReferences?: string;
}

// ============================================================================
// Modal Crear / Editar Ubicación (SCR-08 + confirmación manual POSIBLE_DUPLICADO)
// ============================================================================

interface LocationFormModalProps {
  open: boolean;
  location: LocationItem | null;
  prefill?: LocationPrefill | null;
  neighborhoods: NeighborhoodItem[];
  establishmentId: string | null;
  canManageStatus: boolean;
  onClose: () => void;
  onSaved: (saved: LocationItem, isEdit: boolean) => void;
}

export function LocationFormModal({
  open,
  location,
  prefill,
  neighborhoods,
  establishmentId,
  canManageStatus,
  onClose,
  onSaved,
}: LocationFormModalProps) {
  const isEdit = location !== null;

  const [neighborhoodId, setNeighborhoodId] = React.useState('');
  const [primaryAddress, setPrimaryAddress] = React.useState('');
  const [additionalReferences, setAdditionalReferences] = React.useState('');
  const [latitude, setLatitude] = React.useState('');
  const [longitude, setLongitude] = React.useState('');
  const [contactName, setContactName] = React.useState('');
  const [contactPhone, setContactPhone] = React.useState('');
  const [contactRole, setContactRole] = React.useState('');
  const [status, setStatus] = React.useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');

  const [duplicateCandidates, setDuplicateCandidates] = React.useState<
    DuplicateCandidateDetail[]
  >([]);
  const [confirmDuplicate, setConfirmDuplicate] = React.useState(false);

  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [initialSnapshot, setInitialSnapshot] = React.useState('');
  const idempotencyKeyRef = React.useRef<string | null>(null);

  const serializeLocationDraft = React.useCallback(
    (draft: {
      neighborhoodId: string;
      primaryAddress: string;
      additionalReferences: string;
      latitude: string;
      longitude: string;
      contactName: string;
      contactPhone: string;
      contactRole: string;
      status: 'ACTIVE' | 'INACTIVE';
    }) => JSON.stringify(draft),
    [],
  );

  React.useEffect(() => {
    if (!open) {
      setInitialSnapshot('');
      return;
    }
    setError(null);
    setDuplicateCandidates([]);
    setConfirmDuplicate(false);
    idempotencyKeyRef.current = createClientIdempotencyKey('loc-create');

    if (location) {
      const nextDraft = {
        neighborhoodId: location.neighborhoodId ?? '',
        primaryAddress: location.primaryAddress,
        additionalReferences: location.additionalReferences ?? '',
        latitude: location.latitude ?? '',
        longitude: location.longitude ?? '',
        contactName: location.contactName ?? '',
        contactPhone: location.contactPhone ?? '',
        contactRole: location.contactRole ?? '',
        status: (location.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE') as
          | 'ACTIVE'
          | 'INACTIVE',
      };
      setNeighborhoodId(nextDraft.neighborhoodId);
      setPrimaryAddress(nextDraft.primaryAddress);
      setAdditionalReferences(nextDraft.additionalReferences);
      setLatitude(nextDraft.latitude);
      setLongitude(nextDraft.longitude);
      setContactName(nextDraft.contactName);
      setContactPhone(nextDraft.contactPhone);
      setContactRole(nextDraft.contactRole);
      setStatus(nextDraft.status);
      setInitialSnapshot(serializeLocationDraft(nextDraft));
    } else {
      const nextDraft = {
        neighborhoodId: prefill?.neighborhoodId ?? '',
        primaryAddress: prefill?.primaryAddress ?? '',
        additionalReferences: prefill?.additionalReferences ?? '',
        latitude: '',
        longitude: '',
        contactName: '',
        contactPhone: '',
        contactRole: '',
        status: 'ACTIVE' as const,
      };
      setNeighborhoodId(nextDraft.neighborhoodId);
      setPrimaryAddress(nextDraft.primaryAddress);
      setAdditionalReferences(nextDraft.additionalReferences);
      setLatitude('');
      setLongitude('');
      setContactName('');
      setContactPhone('');
      setContactRole('');
      setStatus('ACTIVE');
      setInitialSnapshot(serializeLocationDraft(nextDraft));
    }
  }, [open, location, prefill, serializeLocationDraft]);

  const hasUnsavedChanges = React.useMemo(() => {
    if (!open || !initialSnapshot) return false;
    if (duplicateCandidates.length > 0) return true;
    return (
      serializeLocationDraft({
        neighborhoodId,
        primaryAddress,
        additionalReferences,
        latitude,
        longitude,
        contactName,
        contactPhone,
        contactRole,
        status,
      }) !== initialSnapshot
    );
  }, [
    open,
    initialSnapshot,
    duplicateCandidates.length,
    neighborhoodId,
    primaryAddress,
    additionalReferences,
    latitude,
    longitude,
    contactName,
    contactPhone,
    contactRole,
    status,
    serializeLocationDraft,
  ]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!establishmentId) return;

    const cleanPrimary = primaryAddress.trim();
    if (cleanPrimary.length < 4) {
      setError('La dirección principal debe tener al menos 4 caracteres.');
      return;
    }

    const cleanLat = latitude.trim();
    const cleanLon = longitude.trim();
    if ((cleanLat && !cleanLon) || (!cleanLat && cleanLon)) {
      setError('Ingresa tanto latitud como longitud juntas, o deja ambos campos vacíos.');
      return;
    }

    if (duplicateCandidates.length > 0 && !confirmDuplicate) {
      setError(
        'Marca la confirmación explícita si verificaste los candidatos y deseas crear una ubicación nueva.',
      );
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      if (isEdit && location) {
        const res = await locationsApi.update(
          location.id,
          {
            neighborhoodId: neighborhoodId || null,
            primaryAddress: cleanPrimary,
            additionalReferences: additionalReferences.trim() || null,
            latitude: cleanLat || null,
            longitude: cleanLon || null,
            contactName: contactName.trim() || null,
            contactPhone: contactPhone.trim() || null,
            contactRole: contactRole.trim() || null,
            ...(canManageStatus ? { status } : {}),
          },
          { establishmentId },
        );
        onSaved(res.data, true);
      } else {
        const res = await locationsApi.create(
          {
            neighborhoodId: neighborhoodId || null,
            primaryAddress: cleanPrimary,
            additionalReferences: additionalReferences.trim() || null,
            latitude: cleanLat || null,
            longitude: cleanLon || null,
            contactName: contactName.trim() || null,
            contactPhone: contactPhone.trim() || null,
            contactRole: contactRole.trim() || null,
            confirmCreateDespiteDuplicate: confirmDuplicate,
          },
          {
            establishmentId,
            idempotencyKey:
              idempotencyKeyRef.current ?? createClientIdempotencyKey('loc-create'),
          },
        );
        onSaved(res.data, false);
      }
    } catch (err: unknown) {
      if (err instanceof ApiClientError && err.errorCode === 'POSSIBLE_DUPLICATE') {
        const detail = err.details[0] as
          | { candidates?: DuplicateCandidateDetail[] }
          | undefined;
        setDuplicateCandidates(detail?.candidates ?? []);
        setConfirmDuplicate(false);
        idempotencyKeyRef.current = createClientIdempotencyKey('loc-create');
        setError(null);
      } else {
        setError(getHumanErrorMessage(err));
        idempotencyKeyRef.current = createClientIdempotencyKey('loc-create');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={isEdit ? `Editar ubicación · ${location.locationCode}` : 'Registrar nueva ubicación'}
      description="Conserva siempre separadas la dirección principal y las referencias adicionales."
      size="lg"
      preventClose={submitting}
      hasUnsavedChanges={hasUnsavedChanges}
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error ? (
          <Alert variant="danger" className="text-xs">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </Alert>
        ) : null}

        {/* Alerta interactiva POSIBLE_DUPLICADO (CA-LOC-04) */}
        {duplicateCandidates.length > 0 ? (
          <div
            data-testid="possible-duplicate-alert"
            className="space-y-3 rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-3.5 text-xs text-[var(--status-warning-text)]"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-semibold">
                  Posible duplicado detectado — Confirmación manual obligatoria
                </p>
                <p>
                  Se encontraron ubicaciones muy similares en el establecimiento. El sistema nunca fusiona ni reemplaza automáticamente; revisa las coincidencias:
                </p>
              </div>
            </div>

            <div className="space-y-2">
              {duplicateCandidates.map((cand) => (
                <div
                  key={cand.locationId}
                  className="rounded-md border border-[var(--border)] bg-[var(--card)] p-2.5 text-[var(--foreground)]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="cge-num font-semibold text-[var(--primary)]">
                      {cand.locationCode}
                      {cand.neighborhoodName ? ` · ${cand.neighborhoodName}` : ''}
                    </span>
                    <Badge variant="warning">
                      Similitud {(cand.score * 100).toFixed(1)} %
                    </Badge>
                  </div>
                  <p className="mt-1 font-medium">{cand.primaryAddress}</p>
                  <p className="mt-0.5 text-[var(--text-secondary)]">
                    Ref: {cand.additionalReferences ?? 'Sin referencias adicionales'}
                  </p>
                </div>
              ))}
            </div>

            <label className="flex items-start gap-2 rounded-md border border-[var(--status-warning-border)] bg-[var(--card)] p-2.5 text-[var(--foreground)]">
              <input
                type="checkbox"
                checked={confirmDuplicate}
                onChange={(e) => setConfirmDuplicate(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[var(--primary)]"
              />
              <span className="font-medium">
                Confirmo manualmente que esta dirección corresponde a una ubicación física distinta y deseo crearla de todos modos.
              </span>
            </label>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="loc-neighborhood">Barrio / Sector (opcional)</Label>
            <select
              id="loc-neighborhood"
              value={neighborhoodId}
              onChange={(e) => setNeighborhoodId(e.target.value)}
              className={selectClass}
            >
              <option value="">Sin barrio asignado</option>
              {neighborhoods
                .filter((n) => n.isActive || n.id === neighborhoodId)
                .map((nb) => (
                  <option key={nb.id} value={nb.id}>
                    {nb.name} ({nb.municipality})
                  </option>
                ))}
            </select>
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="loc-primary-address">
              Dirección principal <span className="text-[var(--destructive)]">*</span>
            </Label>
            <textarea
              id="loc-primary-address"
              name="primaryAddress"
              autoComplete="street-address"
              rows={2}
              value={primaryAddress}
              onChange={(e) => {
                setPrimaryAddress(e.target.value);
                if (duplicateCandidates.length > 0) {
                  setDuplicateCandidates([]);
                  setConfirmDuplicate(false);
                }
              }}
              placeholder="Ej. De la Iglesia San Juan 2 cuadras al oeste"
              required
              maxLength={500}
              className={textareaClass}
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="loc-additional-refs">
              Referencias adicionales (bloque separado)
            </Label>
            <textarea
              id="loc-additional-refs"
              name="additionalReferences"
              rows={2}
              value={additionalReferences}
              onChange={(e) => setAdditionalReferences(e.target.value)}
              placeholder="Ej. Casa color verde con portón azul, frente a pulpería"
              maxLength={500}
              className={textareaClass}
            />
          </div>
        </div>

        {/* GPS opcional */}
        <fieldset className="grid gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3 sm:grid-cols-2">
          <legend className="px-1 text-xs font-semibold text-[var(--muted-foreground)]">
            Coordenadas GPS (opcionales)
          </legend>
          <div className="space-y-1">
            <Label htmlFor="loc-lat" className="text-xs">
              Latitud
            </Label>
            <Input
              id="loc-lat"
              value={latitude}
              onChange={(e) => setLatitude(e.target.value)}
              placeholder="12.437900"
              inputMode="decimal"
              className="cge-num"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="loc-lon" className="text-xs">
              Longitud
            </Label>
            <Input
              id="loc-lon"
              value={longitude}
              onChange={(e) => setLongitude(e.target.value)}
              placeholder="-86.878000"
              inputMode="decimal"
              className="cge-num"
            />
          </div>
        </fieldset>

        {/* Contacto de recepción opcional */}
        <fieldset className="grid gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3 sm:grid-cols-3">
          <legend className="px-1 text-xs font-semibold text-[var(--muted-foreground)]">
            Contacto de recepción en sitio (opcional)
          </legend>
          <div className="space-y-1">
            <Label htmlFor="loc-contact-name" className="text-xs">
              Nombre
            </Label>
            <Input
              id="loc-contact-name"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="Ej. Doña Rosa"
              maxLength={120}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="loc-contact-phone" className="text-xs">
              Teléfono (8 dígitos)
            </Label>
            <Input
              id="loc-contact-phone"
              type="tel"
              inputMode="tel"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              placeholder="8899-1122"
              className="cge-num"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="loc-contact-role" className="text-xs">
              Rol / Cargo
            </Label>
            <Input
              id="loc-contact-role"
              value={contactRole}
              onChange={(e) => setContactRole(e.target.value)}
              placeholder="Ej. Encargada"
              maxLength={60}
            />
          </div>
        </fieldset>

        {isEdit && canManageStatus ? (
          <div className="space-y-1.5">
            <Label htmlFor="loc-status">Estado operativo (solo Administrador)</Label>
            <select
              id="loc-status"
              value={status}
              onChange={(e) =>
                setStatus(e.target.value as 'ACTIVE' | 'INACTIVE')
              }
              className={selectClass}
            >
              <option value="ACTIVE">Activa</option>
              <option value="INACTIVE">Inactiva (baja lógica)</option>
            </select>
          </div>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton disabled={submitting}>Cancelar</ModalCancelButton>
          <Button type="submit" disabled={submitting}>
            {submitting
              ? 'Guardando...'
              : duplicateCandidates.length > 0
                ? 'Confirmar y crear ubicación'
                : isEdit
                  ? 'Guardar cambios'
                  : 'Crear ubicación'}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}

// ============================================================================
// Modal Crear / Editar Barrio (Solo GENERAL_ADMIN)
// ============================================================================

interface NeighborhoodFormModalProps {
  open: boolean;
  neighborhood: NeighborhoodItem | null;
  establishmentId: string | null;
  onClose: () => void;
  onSaved: (saved: NeighborhoodItem, isEdit: boolean) => void;
}

export function NeighborhoodFormModal({
  open,
  neighborhood,
  establishmentId,
  onClose,
  onSaved,
}: NeighborhoodFormModalProps) {
  const isEdit = neighborhood !== null;

  const [name, setName] = React.useState('');
  const [municipality, setMunicipality] = React.useState('León');
  const [aliasesText, setAliasesText] = React.useState('');
  const [isActive, setIsActive] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [initialSnapshot, setInitialSnapshot] = React.useState('');
  const idempotencyKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!open) {
      setInitialSnapshot('');
      return;
    }
    setError(null);
    idempotencyKeyRef.current = createClientIdempotencyKey('nb-create');
    if (neighborhood) {
      const nextAliases = neighborhood.aliases.join(', ');
      setName(neighborhood.name);
      setMunicipality(neighborhood.municipality);
      setAliasesText(nextAliases);
      setIsActive(neighborhood.isActive);
      setInitialSnapshot(
        JSON.stringify({
          name: neighborhood.name,
          municipality: neighborhood.municipality,
          aliasesText: nextAliases,
          isActive: neighborhood.isActive,
        }),
      );
    } else {
      setName('');
      setMunicipality('León');
      setAliasesText('');
      setIsActive(true);
      setInitialSnapshot(
        JSON.stringify({
          name: '',
          municipality: 'León',
          aliasesText: '',
          isActive: true,
        }),
      );
    }
  }, [open, neighborhood]);

  const hasUnsavedChanges = React.useMemo(() => {
    if (!open || !initialSnapshot) return false;
    return (
      JSON.stringify({ name, municipality, aliasesText, isActive }) !==
      initialSnapshot
    );
  }, [open, initialSnapshot, name, municipality, aliasesText, isActive]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!establishmentId) return;

    const cleanName = name.trim();
    if (!cleanName) {
      setError('El nombre del barrio es obligatorio.');
      return;
    }

    const aliases = aliasesText
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    setSubmitting(true);
    setError(null);
    try {
      if (isEdit && neighborhood) {
        const res = await neighborhoodsApi.update(
          neighborhood.id,
          {
            name: cleanName,
            municipality: municipality.trim() || 'León',
            aliases,
            isActive,
          },
          { establishmentId },
        );
        onSaved(res.data, true);
      } else {
        const res = await neighborhoodsApi.create(
          {
            name: cleanName,
            municipality: municipality.trim() || 'León',
            aliases,
          },
          {
            establishmentId,
            idempotencyKey:
              idempotencyKeyRef.current ?? createClientIdempotencyKey('nb-create'),
          },
        );
        onSaved(res.data, false);
      }
    } catch (err: unknown) {
      setError(getHumanErrorMessage(err));
      idempotencyKeyRef.current = createClientIdempotencyKey('nb-create');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={isEdit ? `Editar barrio · ${neighborhood.name}` : 'Nuevo barrio o sector'}
      description="Catálogo normalizado por establecimiento. Los alias ayudan a encontrar variantes locales de nombre."
      size="md"
      preventClose={submitting}
      hasUnsavedChanges={hasUnsavedChanges}
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error ? (
          <Alert variant="danger" className="text-xs">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </Alert>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="nb-name">
            Nombre del barrio <span className="text-[var(--destructive)]">*</span>
          </Label>
          <Input
            id="nb-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej. Zaragoza"
            required
            maxLength={120}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="nb-municipality">Municipio</Label>
          <Input
            id="nb-municipality"
            value={municipality}
            onChange={(e) => setMunicipality(e.target.value)}
            placeholder="León"
            maxLength={80}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="nb-aliases">Alias de búsqueda (separados por coma)</Label>
          <Input
            id="nb-aliases"
            value={aliasesText}
            onChange={(e) => setAliasesText(e.target.value)}
            placeholder="Ej. Barrio Zaragoza, Reparto Zaragoza"
          />
        </div>

        {isEdit ? (
          <div className="space-y-1.5">
            <Label htmlFor="nb-status">Estado</Label>
            <select
              id="nb-status"
              value={isActive ? 'active' : 'inactive'}
              onChange={(e) => setIsActive(e.target.value === 'active')}
              className={selectClass}
            >
              <option value="active">Activo</option>
              <option value="inactive">Inactivo</option>
            </select>
          </div>
        ) : null}

        <div className="flex justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton disabled={submitting}>Cancelar</ModalCancelButton>
          <Button type="submit" disabled={submitting}>
            {submitting
              ? 'Guardando...'
              : isEdit
                ? 'Guardar barrio'
                : 'Crear barrio'}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}

// ============================================================================
// Modal Fusión Controlada Lado a Lado (Exclusivo GENERAL_ADMIN — PROP-OQ-006)
// ============================================================================

interface MergeLocationsModalProps {
  open: boolean;
  initialSourceId?: string | null;
  activeLocations: LocationItem[];
  establishmentId: string | null;
  onClose: () => void;
  onMerged: (result: MergeLocationsResponseData) => void;
}

export function MergeLocationsModal({
  open,
  initialSourceId,
  activeLocations,
  establishmentId,
  onClose,
  onMerged,
}: MergeLocationsModalProps) {
  const [sourceId, setSourceId] = React.useState('');
  const [targetId, setTargetId] = React.useState('');
  const [reason, setReason] = React.useState('');
  const [confirmed, setConfirmed] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [initialSnapshot, setInitialSnapshot] = React.useState('');
  const idempotencyKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!open) {
      setInitialSnapshot('');
      return;
    }
    const nextSourceId = initialSourceId ?? '';
    setError(null);
    setSourceId(nextSourceId);
    setTargetId('');
    setReason('');
    setConfirmed(false);
    idempotencyKeyRef.current = createClientIdempotencyKey('loc-merge');
    setInitialSnapshot(
      JSON.stringify({
        sourceId: nextSourceId,
        targetId: '',
        reason: '',
        confirmed: false,
      }),
    );
  }, [open, initialSourceId]);

  const hasUnsavedChanges = React.useMemo(() => {
    if (!open || !initialSnapshot) return false;
    return (
      JSON.stringify({ sourceId, targetId, reason, confirmed }) !==
      initialSnapshot
    );
  }, [open, initialSnapshot, sourceId, targetId, reason, confirmed]);

  const sourceLoc = activeLocations.find((l) => l.id === sourceId) ?? null;
  const targetLoc = activeLocations.find((l) => l.id === targetId) ?? null;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!establishmentId) return;

    if (!sourceId || !targetId) {
      setError('Selecciona tanto la ubicación origen como la ubicación destino.');
      return;
    }
    if (sourceId === targetId) {
      setError('La ubicación origen y la destino deben ser distintas.');
      return;
    }
    if (reason.trim().length < 5) {
      setError('Ingresa un motivo de auditoría de al menos 5 caracteres.');
      return;
    }
    if (!confirmed) {
      setError('Debes confirmar expresamente que comprendes la irreversibilidad de la fusión.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await locationsApi.merge(
        {
          sourceLocationId: sourceId,
          targetLocationId: targetId,
          reason: reason.trim(),
        },
        {
          establishmentId,
          idempotencyKey:
            idempotencyKeyRef.current ?? createClientIdempotencyKey('loc-merge'),
        },
      );
      onMerged(res.data);
    } catch (err: unknown) {
      setError(getHumanErrorMessage(err));
      idempotencyKeyRef.current = createClientIdempotencyKey('loc-merge');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Fusionar ubicaciones duplicadas"
      description="Operación exclusiva de Administrador General. Traslada las asociaciones de clientes hacia el destino y marca el origen como Fusionada sin eliminar registros."
      size="lg"
      preventClose={submitting}
      hasUnsavedChanges={hasUnsavedChanges}
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Alert variant="danger" className="text-xs">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            <strong>Acción irreversible:</strong> La ubicación origen pasará a estado{' '}
            <strong>Fusionada</strong> apuntando al destino, conservando todo el historial y la auditoría sin eliminar registros.
          </span>
        </Alert>

        {error ? (
          <Alert variant="warning" className="text-xs">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </Alert>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="merge-source">
              Ubicación origen (se fusionará){' '}
              <span className="text-[var(--destructive)]">*</span>
            </Label>
            <select
              id="merge-source"
              value={sourceId}
              onChange={(e) => setSourceId(e.target.value)}
              className={selectClass}
            >
              <option value="">Selecciona ubicación origen...</option>
              {activeLocations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.locationCode} · {loc.primaryAddress}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="merge-target">
              Ubicación destino (se conservará activa){' '}
              <span className="text-[var(--destructive)]">*</span>
            </Label>
            <select
              id="merge-target"
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className={selectClass}
            >
              <option value="">Selecciona ubicación destino...</option>
              {activeLocations
                .filter((loc) => loc.id !== sourceId)
                .map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.locationCode} · {loc.primaryAddress}
                  </option>
                ))}
            </select>
          </div>
        </div>

        {/* Comparativa lado a lado (SCR-08) */}
        {sourceLoc || targetLoc ? (
          <div
            data-testid="merge-comparison-grid"
            className="grid items-stretch gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3 md:grid-cols-[1fr_auto_1fr]"
          >
            <div className="rounded-md border border-[var(--status-danger-border)] bg-[var(--card)] p-3 text-xs">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <Badge variant="danger">Origen → Fusionada</Badge>
                <span className="cge-num font-semibold">
                  {sourceLoc?.locationCode ?? '—'}
                </span>
              </div>
              {sourceLoc ? (
                <div className="space-y-1">
                  <p className="font-semibold text-[var(--foreground)]">
                    {sourceLoc.primaryAddress}
                  </p>
                  <p className="text-[var(--text-secondary)]">
                    <strong>Ref:</strong>{' '}
                    {sourceLoc.additionalReferences ?? 'Sin referencias'}
                  </p>
                  <p className="text-[var(--muted-foreground)]">
                    Barrio: {sourceLoc.neighborhood?.name ?? 'Sin barrio'} ·{' '}
                    <span className="cge-num font-semibold">
                      {sourceLoc.associatedCustomers.length}
                    </span>{' '}
                    cliente(s)
                  </p>
                </div>
              ) : (
                <p className="text-[var(--muted-foreground)]">
                  Selecciona el origen
                </p>
              )}
            </div>

            <div className="flex items-center justify-center text-[var(--primary)]">
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </div>

            <div className="rounded-md border border-[var(--status-success-border)] bg-[var(--card)] p-3 text-xs">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <Badge variant="success">Destino → Activa</Badge>
                <span className="cge-num font-semibold">
                  {targetLoc?.locationCode ?? '—'}
                </span>
              </div>
              {targetLoc ? (
                <div className="space-y-1">
                  <p className="font-semibold text-[var(--foreground)]">
                    {targetLoc.primaryAddress}
                  </p>
                  <p className="text-[var(--text-secondary)]">
                    <strong>Ref:</strong>{' '}
                    {targetLoc.additionalReferences ?? 'Sin referencias'}
                  </p>
                  <p className="text-[var(--muted-foreground)]">
                    Barrio: {targetLoc.neighborhood?.name ?? 'Sin barrio'} ·{' '}
                    <span className="cge-num font-semibold">
                      {targetLoc.associatedCustomers.length}
                    </span>{' '}
                    cliente(s)
                  </p>
                </div>
              ) : (
                <p className="text-[var(--muted-foreground)]">
                  Selecciona el destino
                </p>
              )}
            </div>
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="merge-reason">
            Motivo de auditoría <span className="text-[var(--destructive)]">*</span>
          </Label>
          <textarea
            id="merge-reason"
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ej. Mismo domicilio físico verificado con el cliente y motorizado"
            required
            maxLength={500}
            className={textareaClass}
          />
        </div>

        <label className="flex items-start gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs text-[var(--foreground)]">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[var(--primary)]"
          />
          <span>
            Confirmo que verifiqué ambas direcciones y comprendo que esta fusión es <strong>irreversible</strong> y quedará registrada en auditoría.
          </span>
        </label>

        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton autoFocus disabled={submitting}>
            Cancelar
          </ModalCancelButton>
          <Button type="submit" variant="critical" disabled={submitting}>
            <GitMerge className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? 'Fusionando...' : 'Ejecutar fusión irreversible'}</span>
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}
