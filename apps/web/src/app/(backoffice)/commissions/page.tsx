import type { Metadata } from 'next';
import { CommissionsView } from '@/components/commissions/commissions-view';

export const metadata: Metadata = {
  title: 'Comisiones y Liquidaciones — Centro Gas Express Sutiaba',
};

export default function CommissionsPage() {
  return <CommissionsView />;
}
