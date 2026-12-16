'use client';

import * as React from 'react';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ModalDialog } from '@/components/ui/modal-dialog';
import type { AuditLogItem } from '@/lib/api/types';
import {
  formatAuditAction,
  formatAuditEntityType,
  formatAuditFieldLabel,
  formatAuditFieldValue,
  formatAuditModule,
  formatAuditResult,
  formatAuditRole,
  isAuditFieldHidden,
} from '@/lib/format/audit-labels';
import { formatOperationalDateTime } from '@/lib/format/dates';

interface AuditDetailDrawerProps {
  event: AuditLogItem | null;
  onClose: () => void;
}

/**
 * Panel lateral de solo lectura para consultar el detalle de un evento de auditoría.
 * Presenta cambios y contexto en español legible sin exponer secretos ni JSON técnico crudo.
 */
export default function AuditDetailDrawer({
  event,
  onClose,
}: AuditDetailDrawerProps) {
  if (!event) return null;

  const resultInfo = formatAuditResult(event.result);
  const beforeObj = event.beforeData ?? {};
  const afterObj = event.afterData ?? {};

  const changeKeys = Array.from(
    new Set([...Object.keys(beforeObj), ...Object.keys(afterObj)]),
  ).filter((k) => !isAuditFieldHidden(k) && k !== 'id');

  const contextEntries = Object.entries(event.metadata ?? {}).filter(
    ([k, v]) => !isAuditFieldHidden(k) && v !== null && v !== undefined && v !== '',
  );

  return (
    <ModalDialog
      open={Boolean(event)}
      onClose={onClose}
      variant="drawer-right"
      title={formatAuditAction(event.action)}
      description={`Registrado el ${formatOperationalDateTime(event.createdAt)}`}
    >
      <div className="space-y-5">
        {/* Badges de clasificación y resultado */}
        <div className="flex flex-wrap items-center gap-2">
          {event.category === 'SECURITY' ? (
            <Badge variant="warning">
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Seguridad</span>
            </Badge>
          ) : (
            <Badge variant="info">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Operación</span>
            </Badge>
          )}
          <Badge variant={resultInfo.variant}>{resultInfo.label}</Badge>
          <Badge variant="neutral">{formatAuditModule(event.module)}</Badge>
        </div>

        {/* Resumen principal */}
        <section
          aria-label="Resumen del evento"
          className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-4"
        >
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold text-[var(--text-secondary)]">
                Fecha y hora
              </dt>
              <dd className="cge-num mt-0.5 font-medium text-[var(--foreground)]">
                {formatOperationalDateTime(event.createdAt)}
              </dd>
            </div>

            <div>
              <dt className="text-xs font-semibold text-[var(--text-secondary)]">
                Establecimiento
              </dt>
              <dd className="mt-0.5 font-medium text-[var(--foreground)]">
                {event.establishment?.name ?? 'Centro Gas Express — Sutiaba'}
              </dd>
            </div>

            <div>
              <dt className="text-xs font-semibold text-[var(--text-secondary)]">
                Responsable
              </dt>
              <dd className="mt-0.5 font-medium text-[var(--foreground)]">
                {event.actor ? (
                  <>
                    <span>{event.actor.fullName}</span>
                    <span className="cge-num ml-1.5 text-xs text-[var(--text-secondary)]">
                      (@{event.actor.username})
                    </span>
                  </>
                ) : (
                  'Sistema / no identificado'
                )}
              </dd>
            </div>

            <div>
              <dt className="text-xs font-semibold text-[var(--text-secondary)]">
                Rol al ejecutar
              </dt>
              <dd className="mt-0.5 font-medium text-[var(--foreground)]">
                {formatAuditRole(event.actorRole)}
              </dd>
            </div>

            <div>
              <dt className="text-xs font-semibold text-[var(--text-secondary)]">
                Tipo de registro afectado
              </dt>
              <dd className="mt-0.5 font-medium text-[var(--foreground)]">
                {formatAuditEntityType(event.entityType)}
              </dd>
            </div>

            {event.entityId ? (
              <div>
                <dt className="text-xs font-semibold text-[var(--text-secondary)]">
                  Referencia del registro
                </dt>
                <dd className="cge-num mt-0.5 break-all text-xs font-medium text-[var(--foreground)]">
                  {event.entityId}
                </dd>
              </div>
            ) : null}
          </dl>
        </section>

        {/* Cambios registrados (Antes / Después) */}
        {changeKeys.length > 0 ? (
          <section aria-label="Cambios registrados" className="space-y-2">
            <h2 className="font-heading text-sm font-semibold text-[var(--foreground)]">
              Información registrada
            </h2>
            <div className="overflow-hidden rounded-lg border border-[var(--border)]">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      Campo
                    </th>
                    {event.beforeData ? (
                      <th scope="col" className="px-3 py-2 font-semibold">
                        Anterior
                      </th>
                    ) : null}
                    <th scope="col" className="px-3 py-2 font-semibold">
                      {event.beforeData ? 'Nuevo' : 'Valor'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] bg-[var(--card)]">
                  {changeKeys.map((key) => {
                    const beforeVal = formatAuditFieldValue(key, beforeObj[key]);
                    const afterVal = formatAuditFieldValue(key, afterObj[key]);
                    const changed =
                      Boolean(event.beforeData) && beforeVal !== afterVal;
                    return (
                      <tr key={key}>
                        <th
                          scope="row"
                          className="px-3 py-2 font-semibold text-[var(--text-secondary)]"
                        >
                          {formatAuditFieldLabel(key)}
                        </th>
                        {event.beforeData ? (
                          <td className="px-3 py-2 text-[var(--muted-foreground)]">
                            {beforeVal}
                          </td>
                        ) : null}
                        <td
                          className={
                            changed
                              ? 'px-3 py-2 font-semibold text-[var(--primary)]'
                              : 'px-3 py-2 text-[var(--foreground)]'
                          }
                        >
                          {afterVal}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {/* Contexto adicional seguro */}
        {contextEntries.length > 0 ? (
          <section aria-label="Contexto adicional" className="space-y-2">
            <h2 className="font-heading text-sm font-semibold text-[var(--foreground)]">
              Detalles adicionales
            </h2>
            <dl className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border)] bg-[var(--card)] text-xs">
              {contextEntries.map(([key, value]) => (
                <div
                  key={key}
                  className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2"
                >
                  <dt className="font-semibold text-[var(--text-secondary)]">
                    {formatAuditFieldLabel(key)}
                  </dt>
                  <dd className="break-all text-right text-[var(--foreground)]">
                    {formatAuditFieldValue(key, value)}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}

        {/* Referencia de soporte (solo lectura) */}
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--muted-foreground)]">
          <p className="font-medium text-[var(--text-secondary)]">
            Registro histórico de solo lectura
          </p>
          <p className="mt-1">
            Referencia de soporte:{' '}
            <span className="cge-num text-[var(--foreground)]">
              {event.requestId}
            </span>
          </p>
        </div>

        <div className="flex justify-end border-t border-[var(--border-subtle)] pt-3">
          <Button type="button" variant="outline" onClick={onClose} autoFocus>
            Cerrar detalle
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}
