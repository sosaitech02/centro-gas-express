import type { ReactNode } from 'react';
import { BackofficeShell } from '@/components/layout/backoffice-shell';

/**
 * Layout Server Component del grupo de rutas (backoffice).
 * Mantiene el límite de cliente exclusivamente dentro de BackofficeShell.
 */
export default function BackofficeLayout({ children }: { children: ReactNode }) {
  return <BackofficeShell>{children}</BackofficeShell>;
}
