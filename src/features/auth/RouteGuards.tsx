import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { Loader2, LogOut, ShieldAlert } from 'lucide-react';
import { BrandMark } from '@/components/layout/BrandMark';
import { StateCard } from '@/components/shared/StateCard';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/useAuth';
import { getDefaultRouteForRole } from '@/services/authService';
import type { UserRole } from '@/types/domain';

export function AuthLoadingScreen() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-dvh w-full flex-col items-center justify-center bg-canvas px-4 text-ink"
    >
      <div className="flex w-full max-w-sm flex-col items-center rounded-xl border border-border bg-surface px-6 py-8 text-center">
        <BrandMark className="mb-5" />
        <Loader2 className="size-5 animate-spin text-accent" aria-hidden="true" />
        <p className="mt-3 text-sm font-medium text-ink">Memeriksa sesi login...</p>
        <p className="mt-1 text-xs text-ink-muted">
          Memverifikasi akun dan hak akses Anda di ZieMarket.
        </p>
      </div>
    </div>
  );
}

export function RequireAuth() {
  const location = useLocation();
  const { status, isAuthenticated, error, retryProfile, signOut, isSigningOut } = useAuth();

  if (status === 'loading') {
    return <AuthLoadingScreen />;
  }

  if (status === 'error') {
    return (
      <div className="flex min-h-dvh w-full items-center justify-center bg-canvas px-4">
        <div className="w-full max-w-md space-y-3">
          <StateCard
            variant="error"
            title="Gagal memuat profil pengguna"
            description={
              error ??
              'Terjadi kendala saat mengambil profil akun Anda. Periksa koneksi lalu coba lagi.'
            }
            actionLabel="Coba Lagi"
            onAction={() => void retryProfile()}
          />
          <div className="flex justify-center">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void signOut()}
              disabled={isSigningOut}
            >
              <LogOut className="size-4" aria-hidden="true" />
              <span>{isSigningOut ? 'Keluar...' : 'Keluar dan masuk ulang'}</span>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <Outlet />;
}

export function PublicOnlyRoute() {
  const { status, isAuthenticated, profile } = useAuth();

  if (status === 'loading') {
    return <AuthLoadingScreen />;
  }

  if (isAuthenticated && profile) {
    return <Navigate to={getDefaultRouteForRole(profile.role)} replace />;
  }

  return <Outlet />;
}

interface RequireRoleProps {
  allowedRoles: UserRole[];
  children: React.ReactNode;
}

export function RequireRole({ allowedRoles, children }: RequireRoleProps) {
  const { profile } = useAuth();

  if (!profile) {
    return <Navigate to="/login" replace />;
  }

  if (!allowedRoles.includes(profile.role)) {
    const homePath = getDefaultRouteForRole(profile.role);
    return (
      <section aria-labelledby="access-denied-title" className="mx-auto max-w-lg py-10">
        <div
          role="alert"
          className="flex flex-col items-center rounded-xl border border-danger-border bg-surface px-6 py-8 text-center"
        >
          <div className="mb-4 flex size-12 items-center justify-center rounded-xl border border-danger-border bg-danger-soft text-danger">
            <ShieldAlert className="size-6" aria-hidden="true" />
          </div>
          <h1 id="access-denied-title" className="text-lg font-bold tracking-[-0.02em] text-ink">
            Akses Ditolak
          </h1>
          <p className="mt-2 max-w-md text-sm text-ink-muted leading-relaxed">
            Halaman ini khusus untuk peran Administrator. Akun Anda saat ini masuk sebagai{' '}
            <span className="font-semibold text-ink">
              {profile.role === 'kasir' ? 'Kasir' : 'Admin'}
            </span>
            .
          </p>
          <Button asChild className="mt-6">
            <Link to={homePath}>
              {profile.role === 'kasir' ? 'Kembali ke Kasir / POS' : 'Kembali ke Dashboard'}
            </Link>
          </Button>
        </div>
      </section>
    );
  }

  return <>{children}</>;
}
