import { formatNumber } from '@/lib/format';
import type {
  MemberReportSummary,
  ProductReportSummary,
  SalesReportSummary,
} from '@/services/reportService';

const JAKARTA_TZ = 'Asia/Jakarta';

const indonesianDateFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: JAKARTA_TZ,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const indonesianDayMonthFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: JAKARTA_TZ,
  day: 'numeric',
  month: 'long',
});

const FOOTER_LINE = '*ZIEMARKET - POS & MANAJEMEN TOKO*';

export function formatWhatsappIdr(amount: number): string {
  const rounded = Math.round(amount);
  if (rounded < 0) {
    return `-Rp ${formatNumber(Math.abs(rounded))}`;
  }
  return `Rp ${formatNumber(rounded)}`;
}

export function formatIndonesianDateWib(date: Date | string): string {
  const parsed = typeof date === 'string' ? new Date(date) : date;
  return indonesianDateFormatter.format(parsed);
}

function parseYmdMiddayWib(ymd: string): Date {
  return new Date(`${ymd}T12:00:00+07:00`);
}

export function formatIndonesianPeriod(startDateYmd: string, endDateYmd: string): string {
  const start = parseYmdMiddayWib(startDateYmd);
  const end = parseYmdMiddayWib(endDateYmd);

  if (startDateYmd === endDateYmd) {
    return indonesianDateFormatter.format(start);
  }

  const [sy, sm, sd] = startDateYmd.split('-');
  const [ey, em] = endDateYmd.split('-');

  if (sy === ey && sm === em) {
    return `${Number(sd)}-${indonesianDateFormatter.format(end)}`;
  }

  if (sy === ey) {
    return `${indonesianDayMonthFormatter.format(start)} - ${indonesianDateFormatter.format(end)}`;
  }

  return `${indonesianDateFormatter.format(start)} - ${indonesianDateFormatter.format(end)}`;
}

function cleanSingleLine(value: string): string {
  return value.replace(/\r\n/g, ' ').replace(/[\r\n]+/g, ' ').trim();
}

export function formatSalesReportForWhatsapp(
  report: SalesReportSummary,
  options: { filterSummary?: string; exportedAt?: Date } = {},
): string {
  const exportedAt = options.exportedAt ?? new Date();
  const lines: string[] = [
    '*LAPORAN PENJUALAN ZIEMARKET*',
    '',
    `Periode: ${formatIndonesianPeriod(report.range.startDate, report.range.endDate)}`,
    `Tanggal dibuat: ${formatIndonesianDateWib(exportedAt)}`,
  ];

  if (options.filterSummary) {
    lines.push(`Filter: ${cleanSingleLine(options.filterSummary)}`);
  }

  lines.push(
    '',
    '*RINGKASAN*',
    `Omzet: ${formatWhatsappIdr(report.totalRevenue)}`,
    `Jumlah transaksi: ${formatNumber(report.totalTransactions)}`,
    `Rata-rata transaksi: ${formatWhatsappIdr(report.averageTransactionValue)}`,
    `Total item terjual: ${formatNumber(report.totalItemsSold)}`,
    '',
    '*PRODUK TERLARIS*',
  );

  if (report.topProducts.length === 0) {
    lines.push('Belum ada produk terjual pada periode ini.');
  } else {
    report.topProducts.forEach((item, index) => {
      lines.push(
        `${index + 1}. ${cleanSingleLine(item.productName)}`,
        `   Terjual: ${formatNumber(item.totalQuantity)} unit`,
        `   Penjualan: ${formatWhatsappIdr(item.totalRevenue)}`,
      );
      if (index < report.topProducts.length - 1) {
        lines.push('');
      }
    });
  }

  lines.push('', FOOTER_LINE);
  return lines.join('\n');
}

