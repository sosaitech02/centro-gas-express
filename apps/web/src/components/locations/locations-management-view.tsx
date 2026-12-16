'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  GitMerge,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatNiPhoneDisplay } from '@/components/customers/customer-modals';
import { locationsApi, neighborhoodsApi } from '@/lib/api/client';
import { getHumanErrorMessage, isAbortError } from '@/lib/api/error-messages';
import type {
  LocationItem,
  LocationMatchLevel,
  LocationStatus,
  MatchSearchResponseData,
  MergeLocationsResponseData,
  NeighborhoodItem,
  PaginationMeta,
} from '@/lib/api/types';
import { PERMISSIONS } from '@/lib/auth/permissions';
import { useSession } from '@/lib/auth/session-context';
import { formatOperationalDateTime } from '@/lib/format/dates';
import type { LocationPrefill } from './location-modals';

const LocationFormModal = dynamic(
  () => import('./location-modals').then((m) => m.LocationFormModal),
  { ssr: false },
);
const NeighborhoodFormModal = dynamic(
  () => import('./location-modals').then((m) => m.NeighborhoodFormModal),
  { ssr: false },
);
const MergeLocationsModal = dynamic(
  () => import('./location-modals').then((m) => m.MergeLocationsModal),
  { ssr: false },
);

type ActiveTab = 'locations' | 'match' | 'neighborhoods';

const EMPTY_META: PaginationMeta = { page: 1, limit: 15, total: 0, totalPages: 1 };
const PAGE_SIZE = 15;

const selectClass =
  'h-10 rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 text-sm text-[var(--foreground)] focus-visible:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]';

function statusBadge(status: LocationStatus) {
  switch (status) {
    case 'ACTIVE':
      return <Badge variant="success">Activa</Badge>;
    case 'INACTIVE':
      return <Badge variant="neutral">Inactiva</Badge>;
    case 'MERGED':
      return <Badge variant="info">Fusionada</Badge>;
  }
}

function matchLevelBadge(level: LocationMatchLevel) {
  switch (level) {
    case 'EXACTA':
      return <Badge variant="success">EXACTA</Badge>;
    case 'PROBABLE':
      return <Badge variant="warning">PROBABLE</Badge>;
    case 'SUGERIDA':
      return <Badge variant="info">SUGERIDA</Badge>;
    case 'POSIBLE_DUPLICADO':
      return <Badge variant="warning">POSIBLE_DUPLICADO</Badge>;
    case 'SIN_COINCIDENCIA':
      return <Badge variant="neutral">SIN_COINCIDENCIA</Badge>;
  }
}

