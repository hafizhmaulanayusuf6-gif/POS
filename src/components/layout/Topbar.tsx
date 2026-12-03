import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronRight, Database, Menu, ShieldCheck, UserCheck } from 'lucide-react';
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
import { isSupabaseConfigured } from '@/lib/supabase';
import { useUiStore } from '@/stores/uiStore';
import type { UserRole } from '@/types/domain';

export function Topbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const previewRole = useUiStore((state) => state.previewRole);
  const setPreviewRole = useUiStore((state) => state.setPreviewRole);
  const setMobileDrawerOpen = useUiStore((state) => state.setMobileDrawerOpen);
  const addToast = useUiStore((state) => state.addToast);

  const currentNav = getNavItemByPath(location.pathname);
  const pageTitle = currentNav?.label ?? 'ZieMarket';
  const groupTitle = currentNav?.group;

  function handleRoleChange(nextRole: UserRole) {
    if (nextRole === previewRole) return;
    setPreviewRole(nextRole);
    addToast({
      title: `Mode pratinjau diubah ke ${nextRole === 'admin' ? 'Admin' : 'Kasir'}`,
      description:
        nextRole === 'kasir'
          ? 'Navigasi disesuaikan dengan hak akses Kasir (hanya Kasir / POS).'
          : 'Navigasi lengkap Admin diaktifkan kembali.',
      variant: 'info',
    });
    if (nextRole === 'kasir' && location.pathname !== '/cashier') {
      navigate('/cashier');
    } else if (nextRole === 'admin' && location.pathname === '/cashier') {
      navigate('/');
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
        <button
          type="button"
          onClick={() =>
            addToast({
              title: isSupabaseConfigured ? 'Konfigurasi Supabase terdeteksi' : 'Mode Pratinjau UI (Fase 1)',
              description: isSupabaseConfigured
                ? 'Variabel lingkungan Supabase tersedia. Integrasi query langsung dimulai pada Fase 2 dan Fase 3.'
                : 'Koneksi Supabase akan diaktifkan setelah migrasi database dan RLS selesai pada Fase 2.',
              variant: isSupabaseConfigured ? 'success' : 'warning',
            })
          }
          className="hidden md:inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-border bg-canvas px-2.5 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
        >
          <Database className="size-3.5 text-accent" aria-hidden="true" />
          <span>{isSupabaseConfigured ? 'Supabase Siap' : 'Pratinjau Fase 1'}</span>
        </button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Menu akun dan pratinjau peran"
              className="inline-flex min-h-[44px] sm:min-h-[40px] items-center gap-2 rounded-lg border border-border bg-surface px-2.5 text-left transition-colors hover:bg-surface-subtle"
            >
              <span
                aria-hidden="true"
                className="flex size-7 shrink-0 items-center justify-center rounded-md bg-accent-soft text-xs font-bold text-accent"
              >
                {previewRole === 'admin' ? 'AD' : 'KS'}
              </span>
              <span className="hidden sm:flex flex-col leading-tight">
                <span className="text-xs font-semibold text-ink">
                  {previewRole === 'admin' ? 'Admin Toko' : 'Kasir Counter'}
                </span>
                <span className="text-[11px] text-ink-muted">Pratinjau peran</span>
              </span>
              <ChevronDown className="size-3.5 text-ink-muted" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>

          <DropdownMenuContent align="end">
            <DropdownMenuLabel>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-ink">Pratinjau Hak Akses</span>
                <Badge variant="accent">{previewRole === 'admin' ? 'Admin' : 'Kasir'}</Badge>
              </div>
              <p className="mt-1 text-[11px] font-normal text-ink-muted">
                Autentikasi Supabase Auth diaktifkan pada Fase 3.
              </p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => handleRoleChange('admin')}>
              <ShieldCheck className="size-4 text-accent" aria-hidden="true" />
              <span>Lihat sebagai Admin</span>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => handleRoleChange('kasir')}>
              <UserCheck className="size-4 text-ink-muted" aria-hidden="true" />
              <span>Lihat sebagai Kasir</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
