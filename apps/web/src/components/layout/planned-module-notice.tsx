import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

interface PlannedModuleNoticeProps {
  title: string;
  screenId: string;
  wave: string;
  requiredPermission: string;
  description: string;
}

/**
 * Vista informativa honesta para rutas protegidas reservadas a ejecuciones posteriores.
 * Cero datos ficticios, cero formularios simulados, cero llamadas API no implementadas.
 */
export function PlannedModuleNotice({
  title,
  screenId,
  wave,
  requiredPermission,
  description,
}: PlannedModuleNoticeProps) {
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-heading text-2xl font-bold leading-8 tracking-[-0.02em] text-[var(--foreground)]">
            {title}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Ruta protegida integrada al BackofficeShell de Centro Gas Express Sutiaba.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="info">{screenId}</Badge>
          <Badge variant="neutral">{wave}</Badge>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Módulo programado para {wave}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-4 text-sm text-[var(--text-secondary)]">
            <p>
              El acceso a esta ruta fue validado contra los permisos reales devueltos por{' '}
              <span className="cge-num text-xs font-semibold text-[var(--foreground)]">
                GET /api/v1/auth/me
              </span>
              .
            </p>
            <p className="mt-2 text-xs">
              Permiso verificado:{' '}
              <span className="cge-num font-semibold text-[var(--foreground)]">
                {requiredPermission}
              </span>
            </p>
          </div>
          <Link
            href="/dashboard"
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            Volver al Dashboard Operativo
          </Link>
        </CardContent>
      </Card>
    </section>
  );
}
