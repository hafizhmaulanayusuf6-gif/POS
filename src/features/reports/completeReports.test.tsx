import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ExcelJS from 'exceljs';
import type { Session } from '@supabase/supabase-js';
import { AppRoutes } from '@/app/AppRoutes';
import { NAV_ITEMS } from '@/app/navigation';
import { AuthProvider } from '@/features/auth/AuthContext';
import { resolveJakartaPeriod } from '@/lib/dateRange';
import {
  buildMemberExcelFilename,
  buildMemberReportWorkbookBuffer,
  buildProductExcelFilename,
  buildProductReportWorkbookBuffer,
  buildSalesExcelFilename,
  buildSalesReportWorkbookBuffer,
  sanitizeExcelText,
} from '@/lib/excelExport';
import type { TypedSupabaseClient } from '@/lib/supabase';
import type { UserProfile } from '@/services/authService';
import {
  aggregateMemberReport,
  aggregateProductReport,
  aggregateSalesReport,
  fetchMemberReport,
  fetchProductReport,
} from '@/services/reportService';
import { mapRawOrderToTransaction, type RawOrderQueryRow } from '@/services/transactionService';

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

function createKasirMockClient(): TypedSupabaseClient {
  const kasirProfile: UserProfile = {
    id: 'kasir-1111-4111-8111-111111111111',
    name: 'Kasir Satu',
    email: 'kasir@ziemarket.id',
    role: 'kasir',
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  };
  const session = {
    access_token: 'tok',
    refresh_token: 'ref',
    expires_in: 3600,
    token_type: 'bearer',
    user: { id: kasirProfile.id, email: kasirProfile.email },
  } as unknown as Session;

  return {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session }, error: null }),
      onAuthStateChange: vi.fn().mockReturnValue({
        data: { subscription: { unsubscribe: vi.fn() } },
      }),
      signOut: vi.fn().mockResolvedValue({ error: null }),
    },
    from: vi.fn((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          single: vi.fn().mockResolvedValue({ data: kasirProfile, error: null }),
          maybeSingle: vi.fn().mockResolvedValue({ data: kasirProfile, error: null }),
        };
      }
      return {
        select: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn().mockResolvedValue({ data: [], error: null, count: 0 }),
      };
    }),
  } as unknown as TypedSupabaseClient;
}

