'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  CheckCircle2,
  CreditCard,
  DollarSign,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cashApi } from '@/lib/api/client';
import { getHumanErrorMessage, isAbortError } from '@/lib/api/error-messages';
import { ApiClientError, type CashSessionItem } from '@/lib/api/types';
import { useSession } from '@/lib/auth/session-context';
import { formatOperationalDateTime } from '@/lib/format/dates';
import {
  addDecimalAmounts,
  convertUsdToNioExact,
  formatExchangeRate,
  formatNio,
  formatSignedNio,
  formatSignedUsdCode,
  formatUsdCode,
  isDecimalZero,
  parseNioAmountInput,
  subtractDecimalAmounts,
} from '@/lib/format/numbers';
import { cn } from '@/lib/utils';
import { CashSessionStatusBadge } from './cash-presentation';

const ConfirmCashCloseModal = dynamic(
  () => import('./cash-modals').then((m) => m.ConfirmCashCloseModal),
  { ssr: false },
);

const TEXTAREA_CLASS =
  'flex min-h-[80px] w-full rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]';

export function CashCloseView() {
  const { activeEstablishment } = useSession();
  const establishmentId = activeEstablishment?.id ?? null;

  const [currentSession, setCurrentSession] =
    React.useState<CashSessionItem | null>(null);
  const [closedSessions, setClosedSessions] = React.useState<CashSessionItem[]>(
    [],
  );

  // Inputs de conteo físico separado (cero denominaciones de billetes/monedas)
  const [countedCashNio, setCountedCashNio] = React.useState('');
  const [countedCashUsd, setCountedCashUsd] = React.useState('');
  const [countedDebitPosNio, setCountedDebitPosNio] = React.useState('');
  const [countedDebitPosUsd, setCountedDebitPosUsd] = React.useState('');
  const [notes, setNotes] = React.useState('');

  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [validationError, setValidationError] = React.useState<string | null>(
    null,
  );
  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);

  React.useEffect(() => {
    if (!establishmentId) return;
    const controller = new AbortController();
    setLoading(true);
    setErrorMsg(null);

    const loadCurrent = async (): Promise<CashSessionItem | null> => {
      try {
        const res = await cashApi.getCurrentSession(undefined, {
          establishmentId,
          signal: controller.signal,
        });
        return res.data;
      } catch (err) {
        if (err instanceof ApiClientError && err.statusCode === 404) {
          return null;
        }
        throw err;
      }
    };

    void Promise.all([
      loadCurrent(),
      cashApi.listSessions(
        { status: 'CLOSED', page: 1, limit: 20 },
        { establishmentId, signal: controller.signal },
      ),
    ])
      .then(([openSession, closedRes]) => {
        if (controller.signal.aborted) return;
        setCurrentSession(openSession);
        setClosedSessions(closedRes.data);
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
  }, [establishmentId, refreshTick]);

  const activeRate = currentSession?.activeExchangeRate?.rate ?? null;

  const parsedNio = parseNioAmountInput(countedCashNio || '0.00');
  const parsedUsd = parseNioAmountInput(countedCashUsd || '0.00');
  const parsedPosNio = parseNioAmountInput(countedDebitPosNio || '0.00');
  const parsedPosUsd = parseNioAmountInput(countedDebitPosUsd || '0.00');

  const diffCashNio =
    currentSession && parsedNio
      ? subtractDecimalAmounts(parsedNio, currentSession.expectedCashNio)
      : null;
  const diffCashUsd =
    currentSession && parsedUsd
      ? subtractDecimalAmounts(parsedUsd, currentSession.expectedCashUsd)
      : null;
  const diffPosNio =
    currentSession && parsedPosNio
      ? subtractDecimalAmounts(parsedPosNio, currentSession.expectedDebitPosNio)
      : null;
  const diffPosUsd =
    currentSession && parsedPosUsd
      ? subtractDecimalAmounts(parsedPosUsd, currentSession.expectedDebitPosUsd)
      : null;

  const expectedConsolidatedNio = currentSession?.expectedConsolidatedNio ?? null;

  let countedConsolidatedNio: string | null = null;
  if (activeRate && parsedNio && parsedUsd && parsedPosNio && parsedPosUsd) {
    const usdEq = convertUsdToNioExact(parsedUsd, activeRate);
    const posUsdEq = convertUsdToNioExact(parsedPosUsd, activeRate);
    if (usdEq && posUsdEq) {
      countedConsolidatedNio = addDecimalAmounts(
        addDecimalAmounts(parsedNio, usdEq),
        addDecimalAmounts(parsedPosNio, posUsdEq),
      );
    }
  }

  const consolidatedDiffNio =
    countedConsolidatedNio && expectedConsolidatedNio
      ? subtractDecimalAmounts(countedConsolidatedNio, expectedConsolidatedNio)
      : null;

  function handleOpenConfirm(event: React.FormEvent) {
    event.preventDefault();
    setValidationError(null);

    if (!currentSession) return;
    if (!activeRate) {
      setValidationError(
        'No hay un tipo de cambio vigente configurado para consolidar el cierre.',
      );
      return;
    }

    const cNio = parseNioAmountInput(countedCashNio);
    const cUsd = parseNioAmountInput(countedCashUsd);
    const pNio = parseNioAmountInput(countedDebitPosNio);
    const pUsd = parseNioAmountInput(countedDebitPosUsd);

    if (!cNio || !cUsd || !pNio || !pUsd) {
      setValidationError(
        'Completa los 4 montos contados físicamente con valores iguales o mayores a 0 (hasta 2 decimales).',
      );
      return;
    }

    setConfirmOpen(true);
  }

  function renderDiffBadge(
    diff: string | null,
    currency: 'NIO' | 'USD',
    testId: string,
  ) {
    if (diff === null) {
      return (
        <span className="text-xs text-[var(--muted-foreground)]">—</span>
      );
    }
    const formatted =
      currency === 'USD' ? formatSignedUsdCode(diff) : formatSignedNio(diff);
    if (isDecimalZero(diff)) {
      return (
        <Badge variant="success" data-testid={testId}>
          Cuadrado
        </Badge>
      );
    }
    return (
      <span
        data-testid={testId}
        className={cn(
          'cge-num whitespace-nowrap text-sm font-bold',
          diff.startsWith('-')
            ? 'text-[var(--status-danger-text)]'
            : 'text-[var(--status-warning-text)]',
        )}
      >
        {formatted}
      </span>
    );
  }

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-[-0.02em] text-[var(--foreground)]">
            Cierre Físico de Caja
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Conciliación física separada por efectivo en córdobas, efectivo en dólares y vouchers de tarjeta POS, con consolidado equivalente en córdobas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/cash"
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Volver a Caja</span>
          </Link>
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
        </div>
      </div>

      {feedbackMsg ? (
        <Alert variant="success" data-testid="cash-close-feedback">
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

      {/* Estado de sesión abierta o vacío */}
      {!currentSession ? (
        <Card data-testid="cash-close-empty">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="space-y-1">
              <p className="font-heading text-base font-bold text-[var(--foreground)]">
                No hay ninguna sesión abierta pendiente de cierre
              </p>
              <p className="text-sm text-[var(--text-secondary)]">
                Para iniciar un nuevo turno operativo, abre una sesión en Caja Multimoneda. Abajo puedes consultar el historial de cierres anteriores.
              </p>
            </div>
            <Link href="/cash" className={buttonVariants()}>
              Ir a Caja para abrir sesión
            </Link>
          </CardContent>
        </Card>
      ) : (
        <form onSubmit={handleOpenConfirm} className="space-y-4">
          <Card data-testid="cash-close-reconciliation-card">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-base">
                    Arqueo físico · {currentSession.cashRegister.name}
                  </CardTitle>
                  <CashSessionStatusBadge status={currentSession.status} />
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Abierta por {currentSession.openedByUser.fullName} el{' '}
                  {formatOperationalDateTime(currentSession.openedAt)} · Tipo de cambio vigente:{' '}
                  <span className="cge-num whitespace-nowrap font-semibold text-[var(--foreground)]">
                    {activeRate ? formatExchangeRate(activeRate) : 'No configurado'}
                  </span>
                </p>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              {validationError ? (
                <Alert variant="danger">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{validationError}</span>
                </Alert>
              ) : null}

              <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
                <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold text-[var(--text-secondary)]">
                      <th className="px-4 py-3">Concepto físico</th>
                      <th className="px-4 py-3 text-right">Esperado por sistema</th>
                      <th className="px-4 py-3 text-right">Contado físicamente</th>
                      <th className="px-4 py-3 text-right">Diferencia</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {/* Efectivo C$ */}
                    <tr>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Banknote
                            className="h-4 w-4 text-[var(--primary)]"
                            aria-hidden="true"
                          />
                          <div>
                            <Label
                              htmlFor="close-counted-nio"
                              className="font-semibold"
                            >
                              Efectivo en córdobas (C$)
                            </Label>
                            <p className="text-xs text-[var(--text-secondary)]">
                              Total físico contado en gaveta C$
                            </p>
                          </div>
                        </div>
                      </td>
                      <td
                        data-testid="close-expected-nio"
                        className="cge-num whitespace-nowrap px-4 py-3 text-right font-semibold text-[var(--foreground)]"
                      >
                        {formatNio(currentSession.expectedCashNio)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Input
                          id="close-counted-nio"
                          data-testid="close-input-nio"
                          type="text"
                          inputMode="decimal"
                          value={countedCashNio}
                          onChange={(e) => setCountedCashNio(e.target.value)}
                          placeholder="0.00"
                          className="cge-num ml-auto max-w-[180px] text-right font-semibold"
                          required
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        {renderDiffBadge(diffCashNio, 'NIO', 'close-diff-nio')}
                      </td>
                    </tr>

                    {/* Efectivo USD */}
                    <tr>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <DollarSign
                            className="h-4 w-4 text-[var(--status-success-text)]"
                            aria-hidden="true"
                          />
                          <div>
                            <Label
                              htmlFor="close-counted-usd"
                              className="font-semibold"
                            >
                              Efectivo en dólares (USD)
                            </Label>
                            <p className="text-xs text-[var(--text-secondary)]">
                              Total físico contado en gaveta USD
                            </p>
                          </div>
                        </div>
                      </td>
                      <td
                        data-testid="close-expected-usd"
                        className="cge-num whitespace-nowrap px-4 py-3 text-right font-semibold text-[var(--foreground)]"
                      >
                        {formatUsdCode(currentSession.expectedCashUsd)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Input
                          id="close-counted-usd"
                          data-testid="close-input-usd"
                          type="text"
                          inputMode="decimal"
                          value={countedCashUsd}
                          onChange={(e) => setCountedCashUsd(e.target.value)}
                          placeholder="0.00"
                          className="cge-num ml-auto max-w-[180px] text-right font-semibold"
                          required
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        {renderDiffBadge(diffCashUsd, 'USD', 'close-diff-usd')}
                      </td>
                    </tr>

                    {/* Vouchers POS C$ */}
                    <tr>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <CreditCard
                            className="h-4 w-4 text-[var(--primary)]"
                            aria-hidden="true"
                          />
                          <div>
                            <Label
                              htmlFor="close-counted-pos-nio"
                              className="font-semibold"
                            >
                              Vouchers Tarjeta POS C$
                            </Label>
                            <p className="text-xs text-[var(--text-secondary)]">
                              Suma de comprobantes POS en córdobas
                            </p>
                          </div>
                        </div>
                      </td>
                      <td
                        data-testid="close-expected-pos-nio"
                        className="cge-num whitespace-nowrap px-4 py-3 text-right font-semibold text-[var(--foreground)]"
                      >
                        {formatNio(currentSession.expectedDebitPosNio)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Input
                          id="close-counted-pos-nio"
                          data-testid="close-input-pos-nio"
                          type="text"
                          inputMode="decimal"
                          value={countedDebitPosNio}
                          onChange={(e) => setCountedDebitPosNio(e.target.value)}
                          placeholder="0.00"
                          className="cge-num ml-auto max-w-[180px] text-right font-semibold"
                          required
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        {renderDiffBadge(
                          diffPosNio,
                          'NIO',
                          'close-diff-pos-nio',
                        )}
                      </td>
                    </tr>

                    {/* Vouchers POS USD */}
                    <tr>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <CreditCard
                            className="h-4 w-4 text-[var(--status-success-text)]"
                            aria-hidden="true"
                          />
                          <div>
                            <Label
                              htmlFor="close-counted-pos-usd"
                              className="font-semibold"
                            >
                              Vouchers Tarjeta POS USD
                            </Label>
                            <p className="text-xs text-[var(--text-secondary)]">
                              Suma de comprobantes POS en dólares
                            </p>
                          </div>
                        </div>
                      </td>
                      <td
                        data-testid="close-expected-pos-usd"
                        className="cge-num whitespace-nowrap px-4 py-3 text-right font-semibold text-[var(--foreground)]"
                      >
                        {formatUsdCode(currentSession.expectedDebitPosUsd)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Input
                          id="close-counted-pos-usd"
                          data-testid="close-input-pos-usd"
                          type="text"
                          inputMode="decimal"
                          value={countedDebitPosUsd}
                          onChange={(e) => setCountedDebitPosUsd(e.target.value)}
                          placeholder="0.00"
                          className="cge-num ml-auto max-w-[180px] text-right font-semibold"
                          required
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        {renderDiffBadge(
                          diffPosUsd,
                          'USD',
                          'close-diff-pos-usd',
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Resumen consolidado en C$ */}
              <div className="grid gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4 sm:grid-cols-3">
                <div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Consolidado esperado en C$
                  </p>
                  <p
                    data-testid="close-expected-consolidated"
                    className="cge-num mt-1 whitespace-nowrap text-lg font-bold text-[var(--foreground)]"
                  >
                    {expectedConsolidatedNio
                      ? formatNio(expectedConsolidatedNio)
                      : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Consolidado contado en C$
                  </p>
                  <p
                    data-testid="close-counted-consolidated"
                    className="cge-num mt-1 whitespace-nowrap text-lg font-bold text-[var(--primary)]"
                  >
                    {countedConsolidatedNio
                      ? formatNio(countedConsolidatedNio)
                      : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Diferencia consolidada en C$
                  </p>
                  <div className="mt-1">
                    {renderDiffBadge(
                      consolidatedDiffNio,
                      'NIO',
                      'close-diff-consolidated',
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="close-notes">
                  Observaciones de cierre (opcional)
                </Label>
                <textarea
                  id="close-notes"
                  data-testid="close-notes-input"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ej. Arqueo vespertino verificado sin novedades"
                  className={TEXTAREA_CLASS}
                  maxLength={500}
                />
              </div>

              <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
                <Button
                  type="submit"
                  data-testid="open-confirm-cash-close-btn"
                  disabled={!activeRate}
                >
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  <span>Confirmar cierre físico de caja</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        </form>
      )}

      {/* Historial de cierres anteriores */}
      <Card data-testid="cash-close-history-card">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Historial de cierres anteriores ({closedSessions.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {closedSessions.length === 0 ? (
            <div className="p-6 text-center text-sm text-[var(--text-secondary)]">
              Aún no se registran cierres físicos de caja cerrados.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-y border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold text-[var(--text-secondary)]">
                    <th className="px-4 py-3">Cierre y caja</th>
                    <th className="px-4 py-3 text-right">Efectivo C$</th>
                    <th className="px-4 py-3 text-right">Efectivo USD</th>
                    <th className="px-4 py-3 text-right">Vouchers POS</th>
                    <th className="px-4 py-3 text-right">Consolidado C$</th>
                    <th className="px-4 py-3 text-right">Diferencia C$</th>
                    <th className="px-4 py-3">Responsable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {closedSessions.map((sess) => (
                    <tr
                      key={sess.id}
                      data-testid={`closed-session-row-${sess.id}`}
                      className="hover:bg-[var(--surface-subtle)]/60"
                    >
                      <td className="px-4 py-3">
                        <p className="font-medium text-[var(--foreground)]">
                          {sess.cashRegister.name}
                        </p>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {formatOperationalDateTime(sess.closedAt)}
                          {sess.closingExchangeRateSnapshot ? (
                            <>
                              {' · '}TC{' '}
                              <span className="cge-num">
                                {formatExchangeRate(
                                  sess.closingExchangeRateSnapshot,
                                )}
                              </span>
                            </>
                          ) : null}
                        </p>
                      </td>
                      <td className="cge-num whitespace-nowrap px-4 py-3 text-right text-xs font-semibold">
                        {sess.countedCashNio
                          ? formatNio(sess.countedCashNio)
                          : '—'}
                      </td>
                      <td className="cge-num whitespace-nowrap px-4 py-3 text-right text-xs font-semibold">
                        {sess.countedCashUsd
                          ? formatUsdCode(sess.countedCashUsd)
                          : '—'}
                      </td>
                      <td className="cge-num whitespace-nowrap px-4 py-3 text-right text-xs text-[var(--text-secondary)]">
                        <div>
                          {sess.countedDebitPosNio
                            ? formatNio(sess.countedDebitPosNio)
                            : '—'}
                        </div>
                        <div>
                          {sess.countedDebitPosUsd
                            ? formatUsdCode(sess.countedDebitPosUsd)
                            : '—'}
                        </div>
                      </td>
                      <td className="cge-num whitespace-nowrap px-4 py-3 text-right font-bold text-[var(--primary)]">
                        {sess.consolidatedTotalNio
                          ? formatNio(sess.consolidatedTotalNio)
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {renderDiffBadge(
                          sess.differenceNio,
                          'NIO',
                          `closed-diff-${sess.id}`,
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="text-[var(--foreground)]">
                          {sess.closedByUser?.fullName ?? '—'}
                        </p>
                        {sess.notes ? (
                          <p className="max-w-[200px] truncate text-[var(--text-secondary)]">
                            {sess.notes}
                          </p>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal blindado de confirmación */}
      {establishmentId &&
      currentSession &&
      confirmOpen &&
      parsedNio &&
      parsedUsd &&
      parsedPosNio &&
      parsedPosUsd &&
      expectedConsolidatedNio &&
      countedConsolidatedNio &&
      consolidatedDiffNio ? (
        <ConfirmCashCloseModal
          open={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          establishmentId={establishmentId}
          session={currentSession}
          countedCashNio={parsedNio}
          countedCashUsd={parsedUsd}
          countedDebitPosNio={parsedPosNio}
          countedDebitPosUsd={parsedPosUsd}
          expectedConsolidatedNio={expectedConsolidatedNio}
          countedConsolidatedNio={countedConsolidatedNio}
          differenceNio={consolidatedDiffNio}
          notes={notes}
          onSuccess={(closed) => {
            setConfirmOpen(false);
            setCountedCashNio('');
            setCountedCashUsd('');
            setCountedDebitPosNio('');
            setCountedDebitPosUsd('');
            setNotes('');
            setFeedbackMsg(
              `Cierre físico registrado definitivamente. Consolidado contado: ${formatNio(closed.consolidatedTotalNio ?? '0.00')} (diferencia: ${formatSignedNio(closed.differenceNio ?? '0.00')}).`,
            );
            setRefreshTick((t) => t + 1);
          }}
        />
      ) : null}
    </div>
  );
}
