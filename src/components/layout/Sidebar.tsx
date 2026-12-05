import { NavLink } from 'react-router-dom';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { getNavItemsForRole, NAV_GROUPS } from '@/app/navigation';
import { BrandMark } from '@/components/layout/BrandMark';
import { useAuth } from '@/features/auth/useAuth';
import { useUiStore } from '@/stores/uiStore';
import { cn } from '@/lib/utils';

interface NavListProps {
  collapsed?: boolean;
  onNavigate?: () => void;
}

export function NavigationList({ collapsed = false, onNavigate }: NavListProps) {
  const { profile } = useAuth();
  const items = profile ? getNavItemsForRole(profile.role) : [];

  return (
    <nav aria-label="Navigasi utama" className="flex-1 overflow-y-auto px-3 py-4">
      <div className="flex flex-col gap-5">
        {NAV_GROUPS.map((group) => {
          const groupItems = items.filter((item) => item.group === group);
          if (groupItems.length === 0) return null;

          return (
            <div key={group}>
              {!collapsed && (
                <p className="mb-1.5 px-2.5 text-[11px] font-semibold tracking-[0.04em] text-ink-muted uppercase">
                  {group}
                </p>
              )}
              <ul className="flex flex-col gap-0.5">
                {groupItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.id}>
                      <NavLink
                        to={item.path}
                        end={item.path === '/'}
                        onClick={onNavigate}
                        title={collapsed ? item.label : undefined}
                        className={({ isActive }) =>
                          cn(
                            'group relative flex min-h-[42px] items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors duration-150',
                            collapsed && 'justify-center px-0',
                            isActive
                              ? 'bg-accent-soft text-accent font-semibold'
                              : 'text-ink-muted hover:bg-surface-subtle hover:text-ink',
                          )
                        }
                      >
                        {({ isActive }) => (
                          <>
                            {isActive && (
                              <span
                                aria-hidden="true"
                                className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-accent"
                              />
                            )}
                            <Icon
                              className={cn(
                                'size-[18px] shrink-0',
                                isActive ? 'text-accent' : 'text-ink-muted group-hover:text-ink',
                              )}
                              strokeWidth={1.85}
                              aria-hidden="true"
                            />
                            {!collapsed && (
                              <>
                                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                                {item.status === 'phase3' && (
                                  <span
                                    className="rounded border border-border bg-canvas px-1.5 py-0.5 text-[10px] font-medium text-ink-muted"
                                    title="Dijadwalkan pada Fase 3"
                                  >
                                    Fase 3
                                  </span>
                                )}
                              </>
                            )}
                          </>
                        )}
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </nav>
  );
}

export function Sidebar() {
  const collapsed = useUiStore((state) => state.sidebarCollapsed);
  const toggleSidebarCollapsed = useUiStore((state) => state.toggleSidebarCollapsed);

  return (
    <aside
      aria-label="Sidebar navigasi"
      className={cn(
        'hidden lg:flex lg:flex-col lg:shrink-0 border-r border-border bg-surface transition-[width] duration-200 ease-out sticky top-0 h-dvh',
        collapsed ? 'w-[72px]' : 'w-64',
      )}
    >
      <div
        className={cn(
          'flex h-[60px] items-center border-b border-border px-4',
          collapsed && 'justify-center px-2',
        )}
      >
        <BrandMark collapsed={collapsed} />
      </div>

      <NavigationList collapsed={collapsed} />

      <div className="border-t border-border p-3">
        <button
          type="button"
          onClick={toggleSidebarCollapsed}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
          className={cn(
            'flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink',
            collapsed && 'justify-center px-0',
          )}
        >
          {collapsed ? (
            <PanelLeftOpen className="size-4 shrink-0" aria-hidden="true" />
          ) : (
            <>
              <PanelLeftClose className="size-4 shrink-0" aria-hidden="true" />
              <span>Ciutkan sidebar</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
}
