'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ClipboardList,
  Eye,
  FilePlus2,
  Percent,
  RefreshCw,
  Scale,
  XCircle,
} from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { commissionsApi, driversApi } from '@/lib/api/client';
import { getHumanErrorMessage, isAbortError } from '@/lib/api/error-messages';
import type {
  CommissionAdjustmentItem,
  CommissionEntriesSummary,
  CommissionEntryItem,
  CommissionEntryStatus,
  CommissionSettlementItem,
  CommissionSettlementStatus,
  DriverListItem,
} from '@/lib/api/types';
import { PERMISSIONS } from '@/lib/auth/permissions';
import { useSession } from '@/lib/auth/session-context';
import {
  formatCalendarDate,
  formatOperationalDateTime,
} from '@/lib/format/dates';
import {
  formatNio,
  formatRateAsPercent,
  formatSignedNio,
  formatWeightAsPercent,
} from '@/lib/format/numbers';
import { cn } from '@/lib/utils';
import {
  COMMISSION_PARTICIPANT_ROLE_LABELS,
  CommissionEntryStatusBadge,
  CommissionSettlementStatusBadge,
  formatSplitPolicyLabel,
} from './commissions-presentation';

const PrepareSettlementModal = dynamic(
  () => import('./commissions-modals').then((m) => m.PrepareSettlementModal),
  { ssr: false },
);
const SettleSettlementModal = dynamic(
  () => import('./commissions-modals').then((m) => m.SettleSettlementModal),
  { ssr: false },
);
const VoidDraftSettlementModal = dynamic(
  () => import('./commissions-modals').then((m) => m.VoidDraftSettlementModal),
  { ssr: false },
);
const CreateAdjustmentModal = dynamic(
  () => import('./commissions-modals').then((m) => m.CreateAdjustmentModal),
  { ssr: false },
);
const SettlementDetailModal = dynamic(
  () => import('./commissions-modals').then((m) => m.SettlementDetailModal),
  { ssr: false },
);

const SELECT_CLASS =
  'flex h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]';

type CommissionsTab = 'entries' | 'settlements';

