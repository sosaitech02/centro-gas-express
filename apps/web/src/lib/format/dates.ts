const MANAGUA_DATE_FMT = new Intl.DateTimeFormat('es-NI', {
  timeZone: 'America/Managua',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const MANAGUA_DATETIME_FMT = new Intl.DateTimeFormat('es-NI', {
  timeZone: 'America/Managua',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function formatOperationalDate(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '—';
  return MANAGUA_DATE_FMT.format(d);
}

export function formatOperationalDateTime(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '—';
  return MANAGUA_DATETIME_FMT.format(d);
}

/**
 * Formatea una duración en segundos a texto compacto y legible en español (ej. "45 s", "12 min 08 s", "1 h 05 min").
 */
export function formatDurationSeconds(
  seconds: number | null | undefined,
): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return '—';
  }
  const safe = Math.max(0, Math.round(seconds));
  if (safe < 60) {
    return `${safe} s`;
  }
  const totalMinutes = Math.floor(safe / 60);
  const remSeconds = safe % 60;
  if (totalMinutes < 60) {
    return remSeconds > 0
      ? `${totalMinutes} min ${String(remSeconds).padStart(2, '0')} s`
      : `${totalMinutes} min`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const remMinutes = totalMinutes % 60;
  return `${hours} h ${String(remMinutes).padStart(2, '0')} min`;
}

/** Devuelve fecha YYYY-MM-DD en zona horaria de Managua (para filtros de fechas). */
export function getManaguaTodayIso(offsetDays = 0): string {
  const now = new Date(Date.now() + offsetDays * 86_400_000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Managua',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}
