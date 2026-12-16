'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import {
  AlertTriangle,
  BadgeCheck,
  Building2,
  CheckCircle2,
  Coins,
  Image as ImageIcon,
  RefreshCw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { settingsApi } from '@/lib/api/client';
import { getHumanErrorMessage, isAbortError } from '@/lib/api/error-messages';
import type {
  CommissionRuleItem,
  EstablishmentSettingsData,
  ExchangeRateItem,
  PaginationMeta,
} from '@/lib/api/types';
import { useSession } from '@/lib/auth/session-context';
import { formatOperationalDate } from '@/lib/format/dates';
import {
  formatExchangeRate,
  formatRateAsPercent,
  formatWeightAsPercent,
} from '@/lib/format/numbers';

const CommissionRuleModal = dynamic(
  () => import('./settings-modals').then((m) => m.CommissionRuleModal),
  { ssr: false },
);
const ExchangeRateModal = dynamic(
  () => import('./settings-modals').then((m) => m.ExchangeRateModal),
  { ssr: false },
);
const ThresholdsModal = dynamic(
  () => import('./settings-modals').then((m) => m.ThresholdsModal),
  { ssr: false },
);

const EMPTY_META: PaginationMeta = { page: 1, limit: 5, total: 0, totalPages: 1 };
const HISTORY_LIMIT = 5;

function SplitPolicyBadge({ policy }: { policy: string }) {
  return (
    <Badge variant={policy === 'EQUAL_50_50' ? 'info' : 'warning'}>
      {policy === 'EQUAL_50_50' ? 'Reparto equitativo' : 'Reparto ponderado'}
    </Badge>
  );
}

function HistoryPager({
  meta,
  onChange,
}: {
  meta: PaginationMeta;
  onChange: (page: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3 text-xs text-[var(--text-secondary)]">
      <span>
        Página {meta.page} de {meta.totalPages} · {meta.total} vigencia(s)
      </span>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange(meta.page - 1)}
          disabled={meta.page <= 1}
        >
          Anterior
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange(meta.page + 1)}
          disabled={meta.page >= meta.totalPages}
        >
          Siguiente
        </Button>
      </div>
    </div>
  );
}

