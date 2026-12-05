import type { Workbook, Worksheet } from 'exceljs';
import { formatJakartaDateTime } from '@/lib/format';
import type {
  MemberReportSummary,
  ProductReportSummary,
  SalesReportSummary,
} from '@/services/reportService';

const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;
const IDR_NUM_FORMAT = '"Rp"#,##0';
const INT_NUM_FORMAT = '#,##0';

const HEADER_FILL = {
  type: 'pattern' as const,
  pattern: 'solid' as const,
  fgColor: { argb: 'FF183B32' },
};

const TOTAL_FILL = {
  type: 'pattern' as const,
  pattern: 'solid' as const,
  fgColor: { argb: 'FFE8F2EE' },
};

const SUBTLE_BORDER = {
  top: { style: 'thin' as const, color: { argb: 'FFE2DFD7' } },
  left: { style: 'thin' as const, color: { argb: 'FFE2DFD7' } },
  bottom: { style: 'thin' as const, color: { argb: 'FFE2DFD7' } },
  right: { style: 'thin' as const, color: { argb: 'FFE2DFD7' } },
};

/**
 * Neutralizes spreadsheet formula injection on user-authored text values.
 */
export function sanitizeExcelText(value: string): string {
  const clean = value.replace(/\r\n/g, ' ').replace(/[\r\n]/g, ' ');
  return FORMULA_PREFIX_REGEX.test(clean) ? `'${clean}` : clean;
}

export function buildSalesExcelFilename(startDate: string, endDate: string): string {
  return startDate === endDate
    ? `laporan-penjualan-${startDate}.xlsx`
    : `laporan-penjualan-${startDate}-sd-${endDate}.xlsx`;
}

export function buildProductExcelFilename(dateWib: string): string {
  return `laporan-produk-${dateWib}.xlsx`;
}

export function buildMemberExcelFilename(startDate: string, endDate: string): string {
  return startDate === endDate
    ? `laporan-member-${startDate}.xlsx`
    : `laporan-member-${startDate}-sd-${endDate}.xlsx`;
}

function toArrayBuffer(data: unknown): ArrayBuffer {
  if (data instanceof ArrayBuffer) {
    return data;
  }
  if (ArrayBuffer.isView(data)) {
    const copy = new Uint8Array(data.byteLength);
    copy.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    return copy.buffer;
  }
  throw new Error('Gagal mengonversi buffer file Excel.');
}

async function createWorkbook(): Promise<Workbook> {
  const mod = await import('exceljs');
  const excelModule = (mod.default ?? mod) as typeof import('exceljs');
  const wb = new excelModule.Workbook();
  wb.creator = 'ZieMarket POS';
  wb.created = new Date();
  return wb;
}

function setupSheetPrint(sheet: Worksheet): void {
  sheet.pageSetup = {
    paperSize: 9, // A4
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
  };
}

function writeMetadataHeader(
  sheet: Worksheet,
  title: string,
  periodLabel: string,
  filterLabel: string,
  exportedAt: Date,
  colCount: number,
): void {
  sheet.addRow([title]);
  sheet.mergeCells(1, 1, 1, colCount);
  const titleRow = sheet.getRow(1);
  titleRow.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF183B32' } };
  titleRow.height = 24;

  sheet.addRow([`Periode: ${sanitizeExcelText(periodLabel)}`]);
  sheet.mergeCells(2, 1, 2, colCount);
  sheet.getRow(2).font = { name: 'Calibri', size: 10, color: { argb: 'FF555C57' } };

  sheet.addRow([`Filter Aktif: ${sanitizeExcelText(filterLabel)}`]);
  sheet.mergeCells(3, 1, 3, colCount);
  sheet.getRow(3).font = { name: 'Calibri', size: 10, color: { argb: 'FF555C57' } };

  sheet.addRow([`Waktu Ekspor: ${formatJakartaDateTime(exportedAt)} WIB`]);
  sheet.mergeCells(4, 1, 4, colCount);
  sheet.getRow(4).font = { name: 'Calibri', size: 10, color: { argb: 'FF555C57' } };

  sheet.addRow([]); // Row 5 blank separator before row 6 header.
}

