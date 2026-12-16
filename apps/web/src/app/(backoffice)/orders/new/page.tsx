import type { Metadata } from 'next';
import { QuickOrderConsole } from '@/components/orders/quick-order-console';

export const metadata: Metadata = {
  title: 'Recepción Rápida — Centro Gas Express Sutiaba',
};

export default function NewOrderPage() {
  return <QuickOrderConsole />;
}