export function formatProductReportForWhatsapp(
  report: ProductReportSummary,
  options: { filterSummary?: string; exportedAt?: Date } = {},
): string {
  const exportedAt = options.exportedAt ?? new Date();
  const lines: string[] = [
    '*LAPORAN PRODUK ZIEMARKET*',
    '',
    `Tanggal dibuat: ${formatIndonesianDateWib(exportedAt)}`,
  ];

  if (options.filterSummary) {
    lines.push(`Filter: ${cleanSingleLine(options.filterSummary)}`);
  }

  lines.push(
    '',
    '*RINGKASAN*',
    `Total produk: ${formatNumber(report.totalProducts)}`,
    `Stok tersedia: ${formatNumber(report.availableProducts)}`,
    `Stok habis: ${formatNumber(report.outOfStockProducts)}`,
    `Total kategori: ${formatNumber(report.totalCategories)}`,
    `Estimasi nilai persediaan (harga jual): ${formatWhatsappIdr(report.estimatedInventoryValue)}`,
    '',
    '*DAFTAR PRODUK*',
  );

  if (report.items.length === 0) {
    lines.push('Tidak ada produk pada filter aktif.');
  } else {
    report.items.forEach((item, index) => {
      lines.push(
        `${index + 1}. ${cleanSingleLine(item.name)}`,
        `   Kategori: ${cleanSingleLine(item.categoryName)}`,
        `   Harga: ${formatWhatsappIdr(item.price)}`,
        `   Stok: ${formatNumber(item.stock)}`,
      );
      if (item.stock > 0) {
        lines.push(`   Nilai persediaan: ${formatWhatsappIdr(item.estimatedInventoryValue)}`);
      } else {
        lines.push('   Status: Habis');
      }
      if (index < report.items.length - 1) {
        lines.push('');
      }
    });
  }

  lines.push('', FOOTER_LINE);
  return lines.join('\n');
}

export function formatMemberReportForWhatsapp(
  report: MemberReportSummary,
  options: { filterSummary?: string; exportedAt?: Date } = {},
): string {
  const exportedAt = options.exportedAt ?? new Date();
  const lines: string[] = [
    '*LAPORAN MEMBER ZIEMARKET*',
    '',
    `Periode: ${formatIndonesianPeriod(report.range.startDate, report.range.endDate)}`,
    `Tanggal dibuat: ${formatIndonesianDateWib(exportedAt)}`,
  ];

  if (options.filterSummary) {
    lines.push(`Filter: ${cleanSingleLine(options.filterSummary)}`);
  }

  lines.push(
    '',
    '*RINGKASAN*',
    `Total member: ${formatNumber(report.totalMembers)}`,
    `Member aktif: ${formatNumber(report.activeMembers)}`,
    `Member nonaktif: ${formatNumber(report.inactiveMembers)}`,
    `Member bertransaksi: ${formatNumber(report.membersWithTransactions)}`,
    `Total transaksi member: ${formatNumber(report.totalMemberTransactions)}`,
    `Total belanja: ${formatWhatsappIdr(report.totalMemberSpending)}`,
    '',
    '*DAFTAR MEMBER*',
  );

  if (report.items.length === 0) {
    lines.push('Tidak ada member pada filter aktif.');
  } else {
    report.items.forEach((member, index) => {
      const statusLabel = member.status === 'aktif' ? 'Aktif' : 'Nonaktif';
      lines.push(
        `${index + 1}. ${cleanSingleLine(member.name)} (${statusLabel})`,
        `   Telepon: ${cleanSingleLine(member.phone)}`,
        `   Transaksi: ${formatNumber(member.totalTransactions)}`,
        `   Total belanja: ${formatWhatsappIdr(member.totalSpending)}`,
      );
      if (member.totalTransactions > 0) {
        lines.push(`   Rata-rata transaksi: ${formatWhatsappIdr(member.averageTransaction)}`);
      }
      if (index < report.items.length - 1) {
        lines.push('');
      }
    });
  }

  lines.push('', FOOTER_LINE);
  return lines.join('\n');
}

export interface ClipboardCopyResult {
  ok: boolean;
  method: 'clipboard' | 'fallback' | 'none';
  error?: string;
}

/**
 * Copies report text via Clipboard API when available, falling back to
 * a temporary off-screen textarea + document.execCommand('copy').
 * Never claims success when both mechanisms fail.
 */
export async function copyReportToClipboard(text: string): Promise<ClipboardCopyResult> {
  if (!text) {
    return { ok: false, method: 'none', error: 'Tidak ada teks laporan untuk disalin.' };
  }

  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return { ok: true, method: 'clipboard' };
    } catch {
      // Fall through to legacy execCommand fallback when Clipboard API permission is denied.
    }
  }

  if (typeof document !== 'undefined' && document.body) {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';

    document.body.appendChild(textarea);
    try {
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, text.length);
      const copied = typeof document.execCommand === 'function' && document.execCommand('copy');
      if (copied) {
        return { ok: true, method: 'fallback' };
      }
    } catch {
      // Handled by final error return below.
    } finally {
      document.body.removeChild(textarea);
    }
  }

  return {
    ok: false,
    method: 'none',
    error: 'Browser menolak akses clipboard. Pastikan izin clipboard aktif lalu coba lagi.',
  };
}
