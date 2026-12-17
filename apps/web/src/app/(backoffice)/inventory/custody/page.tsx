import type { Metadata } from 'next';
import { DriverCustodyView } from '@/components/inventory/driver-custody-view';

export const metadata: Metadata = {
  title: 'Custodia de Motorizados — Centro Gas Express Sutiaba',
};

export default function DriverCustodyPage() {
  return <DriverCustodyView />;
}
