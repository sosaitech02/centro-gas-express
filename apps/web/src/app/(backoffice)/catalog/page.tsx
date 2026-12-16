import type { Metadata } from 'next';
import { PlannedModuleNotice } from '@/components/layout/planned-module-notice';
import { PERMISSIONS } from '@/lib/auth/permissions';

export const metadata: Metadata = {
  title: 'Catálogo y Precios — Centro Gas Express Sutiaba',
};

export default function CatalogRouteStubPage() {
  return (
    <PlannedModuleNotice
      title="Catálogo de Productos, Marcas, Tamaños y Precios"
      screenId="SCR-09"
      wave="Ola 1"
      requiredPermission={PERMISSIONS.CATALOG_MANAGE}
      description="Módulo exclusivo de Administrador General para gestionar categorías, marcas, presentaciones, bandera comisionable y vigencias de precios."
    />
  );
}
