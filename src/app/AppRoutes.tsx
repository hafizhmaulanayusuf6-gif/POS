import { Navigate, Route, Routes } from 'react-router-dom';
import { NAV_ITEMS } from '@/app/navigation';
import { AppShell } from '@/components/layout/AppShell';
import { ModuleRoadmapPage } from '@/components/shared/ModuleRoadmapPage';
import { ToastViewport } from '@/components/ui/toast';
import { LoginPage } from '@/features/auth/LoginPage';
import { PublicOnlyRoute, RequireAuth, RequireRole } from '@/features/auth/RouteGuards';
import { useAuth } from '@/features/auth/useAuth';
import { CashierPage } from '@/features/cashier/CashierPage';
import { CategoriesPage } from '@/features/categories/CategoriesPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { MembersPage } from '@/features/members/MembersPage';
import { ProductsPage } from '@/features/products/ProductsPage';
import { SalesReportPage } from '@/features/reports/SalesReportPage';
import { TransactionsPage } from '@/features/transactions/TransactionsPage';
import { getDefaultRouteForRole } from '@/services/authService';

function RootRoute() {
  const { profile } = useAuth();
  if (profile?.role === 'kasir') {
    return <Navigate to="/cashier" replace />;
  }
  return (
    <RequireRole allowedRoles={['admin']}>
      <DashboardPage />
    </RequireRole>
  );
}

function AuthenticatedFallback() {
  const { profile } = useAuth();
  const target = profile ? getDefaultRouteForRole(profile.role) : '/login';
  return <Navigate to={target} replace />;
}

export function AppRoutes() {
  const upcomingItems = NAV_ITEMS.filter((item) => item.status === 'phase3');

  return (
    <>
      <Routes>
        <Route element={<PublicOnlyRoute />}>
          <Route path="/login" element={<LoginPage />} />
        </Route>

        <Route element={<RequireAuth />}>
          <Route element={<AppShell />}>
            <Route path="/" element={<RootRoute />} />
            <Route
              path="/cashier"
              element={
                <RequireRole allowedRoles={['admin', 'kasir']}>
                  <CashierPage />
                </RequireRole>
              }
            />
            <Route
              path="/products"
              element={
                <RequireRole allowedRoles={['admin']}>
                  <ProductsPage />
                </RequireRole>
              }
            />
            <Route
              path="/categories"
              element={
                <RequireRole allowedRoles={['admin']}>
                  <CategoriesPage />
                </RequireRole>
              }
            />
            <Route
              path="/members"
              element={
                <RequireRole allowedRoles={['admin']}>
                  <MembersPage />
                </RequireRole>
              }
            />
            <Route
              path="/transactions"
              element={
                <RequireRole allowedRoles={['admin']}>
                  <TransactionsPage />
                </RequireRole>
              }
            />
            <Route
              path="/reports"
              element={
                <RequireRole allowedRoles={['admin']}>
                  <SalesReportPage />
                </RequireRole>
              }
            />
            <Route
              path="/reports/transactions"
              element={
                <RequireRole allowedRoles={['admin']}>
                  <SalesReportPage />
                </RequireRole>
              }
            />
            {upcomingItems.map((item) => (
              <Route
                key={item.id}
                path={item.path}
                element={
                  <RequireRole allowedRoles={item.roles}>
                    <ModuleRoadmapPage item={item} />
                  </RequireRole>
                }
              />
            ))}
            <Route path="*" element={<AuthenticatedFallback />} />
          </Route>
        </Route>
      </Routes>
      <ToastViewport />
    </>
  );
}
