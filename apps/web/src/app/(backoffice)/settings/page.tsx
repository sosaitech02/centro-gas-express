import type { Metadata } from 'next';
import { PlannedModuleNotice } from '@/components/layout/planned-module-notice';
import { PERMISSIONS } from '@/lib/auth/permissions';

export const metadata: Metadata = {
  title: 'Configuraciones — Centro Gas Express Sutiaba',
};

export default function SettingsRouteStubPage() {
  return (
    <PlannedModuleNotice
      title="Configuraciones del Establecimiento"
      screenId="SCR-17"
      wave="Ola 1"
      requiredPermission={PERMISSIONS.SETTINGS_GENERAL_MANAGE}
      description="Módulo exclusivo de Administrador General para tasas de comisión versionadas, tipo de cambio manual USD/NIO, umbrales de ubicaciones y logotipo institucional."
    />
  );
}
