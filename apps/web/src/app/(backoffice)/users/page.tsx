import type { Metadata } from 'next';
import { UsersManagementView } from '@/components/users/users-management-view';

export const metadata: Metadata = {
  title: 'Gestión de Usuarios — Centro Gas Express Sutiaba',
};

export default function UsersPage() {
  return <UsersManagementView />;
}
