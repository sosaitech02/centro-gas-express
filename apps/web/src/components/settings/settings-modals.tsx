'use client';

import * as React from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ModalCancelButton, ModalDialog } from '@/components/ui/modal-dialog';
import { settingsApi } from '@/lib/api/client';
import { getHumanErrorMessage } from '@/lib/api/error-messages';
import type {
  CommissionRuleItem,
  UpdateGeneralSettingsInput,
} from '@/lib/api/types';
import {
  compareDecimalStrings,
  formatFixed,
  formatRateAsPercent,
  percentInputToFraction,
  percentToHundredths,
  rateToPercentInput,
} from '@/lib/format/numbers';

interface BaseModalProps {
  open: boolean;
  onClose: () => void;
  establishmentId: string | null;
  onSaved: (notice: string) => void;
}

function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Alert variant="danger" className="text-xs">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </Alert>
  );
}

// ============================================================================
// Regla de comisión versionada (PROP-OQ-004)
// ============================================================================

export function CommissionRuleModal({
  open,
  onClose,
  establishmentId,
  onSaved,
  current,
}: BaseModalProps & { current: CommissionRuleItem | null }) {
  const [ratePercent, setRatePercent] = React.useState('10.00');
  const [principalPercent, setPrincipalPercent] = React.useState('50.00');
  const [supportPercent, setSupportPercent] = React.useState('50.00');
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setError(null);
    setRatePercent(current ? rateToPercentInput(current.rate) : '10.00');
    setPrincipalPercent(
      current
        ? rateToPercentInput(current.defaultTwoDriverWeights.PRINCIPAL)
        : '50.00',
    );
    setSupportPercent(
      current
        ? rateToPercentInput(current.defaultTwoDriverWeights.SUPPORT)
        : '50.00',
    );
  }, [open, current]);

  const rateFraction = percentInputToFraction(ratePercent);
  const principalFraction = percentInputToFraction(principalPercent);
  const supportFraction = percentInputToFraction(supportPercent);
  const principalHundredths = percentToHundredths(principalPercent);
  const supportHundredths = percentToHundredths(supportPercent);

  const weightsPositive =
    principalHundredths !== null &&
    supportHundredths !== null &&
    principalHundredths > 0n &&
    supportHundredths > 0n;
  const weightsSumExact =
    principalHundredths !== null &&
    supportHundredths !== null &&
    principalHundredths + supportHundredths === 10000n;
  const derivedPolicy =
    principalHundredths === 5000n && supportHundredths === 5000n
      ? 'EQUAL_50_50'
      : 'CUSTOM_WEIGHTS';
  const formValid =
    rateFraction !== null &&
    principalFraction !== null &&
    supportFraction !== null &&
    weightsPositive &&
    weightsSumExact &&
    Boolean(establishmentId);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!formValid || submitting || !rateFraction || !principalFraction || !supportFraction) {
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await settingsApi.versionCommissionRule(
        {
          rate: rateFraction,
          splitPolicy: derivedPolicy,
          defaultTwoDriverWeights: {
            PRINCIPAL: principalFraction,
            SUPPORT: supportFraction,
          },
        },
        { establishmentId },
      );
      onSaved(
        `Nueva vigencia de comisión registrada: ${formatRateAsPercent(res.data.rate)} · reparto ${principalPercent} % / ${supportPercent} %.`,
      );
      onClose();
    } catch (err: unknown) {
      setError(getHumanErrorMessage(err, 'No fue posible registrar la nueva regla de comisión.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Registrar nueva vigencia de comisión"
      description="La tasa aplica como bolsa única sobre productos comisionables. Los cambios solo afectan entregas futuras."
      preventClose={submitting}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Alert variant="info" className="text-xs">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            No retroactividad: las liquidaciones y <em>registros históricos</em> no se
            modifican. La regla vigente se cierra y se crea una nueva versión.
          </span>
        </Alert>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <Label htmlFor="commission-rate">Tasa de comisión (%)</Label>
            <Input
              id="commission-rate"
              inputMode="decimal"
              value={ratePercent}
              onChange={(e) => setRatePercent(e.target.value)}
              className="cge-num mt-1"
              placeholder="10.00"
            />
          </div>
          <div>
            <Label htmlFor="commission-principal">Reparto principal (%)</Label>
            <Input
              id="commission-principal"
              inputMode="decimal"
              value={principalPercent}
              onChange={(e) => setPrincipalPercent(e.target.value)}
              className="cge-num mt-1"
              placeholder="50.00"
            />
          </div>
          <div>
            <Label htmlFor="commission-support">Reparto apoyo (%)</Label>
            <Input
              id="commission-support"
              inputMode="decimal"
              value={supportPercent}
              onChange={(e) => setSupportPercent(e.target.value)}
              className="cge-num mt-1"
              placeholder="50.00"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
          <span>Suma de pesos:</span>
          <span className="cge-num font-semibold text-[var(--foreground)]">
            {principalHundredths !== null && supportHundredths !== null
              ? `${Number(principalHundredths + supportHundredths) / 100} %`
              : '—'}
          </span>
          <span>·</span>
          <span>Política resultante:</span>
          <Badge variant={derivedPolicy === 'EQUAL_50_50' ? 'info' : 'warning'}>
            {derivedPolicy}
          </Badge>
        </div>

        <FormError message={error} />

        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button type="submit" disabled={!formValid || submitting}>
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {submitting ? 'Registrando…' : 'Registrar vigencia'}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}

// ============================================================================
// Tipo de cambio manual (DEC-010)
// ============================================================================

export function ExchangeRateModal({
  open,
  onClose,
  establishmentId,
  onSaved,
}: BaseModalProps) {
  const [rate, setRate] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setRate('');
    setError(null);
  }, [open]);

  const normalized = /^\d+(\.\d{1,4})?$/.test(rate.trim())
    ? formatFixed(rate.trim(), 4)
    : null;
  const positive = normalized !== null && compareDecimalStrings(normalized, '0') > 0;
  const formValid = positive && Boolean(establishmentId);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!formValid || !normalized || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await settingsApi.versionExchangeRate(
        { rate: normalized },
        { establishmentId },
      );
      onSaved(
        `Nuevo tipo de cambio registrado: C$ ${formatFixed(res.data.rate, 4)} por USD.`,
      );
      onClose();
    } catch (err: unknown) {
      setError(getHumanErrorMessage(err, 'No fue posible registrar el tipo de cambio.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Actualizar tipo de cambio USD → NIO"
      description="Tipo de cambio fijo manual. Cada cobro conserva su snapshot histórico."
      preventClose={submitting}
      hasUnsavedChanges={rate.trim().length > 0}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Alert variant="info" className="text-xs">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            El nuevo tipo de cambio aplica a operaciones futuras; los pagos ya
            registrados conservan su tipo de cambio original.
          </span>
        </Alert>

        <div className="max-w-xs">
          <Label htmlFor="exchange-rate">Tipo de cambio (C$ por USD)</Label>
          <Input
            id="exchange-rate"
            inputMode="decimal"
            value={rate}
            onChange={(e) => setRate(e.target.value)}
            className="cge-num mt-1"
            placeholder="36.6200"
          />
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Debe ser mayor que 0 y admitir hasta 4 decimales.
          </p>
        </div>

        <FormError message={error} />

        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <ModalCancelButton disabled={submitting}>Cancelar</ModalCancelButton>
          <Button type="submit" disabled={!formValid || submitting}>
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {submitting ? 'Registrando…' : 'Actualizar tipo de cambio'}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}

// ============================================================================
// Umbrales de coincidencia (PROP-OQ-006)
// ============================================================================

export function ThresholdsModal({
  open,
  onClose,
  establishmentId,
  onSaved,
  currentProbable,
  currentSuggested,
}: BaseModalProps & {
  currentProbable: string;
  currentSuggested: string;
}) {
  const [probable, setProbable] = React.useState(currentProbable);
  const [suggested, setSuggested] = React.useState(currentSuggested);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setProbable(currentProbable);
    setSuggested(currentSuggested);
    setError(null);
  }, [open, currentProbable, currentSuggested]);

  const probableNormalized = /^\d+(\.\d{1,4})?$/.test(probable.trim())
    ? formatFixed(probable.trim(), 4)
    : null;
  const suggestedNormalized = /^\d+(\.\d{1,4})?$/.test(suggested.trim())
    ? formatFixed(suggested.trim(), 4)
    : null;

  const valid =
    probableNormalized !== null &&
    suggestedNormalized !== null &&
    compareDecimalStrings(suggestedNormalized, '0') > 0 &&
    compareDecimalStrings(suggestedNormalized, probableNormalized) < 0 &&
    compareDecimalStrings(probableNormalized, '1') <= 0 &&
    Boolean(establishmentId);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!valid || !probableNormalized || !suggestedNormalized || submitting) return;
    setSubmitting(true);
    setError(null);
    const payload: UpdateGeneralSettingsInput = {
      locationProbableThreshold: probableNormalized,
      locationSuggestedThreshold: suggestedNormalized,
    };
    try {
      await settingsApi.updateGeneral(payload, { establishmentId });
      onSaved(
        `Umbrales actualizados: sugerida ${suggestedNormalized} · probable ${probableNormalized}.`,
      );
      onClose();
    } catch (err: unknown) {
      setError(getHumanErrorMessage(err, 'No fue posible actualizar los umbrales.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Confirmar umbrales de coincidencia"
      description="Debe cumplirse 0 < sugerida < probable <= 1.0000."
      preventClose={submitting}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="threshold-probable">Umbral probable</Label>
            <Input
              id="threshold-probable"
              inputMode="decimal"
              value={probable}
              onChange={(e) => setProbable(e.target.value)}
              className="cge-num mt-1"
              placeholder="0.8500"
            />
          </div>
          <div>
            <Label htmlFor="threshold-suggested">Umbral sugerida</Label>
            <Input
              id="threshold-suggested"
              inputMode="decimal"
              value={suggested}
              onChange={(e) => setSuggested(e.target.value)}
              className="cge-num mt-1"
              placeholder="0.6000"
            />
          </div>
        </div>

        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs text-[var(--text-secondary)]">
          <span className="font-semibold text-[var(--foreground)]">Antes:</span>{' '}
          <span className="cge-num">
            {currentSuggested} / {currentProbable}
          </span>
          <span className="mx-2">→</span>
          <span className="font-semibold text-[var(--foreground)]">Después:</span>{' '}
          <span className="cge-num">
            {suggestedNormalized ?? suggested} / {probableNormalized ?? probable}
          </span>
        </div>

        <FormError message={error} />

        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button type="submit" disabled={!valid || submitting}>
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {submitting ? 'Guardando…' : 'Confirmar y guardar'}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}