function styleTableHeader(sheet: Worksheet, headerRowNumber: number, colCount: number): void {
  const row = sheet.getRow(headerRowNumber);
  row.height = 22;
  for (let col = 1; col <= colCount; col += 1) {
    const cell = row.getCell(col);
    cell.fill = HEADER_FILL;
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = SUBTLE_BORDER;
  }

  sheet.views = [{ state: 'frozen', ySplit: headerRowNumber }];
  sheet.autoFilter = {
    from: { row: headerRowNumber, column: 1 },
    to: { row: headerRowNumber, column: colCount },
  };
}

function styleDataRow(sheet: Worksheet, rowNumber: number, colCount: number): void {
  const row = sheet.getRow(rowNumber);
  for (let col = 1; col <= colCount; col += 1) {
    const cell = row.getCell(col);
    cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1C1F1D' } };
    cell.border = SUBTLE_BORDER;
    cell.alignment = { vertical: 'middle' };
  }
}

function styleTotalRow(sheet: Worksheet, rowNumber: number, colCount: number): void {
  const row = sheet.getRow(rowNumber);
  row.height = 22;
  for (let col = 1; col <= colCount; col += 1) {
    const cell = row.getCell(col);
    cell.fill = TOTAL_FILL;
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF183B32' } };
    cell.border = SUBTLE_BORDER;
    cell.alignment = { vertical: 'middle' };
  }
}

export async function buildSalesReportWorkbookBuffer(
  report: SalesReportSummary,
  options: { filterSummary?: string; exportedAt?: Date } = {},
): Promise<ArrayBuffer> {
  const wb = await createWorkbook();
  const exportedAt = options.exportedAt ?? new Date();
  const periodLabel = `${report.range.startDate} s.d. ${report.range.endDate} (WIB)`;
  const filterLabel = options.filterSummary ?? 'Semua transaksi dalam periode';

  // Sheet 1: Ringkasan & Produk Terlaris
  const summarySheet = wb.addWorksheet('Ringkasan');
  setupSheetPrint(summarySheet);
  summarySheet.columns = [
    { width: 34 },
    { width: 22 },
    { width: 24 },
  ];
  writeMetadataHeader(
    summarySheet,
    'ZieMarket - Ringkasan Laporan Penjualan',
    periodLabel,
    filterLabel,
    exportedAt,
    3,
  );

  summarySheet.addRow(['Metrik', 'Nilai', 'Keterangan']);
  styleTableHeader(summarySheet, 6, 3);

  const summaryRows: Array<[string, number, string, string]> = [
    ['Total Omzet', report.totalRevenue, 'SUM(orders.total) snapshot transaksi', IDR_NUM_FORMAT],
    ['Jumlah Transaksi', report.totalTransactions, 'Transaksi berhasil tercatat', INT_NUM_FORMAT],
    [
      'Rata-rata Nilai Transaksi',
      report.averageTransactionValue,
      'Total omzet dibagi jumlah transaksi',
      IDR_NUM_FORMAT,
    ],
    ['Total Item Terjual', report.totalItemsSold, 'Akumulasi kuantitas snapshot', INT_NUM_FORMAT],
  ];

  for (const [label, val, note, numFmt] of summaryRows) {
    const r = summarySheet.addRow([label, val, note]);
    styleDataRow(summarySheet, r.number, 3);
    r.getCell(2).numFmt = numFmt;
    r.getCell(2).alignment = { horizontal: 'right', vertical: 'middle' };
  }

  summarySheet.addRow([]);
  const topHeaderRow = summarySheet.addRow([
    'Produk Terlaris (Snapshot)',
    'Unit Terjual',
    'Nilai Penjualan (Rp)',
  ]);
  for (let col = 1; col <= 3; col += 1) {
    const cell = topHeaderRow.getCell(col);
    cell.fill = HEADER_FILL;
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.border = SUBTLE_BORDER;
  }

  for (const item of report.topProducts) {
    const r = summarySheet.addRow([
      sanitizeExcelText(item.productName),
      item.totalQuantity,
      item.totalRevenue,
    ]);
    styleDataRow(summarySheet, r.number, 3);
    r.getCell(2).numFmt = INT_NUM_FORMAT;
    r.getCell(2).alignment = { horizontal: 'right', vertical: 'middle' };
    r.getCell(3).numFmt = IDR_NUM_FORMAT;
    r.getCell(3).alignment = { horizontal: 'right', vertical: 'middle' };
  }

  // Sheet 2: Detail Transaksi
  const detailSheet = wb.addWorksheet('Detail Transaksi');
  setupSheetPrint(detailSheet);
  detailSheet.columns = [
    { width: 22 },
    { width: 20 },
    { width: 22 },
    { width: 24 },
    { width: 14 },
    { width: 20 },
    { width: 20 },
    { width: 18 },
  ];

  writeMetadataHeader(
    detailSheet,
    'ZieMarket - Detail Transaksi Penjualan',
    periodLabel,
    filterLabel,
    exportedAt,
    8,
  );

  detailSheet.addRow([
    'Nomor Invoice',
    'Waktu (WIB)',
    'Kasir',
    'Pelanggan',
    'Jumlah Item',
    'Total Belanja (Rp)',
    'Uang Diterima (Rp)',
    'Kembalian (Rp)',
  ]);
  styleTableHeader(detailSheet, 6, 8);

  let sumPaid = 0;
  let sumChange = 0;
  for (const tx of report.transactions) {
    sumPaid += tx.paidAmount;
    sumChange += tx.changeAmount;
    const r = detailSheet.addRow([
      sanitizeExcelText(tx.invoiceNumber),
      formatJakartaDateTime(tx.createdAt),
      sanitizeExcelText(tx.cashierName),
      sanitizeExcelText(tx.memberName ?? 'Pembeli umum'),
      tx.totalUnits,
      tx.total,
      tx.paidAmount,
      tx.changeAmount,
    ]);
    styleDataRow(detailSheet, r.number, 8);
    r.getCell(5).numFmt = INT_NUM_FORMAT;
    r.getCell(5).alignment = { horizontal: 'right', vertical: 'middle' };
    for (const c of [6, 7, 8]) {
      r.getCell(c).numFmt = IDR_NUM_FORMAT;
      r.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
    }
  }

  const totalRow = detailSheet.addRow([
    'TOTAL',
    `${report.totalTransactions} transaksi`,
    '',
    '',
    report.totalItemsSold,
    report.totalRevenue,
    sumPaid,
    sumChange,
  ]);
  styleTotalRow(detailSheet, totalRow.number, 8);
  totalRow.getCell(5).numFmt = INT_NUM_FORMAT;
  totalRow.getCell(5).alignment = { horizontal: 'right', vertical: 'middle' };
  for (const c of [6, 7, 8]) {
    totalRow.getCell(c).numFmt = IDR_NUM_FORMAT;
    totalRow.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
  }

  return toArrayBuffer(await wb.xlsx.writeBuffer());
}

