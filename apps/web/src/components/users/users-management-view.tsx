'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  KeyRound,
  Pencil,
  RefreshCw,
  Search,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { usersApi } from '@/lib/api/client';
import { getHumanErrorMessage, isAbortError } from '@/lib/api/error-messages';
import type {
  PaginationMeta,
  SortOrder,
  UserListItem,
  UserRole,
  UserSortField,
} from '@/lib/api/types';
import { PERMISSIONS, ROLE_LABELS } from '@/lib/auth/permissions';
import { useSession } from '@/lib/auth/session-context';
import { formatOperationalDate } from '@/lib/format/dates';
import { cn } from '@/lib/utils';
import type { TemporaryPasswordOutcome } from './temporary-password-modal';

// Carga diferida de modales secundarios (solo cuando se abren)
const CreateUserModal = dynamic(() => import('./create-user-modal'), {
  ssr: false,
});
const EditUserModal = dynamic(() => import('./edit-user-modal'), {
  ssr: false,
});
const DeactivateUserModal = dynamic(() => import('./deactivate-user-modal'), {
  ssr: false,
});
const ResetPasswordModal = dynamic(() => import('./reset-password-modal'), {
  ssr: false,
});
const TemporaryPasswordModal = dynamic(
  () => import('./temporary-password-modal'),
  { ssr: false },
);

