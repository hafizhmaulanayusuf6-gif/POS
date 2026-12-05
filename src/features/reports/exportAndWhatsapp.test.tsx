import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ReportExportActions } from '@/features/reports/ReportExportActions';
import {
  buildMemberCsvFilename,
  buildMemberReportCsv,
  buildProductCsvFilename,
  buildProductReportCsv,
  buildSalesCsvFilename,
  buildSalesReportCsv,
  sanitizeCsvTextCell,
} from '@/lib/csvExport';
import { resolveJakartaPeriod } from '@/lib/dateRange';
import {
  copyReportToClipboard,
  formatIndonesianPeriod,
  formatMemberReportForWhatsapp,
  formatProductReportForWhatsapp,
  formatSalesReportForWhatsapp,
  formatWhatsappIdr,
} from '@/lib/whatsappReport';
import {
  aggregateMemberReport,
  aggregateProductReport,
  aggregateSalesReport,
} from '@/services/reportService';
import { mapRawOrderToTransaction, type RawOrderQueryRow } from '@/services/transactionService';

describe('Reusable CSV Export Utility (All 3 Reports)', () => {
  it('escapes commas, double quotes, and newlines and blocks CSV formula injection', () => {
    expect(sanitizeCsvTextCell('Beras "Pulen", 5kg')).toBe('"Beras ""Pulen"", 5kg"');
    expect(sanitizeCsvTextCell('Baris 1\nBaris 2')).toBe('"Baris 1\nBaris 2"');
    expect(sanitizeCsvTextCell('=SUM(A1:A5)')).toBe("'=SUM(A1:A5)");
    expect(sanitizeCsvTextCell('+CMD|calc')).toBe("'+CMD|calc");
    expect(sanitizeCsvTextCell('-100')).toBe("'-100");
    expect(sanitizeCsvTextCell('@IMPORT')).toBe("'@IMPORT");
  });

  it('generates consistent CSV filenames with report type and export date', () => {
    expect(buildSalesCsvFilename('2026-12-05')).toBe('laporan-penjualan-2026-12-05.csv');
    expect(buildProductCsvFilename('2026-12-05')).toBe('laporan-produk-2026-12-05.csv');
    expect(buildMemberCsvFilename('2026-12-05')).toBe('laporan-member-2026-12-05.csv');
  });

  it('builds Product Report CSV with UTF-8 BOM, numeric columns, formula safety, and ALL filtered rows (>10)', () => {
    const rawProducts = Array.from({ length: 14 }, (_, idx) => ({
      id: idx + 1,
      name: idx === 0 ? '=EVIL("A,B")' : `Produk "Ke-${idx + 1}", Bagus`,
      category_id: 1,
      price: 15_000,
      stock: idx === 1 ? 0 : 10,
      categories: { id: 1, name: 'Minuman' },
    }));
    const report = aggregateProductReport(rawProducts, 1);
    const csv = buildProductReportCsv(report.items);

    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines).toHaveLength(15); // 1 header + all 14 filtered rows
    expect(lines[0]).toBe(
      'Nama Produk,Kategori,Harga Jual (Rp),Stok,Estimasi Nilai Persediaan (Rp),Status Stok',
    );
    expect(lines[1]).toContain('"\'=EVIL(""A,B"")",Minuman,15000,10,150000,Tersedia');
    expect(lines[2]).toContain(',Minuman,15000,0,0,Habis');
  });

  it('builds Member Report CSV with UTF-8 BOM, zero-order handling, and formula safety', () => {
    const range = resolveJakartaPeriod('custom', {
      startDate: '2026-12-01',
      endDate: '2026-12-05',
    });
    const report = aggregateMemberReport(
      [
        {
          id: 1,
          name: 'Siti, Rahma',
          phone: '081234567890',
          email: 'siti@ziemarket.id',
          address: 'Jl. Melati',
          status: 'aktif',
          created_at: '2026-11-01T00:00:00Z',
          updated_at: '2026-11-01T00:00:00Z',
        },
        {
          id: 2,
          name: '+AdminFake',
          phone: '081200000000',
          email: 'budi@ziemarket.id',
          address: 'Jl. Kenanga',
          status: 'nonaktif',
          created_at: '2026-11-01T00:00:00Z',
          updated_at: '2026-11-01T00:00:00Z',
        },
      ],
      [
        {
          id: 99,
          member_id: 1,
          total: 120_000,
          created_at: '2026-12-03T05:00:00Z',
          order_items: [{ id: 1, quantity: 2, subtotal: 120_000 }],
        },
      ],
      range,
    );

    const csv = buildMemberReportCsv(report.items);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain('"Siti, Rahma",081234567890,siti@ziemarket.id,Aktif,1,120000,120000,');
    expect(lines[2]).toContain("'+AdminFake,081200000000,budi@ziemarket.id,Nonaktif,0,0,0,Belum ada");
  });

  it('builds Sales Report CSV with UTF-8 BOM and preserves all filtered transactions', () => {
    const rawOrder: RawOrderQueryRow = {
      id: 1,
      invoice_number: 'INV-20261205-00001',
      member_id: null,
      cashier_id: 'c1',
      total: 45_000,
      paid_amount: 50_000,
      created_at: '2026-12-05T03:00:00.000Z',
      profiles: { id: 'c1', name: 'Rina Kasir' },
      members: null,
      order_items: [
        { id: 1, product_id: 1, product_name: 'Gula 1kg', price: 15_000, quantity: 3, subtotal: 45_000 },
      ],
    };
    const csv = buildSalesReportCsv([mapRawOrderToTransaction(rawOrder)]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('INV-20261205-00001');
    expect(csv).toContain('Pembeli umum,3,45000,50000,5000');
  });
});

