const JAKARTA_TZ = 'Asia/Jakarta';

const idrFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

const integerFormatter = new Intl.NumberFormat('id-ID', {
  maximumFractionDigits: 0,
});

const decimalFormatter = new Intl.NumberFormat('id-ID', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});

const jakartaFullDateFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: JAKARTA_TZ,
  weekday: 'long',
  day: '2-digit',
  month: 'long',
  year: 'numeric',
});

const jakartaDateTimeFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: JAKARTA_TZ,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function formatIdr(amount: number): string {
  return idrFormatter.format(Math.round(amount));
}

export function formatNumber(value: number): string {
  return integerFormatter.format(Math.round(value));
}

/**
 * Compact Indonesian axis label matching Laravel DashboardController::formatCompactNumber().
 */
export function formatCompactIdr(value: number): string {
  if (value >= 1_000_000) {
    return `${decimalFormatter.format(value / 1_000_000)} jt`;
  }
  if (value >= 1_000) {
    return `${decimalFormatter.format(value / 1_000)} rb`;
  }
  return formatNumber(value);
}

export function formatJakartaFullDate(date: Date | string): string {
  const parsed = typeof date === 'string' ? new Date(date) : date;
  return jakartaFullDateFormatter.format(parsed);
}

export function formatJakartaDateTime(date: Date | string): string {
  const parsed = typeof date === 'string' ? new Date(date) : date;
  return jakartaDateTimeFormatter.format(parsed).replace(', ', ' ').replace('.', ':');
}
