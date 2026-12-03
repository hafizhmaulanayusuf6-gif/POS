import { Navigate, Route, Routes } from 'react-router-dom';
import { NAV_ITEMS } from '@/app/navigation';
import { AppShell } from '@/components/layout/AppShell';
import { ModuleRoadmapPage } from '@/components/shared/ModuleRoadmapPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { useUiStore } from '@/stores/uiStore';

function RootRoute() {
  const previewRole = useUiStore((state) => state.previewRole);
  if (previewRole === 'kasir') {
    return <Navigate to="/cashier" replace />;
  }
  return <DashboardPage />;
}

export function AppRoutes() {
  const previewRole = useUiStore((state) => state.previewRole);
  const upcomingItems = NAV_ITEMS.filter((item) => item.status === 'phase3');

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<RootRoute />} />
        {upcomingItems.map((item) => (
          <Route
            key={item.id}
            path={item.path}
            element={
              item.roles.includes(previewRole) ? (
                <ModuleRoadmapPage item={item} />
              ) : (
                <Navigate to={previewRole === 'kasir' ? '/cashier' : '/'} replace />
              )
            }
          />
        ))}
        <Route
          path="*"
          element={<Navigate to={previewRole === 'kasir' ? '/cashier' : '/'} replace />}
        />
      </Route>
    </Routes>
  );
}