export async function buildProductReportWorkbookBuffer(
  report: ProductReportSummary,
  options: { filterSummary: string; dateWib: string; exportedAt?: Date },
): Promise<ArrayBuffer> {
  const wb = await createWorkbook();
  const exportedAt = options.exportedAt ?? new Date();
  const periodLabel = `Posisi stok per ${options.dateWib} (WIB)`;

  // Sheet 1: Ringkasan
  const summarySheet = wb.addWorksheet('Ringkasan');
  setupSheetPrint(summarySheet);
  summarySheet.columns = [{ width: 38 }, { width: 24 }, { width: 34 }];
  writeMetadataHeader(
    summarySheet,
    'ZieMarket - Ringkasan Laporan Produk & Persediaan',
    periodLabel,
    options.filterSummary,
    exportedAt,
    3,
  );

  summarySheet.addRow(['Metrik', 'Nilai', 'Keterangan']);
  styleTableHeader(summarySheet, 6, 3);

  const metrics: Array<[string, number, string, string]> = [
    ['Total Produk (Sesuai Filter)', report.totalProducts, 'Jumlah SKU/baris produk', INT_NUM_FORMAT],
    ['Produk Stok Tersedia', report.availableProducts, 'Stok > 0 unit', INT_NUM_FORMAT],
    ['Produk Stok Habis', report.outOfStockProducts, 'Stok = 0 unit', INT_NUM_FORMAT],
    ['Total Kategori Toko', report.totalCategories, 'Jumlah kategori terdaftar', INT_NUM_FORMAT],
    ['Total Unit Persediaan', report.totalStockUnits, 'Akumulasi stok produk', INT_NUM_FORMAT],
    [
      'Estimasi Nilai Persediaan (Harga Jual)',
      report.estimatedInventoryValue,
      'SUM(price * stock), bukan nilai modal',
      IDR_NUM_FORMAT,
    ],
  ];

  for (const [label, val, note, numFmt] of metrics) {
    const r = summarySheet.addRow([label, val, note]);
    styleDataRow(summarySheet, r.number, 3);
    r.getCell(2).numFmt = numFmt;
    r.getCell(2).alignment = { horizontal: 'right', vertical: 'middle' };
  }

  // Sheet 2: Detail Produk
  const detailSheet = wb.addWorksheet('Detail Produk');
  setupSheetPrint(detailSheet);
  detailSheet.columns = [
    { width: 32 },
    { width: 22 },
    { width: 18 },
    { width: 12 },
    { width: 24 },
    { width: 14 },
  ];

  writeMetadataHeader(
    detailSheet,
    'ZieMarket - Detail Laporan Produk & Persediaan',
    periodLabel,
    options.filterSummary,
    exportedAt,
    6,
  );

  detailSheet.addRow([
    'Nama Produk',
    'Kategori',
    'Harga Jual (Rp)',
    'Stok',
    'Estimasi Nilai Persediaan (Rp)',
    'Status Stok',
  ]);
  styleTableHeader(detailSheet, 6, 6);

  for (const item of report.items) {
    const r = detailSheet.addRow([
      sanitizeExcelText(item.name),
      sanitizeExcelText(item.categoryName),
      item.price,
      item.stock,
      item.estimatedInventoryValue,
      item.status === 'tersedia' ? 'Tersedia' : 'Habis',
    ]);
    styleDataRow(detailSheet, r.number, 6);
    r.getCell(3).numFmt = IDR_NUM_FORMAT;
    r.getCell(3).alignment = { horizontal: 'right', vertical: 'middle' };
    r.getCell(4).numFmt = INT_NUM_FORMAT;
    r.getCell(4).alignment = { horizontal: 'right', vertical: 'middle' };
    r.getCell(5).numFmt = IDR_NUM_FORMAT;
    r.getCell(5).alignment = { horizontal: 'right', vertical: 'middle' };
  }

  const totalRow = detailSheet.addRow([
    'TOTAL',
    `${report.totalProducts} produk`,
    '',
    report.totalStockUnits,
    report.estimatedInventoryValue,
    '',
  ]);
  styleTotalRow(detailSheet, totalRow.number, 6);
  totalRow.getCell(4).numFmt = INT_NUM_FORMAT;
  totalRow.getCell(4).alignment = { horizontal: 'right', vertical: 'middle' };
  totalRow.getCell(5).numFmt = IDR_NUM_FORMAT;
  totalRow.getCell(5).alignment = { horizontal: 'right', vertical: 'middle' };

  return toArrayBuffer(await wb.xlsx.writeBuffer());
}

