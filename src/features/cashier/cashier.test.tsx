import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { AppRoutes } from '@/app/AppRoutes';
import { AuthProvider } from '@/features/auth/AuthContext';
import { CheckoutPaymentDialog } from '@/features/cashier/CheckoutPaymentDialog';
import { SaleReceiptDialog } from '@/features/cashier/SaleReceiptDialog';
import { calculateCartSummary, usePosStore } from '@/features/cashier/posStore';
import type { TypedSupabaseClient } from '@/lib/supabase';
import type { UserProfile } from '@/services/authService';
import {
  buildCheckoutPayloadSignature,
  createSale,
  isAmbiguousCheckoutError,
  mapCheckoutError,
  searchActiveMembers,
} from '@/services/checkoutService';
import type { ProductWithCategory } from '@/services/productService';
import type { CreateSaleResult } from '@/types/database.types';

const SAMPLE_PRODUCT: ProductWithCategory = {
  id: 1,
  name: 'Beras Pandan Wangi 5kg',
  description: 'Beras pulen',
  category_id: 1,
  categoryName: 'Sembako',
  price: 75_000,
  stock: 3,
  image_path: null,
  imageUrl: null,
  created_at: '2026-12-04T00:00:00Z',
  updated_at: '2026-12-04T00:00:00Z',
};

const OUT_OF_STOCK_PRODUCT: ProductWithCategory = {
  ...SAMPLE_PRODUCT,
  id: 2,
  name: 'Minyak Goreng 1L',
  price: 18_000,
  stock: 0,
};

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

beforeEach(() => {
  usePosStore.setState({
    items: [],
    selectedMember: null,
    pendingAttempt: null,
  });
});

describe('POS Cart Store, Stock Bounds & Summary Calculations', () => {
  it('adds, increments, decrements, removes items and blocks out-of-stock or zero quantities', () => {
    const store = usePosStore.getState();

    // Out of stock product cannot be added.
    expect(store.addItem(OUT_OF_STOCK_PRODUCT)).toMatchObject({ ok: false });
    expect(usePosStore.getState().items).toHaveLength(0);

    // Add valid product.
    expect(store.addItem(SAMPLE_PRODUCT)).toEqual({ ok: true });
    expect(usePosStore.getState().items[0].quantity).toBe(1);

    // Decrement below 1 is blocked.
    expect(usePosStore.getState().decrementItem(1)).toMatchObject({ ok: false });
    expect(usePosStore.getState().items[0].quantity).toBe(1);

    // Increment up to stock=3 works; exceeding stock=3 is blocked.
    expect(usePosStore.getState().incrementItem(1)).toEqual({ ok: true });
    expect(usePosStore.getState().incrementItem(1)).toEqual({ ok: true });
    expect(usePosStore.getState().incrementItem(1)).toMatchObject({ ok: false });
    expect(usePosStore.getState().items[0].quantity).toBe(3);

    // Decrement back to 2 works.
    expect(usePosStore.getState().decrementItem(1)).toEqual({ ok: true });
    expect(usePosStore.getState().items[0].quantity).toBe(2);

    // Direct quantity validation rejects 0 and negative values.
    expect(usePosStore.getState().setItemQuantity(1, 0)).toMatchObject({ ok: false });
    expect(usePosStore.getState().setItemQuantity(1, -2)).toMatchObject({ ok: false });

    // Summary calculation matches price * quantity.
    expect(calculateCartSummary(usePosStore.getState().items)).toEqual({
      totalLines: 1,
      totalUnits: 2,
      subtotal: 150_000,
    });

    // Remove item empties cart.
    expect(usePosStore.getState().removeItem(1)).toEqual({ ok: true });
    expect(usePosStore.getState().items).toHaveLength(0);
  });
});