export function UsersManagementView() {
  const pathname = usePathname();
  const { session, activeEstablishment, hasPermission } = useSession();

  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [roleFilter, setRoleFilter] = React.useState<UserRole | ''>('');
  const [statusFilter, setStatusFilter] = React.useState<'all' | 'active' | 'inactive'>('all');
  const [sortBy, setSortBy] = React.useState<UserSortField>('createdAt');
  const [sortOrder, setSortOrder] = React.useState<SortOrder>('desc');
  const [page, setPage] = React.useState(1);
  const [limit, setLimit] = React.useState(20);

  const [users, setUsers] = React.useState<UserListItem[]>([]);
  const [meta, setMeta] = React.useState<PaginationMeta>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = React.useState(true);
  const [isStale, setIsStale] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [successNotice, setSuccessNotice] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);

  // Modales (cargados bajo demanda)
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editingUser, setEditingUser] = React.useState<UserListItem | null>(null);
  const [deactivatingUser, setDeactivatingUser] = React.useState<UserListItem | null>(null);
  const [resettingUser, setResettingUser] = React.useState<UserListItem | null>(null);
  const [reactivatingId, setReactivatingId] = React.useState<string | null>(null);
  const [tempPasswordOutcome, setTempPasswordOutcome] =
    React.useState<TemporaryPasswordOutcome | null>(null);

  const requestSeqRef = React.useRef(0);
  const hasLoadedOnceRef = React.useRef(false);

  // Limpia cualquier contraseña temporal en memoria al cambiar de ruta o desmontar
  React.useEffect(() => {
    return () => {
      setTempPasswordOutcome(null);
    };
  }, [pathname]);

  // Debounce 350ms para búsqueda
  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Consulta server-side con AbortController + requestSeq para descartar respuestas fuera de orden
  React.useEffect(() => {
    if (!session) return;

    const seq = ++requestSeqRef.current;
    const controller = new AbortController();

    async function fetchUsers() {
      setLoading(true);
      try {
        const isActiveParam =
          statusFilter === 'active'
            ? true
            : statusFilter === 'inactive'
              ? false
              : '';

        const res = await usersApi.list(
          {
            page,
            limit,
            search: debouncedSearch || undefined,
            role: roleFilter || undefined,
            isActive: isActiveParam,
            sortBy,
            sortOrder,
          },
          {
            establishmentId: activeEstablishment?.id ?? null,
            signal: controller.signal,
          },
        );

        if (seq !== requestSeqRef.current) return;

        setUsers(res.data);
        setMeta(res.meta);
        setErrorMsg(null);
        setIsStale(false);
        hasLoadedOnceRef.current = true;
      } catch (err: unknown) {
        if (isAbortError(err) || seq !== requestSeqRef.current) return;
        const friendly = getHumanErrorMessage(
          err,
          'No fue posible actualizar la información.',
        );
        setErrorMsg(friendly);
        if (hasLoadedOnceRef.current) {
          setIsStale(true);
        }
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    }

    void fetchUsers();
    return () => {
      controller.abort();
    };
  }, [
    session,
    activeEstablishment?.id,
    page,
    limit,
    debouncedSearch,
    roleFilter,
    statusFilter,
    sortBy,
    sortOrder,
    refreshTick,
  ]);

  if (!session) return null;

  const isAdmin = session.user.role === 'GENERAL_ADMIN';
  const canCreate = hasPermission(PERMISSIONS.IAM_USERS_CREATE);
  const canUpdate = isAdmin && hasPermission(PERMISSIONS.IAM_USERS_UPDATE);
  const canDeactivate = isAdmin && hasPermission(PERMISSIONS.IAM_USERS_DEACTIVATE);
  const canResetPassword =
    isAdmin && hasPermission(PERMISSIONS.IAM_USERS_RESET_PASSWORD);
  const showActionsColumn = canUpdate || canDeactivate || canResetPassword;

  // Bloquea mutaciones mientras la tabla muestra datos desactualizados tras un fallo de recarga
  const mutationsDisabled = isStale || loading;

  const hasActiveFilters =
    searchInput.trim().length > 0 ||
    roleFilter !== '' ||
    statusFilter !== 'all';

  function handleClearFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setRoleFilter('');
    setStatusFilter('all');
    setPage(1);
  }

  function handleSort(field: UserSortField) {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder(field === 'createdAt' ? 'desc' : 'asc');
    }
    setPage(1);
  }

  async function handleQuickReactivate(user: UserListItem) {
    if (mutationsDisabled || reactivatingId) return;
    setSuccessNotice(null);
    setReactivatingId(user.id);
    try {
      await usersApi.update(
        user.id,
        { isActive: true },
        { establishmentId: activeEstablishment?.id ?? null },
      );
      setSuccessNotice(`La cuenta de ${user.fullName} fue reactivada.`);
      setRefreshTick((t) => t + 1);
    } catch (err: unknown) {
      setErrorMsg(
        getHumanErrorMessage(err, 'No fue posible reactivar la cuenta.'),
      );
    } finally {
      setReactivatingId(null);
    }
  }

  const rangeStart = meta.total === 0 ? 0 : (meta.page - 1) * meta.limit + 1;
  const rangeEnd = Math.min(meta.page * meta.limit, meta.total);

  return (
    <div className="space-y-5">
      {/* Encabezado operativo */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-heading text-2xl font-bold leading-8 tracking-[-0.02em] text-[var(--foreground)]">
            Gestión de Usuarios
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {isAdmin
              ? 'Administra las cuentas, roles y accesos del establecimiento.'
              : 'Consulta motorizados activos y registra nuevas cuentas de reparto.'}
          </p>
        </div>

        {canCreate ? (
          <Button
            type="button"
            onClick={() => {
              setSuccessNotice(null);
              setCreateOpen(true);
            }}
            disabled={mutationsDisabled}
            className="shrink-0"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            <span>{isAdmin ? 'Nuevo usuario' : 'Nuevo motorizado'}</span>
          </Button>
        ) : null}
      </div>

      {/* Confirmación no bloqueante de acción exitosa */}
      {successNotice ? (
        <Alert variant="success" className="items-center justify-between">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{successNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessNotice(null)}
            aria-label="Cerrar aviso"
            className="rounded p-1 hover:bg-[#d1fae5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </Alert>
      ) : null}

      {/* Banner Stale Data cuando falla recarga con filas previas */}
      {isStale ? (
        <Alert
          variant="warning"
          data-testid="stale-data-banner"
          className="flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">
                No fue posible actualizar la información. Estás viendo los últimos
                datos cargados.
              </p>
              {errorMsg ? (
                <p className="mt-0.5 text-xs">{errorMsg}</p>
              ) : null}
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setRefreshTick((t) => t + 1)}
            className="shrink-0 bg-[var(--card)]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reintentar</span>
          </Button>
        </Alert>
      ) : null}

      {/* Panel principal plano (#FFFFFF sobre #F7F7F5, sin tarjetas anidadas) */}
      <section
        aria-labelledby="users-table-heading"
        className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)]"
      >
        <h2 id="users-table-heading" className="sr-only">
          Listado de usuarios del establecimiento
        </h2>

        {/* Barra de búsqueda y filtros */}
        <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative min-w-0 flex-1 lg:max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label="Buscar usuarios"
              placeholder="Buscar por nombre, usuario, correo o código MOT..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="pl-9"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAdmin ? (
              <select
                aria-label="Filtrar por rol"
                value={roleFilter}
                onChange={(e) => {
                  setRoleFilter(e.target.value as UserRole | '');
                  setPage(1);
                }}
                className="h-10 rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 text-sm text-[var(--foreground)] focus-visible:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                <option value="">Todos los roles</option>
                <option value="GENERAL_ADMIN">Administrador General</option>
                <option value="ACCOUNTING">Contabilidad</option>
                <option value="DRIVER">Motorizado</option>
              </select>
            ) : null}

            <select
              aria-label="Filtrar por estado"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'all' | 'active' | 'inactive');
                setPage(1);
              }}
              className="h-10 rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 text-sm text-[var(--foreground)] focus-visible:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              <option value="all">Todos los estados</option>
              <option value="active">Activos</option>
              <option value="inactive">Inactivos</option>
            </select>

            {hasActiveFilters ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleClearFilters}
                className="h-10"
              >
                Limpiar filtros
              </Button>
            ) : null}
          </div>
        </div>

        {/* Estado de error inicial (sin datos previos) */}
        {errorMsg && !isStale && users.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
            <Alert variant="danger" className="max-w-lg text-left">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </Alert>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setRefreshTick((t) => t + 1)}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reintentar</span>
            </Button>
          </div>
        ) : loading && users.length === 0 ? (
          <div className="space-y-3 p-5" aria-live="polite">
            <p className="text-sm text-[var(--text-secondary)]">
              Cargando usuarios...
            </p>
            <div className="h-10 animate-pulse rounded-lg bg-[var(--secondary)]" />
            <div className="h-10 animate-pulse rounded-lg bg-[var(--secondary)]" />
            <div className="h-10 animate-pulse rounded-lg bg-[var(--secondary)]" />
          </div>
        ) : users.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
            <p className="font-heading text-base font-semibold text-[var(--foreground)]">
              {hasActiveFilters
                ? 'No encontramos usuarios con esos criterios.'
                : 'No hay usuarios registrados.'}
            </p>
            {hasActiveFilters ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleClearFilters}
                className="mt-2"
              >
                Limpiar filtros
              </Button>
            ) : null}
          </div>
        ) : (
          <div className={cn(isStale && 'opacity-75')}>
            {/* Tabla semántica Desktop y Tablet (>= 768px) */}
            <div
              tabIndex={0}
              role="region"
              aria-labelledby="users-table-heading"
              className="hidden overflow-x-auto md:block"
            >
              <table className="w-full border-collapse text-left text-sm">
                <caption className="sr-only">
                  Usuarios registrados en {activeEstablishment?.name ?? 'Sutiaba'}
                </caption>
                <thead className="sticky top-0 z-10 border-b border-[var(--border)] bg-[var(--surface-subtle)] text-[13px] font-semibold text-[var(--text-secondary)]">
                  <tr>
                    <th scope="col" className="px-4 py-3">
                      <SortableHeader
                        label="Nombre"
                        active={sortBy === 'fullName'}
                        order={sortOrder}
                        onClick={() => handleSort('fullName')}
                      />
                    </th>
                    <th scope="col" className="px-4 py-3">
                      <SortableHeader
                        label="Usuario"
                        active={sortBy === 'username'}
                        order={sortOrder}
                        onClick={() => handleSort('username')}
                      />
                    </th>
                    <th scope="col" className="px-4 py-3">
                      <SortableHeader
                        label="Rol"
                        active={sortBy === 'role'}
                        order={sortOrder}
                        onClick={() => handleSort('role')}
                      />
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Estado
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Motorizado
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      <SortableHeader
                        label="Registro"
                        active={sortBy === 'createdAt'}
                        order={sortOrder}
                        align="right"
                        onClick={() => handleSort('createdAt')}
                      />
                    </th>
                    {showActionsColumn ? (
                      <th scope="col" className="px-4 py-3 text-right">
                        Acciones
                      </th>
                    ) : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {users.map((u) => {
                    const isSelf = u.id === session.user.id;
                    return (
                      <tr
                        key={u.id}
                        className="transition-colors hover:bg-[var(--surface-subtle)]"
                      >
                        <th
                          scope="row"
                          className="px-4 py-3 font-medium text-[var(--foreground)]"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-[var(--foreground)]">
                              {u.fullName}
                              {isSelf ? (
                                <span className="ml-1.5 text-xs font-normal text-[var(--muted-foreground)]">
                                  (Tú)
                                </span>
                              ) : null}
                            </p>
                            {u.email ? (
                              <p className="text-xs font-normal text-[var(--text-secondary)]">
                                {u.email}
                              </p>
                            ) : null}
                          </div>
                        </th>
                        <td className="px-4 py-3 text-[var(--text-secondary)]">
                          <span className="cge-num text-[13px] font-medium text-[var(--foreground)]">
                            {u.username}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            variant={
                              u.role === 'GENERAL_ADMIN'
                                ? 'info'
                                : u.role === 'ACCOUNTING'
                                  ? 'neutral'
                                  : 'success'
                            }
                          >
                            {ROLE_LABELS[u.role]}
                          </Badge>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant={u.isActive ? 'success' : 'neutral'}>
                              {u.isActive ? 'Activo' : 'Inactivo'}
                            </Badge>
                            {u.mustChangePassword && u.isActive ? (
                              <Badge variant="warning">Clave temporal</Badge>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-[var(--text-secondary)]">
                          {u.driverProfile ? (
                            <div className="space-y-0.5">
                              <p className="cge-num text-[13px] font-semibold text-[var(--foreground)]">
                                {u.driverProfile.driverCode}
                              </p>
                              {u.driverProfile.vehiclePlate ? (
                                <p className="cge-num text-xs text-[var(--muted-foreground)]">
                                  {u.driverProfile.vehiclePlate}
                                </p>
                              ) : null}
                            </div>
                          ) : (
                            <span className="text-[var(--muted-foreground)]">—</span>
                          )}
                        </td>
                        <td className="cge-num px-4 py-3 text-right text-[13px] text-[var(--text-secondary)]">
                          {formatOperationalDate(u.createdAt)}
                        </td>
                        {showActionsColumn ? (
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {canUpdate ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={mutationsDisabled}
                                  onClick={() => {
                                    setSuccessNotice(null);
                                    setEditingUser(u);
                                  }}
                                  aria-label={`Editar a ${u.fullName}`}
                                  title="Editar usuario"
                                  className="h-8 px-2.5"
                                >
                                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span className="hidden xl:inline">Editar</span>
                                </Button>
                              ) : null}

                              {canResetPassword ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={mutationsDisabled}
                                  onClick={() => {
                                    setSuccessNotice(null);
                                    setResettingUser(u);
                                  }}
                                  aria-label={`Restablecer contraseña de ${u.fullName}`}
                                  title="Restablecer contraseña"
                                  className="h-8 px-2.5"
                                >
                                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span className="hidden xl:inline">Restablecer</span>
                                </Button>
                              ) : null}

                              {u.isActive && canDeactivate && !isSelf ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={mutationsDisabled}
                                  onClick={() => {
                                    setSuccessNotice(null);
                                    setDeactivatingUser(u);
                                  }}
                                  aria-label={`Desactivar a ${u.fullName}`}
                                  title="Desactivar cuenta"
                                  className="h-8 border-[var(--status-danger-border)] px-2.5 text-[var(--status-danger-text)] hover:bg-[var(--status-danger-bg)]"
                                >
                                  <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span className="hidden xl:inline">Desactivar</span>
                                </Button>
                              ) : null}

                              {!u.isActive && canUpdate ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={mutationsDisabled || reactivatingId === u.id}
                                  onClick={() => void handleQuickReactivate(u)}
                                  aria-label={`Reactivar a ${u.fullName}`}
                                  title="Reactivar cuenta"
                                  className="h-8 border-[var(--status-success-border)] px-2.5 text-[var(--status-success-text)] hover:bg-[var(--status-success-bg)]"
                                >
                                  <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span className="hidden xl:inline">Reactivar</span>
                                </Button>
                              ) : null}
                            </div>
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Vista apilada móvil (< 768px — cero scroll horizontal en 375px/390px) */}
            <ul className="divide-y divide-[var(--border-subtle)] md:hidden">
              {users.map((u) => {
                const isSelf = u.id === session.user.id;
                return (
                  <li key={u.id} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-heading text-sm font-semibold text-[var(--foreground)]">
                          {u.fullName}
                          {isSelf ? (
                            <span className="ml-1.5 text-xs font-normal text-[var(--muted-foreground)]">
                              (Tú)
                            </span>
                          ) : null}
                        </p>
                        <p className="cge-num text-xs text-[var(--text-secondary)]">
                          @{u.username}
                        </p>
                        {u.email ? (
                          <p className="truncate text-xs text-[var(--muted-foreground)]">
                            {u.email}
                          </p>
                        ) : null}
                      </div>
                      <Badge variant={u.isActive ? 'success' : 'neutral'}>
                        {u.isActive ? 'Activo' : 'Inactivo'}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                      <Badge
                        variant={
                          u.role === 'GENERAL_ADMIN'
                            ? 'info'
                            : u.role === 'ACCOUNTING'
                              ? 'neutral'
                              : 'success'
                        }
                      >
                        {ROLE_LABELS[u.role]}
                      </Badge>
                      {u.mustChangePassword && u.isActive ? (
                        <Badge variant="warning">Clave temporal</Badge>
                      ) : null}
                      {u.driverProfile ? (
                        <span className="cge-num font-semibold text-[var(--foreground)]">
                          {u.driverProfile.driverCode}
                        </span>
                      ) : null}
                      <span className="cge-num ml-auto text-[var(--muted-foreground)]">
                        {formatOperationalDate(u.createdAt)}
                      </span>
                    </div>

                    {showActionsColumn ? (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {canUpdate ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={mutationsDisabled}
                            onClick={() => {
                              setSuccessNotice(null);
                              setEditingUser(u);
                            }}
                            className="h-10 flex-1"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Editar</span>
                          </Button>
                        ) : null}

                        {canResetPassword ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={mutationsDisabled}
                            onClick={() => {
                              setSuccessNotice(null);
                              setResettingUser(u);
                            }}
                            className="h-10 flex-1"
                          >
                            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Restablecer</span>
                          </Button>
                        ) : null}

                        {u.isActive && canDeactivate && !isSelf ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={mutationsDisabled}
                            onClick={() => {
                              setSuccessNotice(null);
                              setDeactivatingUser(u);
                            }}
                            className="h-10 w-full border-[var(--status-danger-border)] text-[var(--status-danger-text)] hover:bg-[var(--status-danger-bg)]"
                          >
                            <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Desactivar cuenta</span>
                          </Button>
                        ) : null}

                        {!u.isActive && canUpdate ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={mutationsDisabled || reactivatingId === u.id}
                            onClick={() => void handleQuickReactivate(u)}
                            className="h-10 w-full border-[var(--status-success-border)] text-[var(--status-success-text)] hover:bg-[var(--status-success-bg)]"
                          >
                            <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Reactivar cuenta</span>
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* Pie de paginación server-side */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-4 py-3 text-xs text-[var(--text-secondary)]">
          <div className="flex items-center gap-3">
            <span className="cge-num">
              Mostrando {rangeStart}–{rangeEnd} de {meta.total}
            </span>
            <select
              aria-label="Registros por página"
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value));
                setPage(1);
              }}
              className="cge-num h-8 rounded-md border border-[var(--input)] bg-[var(--card)] px-2 text-xs text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              <option value={10}>10 / pág</option>
              <option value={20}>20 / pág</option>
              <option value={50}>50 / pág</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading || meta.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-8"
            >
              Anterior
            </Button>
            <span className="cge-num px-1 font-medium text-[var(--foreground)]">
              {meta.page} / {meta.totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading || meta.page >= meta.totalPages}
              onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
              className="h-8"
            >
              Siguiente
            </Button>
          </div>
        </div>
      </section>

      {/* Modales cargados con next/dynamic únicamente cuando están abiertos */}
      {createOpen ? (
        <CreateUserModal
          open={createOpen}
          actorRole={session.user.role}
          establishmentId={activeEstablishment?.id ?? null}
          establishments={session.establishments}
          onClose={() => setCreateOpen(false)}
          onSuccess={(outcome) => {
            setCreateOpen(false);
            setTempPasswordOutcome(outcome);
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}

      {editingUser ? (
        <EditUserModal
          user={editingUser}
          currentUserId={session.user.id}
          establishmentId={activeEstablishment?.id ?? null}
          establishments={session.establishments}
          onClose={() => setEditingUser(null)}
          onUpdated={(updated) => {
            setEditingUser(null);
            setSuccessNotice(`Se guardaron los cambios de ${updated.fullName}.`);
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}

      {deactivatingUser ? (
        <DeactivateUserModal
          user={deactivatingUser}
          establishmentId={activeEstablishment?.id ?? null}
          onClose={() => setDeactivatingUser(null)}
          onDeactivated={(updated) => {
            setDeactivatingUser(null);
            setSuccessNotice(`La cuenta de ${updated.fullName} fue desactivada.`);
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}

      {resettingUser ? (
        <ResetPasswordModal
          user={resettingUser}
          establishmentId={activeEstablishment?.id ?? null}
          onClose={() => setResettingUser(null)}
          onResetSuccess={(outcome) => {
            setResettingUser(null);
            setTempPasswordOutcome(outcome);
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}

      {tempPasswordOutcome ? (
        <TemporaryPasswordModal
          outcome={tempPasswordOutcome}
          onClose={() => setTempPasswordOutcome(null)}
        />
      ) : null}
    </div>
  );
}

function SortableHeader({
  label,
  active,
  order,
  align = 'left',
  onClick,
}: {
  label: string;
  active: boolean;
  order: SortOrder;
  align?: 'left' | 'right';
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1 rounded px-1 py-0.5 text-[13px] font-semibold transition-colors hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
        active ? 'text-[var(--primary)]' : 'text-[var(--text-secondary)]',
        align === 'right' && 'ml-auto flex-row-reverse',
      )}
    >
      <span>{label}</span>
      <ArrowUpDown
        className={cn(
          'h-3.5 w-3.5 shrink-0',
          active ? 'text-[var(--primary)]' : 'opacity-50',
        )}
        aria-hidden="true"
      />
      <span className="sr-only">
        {active
          ? order === 'asc'
            ? 'orden ascendente'
            : 'orden descendente'
          : 'ordenar'}
      </span>
    </button>
  );
}
