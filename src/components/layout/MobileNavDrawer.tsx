import { useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { BrandMark } from '@/components/layout/BrandMark';
import { NavigationList } from '@/components/layout/Sidebar';
import { Badge } from '@/components/ui/badge';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useAuth } from '@/features/auth/useAuth';
import { useUiStore } from '@/stores/uiStore';

export function MobileNavDrawer() {
  const navigate = useNavigate();
  const open = useUiStore((state) => state.mobileDrawerOpen);
  const setOpen = useUiStore((state) => state.setMobileDrawerOpen);
  const addToast = useUiStore((state) => state.addToast);
  const { profile, signOut, isSigningOut } = useAuth();

  async function handleSignOut() {
    setOpen(false);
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
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent title="Menu navigasi ZieMarket">
        <div className="flex h-[60px] items-center border-b border-border px-4 pr-14">
          <BrandMark />
        </div>
        <NavigationList onNavigate={() => setOpen(false)} />
        {profile && (
          <div className="border-t border-border p-3">
            <div className="mb-2 flex items-center justify-between gap-2 px-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-ink">{profile.name}</p>
                <p className="truncate text-[11px] text-ink-muted">{profile.email}</p>
              </div>
              <Badge variant="accent">{profile.role === 'admin' ? 'Admin' : 'Kasir'}</Badge>
            </div>
            <button
              type="button"
              disabled={isSigningOut}
              onClick={() => void handleSignOut()}
              className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium text-danger transition-colors hover:bg-danger-soft disabled:opacity-50"
            >
              <LogOut className="size-4 shrink-0" aria-hidden="true" />
              <span>{isSigningOut ? 'Keluar...' : 'Keluar'}</span>
            </button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
