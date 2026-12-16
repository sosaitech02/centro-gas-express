import type { Metadata } from 'next';
import { DriverDeliveryDetailView } from '@/components/driver/driver-delivery-detail-view';
import { DriverMobileShell } from '@/components/driver/driver-mobile-shell';

export const metadata: Metadata = {
  title: 'Detalle de Entrega — Motorizado | Centro Gas Express Sutiaba',
};

export default async function DriverDeliveryDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <DriverMobileShell>
      <DriverDeliveryDetailView deliveryId={id} />
    </DriverMobileShell>
  );
}
