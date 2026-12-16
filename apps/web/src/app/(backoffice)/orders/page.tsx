import type { Metadata } from 'next';
import { OrdersDispatchView } from '@/components/orders/orders-dispatch-view';

export const metadata: Metadata = {
  title: 'Pedidos y Despacho — Centro Gas Express Sutiaba',
};

export default function OrdersPage() {
  return <OrdersDispatchView />;
}