export function OrganizationSettingsView() {
  const { session, activeEstablishment } = useSession();
  const establishmentId = activeEstablishment?.id ?? null;

  const [settings, setSettings] = React.useState<EstablishmentSettingsData | null>(
    null,
  );
  const [loading, setLoading] = React.useState(true);
  const [isStale, setIsStale] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [successNotice, setSuccessNotice] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);

  const [commissionHistory, setCommissionHistory] = React.useState<
    CommissionRuleItem[]
  >([]);
  const [commissionMeta, setCommissionMeta] =
    React.useState<PaginationMeta>(EMPTY_META);
  const [commissionPage, setCommissionPage] = React.useState(1);

  const [exchangeHistory, setExchangeHistory] = React.useState<ExchangeRateItem[]>(
    [],
  );
  const [exchangeMeta, setExchangeMeta] =
    React.useState<PaginationMeta>(EMPTY_META);
  const [exchangePage, setExchangePage] = React.useState(1);

  const [commissionOpen, setCommissionOpen] = React.useState(false);
  const [exchangeOpen, setExchangeOpen] = React.useState(false);
  const [thresholdsOpen, setThresholdsOpen] = React.useState(false);

  const [logoInput, setLogoInput] = React.useState('');
  const [logoSubmitting, setLogoSubmitting] = React.useState(false);
  const [logoError, setLogoError] = React.useState<string | null>(null);

  const requestSeqRef = React.useRef(0);
  const hasLoadedOnceRef = React.useRef(false);

  React.useEffect(() => {
    if (!session) return;
    const seq = ++requestSeqRef.current;
    const controller = new AbortController();

    async function fetchSettings() {
      setLoading(true);
      try {
        const res = await settingsApi.get({
          establishmentId,
          signal: controller.signal,
        });
        if (seq !== requestSeqRef.current) return;
        setSettings(res.data);
        setLogoInput(res.data.establishment.logoAssetPath ?? '');
        setErrorMsg(null);
        setIsStale(false);
        hasLoadedOnceRef.current = true;
      } catch (err: unknown) {
        if (isAbortError(err) || seq !== requestSeqRef.current) return;
        setErrorMsg(
          getHumanErrorMessage(err, 'No fue posible cargar las configuraciones.'),
        );
        if (hasLoadedOnceRef.current) setIsStale(true);
      } finally {
        if (seq === requestSeqRef.current) setLoading(false);
      }
    }

    void fetchSettings();
    return () => controller.abort();
  }, [session, establishmentId, refreshTick]);

  React.useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    settingsApi
      .listCommissionRules(
        { page: commissionPage, limit: HISTORY_LIMIT },
        { establishmentId, signal: controller.signal },
      )
      .then((res) => {
        setCommissionHistory(res.data);
        setCommissionMeta(res.meta);
      })
      .catch((err: unknown) => {
        if (!isAbortError(err)) {
          setCommissionHistory([]);
          setCommissionMeta(EMPTY_META);
        }
      });
    return () => controller.abort();
  }, [session, establishmentId, commissionPage, refreshTick]);

  React.useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    settingsApi
      .listExchangeRates(
        { page: exchangePage, limit: HISTORY_LIMIT },
        { establishmentId, signal: controller.signal },
      )
      .then((res) => {
        setExchangeHistory(res.data);
        setExchangeMeta(res.meta);
      })
      .catch((err: unknown) => {
        if (!isAbortError(err)) {
          setExchangeHistory([]);
          setExchangeMeta(EMPTY_META);
        }
      });
    return () => controller.abort();
  }, [session, establishmentId, exchangePage, refreshTick]);

  if (!session) return null;

  const mutationsDisabled = isStale || loading;
  const currentRule = settings?.commissionRule ?? null;
  const currentRate = settings?.exchangeRate ?? null;
  const general = settings?.general ?? null;

  function handleSaved(notice: string) {
    setSuccessNotice(notice);
    setRefreshTick((t) => t + 1);
  }

  async function handleSaveLogo(event: React.FormEvent) {
    event.preventDefault();
    if (!settings || logoSubmitting || mutationsDisabled) return;
    const value = logoInput.trim();
    if (value.length === 0) {
      setLogoError('Indica una ruta o deja el logotipo actual.');
      return;
    }
    setLogoSubmitting(true);
    setLogoError(null);
    try {
      await settingsApi.updateLogo({ logoAssetPath: value }, { establishmentId });
      setSuccessNotice('Logotipo del establecimiento actualizado.');
      setRefreshTick((t) => t + 1);
    } catch (err: unknown) {
      setLogoError(getHumanErrorMessage(err, 'No fue posible actualizar el logotipo.'));
    } finally {
      setLogoSubmitting(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-heading text-2xl font-bold leading-8 tracking-[-0.02em] text-[var(--foreground)]">
            Configuraciones del Establecimiento
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Parámetros versionados de {activeEstablishment?.name ?? 'Sutiaba'}.
            Exclusivo de Administrador General.
          </p>
        </div>
        <Badge variant="neutral" className="gap-1.5">
          <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
          {activeEstablishment?.code ?? 'CGE-SUTIABA'}
        </Badge>
      </div>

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
              {errorMsg ? <p className="mt-0.5 text-xs">{errorMsg}</p> : null}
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

      {errorMsg && !settings ? (
        <Alert variant="danger">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">No fue posible cargar las configuraciones.</p>
            <p className="mt-0.5 text-xs">{errorMsg}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-2 bg-[var(--card)]"
              onClick={() => setRefreshTick((t) => t + 1)}
            >
              Reintentar
            </Button>
          </div>
        </Alert>
      ) : null}

      {loading && !settings ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 text-sm text-[var(--text-secondary)]">
          Cargando configuraciones vigentes…
        </div>
      ) : null}

      {settings ? (
        <div className="space-y-4">
          {/* Bloque 1 — Comisión */}
          <section
            aria-labelledby="settings-commission-heading"
            className="rounded-xl border border-[var(--border)] bg-[var(--card)]"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] p-4">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--primary-soft)] text-[var(--primary)]">
                  <Coins className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2
                    id="settings-commission-heading"
                    className="font-heading text-base font-semibold text-[var(--foreground)]"
                  >
                    Regla de comisión vigente
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                    Bolsa única sobre productos comisionables. Solo aplica a entregas
                    futuras.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setSuccessNotice(null);
                  setCommissionOpen(true);
                }}
                disabled={mutationsDisabled}
              >
                <BadgeCheck className="h-4 w-4" aria-hidden="true" />
                Registrar nueva vigencia
              </Button>
            </div>
            <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  Tasa vigente
                </p>
                <p
                  className="cge-num mt-1 text-2xl font-bold text-[var(--foreground)]"
                  data-testid="settings-commission-rate"
                >
                  {currentRule ? formatRateAsPercent(currentRule.rate) : '—'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  Política de reparto
                </p>
                <div className="mt-2" data-testid="settings-split-policy">
                  {currentRule ? (
                    <SplitPolicyBadge policy={currentRule.splitPolicy} />
                  ) : (
                    <span className="text-sm text-[var(--text-secondary)]">—</span>
                  )}
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  Pesos 2 motorizados
                </p>
                <div
                  className="cge-num mt-1 space-y-0.5 text-sm text-[var(--foreground)]"
                  data-testid="settings-commission-weights"
                >
                  {currentRule ? (
                    <>
                      <span className="block whitespace-nowrap">
                        Principal{' '}
                        {formatWeightAsPercent(
                          currentRule.defaultTwoDriverWeights.PRINCIPAL,
                        )}
                      </span>
                      <span className="block whitespace-nowrap">
                        Apoyo{' '}
                        {formatWeightAsPercent(
                          currentRule.defaultTwoDriverWeights.SUPPORT,
                        )}
                      </span>
                    </>
                  ) : (
                    <span>—</span>
                  )}
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  Vigente desde
                </p>
                <p className="cge-num mt-1 text-sm text-[var(--foreground)]">
                  {currentRule
                    ? formatOperationalDate(currentRule.effectiveFrom)
                    : '—'}
                </p>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  {currentRule?.createdByUser.fullName ?? '—'}
                </p>
              </div>
            </div>
            <div className="border-t border-[var(--border-subtle)] px-4 py-3">
              <Alert variant="info" className="text-xs">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Los cambios aplican solo a entregas futuras. No alteran liquidaciones
                  cerradas ni <em>registros históricos</em> de comisión.
                </span>
              </Alert>
            </div>
            <details className="group">
              <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold text-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]">
                Historial de vigencias ({commissionMeta.total})
              </summary>
              <div className="border-t border-[var(--border-subtle)]">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-sm">
                    <thead className="bg-[var(--surface-subtle)] text-xs font-semibold text-[var(--text-secondary)]">
                      <tr>
                        <th className="px-4 py-2">Vigente desde</th>
                        <th className="px-4 py-2">Tasa</th>
                        <th className="px-4 py-2">Reparto</th>
                        <th className="px-4 py-2">Registrado por</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {commissionHistory.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-4 py-4 text-[var(--text-secondary)]">
                            Sin vigencias registradas.
                          </td>
                        </tr>
                      ) : (
                        commissionHistory.map((rule) => (
                          <tr key={rule.id}>
                            <td className="cge-num px-4 py-2 text-xs">
                              {formatOperationalDate(rule.effectiveFrom)}
                              {rule.effectiveTo ? (
                                <span className="ml-1 text-[var(--text-muted)]">
                                  → {formatOperationalDate(rule.effectiveTo)}
                                </span>
                              ) : (
                                <Badge variant="success" className="ml-2">
                                  Activa
                                </Badge>
                              )}
                            </td>
                            <td className="cge-num px-4 py-2">
                              {formatRateAsPercent(rule.rate)}
                            </td>
                            <td className="px-4 py-2 text-xs">
                              <span className="cge-num">
                                {formatWeightAsPercent(
                                  rule.defaultTwoDriverWeights.PRINCIPAL,
                                )}{' '}
                                /{' '}
                                {formatWeightAsPercent(
                                  rule.defaultTwoDriverWeights.SUPPORT,
                                )}
                              </span>
                            </td>
                            <td className="px-4 py-2 text-xs">
                              {rule.createdByUser.fullName}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <HistoryPager meta={commissionMeta} onChange={setCommissionPage} />
              </div>
            </details>
          </section>

          {/* Bloque 2 — Tipo de cambio */}
          <section
            aria-labelledby="settings-exchange-heading"
            className="rounded-xl border border-[var(--border)] bg-[var(--card)]"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] p-4">
              <div>
                <h2
                  id="settings-exchange-heading"
                  className="font-heading text-base font-semibold text-[var(--foreground)]"
                >
                  Tipo de cambio manual USD → NIO
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Cada cobro en USD conserva el tipo de cambio vigente al momento.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setSuccessNotice(null);
                  setExchangeOpen(true);
                }}
                disabled={mutationsDisabled}
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Actualizar tipo de cambio
              </Button>
            </div>
            <div className="grid gap-4 p-4 sm:grid-cols-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  Tasa vigente
                </p>
                <p
                  className="cge-num mt-1 text-2xl font-bold text-[var(--foreground)]"
                  data-testid="settings-exchange-rate"
                >
                  {currentRate ? formatExchangeRate(currentRate.rate) : '—'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  Vigente desde
                </p>
                <p className="cge-num mt-1 text-sm text-[var(--foreground)]">
                  {currentRate ? formatOperationalDate(currentRate.effectiveFrom) : '—'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  Registrado por
                </p>
                <p className="mt-1 text-sm text-[var(--foreground)]">
                  {currentRate?.createdByUser.fullName ?? '—'}
                </p>
              </div>
            </div>
            <details className="group">
              <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold text-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]">
                Historial de tipos de cambio ({exchangeMeta.total})
              </summary>
              <div className="border-t border-[var(--border-subtle)]">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[480px] text-left text-sm">
                    <thead className="bg-[var(--surface-subtle)] text-xs font-semibold text-[var(--text-secondary)]">
                      <tr>
                        <th className="px-4 py-2">Vigente desde</th>
                        <th className="px-4 py-2">Tasa</th>
                        <th className="px-4 py-2">Registrado por</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {exchangeHistory.length === 0 ? (
                        <tr>
                          <td colSpan={3} className="px-4 py-4 text-[var(--text-secondary)]">
                            Sin vigencias registradas.
                          </td>
                        </tr>
                      ) : (
                        exchangeHistory.map((rate) => (
                          <tr key={rate.id}>
                            <td className="cge-num px-4 py-2 text-xs">
                              {formatOperationalDate(rate.effectiveFrom)}
                              {rate.effectiveTo ? (
                                <span className="ml-1 text-[var(--text-muted)]">
                                  → {formatOperationalDate(rate.effectiveTo)}
                                </span>
                              ) : (
                                <Badge variant="success" className="ml-2">
                                  Activa
                                </Badge>
                              )}
                            </td>
                            <td className="cge-num px-4 py-2">
                              {formatExchangeRate(rate.rate)}
                            </td>
                            <td className="px-4 py-2 text-xs">
                              {rate.createdByUser.fullName}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <HistoryPager meta={exchangeMeta} onChange={setExchangePage} />
              </div>
            </details>
          </section>

          {/* Bloque 3 — Umbrales */}
          <section
            aria-labelledby="settings-thresholds-heading"
            className="rounded-xl border border-[var(--border)] bg-[var(--card)]"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] p-4">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--primary-soft)] text-[var(--primary)]">
                  <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2
                    id="settings-thresholds-heading"
                    className="font-heading text-base font-semibold text-[var(--foreground)]"
                  >
                    Umbrales de coincidencia de ubicaciones
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                    Debe cumplirse 0 &lt; sugerida &lt; probable ≤ 1.0000.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setSuccessNotice(null);
                  setThresholdsOpen(true);
                }}
                disabled={mutationsDisabled}
              >
                Editar umbrales
              </Button>
            </div>
            <div className="grid gap-4 p-4 sm:grid-cols-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  Umbral probable
                </p>
                <p
                  className="cge-num mt-1 text-xl font-bold text-[var(--foreground)]"
                  data-testid="settings-threshold-probable"
                >
                  {general?.locationProbableThreshold ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  Umbral sugerida
                </p>
                <p
                  className="cge-num mt-1 text-xl font-bold text-[var(--foreground)]"
                  data-testid="settings-threshold-suggested"
                >
                  {general?.locationSuggestedThreshold ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  Última actualización
                </p>
                <p className="cge-num mt-1 text-sm text-[var(--foreground)]">
                  {general ? formatOperationalDate(general.updatedAt) : '—'}
                </p>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  {general?.updatedBy.fullName ?? '—'}
                </p>
              </div>
            </div>
          </section>

          {/* Bloque 4 — Logotipo */}
          <section
            aria-labelledby="settings-logo-heading"
            className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4"
          >
            <div className="flex items-start gap-3">
              <span className="mt-0.5 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--primary-soft)] text-[var(--primary)]">
                <ImageIcon className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h2
                  id="settings-logo-heading"
                  className="font-heading text-base font-semibold text-[var(--foreground)]"
                >
                  Logotipo institucional
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Referencia usada en comprobantes PDF del establecimiento.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <div className="flex h-12 min-w-[160px] items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-xs text-[var(--text-secondary)]">
                    {settings.establishment.logoAssetPath ? (
                      <span className="cge-num truncate text-[var(--foreground)]">
                        {settings.establishment.logoAssetPath}
                      </span>
                    ) : (
                      <span>[Logotipo CGE]</span>
                    )}
                  </div>
                  <form onSubmit={handleSaveLogo} className="flex flex-1 flex-wrap items-end gap-2">
                    <div className="min-w-[220px] flex-1">
                      <Label htmlFor="logo-asset-path">Ruta o URL del logotipo</Label>
                      <Input
                        id="logo-asset-path"
                        value={logoInput}
                        onChange={(e) => setLogoInput(e.target.value)}
                        className="cge-num mt-1"
                        placeholder="assets/cge-logo.png"
                      />
                    </div>
                    <Button type="submit" size="sm" disabled={logoSubmitting || mutationsDisabled}>
                      {logoSubmitting ? 'Guardando…' : 'Guardar logotipo'}
                    </Button>
                  </form>
                </div>
                {logoError ? (
                  <p className="mt-2 text-xs text-[var(--status-danger-text)]">{logoError}</p>
                ) : null}
              </div>
            </div>
          </section>
        </div>
      ) : null}

      {commissionOpen ? (
        <CommissionRuleModal
          open
          onClose={() => setCommissionOpen(false)}
          current={currentRule}
          establishmentId={establishmentId}
          onSaved={handleSaved}
        />
      ) : null}
      {exchangeOpen ? (
        <ExchangeRateModal
          open
          onClose={() => setExchangeOpen(false)}
          establishmentId={establishmentId}
          onSaved={handleSaved}
        />
      ) : null}
      {thresholdsOpen ? (
        <ThresholdsModal
          open
          onClose={() => setThresholdsOpen(false)}
          establishmentId={establishmentId}
          onSaved={handleSaved}
          currentProbable={general?.locationProbableThreshold ?? '0.8500'}
          currentSuggested={general?.locationSuggestedThreshold ?? '0.6000'}
        />
      ) : null}
    </section>
  );
}