import type { UserRole } from '@/lib/api/types';

/**
 * Permisos granulares centralizados alineados 1:1 con
 * apps/api/src/common/constants/permissions.ts y docs/security/RBAC-MATRIX.md (v1.0.0, DEC-012).
 * El backend NestJS sigue siendo la autoridad definitiva de autorización.
 */
export const PERMISSIONS = {
  // IAM
  IAM_USERS_READ: 'iam.users.read',
  IAM_USERS_CREATE: 'iam.users.create',
  IAM_USERS_UPDATE: 'iam.users.update',
  IAM_USERS_DEACTIVATE: 'iam.users.deactivate',
  IAM_USERS_RESET_PASSWORD: 'iam.users.reset_password',
  IAM_AUTH_CHANGE_OWN_PASSWORD: 'iam.auth.change_own_password',

  // Organización y Configuraciones
  ORG_ESTABLISHMENTS_READ: 'org.establishments.read',
  SETTINGS_GENERAL_READ: 'settings.general.read',
  SETTINGS_GENERAL_MANAGE: 'settings.general.manage',
  SETTINGS_COMMISSIONS_MANAGE: 'settings.commissions.manage',
  SETTINGS_EXCHANGE_RATE_MANAGE: 'settings.exchange_rate.manage',

  // Clientes y Ubicaciones
  CUSTOMERS_READ: 'customers.read',
  CUSTOMERS_CREATE: 'customers.create',
  CUSTOMERS_UPDATE: 'customers.update',
  CUSTOMERS_DEACTIVATE: 'customers.deactivate',
  LOCATIONS_NEIGHBORHOODS_MANAGE: 'locations.neighborhoods.manage',
  LOCATIONS_READ: 'locations.read',
  LOCATIONS_SEARCH_MATCH: 'locations.search_match',
  LOCATIONS_CREATE: 'locations.create',
  LOCATIONS_UPDATE: 'locations.update',
  LOCATIONS_MERGE: 'locations.merge',

  // Catálogo
  CATALOG_READ: 'catalog.read',
  CATALOG_MANAGE: 'catalog.manage',
  CATALOG_DEACTIVATE: 'catalog.deactivate',

  // Pedidos
  ORDERS_READ: 'orders.read',
  ORDERS_CREATE: 'orders.create',
  ORDERS_UPDATE_DRAFT: 'orders.update_draft',
  ORDERS_APPROVE: 'orders.approve',
  ORDERS_CANCEL: 'orders.cancel',

  // Inventario y Compras
  INVENTORY_READ: 'inventory.read',
  INVENTORY_DISPATCH_LOAD: 'inventory.dispatch_load',
  INVENTORY_DISPATCH_RETURN: 'inventory.dispatch_return',
  INVENTORY_ADJUST: 'inventory.adjust',
  PURCHASING_SUPPLIERS_MANAGE: 'purchasing.suppliers.manage',
  PURCHASING_ORDERS_READ: 'purchasing.orders.read',
  PURCHASING_ORDERS_CREATE: 'purchasing.orders.create',
  PURCHASING_ORDERS_CONFIRM: 'purchasing.orders.confirm',

  // Motorizados y Comisiones
  DRIVERS_READ: 'drivers.read',
  DRIVERS_MANAGE: 'drivers.manage',
  DELIVERIES_ASSIGN: 'deliveries.assign',
  DELIVERIES_REASSIGN: 'deliveries.reassign',
  DELIVERIES_TRANSITION: 'deliveries.transition',
  COMMISSIONS_READ: 'commissions.read',
  COMMISSIONS_PREPARE_SETTLEMENT: 'commissions.prepare_settlement',
  COMMISSIONS_SETTLE: 'commissions.settle',
  COMMISSIONS_ADJUST: 'commissions.adjust',

  // Caja y Pagos
  CASH_SESSIONS_OPEN: 'cash.sessions.open',
  CASH_SESSIONS_CLOSE: 'cash.sessions.close',
  PAYMENTS_RECORD: 'payments.record',
  PAYMENTS_VOID: 'payments.void',
  CASH_DRIVER_SETTLEMENT_RECORD: 'cash.driver_settlement.record',

  // Reportes y Exportaciones (DEC-012)
  DASHBOARD_READ: 'dashboard.read',
  REPORTS_SALES_EXPORT: 'reports.sales.export',
  REPORTS_ORDERS_EXPORT: 'reports.orders.export',
  REPORTS_CUSTOMERS_EXPORT: 'reports.customers.export',
  REPORTS_LOCATIONS_EXPORT: 'reports.locations.export',
  REPORTS_DRIVERS_EXPORT: 'reports.drivers.export',
  REPORTS_COMMISSIONS_EXPORT: 'reports.commissions.export',
  REPORTS_INVENTORY_EXPORT: 'reports.inventory.export',
  REPORTS_KARDEX_EXPORT: 'reports.kardex.export',
  REPORTS_PURCHASES_EXPORT: 'reports.purchases.export',
  REPORTS_CASH_PAYMENTS_EXPORT: 'reports.cash_payments.export',

  // Auditoría
  AUDIT_LOGS_READ: 'audit.logs.read',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ROLE_LABELS: Record<UserRole, string> = {
  GENERAL_ADMIN: 'Administrador General',
  ACCOUNTING: 'Contabilidad',
  DRIVER: 'Motorizado',
};

export const ROLE_SHORT_LABELS: Record<UserRole, string> = {
  GENERAL_ADMIN: 'Admin',
  ACCOUNTING: 'Contabilidad',
  DRIVER: 'Motorizado',
};

export function canAccessBackoffice(role: UserRole): boolean {
  return role === 'GENERAL_ADMIN' || role === 'ACCOUNTING';
}