export async function buildMemberReportWorkbookBuffer(
  report: MemberReportSummary,
  options: { filterSummary: string; exportedAt?: Date },
): Promise<ArrayBuffer> {
  const wb = await createWorkbook();
  const exportedAt = options.exportedAt ?? new Date();
  const periodLabel = `${report.range.startDate} s.d. ${report.range.endDate} (WIB)`;

  // Sheet 1: Ringkasan
  const summarySheet = wb.addWorksheet('Ringkasan');
  setupSheetPrint(summarySheet);
  summarySheet.columns = [{ width: 34 }, { width: 22 }, { width: 32 }];
  writeMetadataHeader(
    summarySheet,
    'ZieMarket - Ringkasan Laporan Member',
    periodLabel,
    options.filterSummary,
    exportedAt,
    3,
  );

  summarySheet.addRow(['Metrik', 'Nilai', 'Keterangan']);
  styleTableHeader(summarySheet, 6, 3);

  const metrics: Array<[string, number, string, string]> = [
    ['Total Member (Sesuai Filter)', report.totalMembers, 'Jumlah pelanggan pada filter', INT_NUM_FORMAT],
    ['Member Aktif', report.activeMembers, 'Status aktif', INT_NUM_FORMAT],
    ['Member Nonaktif', report.inactiveMembers, 'Status nonaktif', INT_NUM_FORMAT],
    [
      'Member Bertransaksi',
      report.membersWithTransactions,
      'Memiliki minimal 1 order di periode',
      INT_NUM_FORMAT,
    ],
    [
      'Total Transaksi Member',
      report.totalMemberTransactions,
      'Jumlah order member pada periode',
      INT_NUM_FORMAT,
    ],
    [
      'Total Nominal Belanja Member',
      report.totalMemberSpending,
      'Berdasarkan snapshot transaksi historis',
      IDR_NUM_FORMAT,
    ],
  ];

  for (const [label, val, note, numFmt] of metrics) {
    const r = summarySheet.addRow([label, val, note]);
    styleDataRow(summarySheet, r.number, 3);
    r.getCell(2).numFmt = numFmt;
    r.getCell(2).alignment = { horizontal: 'right', vertical: 'middle' };
  }

  // Sheet 2: Detail Member
  const detailSheet = wb.addWorksheet('Detail Member');
  setupSheetPrint(detailSheet);
  detailSheet.columns = [
    { width: 26 },
    { width: 18 },
    { width: 26 },
    { width: 12 },
    { width: 16 },
    { width: 22 },
    { width: 22 },
    { width: 20 },
  ];

  writeMetadataHeader(
    detailSheet,
    'ZieMarket - Detail Laporan Member',
    periodLabel,
    options.filterSummary,
    exportedAt,
    8,
  );

  detailSheet.addRow([
    'Nama Member',
    'Nomor Telepon',
    'Email',
    'Status',
    'Total Transaksi',
    'Total Belanja (Rp)',
    'Rata-rata Transaksi (Rp)',
    'Transaksi Terakhir (WIB)',
  ]);
  styleTableHeader(detailSheet, 6, 8);

  for (const member of report.items) {
    const r = detailSheet.addRow([
      sanitizeExcelText(member.name),
      sanitizeExcelText(member.phone),
      sanitizeExcelText(member.email),
      member.status === 'aktif' ? 'Aktif' : 'Nonaktif',
      member.totalTransactions,
      member.totalSpending,
      member.averageTransaction,
      member.lastTransactionAt ? formatJakartaDateTime(member.lastTransactionAt) : 'Belum ada',
    ]);
    styleDataRow(detailSheet, r.number, 8);
    r.getCell(5).numFmt = INT_NUM_FORMAT;
    r.getCell(5).alignment = { horizontal: 'right', vertical: 'middle' };
    r.getCell(6).numFmt = IDR_NUM_FORMAT;
    r.getCell(6).alignment = { horizontal: 'right', vertical: 'middle' };
    r.getCell(7).numFmt = IDR_NUM_FORMAT;
    r.getCell(7).alignment = { horizontal: 'right', vertical: 'middle' };
  }

  const totalAvg =
    report.totalMemberTransactions > 0
      ? Math.round(report.totalMemberSpending / report.totalMemberTransactions)
      : 0;
  const totalRow = detailSheet.addRow([
    'TOTAL',
    `${report.totalMembers} member`,
    '',
    '',
    report.totalMemberTransactions,
    report.totalMemberSpending,
    totalAvg,
    '',
  ]);
  styleTotalRow(detailSheet, totalRow.number, 8);
  totalRow.getCell(5).numFmt = INT_NUM_FORMAT;
  totalRow.getCell(5).alignment = { horizontal: 'right', vertical: 'middle' };
  totalRow.getCell(6).numFmt = IDR_NUM_FORMAT;
  totalRow.getCell(6).alignment = { horizontal: 'right', vertical: 'middle' };
  totalRow.getCell(7).numFmt = IDR_NUM_FORMAT;
  totalRow.getCell(7).alignment = { horizontal: 'right', vertical: 'middle' };

  return toArrayBuffer(await wb.xlsx.writeBuffer());
}

export function downloadXlsxBuffer(buffer: ArrayBuffer, filename: string): void {
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
