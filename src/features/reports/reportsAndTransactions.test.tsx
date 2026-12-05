import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { AppRoutes } from '@/app/AppRoutes';
import { AuthProvider } from '@/features/auth/AuthContext';
import { TransactionDetailDialog } from '@/features/transactions/TransactionDetailDialog';
import { buildSalesReportCsv, sanitizeCsvTextCell } from '@/lib/csvExport';
import {
  getJakartaDateKey,
  jakartaDateBoundsToUtcIso,
  resolveJakartaPeriod,
} from '@/lib/dateRange';
import type { TypedSupabaseClient } from '@/lib/supabase';
import type { UserProfile } from '@/services/authService';
import {
  aggregateSalesReport,
  fetchOrdersInDateRange,
} from '@/services/reportService';
import {
  listTransactions,
  mapRawOrderToTransaction,
  toSaleReceiptResult,
  type RawOrderQueryRow,
} from '@/services/transactionService';

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

const SAMPLE_RAW_ORDER_1: RawOrderQueryRow = {
  id: 10,
  invoice_number: 'INV-20261205-00010',
  member_id: 3,
  cashier_id: 'aaaa1111-1111-4111-8111-111111111111',
  total: 165_000,
  paid_amount: 200_000,
  created_at: '2026-12-04T18:30:00.000Z', // 2026-12-05 01:30 WIB!
  profiles: { id: 'aaaa1111-1111-4111-8111-111111111111', name: 'Rina Kasir' },
  members: { id: 3, name: 'Siti Rahma' },
  order_items: [
    {
      id: 1,
      product_id: 1,
      product_name: 'Beras 5kg (Harga Lama)',
      price: 75_000,
      quantity: 2,
      subtotal: 150_000,
    },
    {
      id: 2,
      product_id: 2,
      product_name: 'Gula 1kg',
      price: 15_000,
      quantity: 1,
      subtotal: 15_000,
    },
  ],
};

const SAMPLE_RAW_ORDER_2: RawOrderQueryRow = {
  id: 11,
  invoice_number: 'INV-20261205-00011',
  member_id: null,
  cashier_id: 'aaaa1111-1111-4111-8111-111111111111',
  total: 45_000,
  paid_amount: 50_000,
  created_at: '2026-12-05T05:00:00.000Z', // 2026-12-05 12:00 WIB
  profiles: { id: 'aaaa1111-1111-4111-8111-111111111111', name: 'Rina Kasir' },
  members: null,
  order_items: [
    {
      id: 3,
      product_id: 2,
      product_name: 'Gula 1kg',
      price: 15_000,
      quantity: 3,
      subtotal: 45_000,
    },
  ],
};

describe('Asia/Jakarta WIB Period Boundaries', () => {
  it('converts WIB calendar dates to exact half-open UTC ISO intervals without overlap', () => {
    const bounds = jakartaDateBoundsToUtcIso('2026-12-05', '2026-12-05');
    expect(bounds.startUtcIso).toBe('2026-12-04T17:00:00.000Z');
    expect(bounds.endExclusiveUtcIso).toBe('2026-12-05T17:00:00.000Z');

    // 2026-12-04T18:30:00Z is 2026-12-05 01:30 WIB.
    expect(getJakartaDateKey('2026-12-04T18:30:00.000Z')).toBe('2026-12-05');
    // 2026-12-04T16:59:59Z is 2026-12-04 23:59:59 WIB.
    expect(getJakartaDateKey('2026-12-04T16:59:59.000Z')).toBe('2026-12-04');
  });

  it('resolves today, last7days, thisMonth, and auto-orders custom dates', () => {
    const fixedNow = new Date('2026-12-05T08:00:00.000Z'); // 2026-12-05 15:00 WIB

    expect(resolveJakartaPeriod('today', undefined, fixedNow)).toMatchObject({
      startDate: '2026-12-05',
      endDate: '2026-12-05',
    });

    expect(resolveJakartaPeriod('last7days', undefined, fixedNow)).toMatchObject({
      startDate: '2026-11-29',
      endDate: '2026-12-05',
    });

    expect(resolveJakartaPeriod('thisMonth', undefined, fixedNow)).toMatchObject({
      startDate: '2026-12-01',
      endDate: '2026-12-05',
    });

    expect(
      resolveJakartaPeriod('custom', { startDate: '2026-12-05', endDate: '2026-12-01' }, fixedNow),
    ).toMatchObject({
      startDate: '2026-12-01',
      endDate: '2026-12-05',
    });
  });
});

