'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiClientError } from '@/lib/api/types';
import { useSession } from '@/lib/auth/session-context';

/**
 * SCR-02 — Cambio Obligatorio de Contraseña (must_change_password)
 * Alineado con docs/ux-ui/DESIGN.md y Stitch (b0e0051c941a404fb1f1c5021c69f1bd).
 */
export default function ChangePasswordPage() {
  const router = useRouter();
  const { status, session, changePassword, logout } = useSession();

  const [currentPassword, setCurrentPassword] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login');
    }
  }, [status, router]);

  const hasMinLen = newPassword.length >= 8;
  const hasUpper = /[A-Z]/.test(newPassword);
  const hasDigit = /\d/.test(newPassword);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);

    if (!hasMinLen || !hasUpper || !hasDigit) {
      setErrorMsg('La nueva contraseña no cumple los requisitos mínimos de seguridad.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('La confirmación no coincide con la nueva contraseña.');
      return;
    }

    setSubmitting(true);
    try {
      await changePassword(currentPassword, newPassword);
      router.replace('/login');
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('No se pudo actualizar la contraseña.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    await logout();
    router.replace('/login');
  }

  if (status === 'loading' || !session) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[var(--background)] p-4 text-sm text-[var(--text-secondary)]">
        Cargando sesión...
      </main>
    );
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-[var(--background)] px-4 py-8">
      <section className="w-full max-w-[440px] rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 sm:p-8">
        <div className="mb-5 flex flex-col items-center text-center">
          <div className="mb-4 flex h-12 w-36 items-center justify-center rounded-lg border border-dashed border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-xs font-semibold tracking-wide text-[var(--text-secondary)]">
            [Logotipo CGE]
          </div>
          <h1 className="font-heading text-2xl font-bold leading-8 tracking-[-0.02em] text-[var(--foreground)]">
            Actualiza tu contraseña
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {session.user.fullName} · Centro Gas Express Sutiaba
          </p>
        </div>

        <Alert variant="info" className="mb-5">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Por seguridad, debes establecer una contraseña personal antes de ingresar a los módulos operativos.
          </span>
        </Alert>

        {errorMsg ? (
          <Alert variant="danger" className="mb-4">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </Alert>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="currentPassword">Contraseña actual / temporal *</Label>
            <Input
              id="currentPassword"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              disabled={submitting}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="newPassword">Nueva contraseña *</Label>
            <Input
              id="newPassword"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              disabled={submitting}
              required
            />
            <ul className="mt-2 space-y-1 text-xs text-[var(--text-secondary)]">
              <li className="flex items-center gap-1.5">
                <CheckCircle2
                  className={hasMinLen ? 'h-3.5 w-3.5 text-[#047857]' : 'h-3.5 w-3.5 text-[var(--muted-foreground)]'}
                  aria-hidden="true"
                />
                <span>Mínimo 8 caracteres</span>
              </li>
              <li className="flex items-center gap-1.5">
                <CheckCircle2
                  className={hasUpper ? 'h-3.5 w-3.5 text-[#047857]' : 'h-3.5 w-3.5 text-[var(--muted-foreground)]'}
                  aria-hidden="true"
                />
                <span>Al menos 1 letra mayúscula</span>
              </li>
              <li className="flex items-center gap-1.5">
                <CheckCircle2
                  className={hasDigit ? 'h-3.5 w-3.5 text-[#047857]' : 'h-3.5 w-3.5 text-[var(--muted-foreground)]'}
                  aria-hidden="true"
                />
                <span>Al menos 1 número</span>
              </li>
            </ul>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="confirmPassword">Confirmar nueva contraseña *</Label>
            <Input
              id="confirmPassword"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              disabled={submitting}
              required
            />
          </div>

          <div className="space-y-2 pt-2">
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? 'Guardando contraseña...' : 'Guardar y continuar'}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={handleLogout}
              disabled={submitting}
            >
              Cerrar sesión
            </Button>
          </div>
        </form>
      </section>
    </main>
  );
}
