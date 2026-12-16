import type { Metadata } from 'next';
import { DriverActiveDeliveriesView } from '@/components/driver/driver-active-deliveries-view';
import { DriverMobileShell } from '@/components/driver/driver-mobile-shell';

export const metadata: Metadata = {
  title: 'Mis Pedidos — Motorizado | Centro Gas Express Sutiaba',
};

export default function DriverOrdersPage() {
  return (
    <DriverMobileShell>
      <DriverActiveDeliveriesView />
    </DriverMobileShell>
  );
}