describe('Idempotency Key Lifecycle, Retry & Double-Checkout Prevention', () => {
  it('generates key, prevents double submit, reuses key on identical retry, blocks mutation during ambiguous network error, and resets after success', () => {
    const payload = {
      items: [{ product_id: 1, quantity: 2 }],
      member_id: null,
      paid_amount: 150_000,
    };

    const keys = [
      '11111111-1111-4111-8111-111111111111',
      '22222222-2222-4222-8222-222222222222',
    ];
    let idx = 0;
    const nextKey = () => keys[idx++];

    // 1. First attempt generates key #1.
    const first = usePosStore.getState().beginCheckoutAttempt(payload, nextKey);
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error('expected ok');
    expect(first.isRetry).toBe(false);
    expect(first.attempt.idempotencyKey).toBe(keys[0]);

    // 2. Concurrent / double click while submitting is blocked.
    const doubleClick = usePosStore.getState().beginCheckoutAttempt(payload, nextKey);
    expect(doubleClick.ok).toBe(false);

    // 3. Simulate ambiguous network failure -> cart locks & key #1 is preserved.
    usePosStore.getState().markAttemptAmbiguous('Koneksi terputus.');
    expect(usePosStore.getState().addItem(SAMPLE_PRODUCT)).toMatchObject({ ok: false });

    // Submitting a DIFFERENT payload while unresolved is blocked.
    const diffPayloadAttempt = usePosStore.getState().beginCheckoutAttempt(
      { ...payload, paid_amount: 200_000 },
      nextKey,
    );
    expect(diffPayloadAttempt.ok).toBe(false);

    // 4. Retrying the EXACT SAME payload reuses key #1 (no new UUID generated).
    const retry = usePosStore.getState().beginCheckoutAttempt(payload, nextKey);
    expect(retry.ok).toBe(true);
    if (!retry.ok) throw new Error('expected retry ok');
    expect(retry.isRetry).toBe(true);
    expect(retry.attempt.idempotencyKey).toBe(keys[0]);

    // 5. After confirmed success, cart and pendingAttempt reset so next sale gets key #2.
    usePosStore.getState().completeCheckoutSuccess();
    expect(usePosStore.getState().items).toHaveLength(0);
    expect(usePosStore.getState().pendingAttempt).toBeNull();

    const nextSale = usePosStore.getState().beginCheckoutAttempt(payload, nextKey);
    expect(nextSale.ok).toBe(true);
    if (!nextSale.ok) throw new Error('expected next sale ok');
    expect(nextSale.isRetry).toBe(false);
    expect(nextSale.attempt.idempotencyKey).toBe(keys[1]);
  });

  it('produces canonical payload signature regardless of item order', () => {
    const sigA = buildCheckoutPayloadSignature({
      items: [
        { product_id: 2, quantity: 1 },
        { product_id: 1, quantity: 3 },
      ],
      member_id: 5,
      paid_amount: 100_000,
    });
    const sigB = buildCheckoutPayloadSignature({
      items: [
        { product_id: 1, quantity: 2 },
        { product_id: 2, quantity: 1 },
        { product_id: 1, quantity: 1 },
      ],
      member_id: 5,
      paid_amount: 100_000,
    });
    expect(sigA).toBe(sigB);
  });
});