describe('WhatsApp Report Formatting (All 3 Reports)', () => {
  it('formats Rupiah amounts and Indonesian date periods consistently', () => {
    expect(formatWhatsappIdr(5_250_000)).toBe('Rp 5.250.000');
    expect(formatWhatsappIdr(0)).toBe('Rp 0');
    expect(formatWhatsappIdr(-5_000)).toBe('-Rp 5.000');
    expect(formatIndonesianPeriod('2026-12-05', '2026-12-05')).toBe('5 Desember 2026');
    expect(formatIndonesianPeriod('2026-12-01', '2026-12-05')).toBe('1-5 Desember 2026');
  });

  it('formats Sales Report for WhatsApp with summary, top products, active filter, and no Markdown tables or internal IDs', () => {
    const range = resolveJakartaPeriod('custom', {
      startDate: '2026-12-01',
      endDate: '2026-12-05',
    });
    const rawOrder: RawOrderQueryRow = {
      id: 77,
      invoice_number: 'INV-20261205-00001',
      member_id: 3,
      cashier_id: 'uuid-secret-cashier-1234',
      total: 895_000,
      paid_amount: 900_000,
      created_at: '2026-12-05T03:00:00.000Z',
      profiles: { id: 'uuid-secret-cashier-1234', name: 'Rina Kasir' },
      members: { id: 3, name: 'Siti' },
      order_items: [
        { id: 1, product_id: 101, product_name: 'Kopi Susu', price: 25_000, quantity: 25, subtotal: 625_000 },
        { id: 2, product_id: 102, product_name: 'Teh Lemon', price: 15_000, quantity: 18, subtotal: 270_000 },
      ],
    };
    const salesReport = aggregateSalesReport([mapRawOrderToTransaction(rawOrder)], range);
    const text = formatSalesReportForWhatsapp(salesReport, {
      filterSummary: 'Preset: 7 hari terakhir',
      exportedAt: new Date('2026-12-05T06:00:00.000Z'),
    });

    expect(text).toContain('*LAPORAN PENJUALAN ZIEMARKET*');
    expect(text).toContain('Periode: 1-5 Desember 2026');
    expect(text).toContain('Tanggal dibuat: 5 Desember 2026');
    expect(text).toContain('Filter: Preset: 7 hari terakhir');
    expect(text).toContain('Omzet: Rp 895.000');
    expect(text).toContain('Jumlah transaksi: 1');
    expect(text).toContain('Total item terjual: 43');
    expect(text).toContain('1. Kopi Susu');
    expect(text).toContain('   Terjual: 25 unit');
    expect(text).toContain('   Penjualan: Rp 625.000');
    expect(text).toContain('2. Teh Lemon');
    expect(text).toContain('*ZIEMARKET - POS & MANAJEMEN TOKO*');
    expect(text).not.toContain('uuid-secret-cashier-1234');
    expect(text).not.toContain('| --- |');
  });

  it('formats Product Report for WhatsApp including ALL filtered products and out-of-stock status', () => {
    const report = aggregateProductReport(
      [
        { id: 1, name: 'Kopi Susu', category_id: 2, price: 15_000, stock: 20, categories: { id: 2, name: 'Minuman' } },
        { id: 2, name: 'Teh Lemon', category_id: 2, price: 12_000, stock: 0, categories: { id: 2, name: 'Minuman' } },
      ],
      8,
    );

    const text = formatProductReportForWhatsapp(report, {
      filterSummary: 'Kategori: Minuman',
      exportedAt: new Date('2026-12-05T06:00:00.000Z'),
    });

    expect(text).toContain('*LAPORAN PRODUK ZIEMARKET*');
    expect(text).toContain('Tanggal dibuat: 5 Desember 2026');
    expect(text).toContain('Filter: Kategori: Minuman');
    expect(text).toContain('Total produk: 2');
    expect(text).toContain('Stok tersedia: 1');
    expect(text).toContain('Stok habis: 1');
    expect(text).toContain('Total kategori: 8');
    expect(text).toContain('Estimasi nilai persediaan (harga jual): Rp 300.000');
    expect(text).toContain('1. Kopi Susu\n   Kategori: Minuman\n   Harga: Rp 15.000\n   Stok: 20\n   Nilai persediaan: Rp 300.000');
    expect(text).toContain('2. Teh Lemon\n   Kategori: Minuman\n   Harga: Rp 12.000\n   Stok: 0\n   Status: Habis');
  });

  it('formats Member Report for WhatsApp including ALL filtered members and zero-transaction handling', () => {
    const range = resolveJakartaPeriod('custom', {
      startDate: '2026-12-01',
      endDate: '2026-12-05',
    });
    const report = aggregateMemberReport(
      [
        {
          id: 11,
          name: 'Budi',
          phone: '081234567890',
          email: 'budi@ziemarket.id',
          address: 'Jl. Merdeka',
          status: 'aktif',
          created_at: '2026-11-01T00:00:00Z',
          updated_at: '2026-11-01T00:00:00Z',
        },
        {
          id: 12,
          name: 'Siti',
          phone: '081299998888',
          email: 'siti@ziemarket.id',
          address: 'Jl. Mawar',
          status: 'nonaktif',
          created_at: '2026-11-01T00:00:00Z',
          updated_at: '2026-11-01T00:00:00Z',
        },
      ],
      [
        {
          id: 50,
          member_id: 11,
          total: 1_500_000,
          created_at: '2026-12-04T06:00:00Z',
          order_items: [{ id: 1, quantity: 10, subtotal: 1_500_000 }],
        },
      ],
      range,
    );

    const text = formatMemberReportForWhatsapp(report, {
      filterSummary: 'Semua status member',
      exportedAt: new Date('2026-12-05T06:00:00.000Z'),
    });

    expect(text).toContain('*LAPORAN MEMBER ZIEMARKET*');
    expect(text).toContain('Periode: 1-5 Desember 2026');
    expect(text).toContain('Filter: Semua status member');
    expect(text).toContain('Total member: 2');
    expect(text).toContain('Member bertransaksi: 1');
    expect(text).toContain('Total belanja: Rp 1.500.000');
    expect(text).toContain('1. Budi (Aktif)\n   Telepon: 081234567890\n   Transaksi: 1\n   Total belanja: Rp 1.500.000\n   Rata-rata transaksi: Rp 1.500.000');
    expect(text).toContain('2. Siti (Nonaktif)\n   Telepon: 081299998888\n   Transaksi: 0\n   Total belanja: Rp 0');
  });
});

