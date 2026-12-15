import { UserRole } from '@prisma/client';

/**
 * Permisos granulares autoritativos derivados 1:1 de docs/security/RBAC-MATRIX.md (v1.0.0, DEC-012).
 * Cero permisos *.hard_delete en ningún rol (RNF-DAT-03).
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

const ALL_PERMISSIONS: Permission[] = Object.values(PERMISSIONS);

const ACCOUNTING_PERMISSIONS: Permission[] = [
  PERMISSIONS.IAM_USERS_READ,
  PERMISSIONS.IAM_USERS_CREATE, // Restringido a role = DRIVER en servicio (RNF-SEG-03)
  PERMISSIONS.IAM_AUTH_CHANGE_OWN_PASSWORD,
  PERMISSIONS.ORG_ESTABLISHMENTS_READ,
  PERMISSIONS.SETTINGS_GENERAL_READ,
  PERMISSIONS.CUSTOMERS_READ,
  PERMISSIONS.CUSTOMERS_CREATE,
  PERMISSIONS.CUSTOMERS_UPDATE,
  PERMISSIONS.LOCATIONS_READ,
  PERMISSIONS.LOCATIONS_SEARCH_MATCH,
  PERMISSIONS.LOCATIONS_CREATE,
  PERMISSIONS.LOCATIONS_UPDATE,
  PERMISSIONS.CATALOG_READ,
  PERMISSIONS.ORDERS_READ,
  PERMISSIONS.ORDERS_CREATE,
  PERMISSIONS.ORDERS_UPDATE_DRAFT,
  PERMISSIONS.ORDERS_APPROVE,
  PERMISSIONS.ORDERS_CANCEL,
  PERMISSIONS.INVENTORY_READ,
  PERMISSIONS.INVENTORY_DISPATCH_LOAD,
  PERMISSIONS.INVENTORY_DISPATCH_RETURN,
  PERMISSIONS.PURCHASING_ORDERS_READ,
  PERMISSIONS.PURCHASING_ORDERS_CREATE, // DEC-012
  PERMISSIONS.PURCHASING_ORDERS_CONFIRM, // DEC-012
  PERMISSIONS.DRIVERS_READ,
  PERMISSIONS.DELIVERIES_ASSIGN,
  PERMISSIONS.DELIVERIES_REASSIGN,
  PERMISSIONS.DELIVERIES_TRANSITION,
  PERMISSIONS.COMMISSIONS_READ,
  PERMISSIONS.COMMISSIONS_PREPARE_SETTLEMENT, // DEC-012 (DRAFT únicamente)
  PERMISSIONS.CASH_SESSIONS_OPEN,
  PERMISSIONS.CASH_SESSIONS_CLOSE,
  PERMISSIONS.PAYMENTS_RECORD,
  PERMISSIONS.CASH_DRIVER_SETTLEMENT_RECORD,
  PERMISSIONS.DASHBOARD_READ,
  // DEC-012: Contabilidad exporta los 8 reportes operativos/financieros; NO Clientes ni Ubicaciones
  PERMISSIONS.REPORTS_SALES_EXPORT,
  PERMISSIONS.REPORTS_ORDERS_EXPORT,
  PERMISSIONS.REPORTS_DRIVERS_EXPORT,
  PERMISSIONS.REPORTS_COMMISSIONS_EXPORT,
  PERMISSIONS.REPORTS_INVENTORY_EXPORT,
  PERMISSIONS.REPORTS_KARDEX_EXPORT,
  PERMISSIONS.REPORTS_PURCHASES_EXPORT,
  PERMISSIONS.REPORTS_CASH_PAYMENTS_EXPORT,
];

const DRIVER_PERMISSIONS: Permission[] = [
  PERMISSIONS.IAM_USERS_READ, // scope: own
  PERMISSIONS.IAM_AUTH_CHANGE_OWN_PASSWORD,
  PERMISSIONS.ORG_ESTABLISHMENTS_READ,
  PERMISSIONS.ORDERS_READ, // scope: own
  PERMISSIONS.INVENTORY_READ, // scope: own custody
  PERMISSIONS.DRIVERS_READ, // scope: own
  PERMISSIONS.DELIVERIES_TRANSITION, // scope: own
  PERMISSIONS.COMMISSIONS_READ, // scope: own
];

export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  [UserRole.GENERAL_ADMIN]: ALL_PERMISSIONS,
  [UserRole.ACCOUNTING]: ACCOUNTING_PERMISSIONS,
  [UserRole.DRIVER]: DRIVER_PERMISSIONS,
};

export function getPermissionsForRole(role: UserRole): Permission[] {
  return [...ROLE_PERMISSIONS[role]];
}
