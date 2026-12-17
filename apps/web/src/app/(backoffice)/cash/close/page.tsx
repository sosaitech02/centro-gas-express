import type { Metadata } from 'next';
import { CashCloseView } from '@/components/cash/cash-close-view';

export const metadata: Metadata = {
  title: 'Cierre Físico de Caja — Centro Gas Express Sutiaba',
};

export default function CashClosePage() {
  return <CashCloseView />;
}
