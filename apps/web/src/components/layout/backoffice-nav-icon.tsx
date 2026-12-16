import {
  Building2,
  ClipboardCheck,
  ClipboardList,
  Coins,
  FileSpreadsheet,
  LayoutDashboard,
  MapPin,
  Package,
  PackageCheck,
  Receipt,
  Settings,
  ShieldAlert,
  ShoppingCart,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';
import type { NavIconKey } from '@/lib/navigation/backoffice-nav';

export function BackofficeNavIcon({
  name,
  className = 'h-4 w-4 shrink-0',
}: {
  name: NavIconKey;
  className?: string;
}) {
  switch (name) {
    case 'dashboard':
      return <LayoutDashboard className={className} aria-hidden="true" />;
    case 'order-new':
      return <ClipboardList className={className} aria-hidden="true" />;
    case 'dispatch':
      return <Truck className={className} aria-hidden="true" />;
    case 'customers':
      return <Users className={className} aria-hidden="true" />;
    case 'locations':
      return <MapPin className={className} aria-hidden="true" />;
    case 'catalog':
      return <Package className={className} aria-hidden="true" />;
    case 'inventory':
      return <PackageCheck className={className} aria-hidden="true" />;
    case 'custody':
      return <Building2 className={className} aria-hidden="true" />;
    case 'purchasing':
      return <ShoppingCart className={className} aria-hidden="true" />;
    case 'commissions':
      return <Coins className={className} aria-hidden="true" />;
    case 'cash':
      return <Wallet className={className} aria-hidden="true" />;
    case 'cash-close':
      return <ClipboardCheck className={className} aria-hidden="true" />;
    case 'reports':
      return <FileSpreadsheet className={className} aria-hidden="true" />;
    case 'users':
      return <Users className={className} aria-hidden="true" />;
    case 'audit':
      return <ShieldAlert className={className} aria-hidden="true" />;
    case 'settings':
      return <Settings className={className} aria-hidden="true" />;
    default:
      return <Receipt className={className} aria-hidden="true" />;
  }
}
