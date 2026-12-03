import { describe, expect, it } from 'vitest';
import { formatCompactIdr, formatIdr, formatJakartaDateTime, formatNumber } from '@/lib/format';
import { PREVIEW_DASHBOARD_DATA } from '@/features/dashboard/previewData';

describe('Indonesian locale formatters', () => {
  it('formats IDR currency without decimals', () => {
    expect(formatIdr(685_000).replace(/\u00a0/g, ' ')).toBe('Rp 685.000');
    expect(formatIdr(0).replace(/\u00a0/g, ' ')).toBe('Rp 0');
  });

  it('formats compact axis labels matching Laravel DashboardController rules', () => {
    expect(formatCompactIdr(1_500_000)).toBe('1,5 jt');
    expect(formatCompactIdr(1_000_000)).toBe('1 jt');
    expect(formatCompactIdr(750_000)).toBe('750 rb');
    expect(formatCompactIdr(500)).toBe('500');
  });

  it('formats integer counts with Indonesian thousand separators', () => {
    expect(formatNumber(12_450)).toBe('12.450');
  });

  it('formats timestamps in Asia/Jakarta timezone', () => {
    expect(formatJakartaDateTime('2026-12-03T08:18:00Z')).toBe('03/12/2026 15:18');
  });
});

describe('Phase 1 dashboard preview data integrity', () => {
  it('keeps todaySales equal to sum of today sample orders and final 7-day point', () => {
    const ordersSum = PREVIEW_DASHBOARD_DATA.recentOrders.reduce((sum, o) => sum + o.total, 0);
    const lastDayTotal =
      PREVIEW_DASHBOARD_DATA.dailySales[PREVIEW_DASHBOARD_DATA.dailySales.length - 1].total;

    expect(PREVIEW_DASHBOARD_DATA.todaySales).toBe(ordersSum);
    expect(PREVIEW_DASHBOARD_DATA.todaySales).toBe(lastDayTotal);
  });

  it('keeps every order line subtotal and paidAmount mathematically valid', () => {
    for (const order of PREVIEW_DASHBOARD_DATA.recentOrders) {
      const itemsSum = order.items.reduce((sum, item) => {
        expect(item.subtotal).toBe(item.price * item.quantity);
        return sum + item.subtotal;
      }, 0);
      expect(order.total).toBe(itemsSum);
      expect(order.paidAmount).toBeGreaterThanOrEqual(order.total);
    }
  });
});
