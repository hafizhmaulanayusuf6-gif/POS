import * as React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Eye, EyeOff, Info, Loader2 } from 'lucide-react';
import { getNavItemByPath } from '@/app/navigation';
import { BrandMark } from '@/components/layout/BrandMark';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/features/auth/useAuth';
import {
  getDefaultRouteForRole,
  loginSchema,
  mapAuthError,
  type LoginInput,
} from '@/services/authService';
import { useUiStore } from '@/stores/uiStore';

interface LoginLocationState {
  from?: {
    pathname?: string;
  };
}

export function LoginPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { signIn, isConfigured, error: authError, sessionNotice, clearSessionNotice } = useAuth();
  const addToast = useUiStore((state) => state.addToast);

  const [showPassword, setShowPassword] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  const displayError = submitError ?? authError;

  const onSubmit = async (values: LoginInput) => {
    setSubmitError(null);
    clearSessionNotice();

    try {
      const profile = await signIn(values);
      addToast({
        title: `Selamat datang, ${profile.name}`,
        description:
          profile.role === 'admin'
            ? 'Masuk sebagai Administrator ZieMarket.'
            : 'Masuk sebagai Kasir ZieMarket.',
        variant: 'success',
      });

      const fromPath = (location.state as LoginLocationState | null)?.from?.pathname;
      const requestedNav = fromPath ? getNavItemByPath(fromPath) : undefined;
      const targetPath =
        requestedNav && requestedNav.roles.includes(profile.role)
          ? requestedNav.path
          : getDefaultRouteForRole(profile.role);

      navigate(targetPath, { replace: true });
    } catch (err) {
      const mapped = mapAuthError(err);
      setSubmitError(mapped.message);
    }
  };

  return (
    <main className="flex min-h-dvh w-full items-center justify-center bg-canvas px-4 py-8 sm:py-12">
      <div className="w-full max-w-[420px]">
        <section
          aria-labelledby="login-heading"
          className="rounded-xl border border-border bg-surface p-6 sm:p-8"
        >
          <BrandMark />

          <div className="mt-6">
            <h1
              id="login-heading"
              className="text-xl font-bold tracking-[-0.025em] text-ink"
            >
              Masuk ke ZieMarket
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              Gunakan akun Admin atau Kasir yang terdaftar untuk melanjutkan.
            </p>
          </div>

          {sessionNotice && (
            <div
              role="status"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-warning-border bg-warning-soft px-3.5 py-3 text-xs sm:text-sm text-warning"
            >
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{sessionNotice}</span>
            </div>
          )}

          {displayError && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-danger-border bg-danger-soft px-3.5 py-3 text-xs sm:text-sm text-danger"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{displayError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-sm font-medium text-ink"
              >
                Email
              </label>
              <Input
                id="login-email"
                type="email"
                autoComplete="email"
                placeholder="admin@toko.id"
                disabled={isSubmitting || !isConfigured}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'login-email-error' : undefined}
                {...register('email')}
              />
              {errors.email && (
                <p id="login-email-error" role="alert" className="mt-1.5 text-xs text-danger">
                  {errors.email.message}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-sm font-medium text-ink"
              >
                Password
              </label>
              <div className="relative">
                <Input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Masukkan password"
                  className="pr-11"
                  disabled={isSubmitting || !isConfigured}
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? 'login-password-error' : undefined}
                  {...register('password')}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  disabled={isSubmitting || !isConfigured}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  aria-pressed={showPassword}
                  className="absolute right-1 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
                >
                  {showPassword ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {errors.password && (
                <p id="login-password-error" role="alert" className="mt-1.5 text-xs text-danger">
                  {errors.password.message}
                </p>
              )}
            </div>

            <Button
              type="submit"
              size="lg"
              className="mt-2 w-full"
              disabled={isSubmitting || !isConfigured}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  <span>Memproses...</span>
                </>
              ) : (
                <span>Masuk</span>
              )}
            </Button>
          </form>

          <p className="mt-6 border-t border-border pt-4 text-xs leading-relaxed text-ink-muted">
            Pendaftaran mandiri dinonaktifkan. Hubungi administrator toko jika Anda memerlukan
            akun baru atau bantuan akses.
          </p>
        </section>
      </div>
    </main>
  );
}