export function CommissionsView() {
  const { activeEstablishment, hasPermission } = useSession();
  const establishmentId = activeEstablishment?.id ?? null;

  const canPrepareSettlement = hasPermission(
    PERMISSIONS.COMMISSIONS_PREPARE_SETTLEMENT,
  );
  const canSettle = hasPermission(PERMISSIONS.COMMISSIONS_SETTLE);
  const canAdjust = hasPermission(PERMISSIONS.COMMISSIONS_ADJUST);

  const [activeTab, setActiveTab] = React.useState<CommissionsTab>('entries');
  const [drivers, setDrivers] = React.useState<DriverListItem[]>([]);

  // Filtros compartidos / pestaña 1
  const [driverFilter, setDriverFilter] = React.useState('');
  const [entryStatusFilter, setEntryStatusFilter] = React.useState<
    CommissionEntryStatus | ''
  >('');
  const [settlementStatusFilter, setSettlementStatusFilter] = React.useState<
    CommissionSettlementStatus | ''
  >('');
  const [unsettledOnly, setUnsettledOnly] = React.useState(false);
  const [dateFrom, setDateFrom] = React.useState('');
  const [dateTo, setDateTo] = React.useState('');

  // Datos pestaña 1: comisiones devengadas
  const [entries, setEntries] = React.useState<CommissionEntryItem[]>([]);
  const [summary, setSummary] = React.useState<CommissionEntriesSummary | null>(
    null,
  );
  const [entriesPage, setEntriesPage] = React.useState(1);
  const [entriesTotalPages, setEntriesTotalPages] = React.useState(1);
  const [entriesTotal, setEntriesTotal] = React.useState(0);

  // Datos pestaña 2: liquidaciones y ajustes
  const [settlements, setSettlements] = React.useState<
    CommissionSettlementItem[]
  >([]);
  const [settlementsPage, setSettlementsPage] = React.useState(1);
  const [settlementsTotalPages, setSettlementsTotalPages] = React.useState(1);
  const [adjustments, setAdjustments] = React.useState<
    CommissionAdjustmentItem[]
  >([]);

  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);

  // Estado de modales
  const [prepareOpen, setPrepareOpen] = React.useState(false);
  const [adjustOpen, setAdjustOpen] = React.useState(false);
  const [adjustTarget, setAdjustTarget] = React.useState<{
    driverId?: string;
    settlementId?: string;
  }>({});
  const [settleTarget, setSettleTarget] =
    React.useState<CommissionSettlementItem | null>(null);
  const [voidTarget, setVoidTarget] =
    React.useState<CommissionSettlementItem | null>(null);
  const [detailTarget, setDetailTarget] =
    React.useState<CommissionSettlementItem | null>(null);

  // Cargar padrón de motorizados una vez por sede
  React.useEffect(() => {
    if (!establishmentId) return;
    const controller = new AbortController();
    void driversApi
      .list({}, { establishmentId, signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          setDrivers(res.data);
        }
      })
      .catch(() => {
        // Silencioso si fue abortado; error principal lo muestran las consultas de comisiones
      });
    return () => controller.abort();
  }, [establishmentId]);

  // Cargar comisiones devengadas, liquidaciones y ajustes
  React.useEffect(() => {
    if (!establishmentId) return;
    const controller = new AbortController();
    setLoading(true);
    setErrorMsg(null);

    void Promise.all([
      commissionsApi.listEntries(
        {
          driverId: driverFilter || undefined,
          status: entryStatusFilter || undefined,
          unsettledOnly: unsettledOnly || undefined,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          page: entriesPage,
          limit: 20,
        },
        { establishmentId, signal: controller.signal },
      ),
      commissionsApi.listSettlements(
        {
          driverId: driverFilter || undefined,
          status: settlementStatusFilter || undefined,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          page: settlementsPage,
          limit: 20,
        },
        { establishmentId, signal: controller.signal },
      ),
      commissionsApi.listAdjustments(
        {
          driverId: driverFilter || undefined,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          page: 1,
          limit: 30,
        },
        { establishmentId, signal: controller.signal },
      ),
    ])
      .then(([entriesRes, settlementsRes, adjustmentsRes]) => {
        if (controller.signal.aborted) return;
        setEntries(entriesRes.data);
        setSummary(entriesRes.summary);
        setEntriesTotalPages(entriesRes.meta.totalPages);
        setEntriesTotal(entriesRes.meta.total);
        setSettlements(settlementsRes.data);
        setSettlementsTotalPages(settlementsRes.meta.totalPages);
        setAdjustments(adjustmentsRes.data);
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        setErrorMsg(getHumanErrorMessage(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [
    establishmentId,
    driverFilter,
    entryStatusFilter,
    settlementStatusFilter,
    unsettledOnly,
    dateFrom,
    dateTo,
    entriesPage,
    settlementsPage,
    refreshTick,
  ]);

  function resetFilters() {
    setDriverFilter('');
    setEntryStatusFilter('');
    setSettlementStatusFilter('');
    setUnsettledOnly(false);
    setDateFrom('');
    setDateTo('');
    setEntriesPage(1);
    setSettlementsPage(1);
  }

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-[-0.02em] text-[var(--foreground)]">
            Comisiones y Liquidaciones
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Devengo por entregas confirmadas, preparación de pre-liquidaciones y aprobación definitiva de cortes por motorizado.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setRefreshTick((t) => t + 1)}
            disabled={loading}
          >
            <RefreshCw
              className={cn('h-4 w-4', loading && 'animate-spin')}
              aria-hidden="true"
            />
            <span>Actualizar</span>
          </Button>

          {canAdjust ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="open-adjustment-modal-btn"
              onClick={() => {
                setAdjustTarget({ driverId: driverFilter || undefined });
                setAdjustOpen(true);
              }}
            >
              <Scale className="h-4 w-4" aria-hidden="true" />
              <span>Registrar nota de ajuste</span>
            </Button>
          ) : null}

          {canPrepareSettlement ? (
            <Button
              type="button"
              size="sm"
              data-testid="open-prepare-settlement-btn"
              onClick={() => setPrepareOpen(true)}
            >
              <FilePlus2 className="h-4 w-4" aria-hidden="true" />
              <span>Preparar pre-liquidación</span>
            </Button>
          ) : null}
        </div>
      </div>

      {feedbackMsg ? (
        <Alert variant="success" data-testid="commissions-feedback">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{feedbackMsg}</span>
        </Alert>
      ) : null}

      {errorMsg ? (
        <Alert variant="danger">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </Alert>
      ) : null}

      {/* Tarjetas resumen */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--text-secondary)]">
              <span>Pendientes de liquidar</span>
              <Award className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
            </div>
            <p
              data-testid="commissions-kpi-pending"
              className="cge-num mt-2 whitespace-nowrap text-2xl font-bold text-[var(--foreground)]"
            >
              {formatNio(summary?.pendingToSettleNio ?? '0.00')}
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {summary?.pendingToSettleCount ?? 0} entrega(s) listas para corte
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--text-secondary)]">
              <span>Pre-liquidaciones en borrador</span>
              <ClipboardList className="h-4 w-4 text-[var(--status-warning-text)]" aria-hidden="true" />
            </div>
            <p
              data-testid="commissions-kpi-drafts"
              className="cge-num mt-2 whitespace-nowrap text-2xl font-bold text-[var(--foreground)]"
            >
              {summary?.draftSettlementsCount ?? 0}
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              <span className="cge-num whitespace-nowrap font-medium text-[var(--foreground)]">
                {formatNio(summary?.inDraftNio ?? '0.00')}
              </span>{' '}
              pendientes de aprobación
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--text-secondary)]">
              <span>Total liquidado</span>
              <CheckCircle2 className="h-4 w-4 text-[var(--status-success-text)]" aria-hidden="true" />
            </div>
            <p
              data-testid="commissions-kpi-settled"
              className="cge-num mt-2 whitespace-nowrap text-2xl font-bold text-[var(--status-success-text)]"
            >
              {formatNio(summary?.settledTotalNio ?? '0.00')}
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {summary?.settledEntriesCount ?? 0} comisión(es) liquidadas
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--text-secondary)]">
              <span>Regla de comisión vigente</span>
              <Percent className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
            </div>
            <p
              data-testid="commissions-kpi-rule"
              className="cge-num mt-2 whitespace-nowrap text-2xl font-bold text-[var(--primary)]"
            >
              {summary?.activeRule
                ? formatRateAsPercent(summary.activeRule.rate)
                : 'Sin regla'}
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {summary?.activeRule
                ? formatSplitPolicyLabel(summary.activeRule.splitPolicy)
                : 'Configurar en Configuraciones'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Pestañas + filtros */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)]">
        <div role="tablist" aria-label="Vistas de comisiones" className="flex gap-1">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'entries'}
            data-testid="tab-commissions-entries"
            onClick={() => setActiveTab('entries')}
            className={cn(
              'border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors',
              activeTab === 'entries'
                ? 'border-[var(--primary)] text-[var(--primary)]'
                : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--foreground)]',
            )}
          >
            Comisiones devengadas ({entriesTotal})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'settlements'}
            data-testid="tab-commissions-settlements"
            onClick={() => setActiveTab('settlements')}
            className={cn(
              'border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors',
              activeTab === 'settlements'
                ? 'border-[var(--primary)] text-[var(--primary)]'
                : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--foreground)]',
            )}
          >
            Liquidaciones y ajustes ({settlements.length})
          </button>
        </div>
      </div>

      {/* Barra de filtros */}
      <Card>
        <CardContent className="p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1">
              <Label htmlFor="comm-filter-driver" className="text-xs">
                Motorizado
              </Label>
              <select
                id="comm-filter-driver"
                value={driverFilter}
                onChange={(e) => {
                  setDriverFilter(e.target.value);
                  setEntriesPage(1);
                  setSettlementsPage(1);
                }}
                className={SELECT_CLASS}
              >
                <option value="">Todos los motorizados</option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.driverCode} — {d.fullName}
                  </option>
                ))}
              </select>
            </div>

            {activeTab === 'entries' ? (
              <div className="space-y-1">
                <Label htmlFor="comm-filter-entry-status" className="text-xs">
                  Estado de comisión
                </Label>
                <select
                  id="comm-filter-entry-status"
                  value={entryStatusFilter}
                  onChange={(e) => {
                    setEntryStatusFilter(
                      e.target.value as CommissionEntryStatus | '',
                    );
                    setEntriesPage(1);
                  }}
                  className={SELECT_CLASS}
                >
                  <option value="">Todos los estados</option>
                  <option value="ACCRUED">Devengada</option>
                  <option value="PENDING">Pendiente</option>
                  <option value="SETTLED">Liquidada</option>
                </select>
              </div>
            ) : (
              <div className="space-y-1">
                <Label htmlFor="comm-filter-settle-status" className="text-xs">
                  Estado del corte
                </Label>
                <select
                  id="comm-filter-settle-status"
                  value={settlementStatusFilter}
                  onChange={(e) => {
                    setSettlementStatusFilter(
                      e.target.value as CommissionSettlementStatus | '',
                    );
                    setSettlementsPage(1);
                  }}
                  className={SELECT_CLASS}
                >
                  <option value="">Todos los estados</option>
                  <option value="DRAFT">Borrador</option>
                  <option value="SETTLED">Liquidada</option>
                  <option value="VOIDED">Anulada</option>
                </select>
              </div>
            )}

            <div className="space-y-1">
              <Label htmlFor="comm-filter-from" className="text-xs">
                Desde
              </Label>
              <Input
                id="comm-filter-from"
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setEntriesPage(1);
                  setSettlementsPage(1);
                }}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="comm-filter-to" className="text-xs">
                Hasta
              </Label>
              <Input
                id="comm-filter-to"
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setEntriesPage(1);
                  setSettlementsPage(1);
                }}
              />
            </div>

            <div className="flex flex-col justify-end gap-2">
              {activeTab === 'entries' ? (
                <label className="flex items-center gap-2 text-xs text-[var(--foreground)]">
                  <input
                    type="checkbox"
                    checked={unsettledOnly}
                    onChange={(e) => {
                      setUnsettledOnly(e.target.checked);
                      setEntriesPage(1);
                    }}
                    className="h-4 w-4 rounded border-[var(--border)] accent-[var(--primary)]"
                  />
                  <span>Solo sin corte asignado</span>
                </label>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={resetFilters}
                className="w-full"
              >
                Limpiar filtros
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Pestaña 1: Comisiones devengadas */}
      {activeTab === 'entries' ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Detalle de comisiones devengadas
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {loading && entries.length === 0 ? (
              <div className="p-8 text-center text-sm text-[var(--text-secondary)]">
                Cargando comisiones...
              </div>
            ) : entries.length === 0 ? (
              <div className="p-8 text-center text-sm text-[var(--text-secondary)]">
                No hay comisiones registradas con los filtros seleccionados. Las comisiones se devengan automáticamente cuando un motorizado confirma una entrega estándar de productos comisionables.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-y border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold text-[var(--text-secondary)]">
                      <th className="px-4 py-3">Pedido y fecha</th>
                      <th className="px-4 py-3">Motorizado</th>
                      <th className="px-4 py-3">Participación</th>
                      <th className="px-4 py-3 text-right">Base comisionable</th>
                      <th className="px-4 py-3 text-right">Tasa</th>
                      <th className="px-4 py-3 text-right">Comisión</th>
                      <th className="px-4 py-3">Estado y corte</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {entries.map((entry) => (
                      <tr
                        key={entry.id}
                        data-testid={`commission-entry-row-${entry.orderNumber}`}
                        className="hover:bg-[var(--surface-subtle)]/60"
                      >
                        <td className="px-4 py-3">
                          <Link
                            href={`/orders/${entry.orderId}`}
                            className="cge-num font-bold text-[var(--primary)] hover:underline"
                          >
                            {entry.orderNumber}
                          </Link>
                          <p className="text-xs text-[var(--text-secondary)]">
                            {formatOperationalDateTime(entry.accruedAt)}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-[var(--foreground)]">
                            {entry.driverFullName}
                          </p>
                          <p className="cge-num text-xs text-[var(--text-secondary)]">
                            {entry.driverCode}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span className="font-medium text-[var(--foreground)]">
                            {COMMISSION_PARTICIPANT_ROLE_LABELS[entry.participantRole]}
                          </span>
                          <span className="cge-num ml-1.5 text-[var(--text-secondary)]">
                            ({formatWeightAsPercent(entry.weightSnapshot)})
                          </span>
                        </td>
                        <td className="cge-num whitespace-nowrap px-4 py-3 text-right text-xs text-[var(--text-secondary)]">
                          {formatNio(entry.commissionableBaseNio)}
                        </td>
                        <td className="cge-num whitespace-nowrap px-4 py-3 text-right text-xs text-[var(--text-secondary)]">
                          {formatRateAsPercent(entry.rateSnapshot)}
                        </td>
                        <td className="cge-num whitespace-nowrap px-4 py-3 text-right font-bold text-[var(--foreground)]">
                          {formatNio(entry.amountNio)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <CommissionEntryStatusBadge
                              status={entry.status}
                              inDraft={entry.settlementStatus === 'DRAFT'}
                            />
                            {entry.settlementNumber ? (
                              <span className="cge-num text-xs font-medium text-[var(--text-secondary)]">
                                {entry.settlementNumber}
                              </span>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {entriesTotalPages > 1 ? (
              <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-4 py-3 text-xs text-[var(--text-secondary)]">
                <span>
                  Página {entriesPage} de {entriesTotalPages}
                </span>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={entriesPage <= 1}
                    onClick={() => setEntriesPage((p) => Math.max(1, p - 1))}
                  >
                    Anterior
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={entriesPage >= entriesTotalPages}
                    onClick={() =>
                      setEntriesPage((p) => Math.min(entriesTotalPages, p + 1))
                    }
                  >
                    Siguiente
                  </Button>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Sección 2A: Cortes de liquidación */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                Cortes de liquidación por motorizado
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {loading && settlements.length === 0 ? (
                <div className="p-8 text-center text-sm text-[var(--text-secondary)]">
                  Cargando liquidaciones...
                </div>
              ) : settlements.length === 0 ? (
                <div className="p-8 text-center text-sm text-[var(--text-secondary)]">
                  Aún no existen cortes de liquidación para los filtros seleccionados. Usa <strong>Preparar pre-liquidación</strong> para crear el primer borrador.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[860px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-y border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold text-[var(--text-secondary)]">
                        <th className="px-4 py-3">Corte y período</th>
                        <th className="px-4 py-3">Motorizado</th>
                        <th className="px-4 py-3 text-right">Comisiones</th>
                        <th className="px-4 py-3 text-right">Ajustes</th>
                        <th className="px-4 py-3 text-right">Neto a pagar</th>
                        <th className="px-4 py-3">Estado</th>
                        <th className="px-4 py-3 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {settlements.map((s) => (
                        <tr
                          key={s.id}
                          data-testid={`settlement-row-${s.settlementNumber}`}
                          className="hover:bg-[var(--surface-subtle)]/60"
                        >
                          <td className="px-4 py-3">
                            <p className="cge-num font-bold text-[var(--foreground)]">
                              {s.settlementNumber}
                            </p>
                            <p className="text-xs text-[var(--text-secondary)]">
                              {formatCalendarDate(s.periodStart)} –{' '}
                              {formatCalendarDate(s.periodEnd)} · {s.entriesCount}{' '}
                              entrega(s)
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-[var(--foreground)]">
                              {s.driver.fullName}
                            </p>
                            <p className="cge-num text-xs text-[var(--text-secondary)]">
                              {s.driver.driverCode}
                            </p>
                          </td>
                          <td className="cge-num whitespace-nowrap px-4 py-3 text-right text-xs text-[var(--text-secondary)]">
                            {formatNio(s.totalEntriesNio)}
                          </td>
                          <td className="cge-num whitespace-nowrap px-4 py-3 text-right text-xs text-[var(--text-secondary)]">
                            {formatSignedNio(s.totalAdjustmentsNio)}
                          </td>
                          <td className="cge-num whitespace-nowrap px-4 py-3 text-right font-bold text-[var(--primary)]">
                            {formatNio(s.netPayableNio)}
                          </td>
                          <td className="px-4 py-3">
                            <CommissionSettlementStatusBadge status={s.status} />
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setDetailTarget(s)}
                              >
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Detalle</span>
                              </Button>

                              {s.status === 'DRAFT' && canSettle ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  data-testid={`settle-btn-${s.settlementNumber}`}
                                  onClick={() => setSettleTarget(s)}
                                >
                                  <CheckCircle2
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>Aprobar y liquidar</span>
                                </Button>
                              ) : null}

                              {s.status === 'DRAFT' && canPrepareSettlement ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  data-testid={`void-draft-btn-${s.settlementNumber}`}
                                  onClick={() => setVoidTarget(s)}
                                >
                                  <XCircle
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>Anular borrador</span>
                                </Button>
                              ) : null}

                              {s.status !== 'VOIDED' && canAdjust ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  data-testid={`adjust-settlement-btn-${s.settlementNumber}`}
                                  onClick={() => {
                                    setAdjustTarget({
                                      driverId: s.driverId,
                                      settlementId: s.id,
                                    });
                                    setAdjustOpen(true);
                                  }}
                                >
                                  <Scale
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>Ajuste</span>
                                </Button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {settlementsTotalPages > 1 ? (
                <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-4 py-3 text-xs text-[var(--text-secondary)]">
                  <span>
                    Página {settlementsPage} de {settlementsTotalPages}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={settlementsPage <= 1}
                      onClick={() =>
                        setSettlementsPage((p) => Math.max(1, p - 1))
                      }
                    >
                      Anterior
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={settlementsPage >= settlementsTotalPages}
                      onClick={() =>
                        setSettlementsPage((p) =>
                          Math.min(settlementsTotalPages, p + 1),
                        )
                      }
                    >
                      Siguiente
                    </Button>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Sección 2B: Notas de ajuste auditadas */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                Notas de ajuste auditadas ({adjustments.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {adjustments.length === 0 ? (
                <div className="p-6 text-center text-sm text-[var(--text-secondary)]">
                  No se han registrado notas de ajuste en este período.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-y border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold text-[var(--text-secondary)]">
                        <th className="px-4 py-3">Fecha</th>
                        <th className="px-4 py-3">Motorizado</th>
                        <th className="px-4 py-3">Referencia</th>
                        <th className="px-4 py-3">Motivo</th>
                        <th className="px-4 py-3">Aprobado por</th>
                        <th className="px-4 py-3 text-right">Monto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {adjustments.map((adj) => (
                        <tr
                          key={adj.id}
                          data-testid={`adjustment-row-${adj.id}`}
                          className="hover:bg-[var(--surface-subtle)]/60"
                        >
                          <td className="whitespace-nowrap px-4 py-3 text-xs text-[var(--text-secondary)]">
                            {formatOperationalDateTime(adj.createdAt)}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-[var(--foreground)]">
                              {adj.driver.fullName}
                            </p>
                            <p className="cge-num text-xs text-[var(--text-secondary)]">
                              {adj.driver.driverCode}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                            {adj.settlement
                              ? `Corte ${adj.settlement.settlementNumber}`
                              : adj.commissionEntry
                                ? `Pedido ${adj.commissionEntry.orderNumber}`
                                : 'Ajuste general'}
                          </td>
                          <td className="max-w-[280px] px-4 py-3 text-xs text-[var(--foreground)]">
                            {adj.reason}
                          </td>
                          <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                            {adj.approvedByUser.fullName}
                          </td>
                          <td
                            className={cn(
                              'cge-num whitespace-nowrap px-4 py-3 text-right font-bold',
                              adj.amountNio.startsWith('-')
                                ? 'text-[var(--status-danger-text)]'
                                : 'text-[var(--status-success-text)]',
                            )}
                          >
                            {formatSignedNio(adj.amountNio)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Modales dinámicos blindados */}
      {establishmentId && prepareOpen ? (
        <PrepareSettlementModal
          open={prepareOpen}
          onClose={() => setPrepareOpen(false)}
          establishmentId={establishmentId}
          drivers={drivers}
          initialDriverId={driverFilter || undefined}
          onSuccess={(created) => {
            setPrepareOpen(false);
            setActiveTab('settlements');
            setFeedbackMsg(
              `Pre-liquidación ${created.settlementNumber} creada en borrador por ${formatNio(created.netPayableNio)}.`,
            );
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}

      {establishmentId && canSettle && settleTarget ? (
        <SettleSettlementModal
          open={Boolean(settleTarget)}
          onClose={() => setSettleTarget(null)}
          establishmentId={establishmentId}
          settlement={settleTarget}
          onSuccess={(settled) => {
            setSettleTarget(null);
            setFeedbackMsg(
              `Liquidación ${settled.settlementNumber} aprobada y cerrada definitivamente por ${formatNio(settled.netPayableNio)}.`,
            );
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}

      {establishmentId && canPrepareSettlement && voidTarget ? (
        <VoidDraftSettlementModal
          open={Boolean(voidTarget)}
          onClose={() => setVoidTarget(null)}
          establishmentId={establishmentId}
          settlement={voidTarget}
          onSuccess={(voided) => {
            setVoidTarget(null);
            setFeedbackMsg(
              `Borrador ${voided.settlementNumber} anulado. Sus comisiones quedaron liberadas.`,
            );
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}

      {establishmentId && canAdjust && adjustOpen ? (
        <CreateAdjustmentModal
          open={adjustOpen}
          onClose={() => setAdjustOpen(false)}
          establishmentId={establishmentId}
          drivers={drivers}
          settlements={settlements}
          initialDriverId={adjustTarget.driverId}
          initialSettlementId={adjustTarget.settlementId}
          onSuccess={() => {
            setAdjustOpen(false);
            setActiveTab('settlements');
            setFeedbackMsg('Nota de ajuste auditada registrada correctamente.');
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}

      {detailTarget ? (
        <SettlementDetailModal
          open={Boolean(detailTarget)}
          onClose={() => setDetailTarget(null)}
          settlement={detailTarget}
        />
      ) : null}
    </div>
  );
}
