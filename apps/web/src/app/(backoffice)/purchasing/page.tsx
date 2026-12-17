import type { Metadata } from 'next';
import { PurchasingManagementView } from '@/components/purchasing/purchasing-management-view';

export const metadata: Metadata = {
  title: 'Compras y Abastecimiento — Centro Gas Express Sutiaba',
};

export default function PurchasingPage() {
  return <PurchasingManagementView />;
}