describe('Clipboard Utility & Action Bar Component', () => {
  const originalClipboard = navigator.clipboard;
  const originalExecCommand = document.execCommand;

  afterEach(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: originalClipboard,
    });
    document.execCommand = originalExecCommand;
    vi.restoreAllMocks();
  });

  it('copies text via navigator.clipboard.writeText when available', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    const result = await copyReportToClipboard('*LAPORAN ZIEMARKET*');
    expect(result).toEqual({ ok: true, method: 'clipboard' });
    expect(writeText).toHaveBeenCalledWith('*LAPORAN ZIEMARKET*');
  });

  it('falls back to document.execCommand copy when Clipboard API rejects', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('Permission denied'));
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    document.execCommand = vi.fn().mockReturnValue(true);

    const result = await copyReportToClipboard('*LAPORAN FALLBACK*');
    expect(result).toEqual({ ok: true, method: 'fallback' });
    expect(document.execCommand).toHaveBeenCalledWith('copy');
  });

  it('returns ok=false with clear error when both Clipboard API and fallback fail', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: undefined,
    });
    document.execCommand = vi.fn().mockReturnValue(false);

    const result = await copyReportToClipboard('*LAPORAN GAGAL*');
    expect(result.ok).toBe(false);
    expect(result.method).toBe('none');
    expect(result.error).toBeTruthy();
  });

  it('renders all three report actions and triggers each callback cleanly', () => {
    const onExcel = vi.fn();
    const onCsv = vi.fn();
    const onWhatsapp = vi.fn();

    render(
      <ReportExportActions
        disabled={false}
        isExportingExcel={false}
        onExportExcel={onExcel}
        onExportCsv={onCsv}
        onCopyWhatsapp={onWhatsapp}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Export Excel/i }));
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    fireEvent.click(screen.getByRole('button', { name: /Salin untuk WhatsApp/i }));

    expect(onExcel).toHaveBeenCalledTimes(1);
    expect(onCsv).toHaveBeenCalledTimes(1);
    expect(onWhatsapp).toHaveBeenCalledTimes(1);
  });
});
