const JAKARTA_TZ = 'Asia/Jakarta';

const ymdFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: JAKARTA_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const dayShortFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: JAKARTA_TZ,
  weekday: 'short',
});

const shortDateFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: JAKARTA_TZ,
  day: '2-digit',
  month: 'short',
});

const fullDateFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: JAKARTA_TZ,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

export type ReportPeriodPreset = 'today' | 'last7days' | 'thisMonth' | 'custom';

export interface JakartaDateRange {
  startDate: string; // YYYY-MM-DD in Asia/Jakarta
  endDate: string; // YYYY-MM-DD in Asia/Jakarta (inclusive)
  startUtcIso: string; // inclusive lower bound
  endExclusiveUtcIso: string; // exclusive upper bound (next day 00:00:00+07:00)
}

export function getJakartaDateKey(date: Date | string): string {
  const parsed = typeof date === 'string' ? new Date(date) : date;
  return ymdFormatter.format(parsed);
}

export function addDaysToYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const year = utc.getUTCFullYear();
  const month = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const day = String(utc.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function jakartaDateBoundsToUtcIso(
  startYmd: string,
  endYmd: string,
): { startUtcIso: string; endExclusiveUtcIso: string } {
  const startUtcIso = new Date(`${startYmd}T00:00:00+07:00`).toISOString();
  const nextAfterEnd = addDaysToYmd(endYmd, 1);
  const endExclusiveUtcIso = new Date(`${nextAfterEnd}T00:00:00+07:00`).toISOString();
  return { startUtcIso, endExclusiveUtcIso };
}

export function resolveJakartaPeriod(
  preset: ReportPeriodPreset,
  custom?: { startDate?: string; endDate?: string },
  now: Date = new Date(),
): JakartaDateRange {
  const today = getJakartaDateKey(now);
  let startDate = today;
  let endDate = today;

  if (preset === 'last7days') {
    startDate = addDaysToYmd(today, -6);
    endDate = today;
  } else if (preset === 'thisMonth') {
    startDate = `${today.slice(0, 7)}-01`;
    endDate = today;
  } else if (preset === 'custom') {
    startDate = custom?.startDate && /^\d{4}-\d{2}-\d{2}$/.test(custom.startDate) ? custom.startDate : today;
    endDate = custom?.endDate && /^\d{4}-\d{2}-\d{2}$/.test(custom.endDate) ? custom.endDate : startDate;
    if (startDate > endDate) {
      const tmp = startDate;
      startDate = endDate;
      endDate = tmp;
    }
  }

  const { startUtcIso, endExclusiveUtcIso } = jakartaDateBoundsToUtcIso(startDate, endDate);
  return { startDate, endDate, startUtcIso, endExclusiveUtcIso };
}

export function enumerateYmdDates(startYmd: string, endYmd: string): string[] {
  const result: string[] = [];
  if (startYmd > endYmd) return result;

  let current = startYmd;
  // Cap at 366 days defensively to avoid accidental infinite loops on bad inputs.
  for (let i = 0; i < 366; i += 1) {
    result.push(current);
    if (current === endYmd) break;
    current = addDaysToYmd(current, 1);
  }
  return result;
}

export function formatYmdLabels(ymd: string): {
  dayLabel: string;
  shortDate: string;
  fullDate: string;
} {
  const middayWib = new Date(`${ymd}T12:00:00+07:00`);
  return {
    dayLabel: dayShortFormatter.format(middayWib),
    shortDate: shortDateFormatter.format(middayWib),
    fullDate: fullDateFormatter.format(middayWib),
  };
}
