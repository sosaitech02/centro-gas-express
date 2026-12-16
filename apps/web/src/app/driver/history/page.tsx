import type { Metadata } from 'next';
import { DriverHistoryView } from '@/components/driver/driver-history-view';
import { DriverMobileShell } from '@/components/driver/driver-mobile-shell';

export const metadata: Metadata = {
  title: 'Mi Historial — Motorizado | Centro Gas Express Sutiaba',
};

export default function DriverHistoryPage() {
  return (
    <DriverMobileShell>
      <DriverHistoryView />
    </DriverMobileShell>
  );
}
