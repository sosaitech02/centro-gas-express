import { PERMISSIONS, type Permission } from '@/lib/auth/permissions';

export type NavIconKey =
  | 'dashboard'
  | 'order-new'
  | 'dispatch'
  | 'customers'
  | 'locations'
  | 'catalog'
  | 'inventory'
  | 'custody'
  | 'purchasing'
  | 'commissions'
  | 'cash'
  | 'cash-close'
  | 'reports'
  | 'users'
  | 'audit'
  | 'settings';

export interface BackofficeNavItem {
  id: string;
  screenId: string;
  label: string;
  href: string;
  group: string;
  icon: NavIconKey;
  requiredPermission: Permission;
  /** Ola exacta según docs/IMPLEMENTATION-PLAN.md (§4) */
  waveLabel: string | null;
  /** true cuando la ruta ya existe en el App Router; false para módulos planificados de olas futuras */
  navigable: boolean;
}

export interface BackofficeNavGroup {
  id: string;
  label: string;
  items: BackofficeNavItem[];
}

/**
 * Fuente única de verdad de navegación y reglas de acceso del Backoffice.
 * Alineada 1:1 con:
 * - docs/ux-ui/SCREEN-INVENTORY.md (v1.1.0, VIS-03)
 * - docs/IMPLEMENTATION-PLAN.md (§4 Olas 1–4)
 * - docs/security/RBAC-MATRIX.md (v1.0.0, DEC-012)
 */
export const BACKOFFICE_NAV_GROUPS: BackofficeNavGroup[] = [
  {
    id: 'operation',
    label: 'Operación',
    items: [
      {
        id: 'dashboard',
        screenId: 'SCR-03',
        label: 'Dashboard Operativo',
        href: '/dashboard',
        group: 'Operación',
        icon: 'dashboard',
        requiredPermission: PERMISSIONS.DASHBOARD_READ,
        waveLabel: null,
        navigable: true,
      },
      {
        id: 'orders-new',
        screenId: 'SCR-04',
        label: 'Recepción Rápida',
        href: '/orders/new',
        group: 'Operación',
        icon: 'order-new',
        requiredPermission: PERMISSIONS.ORDERS_CREATE,
        waveLabel: 'Ola 2',
        navigable: false,
      },
      {
        id: 'orders',
        screenId: 'SCR-05',
        label: 'Pedidos y Despacho',
        href: '/orders',
        group: 'Operación',
        icon: 'dispatch',
        requiredPermission: PERMISSIONS.ORDERS_READ,
        waveLabel: 'Ola 2',
        navigable: false,
      },
      {
        id: 'customers',
        screenId: 'SCR-07',
        label: 'Clientes',
        href: '/customers',
        group: 'Operación',
        icon: 'customers',
        requiredPermission: PERMISSIONS.CUSTOMERS_READ,
        waveLabel: 'Ola 2',
        navigable: false,
      },
      {
        id: 'locations',
        screenId: 'SCR-08',
        label: 'Ubicaciones',
        href: '/locations',
        group: 'Operación',
        icon: 'locations',
        requiredPermission: PERMISSIONS.LOCATIONS_READ,
        waveLabel: 'Ola 2',
        navigable: false,
      },
    ],
  },
  {
    id: 'inventory-supply',
    label: 'Inventario y Abastecimiento',
    items: [
      {
        id: 'catalog',
        screenId: 'SCR-09',
        label: 'Catálogo y Precios',
        href: '/catalog',
        group: 'Inventario y Abastecimiento',
        icon: 'catalog',
        requiredPermission: PERMISSIONS.CATALOG_MANAGE,
        waveLabel: 'Ola 1',
        navigable: true,
      },
      {
        id: 'inventory',
        screenId: 'SCR-10',
        label: 'Inventario y Kardex',
        href: '/inventory',
        group: 'Inventario y Abastecimiento',
        icon: 'inventory',
        requiredPermission: PERMISSIONS.INVENTORY_READ,
        waveLabel: 'Ola 3',
        navigable: false,
      },
      {
        id: 'custody',
        screenId: 'SCR-12',
        label: 'Custodia Motorizados',
        href: '/inventory/custody',
        group: 'Inventario y Abastecimiento',
        icon: 'custody',
        requiredPermission: PERMISSIONS.INVENTORY_DISPATCH_LOAD,
        waveLabel: 'Ola 3',
        navigable: false,
      },
      {
        id: 'purchasing',
        screenId: 'SCR-11',
        label: 'Compras y Abastecimiento',
        href: '/purchasing',
        group: 'Inventario y Abastecimiento',
        icon: 'purchasing',
        requiredPermission: PERMISSIONS.PURCHASING_ORDERS_READ,
        waveLabel: 'Ola 3',
        navigable: false,
      },
    ],
  },
  {
    id: 'finance-reports',
    label: 'Finanzas y Reportes',
    items: [
      {
        id: 'commissions',
        screenId: 'SCR-13',
        label: 'Comisiones y Liquidaciones',
        href: '/commissions',
        group: 'Finanzas y Reportes',
        icon: 'commissions',
        requiredPermission: PERMISSIONS.COMMISSIONS_READ,
        waveLabel: 'Ola 3',
        navigable: false,
      },
      {
        id: 'cash',
        screenId: 'SCR-14A',
        label: 'Caja Multimoneda',
        href: '/cash',
        group: 'Finanzas y Reportes',
        icon: 'cash',
        requiredPermission: PERMISSIONS.CASH_SESSIONS_OPEN,
        waveLabel: 'Ola 3',
        navigable: false,
      },
      {
        id: 'cash-close',
        screenId: 'SCR-14B',
        label: 'Cierre Físico de Caja',
        href: '/cash/close',
        group: 'Finanzas y Reportes',
        icon: 'cash-close',
        requiredPermission: PERMISSIONS.CASH_SESSIONS_CLOSE,
        waveLabel: 'Ola 3',
        navigable: false,
      },
      {
        id: 'reports',
        screenId: 'SCR-15',
        label: 'Centro de Reportes',
        href: '/reports',
        group: 'Finanzas y Reportes',
        icon: 'reports',
        requiredPermission: PERMISSIONS.REPORTS_SALES_EXPORT,
        waveLabel: 'Ola 4',
        navigable: false,
      },
    ],
  },
  {
    id: 'administration',
    label: 'Administración',
    items: [
      {
        id: 'users',
        screenId: 'SCR-16',
        label: 'Usuarios',
        href: '/users',
        group: 'Administración',
        icon: 'users',
        requiredPermission: PERMISSIONS.IAM_USERS_READ,
        waveLabel: 'Ola 1A.3',
        navigable: true,
      },
      {
        id: 'audit',
        screenId: 'SCR-16',
        label: 'Auditoría',
        href: '/audit',
        group: 'Administración',
        icon: 'audit',
        requiredPermission: PERMISSIONS.AUDIT_LOGS_READ,
        waveLabel: 'Ola 1A.3',
        navigable: true,
      },
      {
        id: 'settings',
        screenId: 'SCR-17',
        label: 'Configuraciones',
        href: '/settings',
        group: 'Administración',
        icon: 'settings',
        requiredPermission: PERMISSIONS.SETTINGS_GENERAL_MANAGE,
        waveLabel: 'Ola 1',
        navigable: true,
      },
    ],
  },
];