describe('Checkout RPC Service, Active Member Lookup & Error Mapping', () => {
  it('maps RPC errors and ambiguous network errors into safe Indonesian messages', () => {
    expect(
      mapCheckoutError({ code: 'P0001', message: 'Stok Beras tidak cukup (tersisa 0).' }),
    ).toMatchObject({ code: 'INSUFFICIENT_STOCK' });

    expect(
      mapCheckoutError({ code: 'P0002', message: 'Ada produk yang sudah tidak tersedia.' }),
    ).toMatchObject({ code: 'NOT_FOUND' });

    expect(
      mapCheckoutError({
        code: '22023',
        message: 'Member Budi berstatus nonaktif dan tidak dapat digunakan untuk transaksi.',
      }),
    ).toMatchObject({ code: 'VALIDATION' });

    expect(
      mapCheckoutError({ code: '22023', message: 'Uang diterima kurang dari total belanja.' }),
    ).toMatchObject({ code: 'VALIDATION' });

    expect(
      mapCheckoutError({
        code: '23505',
        message: 'Kunci idempotensi sudah digunakan untuk isi transaksi yang berbeda.',
      }),
    ).toMatchObject({ code: 'CONFLICT' });

    expect(mapCheckoutError({ status: 401, message: 'JWT expired' })).toMatchObject({
      code: 'UNAUTHORIZED',
    });

    const netErr = mapCheckoutError(new TypeError('Failed to fetch'));
    expect(netErr.code).toBe('NETWORK_ERROR');
    expect(isAmbiguousCheckoutError(netErr)).toBe(true);
  });

  it('executes create_sale RPC successfully and handles failure cleanly', async () => {
    const validResponse: CreateSaleResult = {
      success: true,
      idempotent_replay: false,
      order_id: 42,
      invoice_number: 'INV-20261205-00042',
      cashier_id: 'aaaa1111-1111-4111-8111-111111111111',
      cashier_name: 'Kasir Satu',
      member: { id: 7, name: 'Siti Rahma' },
      total: 150_000,
      paid_amount: 200_000,
      change_amount: 50_000,
      created_at: '2026-12-05T09:00:00Z',
      items: [
        {
          id: 1,
          product_id: 1,
          product_name: 'Beras Pandan Wangi 5kg',
          price: 75_000,
          quantity: 2,
          subtotal: 150_000,
        },
      ],
    };

    const okClient = {
      rpc: vi.fn().mockResolvedValue({ data: validResponse, error: null }),
    } as unknown as TypedSupabaseClient;

    const res = await createSale(
      {
        items: [{ product_id: 1, quantity: 2 }],
        member_id: 7,
        paid_amount: 200_000,
        idempotency_key: '11111111-1111-4111-8111-111111111111',
      },
      okClient,
    );
    expect(res.invoice_number).toBe('INV-20261205-00042');

    const failClient = {
      rpc: vi.fn().mockResolvedValue({
        data: null,
        error: { code: 'P0001', message: 'Stok Beras Pandan Wangi 5kg tidak cukup (tersisa 1).' },
      }),
    } as unknown as TypedSupabaseClient;

    await expect(
      createSale(
        {
          items: [{ product_id: 1, quantity: 2 }],
          member_id: null,
          paid_amount: 200_000,
          idempotency_key: '11111111-1111-4111-8111-111111111111',
        },
        failClient,
      ),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK' });
  });

  it('filters active members only in searchActiveMembers', async () => {
    const queryBuilder = {
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      or: vi.fn().mockResolvedValue({
        data: [
          {
            id: 7,
            name: 'Siti Rahma',
            phone: '08123456789',
            email: 'siti@contoh.id',
            status: 'aktif',
          },
        ],
        error: null,
      }),
    };

    const client = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue(queryBuilder),
      }),
    } as unknown as TypedSupabaseClient;

    const members = await searchActiveMembers('siti', client);
    expect(queryBuilder.eq).toHaveBeenCalledWith('status', 'aktif');
    expect(members).toHaveLength(1);
    expect(members[0].name).toBe('Siti Rahma');
  });
});

