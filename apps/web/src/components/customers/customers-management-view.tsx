'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { customersApi } from '@/lib/api/client';
import { getHumanErrorMessage, isAbortError } from '@/lib/api/error-messages';
import type { CustomerItem, PaginationMeta } from '@/lib/api/types';
import { PERMISSIONS } from '@/lib/auth/permissions';
import { useSession } from '@/lib/auth/session-context';
import { formatNiPhoneDisplay } from './customer-modals';

const CustomerFormModal = dynamic(
  () => import('./customer-modals').then((m) => m.CustomerFormModal),
  { ssr: false },
);
const CustomerDetailModal = dynamic(
  () => import('./customer-modals').then((m) => m.CustomerDetailModal),
  { ssr: false },
);
const DeactivateCustomerModal = dynamic(
  () => import('./customer-modals').then((m) => m.DeactivateCustomerModal),
  { ssr: false },
);

type StatusFilter = 'all' | 'active' | 'inactive';

const EMPTY_META: PaginationMeta = { page: 1, limit: 15, total: 0, totalPages: 1 };
const PAGE_SIZE = 15;

export function CustomersManagementView() {
  const { activeEstablishment, hasPermission } = useSession();
  const establishmentId = activeEstablishment?.id ?? null;

  const canCreate = hasPermission(PERMISSIONS.CUSTOMERS_CREATE);
  const canUpdate = hasPermission(PERMISSIONS.CUSTOMERS_UPDATE);
  const canDeactivate = hasPermission(PERMISSIONS.CUSTOMERS_DEACTIVATE);

  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>('active');
  const [page, setPage] = React.useState(1);
  const [refreshTick, setRefreshTick] = React.useState(0);

  const [customers, setCustomers] = React.useState<CustomerItem[]>([]);
  const [meta, setMeta] = React.useState<PaginationMeta>(EMPTY_META);
  const [loading, setLoading] = React.useState(true);
  const [isStale, setIsStale] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [successNotice, setSuccessNotice] = React.useState<string | null>(null);
  const [sharedPhoneBanner, setSharedPhoneBanner] = React.useState<string | null>(
    null,
  );

  const [formOpen, setFormOpen] = React.useState(false);
  const [editingCustomer, setEditingCustomer] = React.useState<CustomerItem | null>(
    null,
  );
  const [detailCustomerId, setDetailCustomerId] = React.useState<string | null>(
    null,
  );
  const [deactivatingCustomer, setDeactivatingCustomer] =
    React.useState<CustomerItem | null>(null);

  const tableCaptionId = React.useId();

  React.useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  React.useEffect(() => {
    if (!establishmentId) return;
    const controller = new AbortController();
    setLoading(true);
    setErrorMsg(null);

    const isActiveParam =
      statusFilter === 'active'
        ? true
        : statusFilter === 'inactive'
          ? false
          : '';

    customersApi
      .list(
        {
          page,
          limit: PAGE_SIZE,
          search: debouncedSearch || undefined,
          isActive: isActiveParam,
          sortBy: 'createdAt',
          sortOrder: 'desc',
        },
        { establishmentId, signal: controller.signal },
      )
      .then((res) => {
        setCustomers(res.data);
        setMeta(res.meta);
        setIsStale(false);
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setErrorMsg(getHumanErrorMessage(err));
        setIsStale(true);
      })
      .finally(() => {
        setLoading(false);
      });

    return () => controller.abort();
  }, [establishmentId, page, debouncedSearch, statusFilter, refreshTick]);

  function handleCustomerSaved(saved: CustomerItem, isEdit: boolean) {
    setFormOpen(false);
    setEditingCustomer(null);
    setSuccessNotice(
      isEdit
        ? `Cliente ${saved.fullName} (${saved.customerCode}) actualizado correctamente.`
        : `Cliente ${saved.fullName} (${saved.customerCode}) registrado correctamente.`,
    );
    if (saved.sharedPhoneWarning && saved.sharedPhoneMatches.length > 0) {
      const summary = saved.sharedPhoneMatches
        .map(
          (m) =>
            `${formatNiPhoneDisplay(m.normalizedPhone)} (compartido con ${m.otherCustomers.map((c) => c.fullName).join(', ')})`,
        )
        .join('; ');
      setSharedPhoneBanner(
        `Advertencia de teléfono compartido: ${summary}. No se fusionaron clientes automáticamente.`,
      );
    } else {
      setSharedPhoneBanner(null);
    }
    setRefreshTick((n) => n + 1);
  }

  function handleDeactivated(updated: CustomerItem) {
    setDeactivatingCustomer(null);
    setSuccessNotice(
      `Cliente ${updated.fullName} (${updated.customerCode}) desactivado lógicamente.`,
    );
    setRefreshTick((n) => n + 1);
  }

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-[var(--foreground)]">
            Directorio de Clientes
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Cartera aislada de{' '}
            <strong className="font-semibold text-[var(--foreground)]">
              {activeEstablishment?.name ?? 'Centro Gas Express Sutiaba'}
            </strong>{' '}
            · Relación N:M con ubicaciones físicas y detección de teléfonos compartidos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setRefreshTick((n) => n + 1)}
            disabled={loading}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Actualizar</span>
          </Button>
          {canCreate ? (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setEditingCustomer(null);
                setFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Nuevo cliente</span>
            </Button>
          ) : null}
        </div>
      </header>

      {/* Avisos */}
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

      {sharedPhoneBanner ? (
        <Alert
          variant="warning"
          data-testid="shared-phone-warning-banner"
          className="items-center justify-between text-sm"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{sharedPhoneBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setSharedPhoneBanner(null)}
            aria-label="Cerrar advertencia"
            className="rounded p-1 hover:bg-black/5"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </Alert>
      ) : null}

      {errorMsg ? (
        <Alert variant="danger" className="text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </Alert>
      ) : null}

      {/* Barra de búsqueda y filtros */}
      <search className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4">
        <div className="grid gap-3 md:grid-cols-[1fr_auto_auto]">
          <div className="relative">
            <label htmlFor="customers-search-input" className="sr-only">
              Buscar clientes por nombre, código o teléfono de 8 dígitos
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]"
              aria-hidden="true"
            />
            <Input
              id="customers-search-input"
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Buscar por nombre, código CLI-... o teléfono (ej. 8888-1234 o +505)"
              className="pl-9"
              autoCorrect="off"
              spellCheck={false}
            />
          </div>

          <div
            role="group"
            aria-label="Filtrar clientes por estado"
            className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-1"
          >
            {(
              [
                { id: 'active', label: 'Activos' },
                { id: 'inactive', label: 'Inactivos' },
                { id: 'all', label: 'Todos' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setStatusFilter(opt.id);
                  setPage(1);
                }}
                aria-pressed={statusFilter === opt.id}
                className={
                  statusFilter === opt.id
                    ? 'rounded-md bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-white'
                    : 'rounded-md px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--foreground)]'
                }
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-end text-xs text-[var(--muted-foreground)]">
            <span className="cge-num font-semibold text-[var(--foreground)]">
              {meta.total}
            </span>
            <span className="ml-1">cliente(s)</span>
          </div>
        </div>
      </search>

      {/* Tabla de clientes */}
      <section className="rounded-lg border border-[var(--border)] bg-[var(--card)]">
        <div
          tabIndex={0}
          role="region"
          aria-labelledby={tableCaptionId}
          className="overflow-x-auto"
        >
          <table className="w-full min-w-[720px] border-collapse text-left text-sm">
            <caption id={tableCaptionId} className="sr-only">
              Listado de clientes registrados en el establecimiento
            </caption>
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                <th scope="col" className="px-4 py-3">
                  Cliente
                </th>
                <th scope="col" className="px-4 py-3">
                  Teléfonos
                </th>
                <th scope="col" className="px-4 py-3">
                  Ubicaciones (N:M)
                </th>
                <th scope="col" className="px-4 py-3">
                  Estado
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody className={isStale ? 'opacity-60' : undefined}>
              {loading && customers.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-10 text-center text-sm text-[var(--muted-foreground)]"
                  >
                    Cargando clientes del establecimiento...
                  </td>
                </tr>
              ) : customers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center">
                    <div className="mx-auto flex max-w-md flex-col items-center gap-2">
                      <Users
                        className="h-8 w-8 text-[var(--muted-foreground)]"
                        aria-hidden="true"
                      />
                      <p className="text-sm font-semibold text-[var(--foreground)]">
                        No se encontraron clientes
                      </p>
                      <p className="text-xs text-[var(--muted-foreground)]">
                        {debouncedSearch
                          ? 'Prueba con otro nombre, código o número de 8 dígitos.'
                          : 'Registra el primer cliente para gestionar teléfonos y domicilios en Sutiaba.'}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                customers.map((customer) => {
                  const primaryPhone =
                    customer.phones.find((p) => p.isPrimary) ??
                    customer.phones[0] ??
                    null;
                  const primaryLocation =
                    customer.locations.find((l) => l.isPrimary) ??
                    customer.locations[0] ??
                    null;

                  return (
                    <tr
                      key={customer.id}
                      className="border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--surface-subtle)]"
                    >
                      <th scope="row" className="px-4 py-3 font-normal align-top">
                        <p className="font-semibold text-[var(--foreground)]">
                          {customer.fullName}
                        </p>
                        <p className="cge-num mt-0.5 text-xs text-[var(--muted-foreground)]">
                          {customer.customerCode}
                        </p>
                      </th>

                      <td className="px-4 py-3 align-top">
                        {primaryPhone ? (
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Phone
                                className="h-3.5 w-3.5 text-[var(--primary)]"
                                aria-hidden="true"
                              />
                              <span className="cge-num font-semibold text-[var(--foreground)]">
                                {formatNiPhoneDisplay(primaryPhone.normalizedPhone)}
                              </span>
                              {customer.phones.length > 1 ? (
                                <Badge variant="neutral">
                                  +{customer.phones.length - 1}
                                </Badge>
                              ) : null}
                            </div>
                            {customer.sharedPhoneWarning ? (
                              <Badge variant="warning">
                                <AlertTriangle
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                                Teléfono compartido
                              </Badge>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-xs text-[var(--muted-foreground)]">
                            Sin teléfono
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top">
                        {primaryLocation ? (
                          <div className="max-w-xs space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <MapPin
                                className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]"
                                aria-hidden="true"
                              />
                              <span className="cge-num text-xs font-semibold text-[var(--primary)]">
                                {primaryLocation.locationCode}
                              </span>
                              {primaryLocation.neighborhood ? (
                                <span className="text-xs font-medium text-[var(--text-secondary)]">
                                  · {primaryLocation.neighborhood.name}
                                </span>
                              ) : null}
                              {customer.locations.length > 1 ? (
                                <Badge variant="info">
                                  +{customer.locations.length - 1} más
                                </Badge>
                              ) : null}
                            </div>
                            <p className="truncate text-xs text-[var(--foreground)]">
                              {primaryLocation.primaryAddress}
                            </p>
                          </div>
                        ) : (
                          <span className="text-xs text-[var(--muted-foreground)]">
                            Sin ubicación vinculada
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top">
                        <Badge variant={customer.isActive ? 'success' : 'neutral'}>
                          {customer.isActive ? 'Activo' : 'Inactivo'}
                        </Badge>
                      </td>

                      <td className="px-4 py-3 text-right align-top">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setDetailCustomerId(customer.id)}
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Ver</span>
                          </Button>
                          {canUpdate ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setEditingCustomer(customer);
                                setFormOpen(true);
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Editar</span>
                            </Button>
                          ) : null}
                          {canDeactivate && customer.isActive ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setDeactivatingCustomer(customer)}
                              className="text-[var(--destructive)] hover:border-[var(--status-danger-border)] hover:bg-[var(--status-danger-bg)]"
                            >
                              <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Desactivar</span>
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Paginación */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-4 py-3 text-xs text-[var(--text-secondary)]">
          <span>
            Página <strong className="cge-num">{meta.page}</strong> de{' '}
            <strong className="cge-num">{meta.totalPages}</strong> ·{' '}
            <strong className="cge-num">{meta.total}</strong> registro(s)
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={meta.page <= 1 || loading}
            >
              Anterior
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
              disabled={meta.page >= meta.totalPages || loading}
            >
              Siguiente
            </Button>
          </div>
        </div>
      </section>

      {/* Modales */}
      <CustomerFormModal
        open={formOpen}
        customer={editingCustomer}
        establishmentId={establishmentId}
        onClose={() => {
          setFormOpen(false);
          setEditingCustomer(null);
        }}
        onSaved={handleCustomerSaved}
      />

      <CustomerDetailModal
        open={detailCustomerId !== null}
        customerId={detailCustomerId}
        establishmentId={establishmentId}
        onClose={() => setDetailCustomerId(null)}
        onEdit={(c) => {
          setEditingCustomer(c);
          setFormOpen(true);
        }}
      />

      {canDeactivate ? (
        <DeactivateCustomerModal
          open={deactivatingCustomer !== null}
          customer={deactivatingCustomer}
          establishmentId={establishmentId}
          onClose={() => setDeactivatingCustomer(null)}
          onDeactivated={handleDeactivated}
        />
      ) : null}
    </div>
  );
}
