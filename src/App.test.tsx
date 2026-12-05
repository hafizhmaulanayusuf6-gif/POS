import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { AppRoutes } from '@/app/AppRoutes';
import { AuthProvider } from '@/features/auth/AuthContext';
import type { TypedSupabaseClient } from '@/lib/supabase';
import type { UserProfile } from '@/services/authService';
import * as reportService from '@/services/reportService';
import { useUiStore } from '@/stores/uiStore';
import type { DashboardData } from '@/types/domain';

function createAuthenticatedMockClient(profile: UserProfile): TypedSupabaseClient {
  const session = {
    access_token: 'test-access-token',
    refresh_token: 'test-refresh-token',
    token_type: 'bearer',
    expires_in: 3600,
    user: {
      id: profile.id,
      email: profile.email,
      aud: 'authenticated',
      app_metadata: {},
      user_metadata: { name: profile.name },
      created_at: profile.created_at,
    },
  } as Session;

  return {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session }, error: null }),
      onAuthStateChange: vi.fn().mockReturnValue({
        data: { subscription: { unsubscribe: vi.fn() } },
      }),
      signInWithPassword: vi.fn(),
      signOut: vi.fn().mockResolvedValue({ error: null }),
    },
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: profile, error: null }),
    }),
  } as unknown as TypedSupabaseClient;
}

const ADMIN_PROFILE: UserProfile = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Admin Toko',
  email: 'admin@toko.id',
  role: 'admin',
  created_at: '2026-12-04T00:00:00Z',
  updated_at: '2026-12-04T00:00:00Z',
};

const KASIR_PROFILE: UserProfile = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Kasir Counter',
  email: 'kasir@toko.id',
  role: 'kasir',
  created_at: '2026-12-04T00:00:00Z',
  updated_at: '2026-12-04T00:00:00Z',
};

const MOCK_LIVE_DASHBOARD: DashboardData = {
  todaySales: 225_000,
  todayTransactions: 2,
  totalProducts: 12,
  totalMembers: 4,
  outOfStockCount: 1,
  dailySales: [
    { date: '2026-12-04', dayLabel: 'Jum', shortDate: '04 Des', fullDate: '04 Des 2026', total: 0 },
    {
      date: '2026-12-05',
      dayLabel: 'Sab',
      shortDate: '05 Des',
      fullDate: '05 Des 2026',
      total: 225_000,
    },
  ],
  recentOrders: [
    {
      id: 104,
      invoiceNumber: 'INV-20261205-00104',
      createdAt: '2026-12-05T08:15:00Z',
      customerName: 'Siti Rahma',
      cashierName: 'Admin Toko',
      total: 150_000,
      paidAmount: 200_000,
      items: [
        {
          id: '1',
          productName: 'Beras Pandan Wangi 5kg',
          price: 75_000,
          quantity: 2,
          subtotal: 150_000,
        },
      ],
    },
  ],
  topProducts: [
    {
      productId: 1,
      productName: 'Beras Pandan Wangi 5kg',
      categoryName: '7 hari terakhir',
      totalQuantity: 2,
    },
  ],
  outOfStockProducts: [
    {
      id: 2,
      name: 'Minyak Goreng 1L',
      categoryName: 'Sembako',
      price: 18_000,
      stock: 0,
    },
  ],
};

function renderApp(initialEntries: string[] = ['/'], profile: UserProfile = ADMIN_PROFILE) {
  useUiStore.setState({
    sidebarCollapsed: false,
    mobileDrawerOpen: false,
    dashboardViewState: 'preview',
    toasts: [],
  });

  const qc = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  const mockClient = createAuthenticatedMockClient(profile);

  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider client={mockClient}>
        <MemoryRouter initialEntries={initialEntries}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ZieMarket Live Dashboard & Shell', () => {
  it('renders live dashboard metrics, 7-day chart, and recent transactions for admin', async () => {
    vi.spyOn(reportService, 'fetchDashboardSummary').mockResolvedValue(MOCK_LIVE_DASHBOARD);

    renderApp(['/'], ADMIN_PROFILE);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Dashboard' }),
    ).toBeInTheDocument();
    expect(await screen.findByText(/Omzet Hari Ini/i)).toBeInTheDocument();
    expect(screen.getByText(/Pergerakan Omzet 7 Hari Terakhir/i)).toBeInTheDocument();
    expect(screen.getAllByText('INV-20261205-00104').length).toBeGreaterThan(0);
  });

  it('shows clear error state instead of fake zeros when dashboard summary query fails', async () => {
    vi.spyOn(reportService, 'fetchDashboardSummary').mockRejectedValue(
      new Error('Gagal memuat ringkasan dari Supabase.'),
    );

    renderApp(['/'], ADMIN_PROFILE);

    expect(await screen.findByText(/Ringkasan toko gagal dimuat/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Coba Lagi' })).toBeInTheDocument();
    expect(screen.queryByText(/Omzet Hari Ini/i)).not.toBeInTheDocument();
  });

  it('filters recent transactions and opens official reprint receipt dialog', async () => {
    vi.spyOn(reportService, 'fetchDashboardSummary').mockResolvedValue(MOCK_LIVE_DASHBOARD);

    renderApp(['/'], ADMIN_PROFILE);

    const search = await screen.findByRole('searchbox', { name: /Cari transaksi terbaru/i });
    fireEvent.change(search, { target: { value: '00104' } });
    expect(screen.getAllByText('INV-20261205-00104').length).toBeGreaterThan(0);

    const receiptButtons = screen.getAllByRole('button', {
      name: /Lihat struk INV-20261205-00104/i,
    });
    fireEvent.click(receiptButtons[0]);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Struk Pembayaran' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Cetak Ulang Struk/i })).toBeInTheDocument();
  });

  it('redirects authenticated kasir from / to /cashier view', async () => {
    renderApp(['/'], KASIR_PROFILE);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Kasir / POS' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /Keranjang Belanja/i })).toBeInTheDocument();
  });
});