describe('Payment Dialog, Printable Receipt & /cashier Route Access', () => {
  it('validates cash payment amount before calling onConfirmPayment', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);

    render(
      <CheckoutPaymentDialog
        open
        onOpenChange={vi.fn()}
        items={[
          {
            productId: 1,
            name: 'Beras 5kg',
            categoryName: 'Sembako',
            price: 75_000,
            maxStock: 3,
            imageUrl: null,
            quantity: 2,
          },
        ]}
        selectedMember={null}
        pendingAttempt={null}
        errorMessage={null}
        onConfirmPayment={onConfirm}
        onRetryAmbiguous={vi.fn()}
      />,
    );

    const paidInput = screen.getByLabelText(/Uang Diterima/i);
    fireEvent.change(paidInput, { target: { value: '100000' } });
    fireEvent.click(screen.getByRole('button', { name: /Konfirmasi & Bayar/i }));

    expect(await screen.findByText(/Uang diterima kurang/i)).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.change(paidInput, { target: { value: '200000' } });
    fireEvent.click(screen.getByRole('button', { name: /Konfirmasi & Bayar/i }));

    expect(onConfirm).toHaveBeenCalledWith(200_000);
  });

  it('renders official database receipt and invokes browser print and new transaction action', () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    const onNewTransaction = vi.fn();

    const receipt: CreateSaleResult = {
      success: true,
      idempotent_replay: true,
      order_id: 99,
      invoice_number: 'INV-20261205-00099',
      cashier_id: 'aaaa1111-1111-4111-8111-111111111111',
      cashier_name: 'Budi Kasir',
      member: { id: 7, name: 'Siti Rahma' },
      total: 150_000,
      paid_amount: 200_000,
      change_amount: 50_000,
      created_at: '2026-12-05T10:15:00Z',
      items: [
        {
          id: 1,
          product_id: 1,
          product_name: 'Beras Pandan Wangi 5kg',
          price: 75_000,
          quantity: 2,
          subtotal: 150_000,
        },
      ],
    };

    render(<SaleReceiptDialog receipt={receipt} onNewTransaction={onNewTransaction} />);

    expect(screen.getByText('ZieMarket')).toBeInTheDocument();
    expect(screen.getByText('INV-20261205-00099')).toBeInTheDocument();
    expect(screen.getByText('Budi Kasir')).toBeInTheDocument();
    expect(screen.getByText('Siti Rahma')).toBeInTheDocument();
    expect(screen.getByText('Beras Pandan Wangi 5kg')).toBeInTheDocument();
    expect(screen.getByText(/Dipulihkan aman tanpa transaksi ganda/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Cetak Struk/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Transaksi Baru/i }));
    expect(onNewTransaction).toHaveBeenCalledTimes(1);

    printSpy.mockRestore();
  });

  it('allows Kasir to access /cashier and redirects unauthenticated user to /login', async () => {
    const kasirProfile: UserProfile = {
      id: '55555555-5555-4555-8555-555555555555',
      name: 'Kasir POS',
      email: 'kasir.pos@example.com',
      role: 'kasir',
      created_at: '2026-12-04T00:00:00Z',
      updated_at: '2026-12-04T00:00:00Z',
    };
    const session = {
      access_token: 'tok',
      refresh_token: 'ref',
      token_type: 'bearer',
      expires_in: 3600,
      user: {
        id: kasirProfile.id,
        email: kasirProfile.email,
        aud: 'authenticated',
        app_metadata: {},
        user_metadata: {},
        created_at: kasirProfile.created_at,
      },
    } as Session;

    const kasirClient = {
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
        single: vi.fn().mockResolvedValue({ data: kasirProfile, error: null }),
      }),
    } as unknown as TypedSupabaseClient;

    const { unmount } = render(
      <QueryClientProvider client={createTestQueryClient()}>
        <AuthProvider client={kasirClient}>
          <MemoryRouter initialEntries={['/cashier']}>
            <AppRoutes />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Kasir / POS' }),
    ).toBeInTheDocument();
    unmount();

    const anonClient = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
        onAuthStateChange: vi.fn().mockReturnValue({
          data: { subscription: { unsubscribe: vi.fn() } },
        }),
        signOut: vi.fn().mockResolvedValue({ error: null }),
      },
    } as unknown as TypedSupabaseClient;

    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <AuthProvider client={anonClient}>
          <MemoryRouter initialEntries={['/cashier']}>
            <AppRoutes />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: /Masuk ke ZieMarket/i }),
    ).toBeInTheDocument();
  });
});
