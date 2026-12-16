import type { Metadata } from 'next';
import { DashboardOverview } from '@/components/dashboard/dashboard-overview';

export const metadata: Metadata = {
  title: 'Dashboard Operativo — Centro Gas Express Sutiaba',
};

export default function DashboardPage() {
  return <DashboardOverview />;
}