describe('Complete Reports: Product & Member Aggregation', () => {
  it('computes product inventory summary with SUM(price * stock) and deduplicates IDs', () => {
    const summary = aggregateProductReport(
      [
        { id: 1, name: 'Beras 5kg', category_id: 10, price: 75_000, stock: 12, categories: { id: 10, name: 'Sembako' } },
        // Duplicate row with same ID must not double count
        { id: 1, name: 'Beras 5kg', category_id: 10, price: 75_000, stock: 12, categories: { id: 10, name: 'Sembako' } },
        { id: 2, name: 'Minyak 1L', category_id: 10, price: 18_500, stock: 0, categories: { id: 10, name: 'Sembako' } },
        { id: 3, name: 'Kopi Bubuk', category_id: 11, price: 25_000, stock: 4, categories: [{ id: 11, name: 'Minuman' }] },
      ],
      5,
    );

    expect(summary.totalProducts).toBe(3);
    expect(summary.availableProducts).toBe(2);
    expect(summary.outOfStockProducts).toBe(1);
    expect(summary.totalCategories).toBe(5);
    expect(summary.totalStockUnits).toBe(16);
    // 75000*12 + 18500*0 + 25000*4 = 900000 + 0 + 100000 = 1000000
    expect(summary.estimatedInventoryValue).toBe(1_000_000);
    expect(summary.items.find((i) => i.id === 2)?.status).toBe('habis');
    expect(summary.items.find((i) => i.id === 3)?.categoryName).toBe('Minuman');
  });

  it('aggregates member activity from historical order_items snapshots without double counting and handles zero-order members', () => {
    const range = resolveJakartaPeriod('custom', {
      startDate: '2026-12-01',
      endDate: '2026-12-05',
    });
    const summary = aggregateMemberReport(
      [
        {
          id: 1,
          name: 'Siti Rahma',
          phone: '081234567890',
          email: 'siti@example.com',
          address: 'Jl. Melati 1',
          status: 'aktif',
          created_at: '2026-11-01T00:00:00Z',
          updated_at: '2026-11-01T00:00:00Z',
        },
        {
          id: 2,
          name: 'Budi Santoso',
          phone: '081299998888',
          email: 'budi@example.com',
          address: 'Jl. Kenanga 2',
          status: 'nonaktif',
          created_at: '2026-11-02T00:00:00Z',
          updated_at: '2026-11-02T00:00:00Z',
        },
      ],
      [
        {
          id: 100,
          member_id: 1,
          total: 90_000,
          created_at: '2026-12-02T04:00:00Z',
          order_items: [
            { id: 1, quantity: 2, subtotal: 60_000 },
            // Duplicate item ID from join should not double count
            { id: 1, quantity: 2, subtotal: 60_000 },
            { id: 2, quantity: 1, subtotal: 30_000 },
          ],
        },
        // Duplicate order ID should not double count
        {
          id: 100,
          member_id: 1,
          total: 90_000,
          created_at: '2026-12-02T04:00:00Z',
          order_items: [{ id: 1, quantity: 2, subtotal: 60_000 }],
        },
        {
          id: 101,
          member_id: 1,
          total: 150_000,
          created_at: '2026-12-04T10:30:00Z',
          order_items: [{ id: 3, quantity: 3, subtotal: 150_000 }],
        },
        // Non-member order ignored
        {
          id: 102,
          member_id: null,
          total: 50_000,
          created_at: '2026-12-04T11:00:00Z',
          order_items: [{ id: 4, quantity: 1, subtotal: 50_000 }],
        },
      ],
      range,
    );

    expect(summary.totalMembers).toBe(2);
    expect(summary.activeMembers).toBe(1);
    expect(summary.inactiveMembers).toBe(1);
    expect(summary.membersWithTransactions).toBe(1);
    expect(summary.totalMemberTransactions).toBe(2);
    expect(summary.totalMemberSpending).toBe(240_000);

    const siti = summary.items.find((m) => m.id === 1)!;
    expect(siti.totalTransactions).toBe(2);
    expect(siti.totalSpending).toBe(240_000);
    expect(siti.averageTransaction).toBe(120_000);
    expect(siti.totalItemsBought).toBe(6);
    expect(siti.lastTransactionAt).toBe('2026-12-04T10:30:00Z');

    const budi = summary.items.find((m) => m.id === 2)!;
    expect(budi.totalTransactions).toBe(0);
    expect(budi.totalSpending).toBe(0);
    expect(budi.averageTransaction).toBe(0);
    expect(budi.lastTransactionAt).toBeNull();
  });

  it('passes product report filters (category, stock status, search) to Supabase query', async () => {
    const eqSpy = vi.fn().mockReturnThis();
    const gtSpy = vi.fn().mockReturnThis();
    const orSpy = vi.fn().mockReturnThis();

    const mockClient = {
      from: vi.fn((table: string) => {
        if (table === 'categories') {
          return {
            select: vi.fn().mockResolvedValue({ count: 3, error: null }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          order: vi.fn().mockReturnThis(),
          or: orSpy,
          eq: eqSpy,
          gt: gtSpy,
          range: vi.fn().mockResolvedValue({
            data: [
              { id: 7, name: 'Teh Melati', category_id: 2, price: 8_000, stock: 5, categories: { id: 2, name: 'Minuman' } },
            ],
            error: null,
          }),
        };
      }),
    } as unknown as TypedSupabaseClient;

    const result = await fetchProductReport(
      { search: 'Teh', categoryId: 2, stockStatus: 'available' },
      mockClient,
    );

    expect(orSpy).toHaveBeenCalledWith('name.ilike.%Teh%,description.ilike.%Teh%');
    expect(eqSpy).toHaveBeenCalledWith('category_id', 2);
    expect(gtSpy).toHaveBeenCalledWith('stock', 0);
    expect(result.totalProducts).toBe(1);
    expect(result.estimatedInventoryValue).toBe(40_000);
  });

  it('passes Asia/Jakarta WIB UTC bounds and member status filters in fetchMemberReport', async () => {
    const gteSpy = vi.fn().mockReturnThis();
    const ltSpy = vi.fn().mockReturnThis();
    const notSpy = vi.fn().mockReturnThis();
    const eqSpy = vi.fn().mockReturnThis();

    const mockClient = {
      from: vi.fn((table: string) => {
        if (table === 'members') {
          return {
            select: vi.fn().mockReturnThis(),
            order: vi.fn().mockReturnThis(),
            or: vi.fn().mockReturnThis(),
            eq: eqSpy,
            range: vi.fn().mockResolvedValue({
              data: [
                {
                  id: 1,
                  name: 'Siti',
                  phone: '0812',
                  email: 'siti@ziemarket.id',
                  address: 'Bandung',
                  status: 'aktif',
                  created_at: '2026-12-01T00:00:00Z',
                  updated_at: '2026-12-01T00:00:00Z',
                },
              ],
              error: null,
            }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          not: notSpy,
          gte: gteSpy,
          lt: ltSpy,
          order: vi.fn().mockReturnThis(),
          range: vi.fn().mockResolvedValue({ data: [], error: null }),
        };
      }),
    } as unknown as TypedSupabaseClient;

    const range = resolveJakartaPeriod('custom', {
      startDate: '2026-12-01',
      endDate: '2026-12-05',
    });
    const result = await fetchMemberReport({ status: 'aktif', range }, mockClient);

    expect(eqSpy).toHaveBeenCalledWith('status', 'aktif');
    expect(notSpy).toHaveBeenCalledWith('member_id', 'is', null);
    expect(gteSpy).toHaveBeenCalledWith('created_at', '2026-11-30T17:00:00.000Z');
    expect(ltSpy).toHaveBeenCalledWith('created_at', '2026-12-05T17:00:00.000Z');
    expect(result.totalMembers).toBe(1);
    expect(result.items[0].totalTransactions).toBe(0);
  });
});

describe('ExcelJS (.xlsx) Real Workbook Generation & Round-Trip Verification', () => {
  it('neutralizes formula injection prefixes and generates clean report filenames', () => {
    expect(sanitizeExcelText('=SUM(A1:A5)')).toBe("'=SUM(A1:A5)");
    expect(sanitizeExcelText('+CMD|calc')).toBe("'+CMD|calc");
    expect(sanitizeExcelText('-100')).toBe("'-100");
    expect(sanitizeExcelText('@IMPORT')).toBe("'@IMPORT");
    expect(sanitizeExcelText('Beras 5kg')).toBe('Beras 5kg');

    expect(buildSalesExcelFilename('2026-12-05', '2026-12-05')).toBe(
      'laporan-penjualan-2026-12-05.xlsx',
    );
    expect(buildSalesExcelFilename('2026-12-01', '2026-12-05')).toBe(
      'laporan-penjualan-2026-12-01-sd-2026-12-05.xlsx',
    );
    expect(buildProductExcelFilename('2026-12-05')).toBe('laporan-produk-2026-12-05.xlsx');
    expect(buildMemberExcelFilename('2026-12-01', '2026-12-05')).toBe(
      'laporan-member-2026-12-01-sd-2026-12-05.xlsx',
    );
  });

  it('builds a valid multi-sheet Sales Report .xlsx workbook readable by ExcelJS', async () => {
    const range = resolveJakartaPeriod('custom', {
      startDate: '2026-12-05',
      endDate: '2026-12-05',
    });
    const rawOrder: RawOrderQueryRow = {
      id: 1,
      invoice_number: 'INV-20261205-00001',
      member_id: 5,
      cashier_id: 'c1',
      total: 150_000,
      paid_amount: 200_000,
      created_at: '2026-12-05T03:00:00.000Z',
      profiles: { id: 'c1', name: 'Rina Kasir' },
      members: { id: 5, name: '=HYPERLINK("http://evil")' },
      order_items: [
        { id: 1, product_id: 10, product_name: 'Beras 5kg', price: 75_000, quantity: 2, subtotal: 150_000 },
      ],
    };
    const salesReport = aggregateSalesReport([mapRawOrderToTransaction(rawOrder)], range);
    const buffer = await buildSalesReportWorkbookBuffer(salesReport, {
      filterSummary: 'Preset: Hari ini',
      exportedAt: new Date('2026-12-05T06:00:00.000Z'),
    });

    const parsed = new ExcelJS.Workbook();
    await parsed.xlsx.load(buffer);

    expect(parsed.worksheets.map((ws) => ws.name)).toEqual(['Ringkasan', 'Detail Transaksi']);
    const detail = parsed.getWorksheet('Detail Transaksi')!;
    // Row 6 header, Row 7 tx, Row 8 TOTAL
    expect(detail.getRow(6).getCell(1).value).toBe('Nomor Invoice');
    expect(detail.getRow(7).getCell(1).value).toBe('INV-20261205-00001');
    expect(detail.getRow(7).getCell(4).value).toBe('\'=HYPERLINK("http://evil")');
    expect(detail.getRow(7).getCell(6).value).toBe(150_000);
    expect(detail.getRow(8).getCell(1).value).toBe('TOTAL');
    expect(detail.getRow(8).getCell(6).value).toBe(150_000);
  });

  it('builds a valid Product Report .xlsx containing ALL filtered rows (not truncated to page 1)', async () => {
    const rawRows = Array.from({ length: 14 }, (_, idx) => ({
      id: idx + 1,
      name: idx === 0 ? '=EVIL()' : `Produk ${idx + 1}`,
      category_id: 1,
      price: 10_000,
      stock: idx % 2 === 0 ? 5 : 0,
      categories: { id: 1, name: 'Sembako' },
    }));
    const productReport = aggregateProductReport(rawRows, 2);

    const buffer = await buildProductReportWorkbookBuffer(productReport, {
      filterSummary: 'Kategori: Sembako',
      dateWib: '2026-12-05',
      exportedAt: new Date('2026-12-05T06:00:00.000Z'),
    });

    const parsed = new ExcelJS.Workbook();
    await parsed.xlsx.load(buffer);

    expect(parsed.worksheets.map((ws) => ws.name)).toEqual(['Ringkasan', 'Detail Produk']);
    const detail = parsed.getWorksheet('Detail Produk')!;
    // 6 header/meta rows + 14 data rows + 1 TOTAL row = 21 rows
    expect(detail.rowCount).toBe(21);
    expect(detail.getRow(7).getCell(1).value).toBe("'=EVIL()");
    expect(detail.getRow(20).getCell(1).value).toBe('Produk 14');
    expect(detail.getRow(21).getCell(1).value).toBe('TOTAL');
    // 7 available items * 5 stock * 10_000 = 350_000
    expect(detail.getRow(21).getCell(4).value).toBe(35);
    expect(detail.getRow(21).getCell(5).value).toBe(350_000);
  });

  it('builds a valid Member Report .xlsx with summary, detail rows, and zero-transaction handling', async () => {
    const range = resolveJakartaPeriod('custom', {
      startDate: '2026-12-01',
      endDate: '2026-12-05',
    });
    const memberReport = aggregateMemberReport(
      [
        {
          id: 1,
          name: 'Siti Rahma',
          phone: '081234567890',
          email: 'siti@ziemarket.id',
          address: 'Jl. Melati',
          status: 'aktif',
          created_at: '2026-11-01T00:00:00Z',
          updated_at: '2026-11-01T00:00:00Z',
        },
        {
          id: 2,
          name: '+Untrusted Member',
          phone: '081200000000',
          email: 'zero@ziemarket.id',
          address: 'Jl. Mawar',
          status: 'nonaktif',
          created_at: '2026-11-01T00:00:00Z',
          updated_at: '2026-11-01T00:00:00Z',
        },
      ],
      [
        {
          id: 50,
          member_id: 1,
          total: 200_000,
          created_at: '2026-12-03T05:00:00Z',
          order_items: [{ id: 1, quantity: 4, subtotal: 200_000 }],
        },
      ],
      range,
    );

    const buffer = await buildMemberReportWorkbookBuffer(memberReport, {
      filterSummary: 'Semua status member',
      exportedAt: new Date('2026-12-05T06:00:00.000Z'),
    });

    const parsed = new ExcelJS.Workbook();
    await parsed.xlsx.load(buffer);

    expect(parsed.worksheets.map((ws) => ws.name)).toEqual(['Ringkasan', 'Detail Member']);
    const detail = parsed.getWorksheet('Detail Member')!;
    expect(detail.rowCount).toBe(9); // 6 meta/header + 2 members + 1 TOTAL
    expect(detail.getRow(7).getCell(1).value).toBe('Siti Rahma');
    expect(detail.getRow(7).getCell(6).value).toBe(200_000);
    expect(detail.getRow(8).getCell(1).value).toBe("'+Untrusted Member");
    expect(detail.getRow(8).getCell(5).value).toBe(0);
    expect(detail.getRow(8).getCell(8).value).toBe('Belum ada');
    expect(detail.getRow(9).getCell(1).value).toBe('TOTAL');
    expect(detail.getRow(9).getCell(6).value).toBe(200_000);
  });
});

describe('Navigation Status & Admin-Only Report RBAC', () => {
  it('marks all navigation items ready with zero phase3 placeholders left', () => {
    const placeholders = NAV_ITEMS.filter((item) => item.status === 'phase3');
    expect(placeholders).toHaveLength(0);
    expect(NAV_ITEMS.find((i) => i.id === 'report-products')?.status).toBe('ready');
    expect(NAV_ITEMS.find((i) => i.id === 'report-members')?.status).toBe('ready');
  });

  it('blocks kasir from accessing /reports/products', async () => {
    const client = createKasirMockClient();
    const qc = createTestQueryClient();

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/reports/products']}>
          <AuthProvider client={client}>
            <AppRoutes />
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText(/Akses Ditolak/i)).toBeInTheDocument();
  });

  it('blocks kasir from accessing /reports/members', async () => {
    const client = createKasirMockClient();
    const qc = createTestQueryClient();

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/reports/members']}>
          <AuthProvider client={client}>
            <AppRoutes />
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText(/Akses Ditolak/i)).toBeInTheDocument();
  });
});
