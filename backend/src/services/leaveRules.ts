import Database from 'better-sqlite3';
import { workingDays, dateRange } from '../utils/dates';

export interface LeaveRequestRow {
  id: string;
  employee_id: string;
  start_date: string;
  end_date: string;
  status: 'pending' | 'approved' | 'rejected';
  reason: string | null;
  created_at: string;
  decided_at: string | null;
  decision_note: string | null;
}

export interface Employee {
  id: string;
  name: string;
  team: string;
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

/**
 * Returns the set of all public holiday dates as ISO strings.
 */
export function getHolidaySet(db: Database.Database): Set<string> {
  const rows = db.prepare('SELECT date FROM public_holidays').all() as { date: string }[];
  return new Set(rows.map((r) => r.date));
}

/**
 * Decision #1: cap = floor(0.3 * team size), minimum 1.
 * A team of 1-3 people therefore always allows exactly 1 person off;
 * a team of 4 allows 1 (floor(1.2)); a team of 10 allows 3.
 * See DECISIONS.md for the reasoning and the alternatives considered.
 */
export function teamLeaveCap(teamSize: number): number {
  return Math.max(1, Math.floor(teamSize * 0.3));
}

/**
 * Decision #5: an "overlap" only blocks against requests that are already
 * APPROVED for the same employee. Two PENDING requests for the same person
 * may coexist; the conflict is resolved when a manager approves one (at
 * which point approving the second would then fail this same check).
 */
export function hasApprovedOverlap(
  db: Database.Database,
  employeeId: string,
  startDate: string,
  endDate: string,
  excludeRequestId?: string
): boolean {
  const rows = db
    .prepare(
      `SELECT id, start_date, end_date FROM leave_requests
       WHERE employee_id = ? AND status = 'approved'
       AND id != COALESCE(?, '')
       AND start_date <= ? AND end_date >= ?`
    )
    .all(employeeId, excludeRequestId ?? null, endDate, startDate) as { id: string }[];
  return rows.length > 0;
}

/**
 * Decision #2: the 30% cap is evaluated PER WORKING DAY, not over the whole
 * range. A 5-day request is really 5 independent day-checks. This means a
 * request can be valid for some days and invalid for others — we reject the
 * whole request if ANY working day in the range would breach the cap, since
 * a partially-approved single request isn't a sensible product behaviour.
 *
 * Weekend days and public holidays inside the range are skipped entirely:
 * they never count toward the cap (Decision #3 and #4).
 */
export function wouldBreachTeamCap(
  db: Database.Database,
  team: string,
  startDate: string,
  endDate: string,
  excludeRequestId?: string
): { breaches: boolean; offendingDate?: string; teamSize?: number; cap?: number } {
  const teamMembers = db.prepare('SELECT id FROM employees WHERE team = ?').all(team) as {
    id: string;
  }[];
  const teamSize = teamMembers.length;
  const cap = teamLeaveCap(teamSize);
  const holidaySet = getHolidaySet(db);

  const daysToCheck = workingDays(startDate, endDate, holidaySet);
  if (daysToCheck.length === 0) {
    // Entire request is weekends/holidays only — nothing to cap.
    return { breaches: false };
  }

  // Pull every APPROVED request for this team that could overlap our range.
  const approvedTeamRequests = db
    .prepare(
      `SELECT lr.start_date, lr.end_date FROM leave_requests lr
       JOIN employees e ON e.id = lr.employee_id
       WHERE e.team = ? AND lr.status = 'approved'
       AND lr.id != COALESCE(?, '')
       AND lr.start_date <= ? AND lr.end_date >= ?`
    )
    .all(team, excludeRequestId ?? null, endDate, startDate) as {
    start_date: string;
    end_date: string;
  }[];

  for (const day of daysToCheck) {
    const onLeaveCount = approvedTeamRequests.filter((r) =>
      dateRange(r.start_date, r.end_date).includes(day)
    ).length;
    // +1 to simulate this request also being approved for that day.
    if (onLeaveCount + 1 > cap) {
      return { breaches: true, offendingDate: day, teamSize, cap };
    }
  }

  return { breaches: false, teamSize, cap };
}

/**
 * Full validation run for creating or approving a leave request.
 * Throws ValidationError with a human-readable reason on failure.
 */
export function validateLeaveRequest(
  db: Database.Database,
  employee: Employee,
  startDate: string,
  endDate: string,
  excludeRequestId?: string
): void {
  if (parseDateOrThrow(startDate) > parseDateOrThrow(endDate)) {
    throw new ValidationError('start_date must be on or before end_date.');
  }

  if (hasApprovedOverlap(db, employee.id, startDate, endDate, excludeRequestId)) {
    throw new ValidationError(
      `This request overlaps an existing APPROVED leave request for ${employee.name}.`
    );
  }

  const capCheck = wouldBreachTeamCap(db, employee.team, startDate, endDate, excludeRequestId);
  if (capCheck.breaches) {
    throw new ValidationError(
      `Approving this would put more than ${capCheck.cap}/${capCheck.teamSize} of team ` +
        `"${employee.team}" on leave on ${capCheck.offendingDate} (the 30% cap).`
    );
  }
}

function parseDateOrThrow(dateStr: string): Date {
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) {
    throw new ValidationError(`Invalid date: ${dateStr}`);
  }
  return date;
}
