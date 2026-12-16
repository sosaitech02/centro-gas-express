import type { Metadata } from 'next';
import { OrderDetailView } from '@/components/orders/order-detail-view';

export const metadata: Metadata = {
  title: 'Detalle de Pedido — Centro Gas Express Sutiaba',
};

export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <OrderDetailView orderId={id} />;
}