export function LocationsManagementView() {
  const { activeEstablishment, hasPermission } = useSession();
  const establishmentId = activeEstablishment?.id ?? null;

  const canCreateLocation = hasPermission(PERMISSIONS.LOCATIONS_CREATE);
  const canUpdateLocation = hasPermission(PERMISSIONS.LOCATIONS_UPDATE);
  const canMergeLocations = hasPermission(PERMISSIONS.LOCATIONS_MERGE);
  const canManageNeighborhoods = hasPermission(
    PERMISSIONS.LOCATIONS_NEIGHBORHOODS_MANAGE,
  );

  const [activeTab, setActiveTab] = React.useState<ActiveTab>('locations');
  const [refreshTick, setRefreshTick] = React.useState(0);
  const [successNotice, setSuccessNotice] = React.useState<string | null>(null);

  // Datos de barrios (siempre leídos para selector de filtros y formularios)
  const [neighborhoods, setNeighborhoods] = React.useState<NeighborhoodItem[]>([]);
  const [loadingNeighborhoods, setLoadingNeighborhoods] = React.useState(true);
  const [nbError, setNbError] = React.useState<string | null>(null);

  // Lista de ubicaciones
  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [filterNeighborhoodId, setFilterNeighborhoodId] = React.useState('');
  const [filterStatus, setFilterStatus] = React.useState<LocationStatus | ''>(
    '',
  );
  const [page, setPage] = React.useState(1);
  const [locations, setLocations] = React.useState<LocationItem[]>([]);
  const [meta, setMeta] = React.useState<PaginationMeta>(EMPTY_META);
  const [loadingLocations, setLoadingLocations] = React.useState(true);
  const [locationsError, setLocationsError] = React.useState<string | null>(null);

  // Asistente de coincidencias (PROP-OQ-006)
  const [matchPhone, setMatchPhone] = React.useState('');
  const [matchNeighborhoodId, setMatchNeighborhoodId] = React.useState('');
  const [matchPrimaryAddress, setMatchPrimaryAddress] = React.useState('');
  const [matchReferences, setMatchReferences] = React.useState('');
  const [matchLoading, setMatchLoading] = React.useState(false);
  const [matchError, setMatchError] = React.useState<string | null>(null);
  const [matchResult, setMatchResult] =
    React.useState<MatchSearchResponseData | null>(null);

  // Modales
  const [locFormOpen, setLocFormOpen] = React.useState(false);
  const [editingLocation, setEditingLocation] = React.useState<LocationItem | null>(
    null,
  );
  const [locPrefill, setLocPrefill] = React.useState<LocationPrefill | null>(null);

  const [nbFormOpen, setNbFormOpen] = React.useState(false);
  const [editingNb, setEditingNb] = React.useState<NeighborhoodItem | null>(null);

  const [mergeOpen, setMergeOpen] = React.useState(false);
  const [mergeSourceId, setMergeSourceId] = React.useState<string | null>(null);
  const [activeLocationsForMerge, setActiveLocationsForMerge] = React.useState<
    LocationItem[]
  >([]);

  const locTableCaptionId = React.useId();
  const nbTableCaptionId = React.useId();

  React.useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Cargar barrios
  React.useEffect(() => {
    if (!establishmentId) return;
    const controller = new AbortController();
    setLoadingNeighborhoods(true);
    setNbError(null);
    neighborhoodsApi
      .list(
        { page: 1, limit: 100, sortOrder: 'asc' },
        { establishmentId, signal: controller.signal },
      )
      .then((res) => setNeighborhoods(res.data))
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setNbError(getHumanErrorMessage(err));
      })
      .finally(() => setLoadingNeighborhoods(false));
    return () => controller.abort();
  }, [establishmentId, refreshTick]);

  // Cargar ubicaciones
  React.useEffect(() => {
    if (!establishmentId) return;
    const controller = new AbortController();
    setLoadingLocations(true);
    setLocationsError(null);

    locationsApi
      .list(
        {
          page,
          limit: PAGE_SIZE,
          search: debouncedSearch || undefined,
          neighborhoodId: filterNeighborhoodId || undefined,
          status: filterStatus,
          sortOrder: 'desc',
        },
        { establishmentId, signal: controller.signal },
      )
      .then((res) => {
        setLocations(res.data);
        setMeta(res.meta);
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setLocationsError(getHumanErrorMessage(err));
      })
      .finally(() => setLoadingLocations(false));

    return () => controller.abort();
  }, [
    establishmentId,
    page,
    debouncedSearch,
    filterNeighborhoodId,
    filterStatus,
    refreshTick,
  ]);

  async function openMergeDialog(initialSource?: string | null) {
    if (!establishmentId || !canMergeLocations) return;
    setMergeSourceId(initialSource ?? null);
    try {
      const res = await locationsApi.list(
        { status: 'ACTIVE', limit: 100, sortOrder: 'desc' },
        { establishmentId },
      );
      setActiveLocationsForMerge(res.data);
    } catch {
      setActiveLocationsForMerge(locations.filter((l) => l.status === 'ACTIVE'));
    }
    setMergeOpen(true);
  }

  async function handleMatchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!establishmentId) return;

    if (
      !matchPhone.trim() &&
      !matchPrimaryAddress.trim() &&
      !matchReferences.trim()
    ) {
      setMatchError(
        'Ingresa al menos un teléfono, una dirección principal o una referencia para buscar coincidencias.',
      );
      return;
    }

    setMatchLoading(true);
    setMatchError(null);
    try {
      const res = await locationsApi.matchSearch(
        {
          phone: matchPhone.trim() || null,
          neighborhoodId: matchNeighborhoodId || null,
          primaryAddress: matchPrimaryAddress.trim() || null,
          additionalReferences: matchReferences.trim() || null,
          limit: 10,
        },
        { establishmentId },
      );
      setMatchResult(res.data);
    } catch (err: unknown) {
      setMatchError(getHumanErrorMessage(err));
    } finally {
      setMatchLoading(false);
    }
  }

  function handleLocationSaved(saved: LocationItem, isEdit: boolean) {
    setLocFormOpen(false);
    setEditingLocation(null);
    setLocPrefill(null);
    setSuccessNotice(
      isEdit
        ? `Ubicación ${saved.locationCode} actualizada correctamente.`
        : `Ubicación ${saved.locationCode} registrada correctamente.`,
    );
    setRefreshTick((n) => n + 1);
  }

  function handleNeighborhoodSaved(saved: NeighborhoodItem, isEdit: boolean) {
    setNbFormOpen(false);
    setEditingNb(null);
    setSuccessNotice(
      isEdit
        ? `Barrio "${saved.name}" actualizado correctamente.`
        : `Barrio "${saved.name}" registrado correctamente.`,
    );
    setRefreshTick((n) => n + 1);
  }

  function handleMerged(result: MergeLocationsResponseData) {
    setMergeOpen(false);
    setMergeSourceId(null);
    setSuccessNotice(
      `Fusión completada: ${result.sourceLocation.locationCode} fue marcada MERGED hacia ${result.targetLocation.locationCode} (${result.transferredLinksCount} vínculo(s) trasladados, ${result.deduplicatedLinksCount} deduplicados).`,
    );
    setRefreshTick((n) => n + 1);
  }

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-[var(--foreground)]">
            Gestión de Ubicaciones
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Domicilios físicos de{' '}
            <strong className="font-semibold text-[var(--foreground)]">
              {activeEstablishment?.name ?? 'Centro Gas Express Sutiaba'}
            </strong>{' '}
            · Dirección principal y referencias separadas con detección asistida (PROP-OQ-006).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setRefreshTick((n) => n + 1)}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Actualizar</span>
          </Button>
          {canMergeLocations ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void openMergeDialog(null)}
            >
              <GitMerge className="h-4 w-4" aria-hidden="true" />
              <span>Fusionar ubicaciones</span>
            </Button>
          ) : null}
          {canCreateLocation ? (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setEditingLocation(null);
                setLocPrefill(null);
                setLocFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Nueva ubicación</span>
            </Button>
          ) : null}
        </div>
      </header>

      {/* Aviso de éxito */}
      {successNotice ? (
        <Alert variant="success" className="items-center justify-between text-sm">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{successNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessNotice(null)}
            aria-label="Cerrar aviso"
            className="rounded p-1 hover:bg-black/5"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </Alert>
      ) : null}

      {/* Pestañas del módulo (Catálogo de Barrios visible solo para GENERAL_ADMIN según SCR-08) */}
      <div
        role="tablist"
        aria-label="Secciones de gestión de ubicaciones"
        className="flex flex-wrap gap-1 border-b border-[var(--border)]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'locations'}
          onClick={() => setActiveTab('locations')}
          className={
            activeTab === 'locations'
              ? 'inline-flex items-center gap-2 border-b-2 border-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-[var(--primary)]'
              : 'inline-flex items-center gap-2 border-b-2 border-transparent px-4 py-2.5 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--foreground)]'
          }
        >
          <MapPin className="h-4 w-4" aria-hidden="true" />
          <span>Ubicaciones</span>
          <Badge variant="neutral">{meta.total}</Badge>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'match'}
          onClick={() => setActiveTab('match')}
          className={
            activeTab === 'match'
              ? 'inline-flex items-center gap-2 border-b-2 border-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-[var(--primary)]'
              : 'inline-flex items-center gap-2 border-b-2 border-transparent px-4 py-2.5 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--foreground)]'
          }
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>Asistente de coincidencias</span>
        </button>

        {canManageNeighborhoods ? (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'neighborhoods'}
            onClick={() => setActiveTab('neighborhoods')}
            className={
              activeTab === 'neighborhoods'
                ? 'inline-flex items-center gap-2 border-b-2 border-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-[var(--primary)]'
                : 'inline-flex items-center gap-2 border-b-2 border-transparent px-4 py-2.5 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--foreground)]'
            }
          >
            <Building2 className="h-4 w-4" aria-hidden="true" />
            <span>Catálogo de Barrios</span>
            <Badge variant="neutral">{neighborhoods.length}</Badge>
          </button>
        ) : null}
      </div>

      {/* ==================================================================== */}
      {/* TAB 1: LISTADO DE UBICACIONES                                        */}
      {/* ==================================================================== */}
      {activeTab === 'locations' ? (
        <div className="space-y-4">
          {locationsError ? (
            <Alert variant="danger" className="text-sm">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{locationsError}</span>
            </Alert>
          ) : null}

          <search className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4">
            <div className="grid gap-3 md:grid-cols-[1fr_200px_170px]">
              <div className="relative">
                <label htmlFor="locations-search-input" className="sr-only">
                  Buscar ubicaciones por código, dirección o referencias
                </label>
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]"
                  aria-hidden="true"
                />
                <Input
                  id="locations-search-input"
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Buscar por código LOC-..., dirección principal, referencias o barrio"
                  className="pl-9"
                  autoCorrect="off"
                  spellCheck={false}
                />
              </div>

              <div>
                <label htmlFor="locations-filter-nb" className="sr-only">
                  Filtrar por barrio
                </label>
                <select
                  id="locations-filter-nb"
                  value={filterNeighborhoodId}
                  onChange={(e) => {
                    setFilterNeighborhoodId(e.target.value);
                    setPage(1);
                  }}
                  className={`${selectClass} w-full`}
                >
                  <option value="">Todos los barrios</option>
                  {neighborhoods.map((nb) => (
                    <option key={nb.id} value={nb.id}>
                      {nb.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="locations-filter-status" className="sr-only">
                  Filtrar por estado
                </label>
                <select
                  id="locations-filter-status"
                  value={filterStatus}
                  onChange={(e) => {
                    setFilterStatus(e.target.value as LocationStatus | '');
                    setPage(1);
                  }}
                  className={`${selectClass} w-full`}
                >
                  <option value="">Todos los estados</option>
                  <option value="ACTIVE">Activas</option>
                  <option value="INACTIVE">Inactivas</option>
                  <option value="MERGED">Fusionadas</option>
                </select>
              </div>
            </div>
          </search>

          <section className="rounded-lg border border-[var(--border)] bg-[var(--card)]">
            <div
              tabIndex={0}
              role="region"
              aria-labelledby={locTableCaptionId}
              className="overflow-x-auto"
            >
              <table className="w-full min-w-[780px] border-collapse text-left text-sm">
                <caption id={locTableCaptionId} className="sr-only">
                  Listado de ubicaciones físicas del establecimiento
                </caption>
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                    <th scope="col" className="px-4 py-3">
                      Código / Barrio
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Dirección principal y referencias
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Clientes vinculados
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Estado / Trazabilidad
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {loadingLocations && locations.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-10 text-center text-sm text-[var(--muted-foreground)]"
                      >
                        Cargando ubicaciones del establecimiento...
                      </td>
                    </tr>
                  ) : locations.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center">
                        <div className="mx-auto flex max-w-md flex-col items-center gap-2">
                          <MapPin
                            className="h-8 w-8 text-[var(--muted-foreground)]"
                            aria-hidden="true"
                          />
                          <p className="text-sm font-semibold text-[var(--foreground)]">
                            No se encontraron ubicaciones
                          </p>
                          <p className="text-xs text-[var(--muted-foreground)]">
                            Registra una nueva ubicación o utiliza el Asistente de coincidencias para verificar direcciones en Sutiaba.
                          </p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    locations.map((loc) => (
                      <tr
                        key={loc.id}
                        className="border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--surface-subtle)]"
                      >
                        <th scope="row" className="px-4 py-3 font-normal align-top">
                          <p className="cge-num font-semibold text-[var(--primary)]">
                            {loc.locationCode}
                          </p>
                          <p className="mt-1 text-xs text-[var(--text-secondary)]">
                            {loc.neighborhood?.name ?? 'Sin barrio'}
                          </p>
                        </th>

                        <td className="px-4 py-3 align-top">
                          <div className="max-w-md space-y-1.5">
                            <div>
                              <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                                Dirección principal
                              </span>
                              <p className="font-medium text-[var(--foreground)]">
                                {loc.primaryAddress}
                              </p>
                            </div>
                            <div className="rounded border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)]">
                              <span className="font-semibold text-[var(--muted-foreground)]">
                                Referencias:
                              </span>{' '}
                              {loc.additionalReferences ?? 'Sin referencias adicionales'}
                            </div>
                            {loc.latitude && loc.longitude ? (
                              <p className="cge-num text-[11px] text-[var(--muted-foreground)]">
                                GPS: {loc.latitude}, {loc.longitude}
                              </p>
                            ) : null}
                          </div>
                        </td>

                        <td className="px-4 py-3 align-top">
                          {loc.associatedCustomers.length === 0 ? (
                            <span className="text-xs text-[var(--muted-foreground)]">
                              Sin clientes
                            </span>
                          ) : (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]">
                                <Users
                                  className="h-3.5 w-3.5 text-[var(--primary)]"
                                  aria-hidden="true"
                                />
                                <span className="cge-num">
                                  {loc.associatedCustomers.length}
                                </span>
                                <span>asociado(s)</span>
                              </div>
                              <ul className="space-y-0.5 text-xs text-[var(--text-secondary)]">
                                {loc.associatedCustomers.slice(0, 2).map((c) => (
                                  <li key={c.customerId} className="truncate max-w-[200px]">
                                    {c.fullName}{' '}
                                    <span className="text-[var(--muted-foreground)]">
                                      ({c.roleInLocation})
                                    </span>
                                  </li>
                                ))}
                                {loc.associatedCustomers.length > 2 ? (
                                  <li className="text-[var(--muted-foreground)]">
                                    +{loc.associatedCustomers.length - 2} más
                                  </li>
                                ) : null}
                              </ul>
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3 align-top">
                          <div className="space-y-1">
                            {statusBadge(loc.status)}
                            {loc.status === 'MERGED' && loc.mergedIntoLocation ? (
                              <div className="text-xs text-[var(--text-secondary)]">
                                <p>
                                  Destino:{' '}
                                  <strong className="cge-num text-[var(--primary)]">
                                    {loc.mergedIntoLocation.locationCode}
                                  </strong>
                                </p>
                                {loc.mergedByUser ? (
                                  <p className="text-[11px] text-[var(--muted-foreground)]">
                                    Por {loc.mergedByUser.fullName}
                                  </p>
                                ) : null}
                                {loc.mergedAt ? (
                                  <p className="cge-num text-[11px] text-[var(--muted-foreground)]">
                                    {formatOperationalDateTime(loc.mergedAt)}
                                  </p>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        </td>

                        <td className="px-4 py-3 text-right align-top">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            {canUpdateLocation && loc.status !== 'MERGED' ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setEditingLocation(loc);
                                  setLocPrefill(null);
                                  setLocFormOpen(true);
                                }}
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Editar</span>
                              </Button>
                            ) : null}
                            {canMergeLocations && loc.status === 'ACTIVE' ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => void openMergeDialog(loc.id)}
                              >
                                <GitMerge
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                <span>Fusionar</span>
                              </Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-4 py-3 text-xs text-[var(--text-secondary)]">
              <span>
                Página <strong className="cge-num">{meta.page}</strong> de{' '}
                <strong className="cge-num">{meta.totalPages}</strong> ·{' '}
                <strong className="cge-num">{meta.total}</strong> ubicación(es)
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={meta.page <= 1 || loadingLocations}
                >
                  Anterior
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
                  disabled={meta.page >= meta.totalPages || loadingLocations}
                >
                  Siguiente
                </Button>
              </div>
            </div>
          </section>
        </div>
      ) : null}

      {/* ==================================================================== */}
      {/* TAB 2: ASISTENTE DE COINCIDENCIAS (PROP-OQ-006)                      */}
      {/* ==================================================================== */}
      {activeTab === 'match' ? (
        <div className="grid gap-5 lg:grid-cols-[380px_1fr]">
          <section className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4">
            <h2 className="font-heading text-base font-bold text-[var(--foreground)]">
              Verificar coincidencias de dirección
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Evalúa teléfono normalizado, barrio y similitud difusa con diccionario cardinal de Nicaragua (<strong>abajo ↔ oeste</strong>, <strong>arriba ↔ este</strong>). Nunca crea ni fusiona automáticamente.
            </p>

            <form onSubmit={handleMatchSubmit} className="mt-4 space-y-3.5" noValidate>
              {matchError ? (
                <Alert variant="danger" className="text-xs">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{matchError}</span>
                </Alert>
              ) : null}

              <div className="space-y-1">
                <Label htmlFor="match-phone">Teléfono (opcional, 8 dígitos NI)</Label>
                <Input
                  id="match-phone"
                  type="tel"
                  inputMode="tel"
                  value={matchPhone}
                  onChange={(e) => setMatchPhone(e.target.value)}
                  placeholder="Ej. +505 8888-1234"
                  className="cge-num"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="match-neighborhood">Barrio / Sector (opcional)</Label>
                <select
                  id="match-neighborhood"
                  value={matchNeighborhoodId}
                  onChange={(e) => setMatchNeighborhoodId(e.target.value)}
                  className={`${selectClass} w-full`}
                >
                  <option value="">Cualquier barrio</option>
                  {neighborhoods
                    .filter((n) => n.isActive)
                    .map((nb) => (
                      <option key={nb.id} value={nb.id}>
                        {nb.name}
                      </option>
                    ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="match-primary">Dirección principal</Label>
                <textarea
                  id="match-primary"
                  rows={2}
                  value={matchPrimaryAddress}
                  onChange={(e) => setMatchPrimaryAddress(e.target.value)}
                  placeholder="Ej. De la iglesia San Juan 2 cdra abajo"
                  className="w-full rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus-visible:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="match-refs">Referencias adicionales (separado)</Label>
                <textarea
                  id="match-refs"
                  rows={2}
                  value={matchReferences}
                  onChange={(e) => setMatchReferences(e.target.value)}
                  placeholder="Ej. Portón azul"
                  className="w-full rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus-visible:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                />
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <Button type="submit" disabled={matchLoading} className="flex-1">
                  <Search className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {matchLoading ? 'Buscando...' : 'Buscar coincidencias'}
                  </span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setMatchPhone('');
                    setMatchNeighborhoodId('');
                    setMatchPrimaryAddress('');
                    setMatchReferences('');
                    setMatchResult(null);
                    setMatchError(null);
                  }}
                >
                  Limpiar
                </Button>
              </div>
            </form>
          </section>

          <section
            data-testid="match-results-panel"
            className="space-y-4 rounded-lg border border-[var(--border)] bg-[var(--card)] p-4"
          >
            {!matchResult ? (
              <div className="flex min-h-[260px] flex-col items-center justify-center text-center">
                <Sparkles
                  className="h-8 w-8 text-[var(--muted-foreground)]"
                  aria-hidden="true"
                />
                <p className="mt-2 text-sm font-semibold text-[var(--foreground)]">
                  Ejecuta una búsqueda para ver candidatos ordenados
                </p>
                <p className="mt-1 max-w-md text-xs text-[var(--muted-foreground)]">
                  Los puntajes se evalúan contra los umbrales configurados del establecimiento y siempre requieren confirmación manual del operador.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[var(--foreground)]">
                      Resultado global:
                    </span>
                    {matchLevelBadge(matchResult.overallMatchLevel)}
                  </div>
                  <div className="cge-num text-xs text-[var(--muted-foreground)]">
                    Umbrales activos: Probable ≥ {matchResult.thresholdsApplied.probable} ·
                    Sugerida ≥ {matchResult.thresholdsApplied.suggested}
                  </div>
                </div>

                {matchResult.sharedPhoneWarning ? (
                  <Alert variant="warning" className="text-xs">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      <strong>Teléfono compartido:</strong> este número corresponde a{' '}
                      <strong className="cge-num">
                        {matchResult.matchedCustomers.length}
                      </strong>{' '}
                      clientes distintos:{' '}
                      {matchResult.matchedCustomers
                        .map((c) => `${c.fullName} (${c.customerCode})`)
                        .join(', ')}
                      . Confirma manualmente a qué cliente y domicilio corresponde la gestión.
                    </span>
                  </Alert>
                ) : matchResult.matchedCustomers.length === 1 ? (
                  <Alert variant="info" className="text-xs">
                    <Users className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      Cliente identificado por teléfono:{' '}
                      <strong>{matchResult.matchedCustomers[0].fullName}</strong> (
                      <span className="cge-num">
                        {matchResult.matchedCustomers[0].customerCode}
                      </span>{' '}
                      ·{' '}
                      <span className="cge-num">
                        {formatNiPhoneDisplay(matchResult.matchedCustomers[0].phone)}
                      </span>
                      ).
                    </span>
                  </Alert>
                ) : null}

                {matchResult.candidates.length === 0 ? (
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4 text-center">
                    <p className="text-sm font-semibold text-[var(--foreground)]">
                      Sin coincidencias que superen el umbral configurado
                    </p>
                    <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                      Puedes registrar esta dirección como una ubicación nueva en el establecimiento.
                    </p>
                    {canCreateLocation && matchPrimaryAddress.trim() ? (
                      <Button
                        type="button"
                        size="sm"
                        className="mt-3"
                        onClick={() => {
                          setEditingLocation(null);
                          setLocPrefill({
                            neighborhoodId: matchNeighborhoodId,
                            primaryAddress: matchPrimaryAddress.trim(),
                            additionalReferences: matchReferences.trim(),
                          });
                          setLocFormOpen(true);
                        }}
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        <span>Crear nueva ubicación con estos datos</span>
                      </Button>
                    ) : null}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs text-[var(--muted-foreground)]">
                      Confirmación manual obligatoria: revisa dirección principal, referencias y puntaje antes de reutilizar o crear un registro nuevo.
                    </p>

                    {matchResult.candidates.map((cand) => (
                      <article
                        key={cand.locationId}
                        className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 text-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="cge-num font-semibold text-[var(--primary)]">
                              {cand.locationCode}
                            </span>
                            {cand.neighborhoodName ? (
                              <Badge variant="neutral">{cand.neighborhoodName}</Badge>
                            ) : null}
                            {matchLevelBadge(cand.matchLevel)}
                            {cand.matchedByPhone ? (
                              <Badge variant="info">Coincidencia por teléfono</Badge>
                            ) : null}
                          </div>
                          <span className="cge-num text-sm font-bold text-[var(--foreground)]">
                            {(cand.score * 100).toFixed(2)} %
                          </span>
                        </div>

                        <div className="mt-2 space-y-1">
                          <p className="font-medium text-[var(--foreground)]">
                            {cand.primaryAddress}
                          </p>
                          <p className="text-xs text-[var(--text-secondary)]">
                            <strong>Referencias:</strong>{' '}
                            {cand.additionalReferences ?? 'Sin referencias adicionales'}
                          </p>
                        </div>

                        {cand.associatedCustomers.length > 0 ? (
                          <p className="mt-2 text-xs text-[var(--muted-foreground)]">
                            Clientes:{' '}
                            {cand.associatedCustomers
                              .map(
                                (c) =>
                                  `${c.fullName} (${c.roleInLocation}${c.operationalAlias ? ` · ${c.operationalAlias}` : ''})`,
                              )
                              .join(', ')}
                          </p>
                        ) : null}
                      </article>
                    ))}

                    {canCreateLocation && matchPrimaryAddress.trim() ? (
                      <div className="flex justify-end pt-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setEditingLocation(null);
                            setLocPrefill({
                              neighborhoodId: matchNeighborhoodId,
                              primaryAddress: matchPrimaryAddress.trim(),
                              additionalReferences: matchReferences.trim(),
                            });
                            setLocFormOpen(true);
                          }}
                        >
                          <Plus className="h-4 w-4" aria-hidden="true" />
                          <span>Registrar como nueva ubicación (requiere confirmación si duplica)</span>
                        </Button>
                      </div>
                    ) : null}
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      ) : null}

      {/* ==================================================================== */}
      {/* TAB 3: CATÁLOGO DE BARRIOS (EXCLUSIVO GENERAL_ADMIN — SCR-08)        */}
      {/* ==================================================================== */}
      {activeTab === 'neighborhoods' && canManageNeighborhoods ? (
        <div className="space-y-4">
          {nbError ? (
            <Alert variant="danger" className="text-sm">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{nbError}</span>
            </Alert>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-[var(--text-secondary)]">
              Administra barrios, sectores y alias de búsqueda de{' '}
              <strong>{activeEstablishment?.name ?? 'Sutiaba'}</strong>.
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setEditingNb(null);
                setNbFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Nuevo barrio</span>
            </Button>
          </div>

          <section className="rounded-lg border border-[var(--border)] bg-[var(--card)]">
            <div
              tabIndex={0}
              role="region"
              aria-labelledby={nbTableCaptionId}
              className="overflow-x-auto"
            >
              <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                <caption id={nbTableCaptionId} className="sr-only">
                  Catálogo de barrios del establecimiento
                </caption>
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                    <th scope="col" className="px-4 py-3">
                      Barrio / Municipio
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Alias de búsqueda
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      Ubicaciones activas
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Estado
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {loadingNeighborhoods && neighborhoods.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-8 text-center text-sm text-[var(--muted-foreground)]"
                      >
                        Cargando barrios...
                      </td>
                    </tr>
                  ) : (
                    neighborhoods.map((nb) => (
                      <tr
                        key={nb.id}
                        className="border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--surface-subtle)]"
                      >
                        <th scope="row" className="px-4 py-3 font-normal">
                          <p className="font-semibold text-[var(--foreground)]">
                            {nb.name}
                          </p>
                          <p className="text-xs text-[var(--muted-foreground)]">
                            {nb.municipality} · clave: {nb.normalizedName}
                          </p>
                        </th>
                        <td className="px-4 py-3">
                          {nb.aliases.length === 0 ? (
                            <span className="text-xs text-[var(--muted-foreground)]">
                              Sin alias
                            </span>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {nb.aliases.map((alias) => (
                                <Badge key={alias} variant="neutral">
                                  {alias}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="cge-num px-4 py-3 text-right font-semibold">
                          {nb.activeLocationsCount}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={nb.isActive ? 'success' : 'neutral'}>
                            {nb.isActive ? 'Activo' : 'Inactivo'}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setEditingNb(nb);
                              setNbFormOpen(true);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Editar</span>
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}

      {/* Modales */}
      <LocationFormModal
        open={locFormOpen}
        location={editingLocation}
        prefill={locPrefill}
        neighborhoods={neighborhoods}
        establishmentId={establishmentId}
        canManageStatus={canMergeLocations}
        onClose={() => {
          setLocFormOpen(false);
          setEditingLocation(null);
          setLocPrefill(null);
        }}
        onSaved={handleLocationSaved}
      />

      {canManageNeighborhoods ? (
        <NeighborhoodFormModal
          open={nbFormOpen}
          neighborhood={editingNb}
          establishmentId={establishmentId}
          onClose={() => {
            setNbFormOpen(false);
            setEditingNb(null);
          }}
          onSaved={handleNeighborhoodSaved}
        />
      ) : null}

      {canMergeLocations ? (
        <MergeLocationsModal
          open={mergeOpen}
          initialSourceId={mergeSourceId}
          activeLocations={activeLocationsForMerge}
          establishmentId={establishmentId}
          onClose={() => {
            setMergeOpen(false);
            setMergeSourceId(null);
          }}
          onMerged={handleMerged}
        />
      ) : null}
    </div>
  );
}