describe('Transaction History Query, Snapshot Mapping & Detail Dialog', () => {
  it('queries transactions with invoice search, WIB date range, cashier/member filters, and pagination', async () => {
    const rangeMock = vi.fn().mockResolvedValue({
      data: [SAMPLE_RAW_ORDER_1],
      count: 14,
      error: null,
    });

    const queryBuilder = {
      order: vi.fn().mockReturnThis(),
      ilike: vi.fn().mockReturnThis(),
      gte: vi.fn().mockReturnThis(),
      lt: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      range: rangeMock,
    };

    const client = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue(queryBuilder),
      }),
    } as unknown as TypedSupabaseClient;

    const result = await listTransactions(
      {
        invoiceSearch: 'INV-20261205',
        startDate: '2026-12-05',
        endDate: '2026-12-05',
        cashierId: 'aaaa1111-1111-4111-8111-111111111111',
        memberFilter: 'unassigned',
        sortDirection: 'asc',
        page: 2,
        pageSize: 10,
      },
      client,
    );

    expect(queryBuilder.ilike).toHaveBeenCalledWith('invoice_number', '%INV-20261205%');
    expect(queryBuilder.gte).toHaveBeenCalledWith('created_at', '2026-12-04T17:00:00.000Z');
    expect(queryBuilder.lt).toHaveBeenCalledWith('created_at', '2026-12-05T17:00:00.000Z');
    expect(queryBuilder.eq).toHaveBeenCalledWith(
      'cashier_id',
      'aaaa1111-1111-4111-8111-111111111111',
    );
    expect(queryBuilder.is).toHaveBeenCalledWith('member_id', null);
    expect(rangeMock).toHaveBeenCalledWith(10, 19);
    expect(result.totalCount).toBe(14);
    expect(result.items[0]).toMatchObject({
      invoiceNumber: 'INV-20261205-00010',
      cashierName: 'Rina Kasir',
      memberName: 'Siti Rahma',
      total: 165_000,
      paidAmount: 200_000,
      changeAmount: 35_000,
      totalUnits: 3,
    });
  });

  it('preserves historical order_items snapshot prices in detail dialog and reprint receipt', () => {
    const tx = mapRawOrderToTransaction(SAMPLE_RAW_ORDER_1);
    const receipt = toSaleReceiptResult(tx);
    expect(receipt.items[0].product_name).toBe('Beras 5kg (Harga Lama)');
    expect(receipt.items[0].price).toBe(75_000);
    expect(receipt.items[0].subtotal).toBe(150_000);

    const onReprint = vi.fn();
    render(
      <TransactionDetailDialog transaction={tx} onOpenChange={vi.fn()} onReprint={onReprint} />,
    );

    expect(screen.getByText('INV-20261205-00010')).toBeInTheDocument();
    expect(screen.getByText('Beras 5kg (Harga Lama)')).toBeInTheDocument();
    expect(screen.getByText('Rina Kasir')).toBeInTheDocument();
    expect(screen.getByText('Siti Rahma')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Cetak Ulang Struk/i }));
    expect(onReprint).toHaveBeenCalledWith(tx);
  });

  it('maps Supabase errors cleanly on listTransactions', async () => {
    const queryBuilder = {
      order: vi.fn().mockReturnThis(),
      range: vi.fn().mockResolvedValue({
        data: null,
        count: null,
        error: { code: '42501', message: 'permission denied for table orders' },
      }),
    };
    const client = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue(queryBuilder),
      }),
    } as unknown as TypedSupabaseClient;

    await expect(listTransactions({}, client)).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('Sales Report Aggregation, Batch Fetching & CSV Formula Safety', () => {
  it('computes revenue (using order.total), deduplicates IDs, groups WIB days, and ranks top products by snapshot', () => {
    const tx1 = mapRawOrderToTransaction(SAMPLE_RAW_ORDER_1);
    const tx2 = mapRawOrderToTransaction(SAMPLE_RAW_ORDER_2);
    const range = resolveJakartaPeriod(
      'custom',
      { startDate: '2026-12-04', endDate: '2026-12-05' },
    );

    // Intentionally include tx1 twice to prove deduplication prevents double counting.
    const report = aggregateSalesReport([tx1, tx2, tx1], range);

    expect(report.totalTransactions).toBe(2);
    expect(report.totalRevenue).toBe(210_000); // 165k + 45k (NOT paidAmount 250k)
    expect(report.averageTransactionValue).toBe(105_000);
    expect(report.totalItemsSold).toBe(6); // (2 + 1) + 3

    // Both orders fall on 2026-12-05 WIB (even though tx1 UTC date is 2026-12-04!).
    expect(report.dailySeries).toHaveLength(2);
    expect(report.dailySeries[0]).toMatchObject({ date: '2026-12-04', total: 0, transactionCount: 0 });
    expect(report.dailySeries[1]).toMatchObject({
      date: '2026-12-05',
      total: 210_000,
      transactionCount: 2,
    });

    // Top products ranked by unit quantity: Gula 1kg (4 units, Rp60k) > Beras 5kg (2 units, Rp150k).
    expect(report.topProducts[0]).toMatchObject({
      productId: 2,
      productName: 'Gula 1kg',
      totalQuantity: 4,
      totalRevenue: 60_000,
    });
    expect(report.topProducts[1]).toMatchObject({
      productId: 1,
      productName: 'Beras 5kg (Harga Lama)',
      totalQuantity: 2,
      totalRevenue: 150_000,
    });
  });

  it('batch-fetches bounded period orders and stops cleanly when batch < 500', async () => {
    const rangeMock = vi
      .fn()
      .mockResolvedValueOnce({ data: [SAMPLE_RAW_ORDER_1, SAMPLE_RAW_ORDER_2], error: null });

    const queryBuilder = {
      gte: vi.fn().mockReturnThis(),
      lt: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      range: rangeMock,
    };

    const client = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue(queryBuilder),
      }),
    } as unknown as TypedSupabaseClient;

    const range = resolveJakartaPeriod('today', undefined, new Date('2026-12-05T08:00:00Z'));
    const rows = await fetchOrdersInDateRange(range, client);
    expect(rows).toHaveLength(2);
    expect(rangeMock).toHaveBeenCalledTimes(1);
    expect(rangeMock).toHaveBeenCalledWith(0, 499);
  });

  it('prevents CSV formula injection and builds Excel-safe UTF-8 BOM CSV output', () => {
    expect(sanitizeCsvTextCell('=SUM(A1:A10)')).toBe("'=SUM(A1:A10)");
    expect(sanitizeCsvTextCell('+cmd|/C calc')).toBe("'+cmd|/C calc");
    expect(sanitizeCsvTextCell('-2+3')).toBe("'-2+3");
    expect(sanitizeCsvTextCell('@IMPORTXML')).toBe("'@IMPORTXML");
    expect(sanitizeCsvTextCell('Normal, "Quoted"')).toBe('"Normal, ""Quoted"""');

    const txWithMaliciousName = {
      ...mapRawOrderToTransaction(SAMPLE_RAW_ORDER_1),
      memberName: '=HYPERLINK("http://evil.test","Klik")',
    };
    const csv = buildSalesReportCsv([txWithMaliciousName]);
    expect(csv.startsWith('\uFEFFNomor Invoice,')).toBe(true);
    expect(csv).toContain("\"'=HYPERLINK(\"\"http://evil.test\"\",\"\"Klik\"\")\"");
    expect(csv).toContain(',3,165000,200000,35000');
  });
});

describe('Route Protection for /transactions and /reports', () => {
  it('blocks Kasir from accessing /transactions and /reports', async () => {
    const kasirProfile: UserProfile = {
      id: '66666666-6666-4666-8666-666666666666',
      name: 'Kasir Laporan',
      email: 'kasir.laporan@example.com',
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

    const client = {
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
        <AuthProvider client={client}>
          <MemoryRouter initialEntries={['/transactions']}>
            <AppRoutes />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Akses Ditolak' }),
    ).toBeInTheDocument();
    unmount();

    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <AuthProvider client={client}>
          <MemoryRouter initialEntries={['/reports']}>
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
