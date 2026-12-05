import { NavLink } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { getNavItemsForRole } from '@/app/navigation';
import { useAuth } from '@/features/auth/useAuth';
import { useUiStore } from '@/stores/uiStore';
import { cn } from '@/lib/utils';

const ADMIN_PRIMARY_IDS = ['dashboard', 'cashier', 'products', 'transactions'];

export function MobileBottomNav() {
  const { profile } = useAuth();
  const setMobileDrawerOpen = useUiStore((state) => state.setMobileDrawerOpen);

  const role = profile?.role;
  const allItems = role ? getNavItemsForRole(role) : [];
  const primaryItems =
    role === 'admin'
      ? ADMIN_PRIMARY_IDS.map((id) => allItems.find((item) => item.id === id)).filter(
          (item): item is NonNullable<typeof item> => Boolean(item),
        )
      : allItems.slice(0, 3);

  return (
    <nav
      aria-label="Navigasi cepat mobile"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 backdrop-blur-xs md:hidden"
    >
      <div className="mx-auto flex h-16 max-w-lg items-stretch justify-around px-1 pb-[env(safe-area-inset-bottom)]">
        {primaryItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.id}
              to={item.path}
              end={item.path === '/'}
              className={({ isActive }) =>
                cn(
                  'flex min-w-[56px] flex-1 flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium transition-colors',
                  isActive ? 'text-accent font-semibold' : 'text-ink-muted hover:text-ink',
                )
              }
            >
              <Icon className="size-5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
              <span className="truncate max-w-[72px]">{item.shortLabel}</span>
            </NavLink>
          );
        })}

        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          className="flex min-w-[56px] flex-1 flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium text-ink-muted transition-colors hover:text-ink"
        >
          <Menu className="size-5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
          <span>Menu</span>
        </button>
      </div>
    </nav>
  );
}
