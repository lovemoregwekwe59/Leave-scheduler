/**
 * Date helpers for the leave scheduler.
 *
 * All dates are handled as ISO strings ("YYYY-MM-DD") and parsed as UTC to
 * avoid local-timezone drift when doing day arithmetic (see DECISIONS.md).
 */

export function parseISO(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function toISO(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function isWeekend(dateStr: string): boolean {
  const day = parseISO(dateStr).getUTCDay();
  return day === 0 || day === 6; // Sunday = 0, Saturday = 6
}

/** Inclusive list of every calendar date between start and end. */
export function dateRange(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  let current = parseISO(startDate);
  const end = parseISO(endDate);
  while (current.getTime() <= end.getTime()) {
    dates.push(toISO(current));
    current = new Date(current.getTime() + 24 * 60 * 60 * 1000);
  }
  return dates;
}

/**
 * Working days within a range: excludes weekends AND public holidays.
 * This is the set of dates that actually count against the 30% cap and the
 * employee's leave balance (see DECISIONS.md, decision #2 and #3).
 */
export function workingDays(startDate: string, endDate: string, holidaySet: Set<string>): string[] {
  return dateRange(startDate, endDate).filter((d) => !isWeekend(d) && !holidaySet.has(d));
}

export function today(): string {
  return toISO(new Date());
}

export function addDays(dateStr: string, days: number): string {
  const d = parseISO(dateStr);
  return toISO(new Date(d.getTime() + days * 24 * 60 * 60 * 1000));
}
