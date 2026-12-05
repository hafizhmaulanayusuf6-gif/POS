import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronRight, LogOut, Menu } from 'lucide-react';
import { getNavItemByPath } from '@/app/navigation';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth } from '@/features/auth/useAuth';
import { useUiStore } from '@/stores/uiStore';

function getUserInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ZM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Topbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { profile, signOut, isSigningOut } = useAuth();
  const setMobileDrawerOpen = useUiStore((state) => state.setMobileDrawerOpen);
  const addToast = useUiStore((state) => state.addToast);

  const currentNav = getNavItemByPath(location.pathname);
  const pageTitle = currentNav?.label ?? 'ZieMarket';
  const groupTitle = currentNav?.group;

  const displayName = profile?.name ?? 'Pengguna';
  const displayEmail = profile?.email ?? '';
  const roleLabel = profile?.role === 'admin' ? 'Administrator' : 'Kasir';
  const badgeLabel = profile?.role === 'admin' ? 'Admin' : 'Kasir';
  const initials = getUserInitials(displayName);

  async function handleSignOut() {
    try {
      await signOut();
      addToast({
        title: 'Berhasil keluar',
        description: 'Sesi Anda telah diakhiri dengan aman.',
        variant: 'info',
      });
      navigate('/login', { replace: true });
    } catch {
      addToast({
        title: 'Gagal keluar dari sesi',
        description: 'Silakan coba lagi beberapa saat.',
        variant: 'danger',
      });
    }
  }

  return (
    <header className="sticky top-0 z-30 flex h-[60px] items-center justify-between gap-3 border-b border-border bg-surface px-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          aria-label="Buka menu navigasi"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-border-strong/60 bg-surface px-3 text-sm font-medium text-ink transition-colors hover:bg-surface-subtle lg:hidden"
        >
          <Menu className="size-4 shrink-0" aria-hidden="true" />
          <span>Menu</span>
        </button>

        <nav aria-label="Breadcrumb" className="hidden sm:flex min-w-0 items-center gap-1.5 text-sm">
          <span className="font-medium text-ink-muted">ZieMarket</span>
          {groupTitle && (
            <>
              <ChevronRight className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
              <span className="text-ink-muted">{groupTitle}</span>
            </>
          )}
          <ChevronRight className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
          <span className="truncate font-semibold text-ink">{pageTitle}</span>
        </nav>

        <span className="truncate text-sm font-semibold text-ink sm:hidden">{pageTitle}</span>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Menu akun pengguna"
              className="inline-flex min-h-[44px] sm:min-h-[40px] items-center gap-2 rounded-lg border border-border bg-surface px-2.5 text-left transition-colors hover:bg-surface-subtle"
            >
              <span
                aria-hidden="true"
                className="flex size-7 shrink-0 items-center justify-center rounded-md bg-accent-soft text-xs font-bold text-accent"
              >
                {initials}
              </span>
              <span className="hidden sm:flex max-w-[160px] flex-col leading-tight">
                <span className="truncate text-xs font-semibold text-ink">{displayName}</span>
                <span className="truncate text-[11px] text-ink-muted">{roleLabel}</span>
              </span>
              <ChevronDown className="size-3.5 text-ink-muted" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>

          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuLabel>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold text-ink">{displayName}</span>
                <Badge variant="accent">{badgeLabel}</Badge>
              </div>
              {displayEmail && (
                <p className="mt-1 truncate text-[11px] font-normal text-ink-muted">
                  {displayEmail}
                </p>
              )}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              disabled={isSigningOut}
              onSelect={() => {
                void handleSignOut();
              }}
              className="text-danger focus:bg-danger-soft focus:text-danger"
            >
              <LogOut className="size-4" aria-hidden="true" />
              <span>{isSigningOut ? 'Keluar...' : 'Keluar'}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
