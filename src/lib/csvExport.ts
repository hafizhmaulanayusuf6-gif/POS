import { formatJakartaDateTime } from '@/lib/format';
import type { MemberReportItem, ProductReportItem } from '@/services/reportService';
import type { TransactionRecord } from '@/services/transactionService';

const FORMULA_TRIGGER_REGEX = /^[=+\-@\t\r]/;

/**
 * Neutralizes CSV/Excel formula injection (OWASP CSV injection prevention)
 * on text cells while leaving plain numeric columns untouched.
 */
export function sanitizeCsvTextCell(value: string): string {
  const normalized = value.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const safe = FORMULA_TRIGGER_REGEX.test(normalized) ? `'${normalized}` : normalized;
  if (/[",\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function formatCsvRow(cells: Array<string | number>): string {
  return cells
    .map((cell) => {
      if (typeof cell === 'number') {
        return Number.isFinite(cell) ? String(cell) : '0';
      }
      return sanitizeCsvTextCell(cell);
    })
    .join(',');
}

export function buildCsvDocument(
  headers: string[],
  rows: Array<Array<string | number>>,
): string {
  const headerLine = formatCsvRow(headers);
  const bodyLines = rows.map((row) => formatCsvRow(row));
  // Prefix UTF-8 BOM so Windows Excel opens Indonesian characters cleanly.
  return `\uFEFF${[headerLine, ...bodyLines].join('\r\n')}`;
}

export function buildSalesCsvFilename(exportDateWib: string): string {
  return `laporan-penjualan-${exportDateWib}.csv`;
}

export function buildProductCsvFilename(exportDateWib: string): string {
  return `laporan-produk-${exportDateWib}.csv`;
}

export function buildMemberCsvFilename(exportDateWib: string): string {
  return `laporan-member-${exportDateWib}.csv`;
}

export function buildSalesReportCsv(transactions: TransactionRecord[]): string {
  return buildCsvDocument(
    [
      'Nomor Invoice',
      'Tanggal & Waktu (WIB)',
      'Kasir',
      'Pelanggan',
      'Jumlah Item',
      'Total Belanja (Rp)',
      'Uang Diterima (Rp)',
      'Kembalian (Rp)',
    ],
    transactions.map((tx) => [
      tx.invoiceNumber,
      formatJakartaDateTime(tx.createdAt),
      tx.cashierName,
      tx.memberName ?? 'Pembeli umum',
      tx.totalUnits,
      tx.total,
      tx.paidAmount,
      tx.changeAmount,
    ]),
  );
}

export function buildProductReportCsv(items: ProductReportItem[]): string {
  return buildCsvDocument(
    [
      'Nama Produk',
      'Kategori',
      'Harga Jual (Rp)',
      'Stok',
      'Estimasi Nilai Persediaan (Rp)',
      'Status Stok',
    ],
    items.map((item) => [
      item.name,
      item.categoryName,
      item.price,
      item.stock,
      item.estimatedInventoryValue,
      item.status === 'tersedia' ? 'Tersedia' : 'Habis',
    ]),
  );
}

export function buildMemberReportCsv(items: MemberReportItem[]): string {
  return buildCsvDocument(
    [
      'Nama Member',
      'Nomor Telepon',
      'Email',
      'Status',
      'Total Transaksi',
      'Total Belanja (Rp)',
      'Rata-rata Transaksi (Rp)',
      'Transaksi Terakhir (WIB)',
    ],
    items.map((member) => [
      member.name,
      member.phone,
      member.email,
      member.status === 'aktif' ? 'Aktif' : 'Nonaktif',
      member.totalTransactions,
      member.totalSpending,
      member.averageTransaction,
      member.lastTransactionAt ? formatJakartaDateTime(member.lastTransactionAt) : 'Belum ada',
    ]),
  );
}

export function downloadCsvFile(csvContent: string, filename: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportToCsv(csvContent: string, filename: string): void {
  downloadCsvFile(csvContent, filename);
}
