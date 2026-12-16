import type { Metadata } from 'next';
import { AuditLogsView } from '@/components/audit/audit-logs-view';

export const metadata: Metadata = {
  title: 'Auditoría del Sistema — Centro Gas Express Sutiaba',
};

export default function AuditPage() {
  return <AuditLogsView />;
}
