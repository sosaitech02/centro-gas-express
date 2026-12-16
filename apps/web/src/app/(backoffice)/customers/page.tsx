import type { Metadata } from 'next';
import { CustomersManagementView } from '@/components/customers/customers-management-view';

export const metadata: Metadata = {
  title: 'Clientes — Centro Gas Express Sutiaba',
};

export default function CustomersPage() {
  return <CustomersManagementView />;
}
