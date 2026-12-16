import type { Metadata } from 'next';
import { PlannedModuleNotice } from '@/components/layout/planned-module-notice';
import { PERMISSIONS } from '@/lib/auth/permissions';

export const metadata: Metadata = {
  title: 'Auditoría — Centro Gas Express Sutiaba',
};

export default function AuditRouteStubPage() {
  return (
    <PlannedModuleNotice
      title="Auditoría del Sistema"
      screenId="SCR-16"
      wave="Ola 1A.3"
      requiredPermission={PERMISSIONS.AUDIT_LOGS_READ}
      description="La consulta de solo lectura de la bitácora inmutable de auditoría (exclusiva de Administrador General) se implementará en las Ejecuciones 1A.2 y 1A.3."
    />
  );
}
