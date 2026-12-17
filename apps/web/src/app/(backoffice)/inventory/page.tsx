import type { Metadata } from 'next';
import { InventoryKardexView } from '@/components/inventory/inventory-kardex-view';

export const metadata: Metadata = {
  title: 'Inventario y Kardex — Centro Gas Express Sutiaba',
};

export default function InventoryPage() {
  return <InventoryKardexView />;
}
