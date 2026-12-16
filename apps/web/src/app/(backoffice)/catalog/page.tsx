import type { Metadata } from 'next';
import { CatalogManagementView } from '@/components/catalog/catalog-management-view';

export const metadata: Metadata = {
  title: 'Catálogo y Precios — Centro Gas Express Sutiaba',
};

export default function CatalogPage() {
  return <CatalogManagementView />;
}