export const ALL_BACKOFFICE_NAV_ITEMS: BackofficeNavItem[] =
  BACKOFFICE_NAV_GROUPS.flatMap((group) => group.items);

export function findBackofficeRouteMeta(pathname: string): BackofficeNavItem | null {
  const normalized = pathname.endsWith('/') && pathname.length > 1
    ? pathname.slice(0, -1)
    : pathname;

  // Coincidencia exacta primero
  const exact = ALL_BACKOFFICE_NAV_ITEMS.find((item) => item.href === normalized);
  if (exact) return exact;

  // Coincidencia por prefijo más largo (ej. /orders/123 -> /orders)
  const sortedByLength = [...ALL_BACKOFFICE_NAV_ITEMS].sort(
    (a, b) => b.href.length - a.href.length,
  );
  return (
    sortedByLength.find((item) => normalized.startsWith(`${item.href}/`)) ?? null
  );
}

export function isNavItemActive(itemHref: string, pathname: string): boolean {
  const normalized = pathname.endsWith('/') && pathname.length > 1
    ? pathname.slice(0, -1)
    : pathname;

  if (normalized === itemHref) return true;

  // Evitar que /orders quede activo cuando la ruta exacta es /orders/new,
  // o que /cash quede activo cuando la ruta exacta es /cash/close
  const exactMatch = ALL_BACKOFFICE_NAV_ITEMS.find((i) => i.href === normalized);
  if (exactMatch && exactMatch.href !== itemHref) {
    return false;
  }

  return normalized.startsWith(`${itemHref}/`);
}
