import * as React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { ToastViewport } from '@/components/ui/toast';
import { LoginPage } from '@/features/auth/LoginPage';
import { PublicOnlyRoute, RequireAuth, RequireRole } from '@/features/auth/RouteGuards';
import { useAuth } from '@/features/auth/useAuth';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { getDefaultRouteForRole } from '@/services/authService';

const CashierPage = React.lazy(() =>
  import('@/features/cashier/CashierPage').then((m) => ({ default: m.CashierPage })),
);
const ProductsPage = React.lazy(() =>
  import('@/features/products/ProductsPage').then((m) => ({ default: m.ProductsPage })),
);
const CategoriesPage = React.lazy(() =>
  import('@/features/categories/CategoriesPage').then((m) => ({ default: m.CategoriesPage })),
);
const MembersPage = React.lazy(() =>
  import('@/features/members/MembersPage').then((m) => ({ default: m.MembersPage })),
);
const TransactionsPage = React.lazy(() =>
  import('@/features/transactions/TransactionsPage').then((m) => ({
    default: m.TransactionsPage,
  })),
);
const SalesReportPage = React.lazy(() =>
  import('@/features/reports/SalesReportPage').then((m) => ({ default: m.SalesReportPage })),
);
const ProductReportPage = React.lazy(() =>
  import('@/features/reports/ProductReportPage').then((m) => ({ default: m.ProductReportPage })),
);
const MemberReportPage = React.lazy(() =>
  import('@/features/reports/MemberReportPage').then((m) => ({ default: m.MemberReportPage })),
);
const UsersPage = React.lazy(() =>
  import('@/features/users/UsersPage').then((m) => ({ default: m.UsersPage })),
);
const SettingsPage = React.lazy(() =>
  import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);

function RouteLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[40dvh] w-full items-center justify-center gap-2.5 text-sm text-ink-muted"
    >
      <Loader2 className="size-4 animate-spin text-accent" aria-hidden="true" />
      <span>Memuat halaman...</span>
    </div>
  );
}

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
  return (
    <>
      <React.Suspense fallback={<RouteLoadingFallback />}>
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
                path="/users"
                element={
                  <RequireRole allowedRoles={['admin']}>
                    <UsersPage />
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
              <Route
                path="/reports/products"
                element={
                  <RequireRole allowedRoles={['admin']}>
                    <ProductReportPage />
                  </RequireRole>
                }
              />
              <Route
                path="/reports/members"
                element={
                  <RequireRole allowedRoles={['admin']}>
                    <MemberReportPage />
                  </RequireRole>
                }
              />
              <Route
                path="/settings"
                element={
                  <RequireRole allowedRoles={['admin']}>
                    <SettingsPage />
                  </RequireRole>
                }
              />
              <Route path="*" element={<AuthenticatedFallback />} />
            </Route>
          </Route>
        </Routes>
      </React.Suspense>
      <ToastViewport />
    </>
  );
}
