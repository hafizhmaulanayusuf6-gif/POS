import { formatJakartaDateTime } from '@/lib/format';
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

export function buildSalesReportCsv(transactions: TransactionRecord[]): string {
  const header = formatCsvRow([
    'Nomor Invoice',
    'Tanggal & Waktu (WIB)',
    'Kasir',
    'Pelanggan',
    'Jumlah Item',
    'Total Belanja (Rp)',
    'Uang Diterima (Rp)',
    'Kembalian (Rp)',
  ]);

  const rows = transactions.map((tx) =>
    formatCsvRow([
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

  // Prefix UTF-8 BOM so Windows Excel opens Indonesian characters cleanly.
  return `\uFEFF${[header, ...rows].join('\r\n')}`;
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
