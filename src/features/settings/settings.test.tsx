import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { AppRoutes } from '@/app/AppRoutes';
import { ErrorBoundary } from '@/components/shared/ErrorBoundary';
import { AuthProvider } from '@/features/auth/AuthContext';
import { SaleReceiptDialog } from '@/features/cashier/SaleReceiptDialog';
import type { TypedSupabaseClient } from '@/lib/supabase';
import {
  ownProfileNameSchema,
  updateOwnProfileName,
  type UserProfile,
} from '@/services/authService';
import { usePreferencesStore } from '@/stores/preferencesStore';
import type { CreateSaleResult } from '@/types/database.types';

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

beforeEach(() => {
  usePreferencesStore.getState().resetPreferences();
});

afterEach(() => {
  cleanup();
  usePreferencesStore.getState().resetPreferences();
  vi.restoreAllMocks();
});

describe('Settings profile update, receipt preferences & ErrorBoundary', () => {
  it('validates and updates ONLY the name column on public.profiles', async () => {
    expect(ownProfileNameSchema.safeParse({ name: '   ' }).success).toBe(false);
    expect(ownProfileNameSchema.safeParse({ name: 'a'.repeat(256) }).success).toBe(false);

    const updateMock = vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({
            data: {
              id: '11111111-1111-4111-8111-111111111111',
              name: 'Admin Baru',
              email: 'admin@toko.id',
              role: 'admin',
              created_at: '2026-12-04T00:00:00Z',
              updated_at: '2026-12-05T10:00:00Z',
            },
            error: null,
          }),
        }),
      }),
    });

    const client = {
      from: vi.fn().mockReturnValue({ update: updateMock }),
    } as unknown as TypedSupabaseClient;

    const updated = await updateOwnProfileName(
      '11111111-1111-4111-8111-111111111111',
      { name: '  Admin Baru  ' },
      client,
    );

    expect(updated.name).toBe('Admin Baru');
    const sentPayload = updateMock.mock.calls[0][0] as Record<string, unknown>;
    expect(sentPayload).toEqual({ name: 'Admin Baru' });
    expect(sentPayload).not.toHaveProperty('role');
    expect(sentPayload).not.toHaveProperty('email');
  });

  it('applies local receipt display preferences to SaleReceiptDialog', () => {
    const receipt: CreateSaleResult = {
      success: true,
      idempotent_replay: false,
      order_id: 1,
      invoice_number: 'INV-20261205-00001',
      cashier_id: 'aaaa',
      cashier_name: 'Kasir Demo',
      member: null,
      total: 10_000,
      paid_amount: 10_000,
      change_amount: 0,
      created_at: '2026-12-05T08:00:00Z',
      items: [
        {
          id: 1,
          product_id: 1,
          product_name: 'Teh Botol',
          price: 10_000,
          quantity: 1,
          subtotal: 10_000,
        },
      ],
    };

    usePreferencesStore.getState().setReceiptShowCashierName(false);
    usePreferencesStore.getState().setReceiptShowFooterNote(false);

    render(<SaleReceiptDialog receipt={receipt} onNewTransaction={vi.fn()} />);

    expect(screen.queryByText('Kasir Demo')).not.toBeInTheDocument();
    expect(screen.queryByText(/Terima kasih telah berbelanja/i)).not.toBeInTheDocument();
  });

  it('catches unexpected render crashes cleanly inside ErrorBoundary', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    function BrokenComponent(): never {
      throw new Error('Unexpected UI error');
    }

    render(
      <ErrorBoundary>
        <BrokenComponent />
      </ErrorBoundary>,
    );

    expect(
      screen.getByRole('heading', { name: /Terjadi kesalahan pada tampilan/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Muat Ulang/i })).toBeInTheDocument();

    consoleSpy.mockRestore();
  });

  it('allows Admin on /settings and blocks Kasir with Akses Ditolak', async () => {
    const adminProfile: UserProfile = {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Admin Toko',
      email: 'admin@toko.id',
      role: 'admin',
      created_at: '2026-12-04T00:00:00Z',
      updated_at: '2026-12-04T00:00:00Z',
    };

    const session = {
      access_token: 'tok',
      refresh_token: 'ref',
      token_type: 'bearer',
      expires_in: 3600,
      user: {
        id: adminProfile.id,
        email: adminProfile.email,
        aud: 'authenticated',
        app_metadata: {},
        user_metadata: {},
        created_at: adminProfile.created_at,
      },
    } as Session;

    const adminClient = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session }, error: null }),
        onAuthStateChange: vi.fn().mockReturnValue({
          data: { subscription: { unsubscribe: vi.fn() } },
        }),
        signOut: vi.fn().mockResolvedValue({ error: null }),
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: adminProfile, error: null }),
      }),
    } as unknown as TypedSupabaseClient;

    const { unmount } = render(
      <QueryClientProvider client={createTestQueryClient()}>
        <AuthProvider client={adminClient}>
          <MemoryRouter initialEntries={['/settings']}>
            <AppRoutes />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Pengaturan' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Asia\/Jakarta \(WIB\)/i)).toBeInTheDocument();

    const cashierToggle = screen.getByLabelText(/Tampilkan nama kasir pada struk/i);
    fireEvent.click(cashierToggle);
    expect(usePreferencesStore.getState().receiptShowCashierName).toBe(false);
    unmount();

    const kasirProfile: UserProfile = {
      ...adminProfile,
      id: '22222222-2222-4222-8222-222222222222',
      role: 'kasir',
    };
    const kasirClient = {
      ...adminClient,
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: kasirProfile, error: null }),
      }),
    } as unknown as TypedSupabaseClient;

    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <AuthProvider client={kasirClient}>
          <MemoryRouter initialEntries={['/settings']}>
            <AppRoutes />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Akses Ditolak' }),
    ).toBeInTheDocument();
  });
});
