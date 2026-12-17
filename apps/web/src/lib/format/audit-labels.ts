const MODULE_LABELS: Record<string, string> = {
  iam: 'Usuarios y acceso',
  'organization-settings': 'Configuraciones',
  'customers-locations': 'Clientes y ubicaciones',
  catalog: 'Catálogo',
  orders: 'Pedidos',
  'inventory-purchasing': 'Inventario y compras',
  'dispatch-commissions': 'Despacho y comisiones',
  'cash-payments': 'Caja y pagos',
  reports: 'Reportes',
  audit: 'Auditoría',
};

const ACTION_LABELS: Record<string, string> = {
  USER_CREATED: 'Usuario creado',
  USER_UPDATED: 'Usuario actualizado',
  USER_DEACTIVATED: 'Usuario desactivado',
  USER_REACTIVATED: 'Usuario reactivado',
  USER_PASSWORD_RESET: 'Contraseña restablecida',
  PASSWORD_CHANGED: 'Contraseña actualizada',
  LOGIN_SUCCESS: 'Inicio de sesión',
  LOGIN_FAILED: 'Intento de acceso fallido',
  LOGOUT: 'Cierre de sesión',
  REFRESH_TOKEN_REUSE_DETECTED: 'Sesión bloqueada por seguridad',
  SECURITY_PRIVILEGE_ESCALATION_BLOCKED: 'Intento de acceso no autorizado bloqueado',
  COMMISSION_ACCRUED: 'Comisión devengada',
  COMMISSION_SETTLEMENT_PREPARED: 'Pre-liquidación preparada',
  COMMISSION_SETTLED: 'Liquidación aprobada',
  COMMISSION_SETTLEMENT_VOIDED: 'Pre-liquidación anulada',
  COMMISSION_ADJUSTED: 'Nota de ajuste de comisión',
  CASH_SESSION_OPENED: 'Sesión de caja abierta',
  CASH_SESSION_CLOSED: 'Cierre físico de caja',
  PAYMENT_RECORDED: 'Cobro registrado',
  PAYMENT_VOIDED: 'Cobro anulado',
  CASH_MOVEMENT_RECORDED: 'Movimiento de efectivo',
  DRIVER_CASH_SETTLEMENT_RECORDED: 'Rendición de motorizado',
};

const ENTITY_LABELS: Record<string, string> = {
  user: 'Usuario',
  refresh_token: 'Sesión',
  driver: 'Motorizado',
  establishment: 'Establecimiento',
  commission_entry: 'Comisión',
  commission_settlement: 'Liquidación',
  commission_adjustment: 'Ajuste de comisión',
  cash_session: 'Sesión de caja',
  payment: 'Cobro',
  cash_movement: 'Movimiento de caja',
  driver_cash_settlement: 'Rendición de motorizado',
};

const ROLE_DISPLAY: Record<string, string> = {
  GENERAL_ADMIN: 'Administrador General',
  ACCOUNTING: 'Contabilidad',
  DRIVER: 'Motorizado',
  ANONYMOUS: 'No autenticado',
};

const RESULT_DISPLAY: Record<string, { label: string; variant: 'success' | 'danger' | 'warning' | 'neutral' }> = {
  SUCCESS: { label: 'Completado', variant: 'success' },
  BLOCKED: { label: 'Bloqueado', variant: 'danger' },
  FAILED: { label: 'Rechazado', variant: 'warning' },
};

const FIELD_LABELS: Record<string, string> = {
  id: 'Identificador',
  username: 'Usuario',
  email: 'Correo electrónico',
  fullName: 'Nombre completo',
  role: 'Rol',
  isActive: 'Cuenta activa',
  mustChangePassword: 'Cambio de contraseña pendiente',
  driverCode: 'Código de motorizado',
  establishmentIds: 'Establecimientos',
  reason: 'Motivo',
  attemptedRole: 'Rol solicitado',
  attemptedUsername: 'Usuario solicitado',
  revokedSessionsCount: 'Sesiones cerradas',
  revokedActiveSessionsCount: 'Sesiones activas cerradas',
  previousRevocationReason: 'Estado previo de sesión',
  roleChanged: 'Cambio de rol',
  sessionsRevoked: 'Sesiones cerradas',
  ip: 'Dirección de red',
  userAgent: 'Navegador / dispositivo',
  userId: 'Usuario afectado',
  targetUserId: 'Usuario afectado',
};

const HIDDEN_AUDIT_KEYS =
  /(password|passwd|pwd|secret|token|hash|cvv|cvc|pan|authorization|cookie|idempotencyKey|payloadHash|result)/i;

export const AUDIT_ACTION_OPTIONS: Array<{ value: string; label: string }> =
  Object.entries(ACTION_LABELS).map(([value, label]) => ({ value, label }));

export const AUDIT_MODULE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'iam', label: 'Usuarios y acceso' },
  { value: 'organization-settings', label: 'Configuraciones' },
  { value: 'catalog', label: 'Catálogo' },
  { value: 'orders', label: 'Pedidos' },
  { value: 'inventory-purchasing', label: 'Inventario y compras' },
  { value: 'dispatch-commissions', label: 'Despacho y comisiones' },
  { value: 'cash-payments', label: 'Caja y pagos' },
  { value: 'reports', label: 'Reportes' },
];

export const AUDIT_ENTITY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'user', label: 'Usuario' },
  { value: 'refresh_token', label: 'Sesión' },
  { value: 'driver', label: 'Motorizado' },
];

export function formatAuditModule(mod: string): string {
  return MODULE_LABELS[mod] ?? mod;
}

export function formatAuditAction(action: string): string {
  return ACTION_LABELS[action] ?? action.replace(/_/g, ' ').toLowerCase();
}

export function formatAuditEntityType(entityType: string): string {
  return ENTITY_LABELS[entityType] ?? entityType;
}

export function formatAuditRole(role: string): string {
  return ROLE_DISPLAY[role] ?? role;
}

export function formatAuditResult(result: string | null): {
  label: string;
  variant: 'success' | 'danger' | 'warning' | 'neutral';
} {
  if (!result) return { label: 'Registrado', variant: 'neutral' };
  return RESULT_DISPLAY[result] ?? { label: result, variant: 'neutral' };
}

export function formatAuditFieldLabel(key: string): string {
  return FIELD_LABELS[key] ?? key;
}

export function isAuditFieldHidden(key: string): boolean {
  return HIDDEN_AUDIT_KEYS.test(key);
}

export function formatAuditFieldValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  if (key === 'role' || key === 'attemptedRole') {
    return formatAuditRole(String(value));
  }
  if (Array.isArray(value)) {
    return value.length === 0 ? 'Ninguno' : `${value.length} asignado(s)`;
  }
  if (typeof value === 'object') {
    return 'Detalle registrado';
  }
  return String(value);
}
