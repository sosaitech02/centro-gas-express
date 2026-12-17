import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CashView } from '@/components/cash/cash-view';

export const metadata: Metadata = {
  title: 'Caja Multimoneda — Centro Gas Express Sutiaba',
};

export default function CashPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-sm text-[var(--text-secondary)]">
          Cargando caja multimoneda...
        </div>
      }
    >
      <CashView />
    </Suspense>
  );
}
