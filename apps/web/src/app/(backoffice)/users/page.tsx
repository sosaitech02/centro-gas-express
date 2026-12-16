import type { Metadata } from 'next';
import { PlannedModuleNotice } from '@/components/layout/planned-module-notice';
import { PERMISSIONS } from '@/lib/auth/permissions';

export const metadata: Metadata = {
  title: 'Usuarios — Centro Gas Express Sutiaba',
};

export default function UsersRouteStubPage() {
  return (
    <PlannedModuleNotice
      title="Gestión de Usuarios"
      screenId="SCR-16"
      wave="Ola 1A.3"
      requiredPermission={PERMISSIONS.IAM_USERS_READ}
      description="La interfaz completa de administración de usuarios y alta segura de motorizados se conectará en la Ejecución 1A.3 tras validar los endpoints de 1A.2."
    />
  );
}
