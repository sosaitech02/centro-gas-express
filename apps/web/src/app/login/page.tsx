'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, Eye, EyeOff, Lock } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiClientError } from '@/lib/api/types';
import { useSession } from '@/lib/auth/session-context';

/**
 * SCR-01 — Inicio de Sesión (Shell Auth)
 * Alineado 1:1 con docs/ux-ui/DESIGN.md y Stitch (68713b22aa8b4e84a4ee492a958e58b2).
 * Sin enlaces de auto-recuperación por correo/SMS ni registro público.
 */
export default function LoginPage() {
  const router = useRouter();
  const { status, session, login } = useSession();

  const [username, setUsername] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (status !== 'authenticated' || !session) return;
    if (session.user.mustChangePassword) {
      router.replace('/change-password');
    } else if (session.user.role === 'DRIVER') {
      router.replace('/driver');
    } else {
      router.replace('/dashboard');
    }
  }, [status, session, router]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);
    if (!username.trim() || !password) {
      setErrorMsg('Ingresa tu usuario y contraseña para continuar.');
      return;
    }

    setSubmitting(true);
    try {
      const nextSession = await login(username.trim(), password);
      if (nextSession.user.mustChangePassword) {
        router.replace('/change-password');
      } else if (nextSession.user.role === 'DRIVER') {
        router.replace('/driver');
      } else {
        router.replace('/dashboard');
      }
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('No se pudo iniciar sesión. Intenta nuevamente.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-[var(--background)] px-4 py-8">
      <section className="w-full max-w-[420px] rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 sm:p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-4 flex h-12 w-36 items-center justify-center rounded-lg border border-dashed border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-xs font-semibold tracking-wide text-[var(--text-secondary)]">
            [Logotipo CGE]
          </div>
          <h1 className="font-heading text-2xl font-bold leading-8 tracking-[-0.02em] text-[var(--foreground)]">
            Centro Gas Express
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Sistema Operativo y Administrativo · Sutiaba
          </p>
        </div>

        {errorMsg ? (
          <Alert variant="danger" className="mb-5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </Alert>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="username">Usuario o correo electrónico</Label>
            <Input
              id="username"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              placeholder="admin.sutiaba"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={submitting}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="password">Contraseña</Label>
            <div className="relative">
              <Input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="••••••••"
                className="pr-10"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={submitting}
                required
              />
              <button
                type="button"
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--text-secondary)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <Button type="submit" className="mt-2 w-full" disabled={submitting}>
            {submitting ? 'Verificando credenciales...' : 'Iniciar sesión'}
          </Button>
        </form>

        <div className="mt-6 border-t border-[var(--border-subtle)] pt-4">
          <div className="flex items-start gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3 text-xs leading-4 text-[var(--muted-foreground)]">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
            <span>
              ¿Olvidaste tu contraseña? Contacta al Administrador General del establecimiento.
            </span>
          </div>
        </div>
      </section>

      <footer className="mt-6 text-center text-xs text-[var(--muted-foreground)]">
        Centro Gas Express Sutiaba · León, Nicaragua · Acceso exclusivo para personal autorizado
      </footer>
    </main>
  );
}
