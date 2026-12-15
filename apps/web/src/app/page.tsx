'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from '@/lib/auth/session-context';

export default function HomePage() {
  const router = useRouter();
  const { status, session } = useSession();

  React.useEffect(() => {
    if (status === 'loading') return;
    if (status === 'unauthenticated' || !session) {
      router.replace('/login');
      return;
    }
    if (session.user.mustChangePassword) {
      router.replace('/change-password');
      return;
    }
    if (session.user.role === 'DRIVER') {
      router.replace('/driver');
      return;
    }
    router.replace('/dashboard');
  }, [status, session, router]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--background)] p-4">
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-6 py-5 text-sm text-[var(--text-secondary)]">
        Verificando sesión de Centro Gas Express...
      </div>
    </main>
  );
}
