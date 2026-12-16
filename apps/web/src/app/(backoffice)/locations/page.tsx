import type { Metadata } from 'next';
import { LocationsManagementView } from '@/components/locations/locations-management-view';

export const metadata: Metadata = {
  title: 'Ubicaciones — Centro Gas Express Sutiaba',
};

export default function LocationsPage() {
  return <LocationsManagementView />;
}
