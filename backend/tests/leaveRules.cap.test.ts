import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { wouldBreachTeamCap, teamLeaveCap } from '../src/services/leaveRules';

function freshTestDb(): Database.Database {
  const db = new Database(':memory:');
  const schema = fs.readFileSync(path.join(__dirname, '../src/db/schema.sql'), 'utf-8');
  db.exec(schema);
  return db;
}

function seedTeam(db: Database.Database, team: string, count: number): void {
  const insert = db.prepare('INSERT INTO employees (id, name, team) VALUES (?, ?, ?)');
  for (let i = 0; i < count; i++) {
    insert.run(`${team}-${i}`, `Person ${i}`, team);
  }
}

function approveLeave(
  db: Database.Database,
  employeeId: string,
  start: string,
  end: string
): void {
  db.prepare(
    `INSERT INTO leave_requests (id, employee_id, start_date, end_date, status)
     VALUES (?, ?, ?, ?, 'approved')`
  ).run(`req-${employeeId}-${start}`, employeeId, start, end);
}

describe('teamLeaveCap', () => {
  test('rounds down and floors at 1 minimum', () => {
    expect(teamLeaveCap(4)).toBe(1); // floor(1.2) = 1
    expect(teamLeaveCap(3)).toBe(1); // floor(0.9) = 0, but minimum 1 applies
    expect(teamLeaveCap(10)).toBe(3); // floor(3.0) = 3
    expect(teamLeaveCap(1)).toBe(1); // floor(0.3) = 0, minimum 1 applies
  });
});

describe('wouldBreachTeamCap — the 30% rule', () => {
  test('blocks a request that would push a team over its cap on a given day', () => {
    const db = freshTestDb();
    seedTeam(db, 'Engineering', 5); // cap = floor(1.5) = 1
    approveLeave(db, 'Engineering-0', '2026-07-06', '2026-07-06');

    const result = wouldBreachTeamCap(db, 'Engineering', '2026-07-06', '2026-07-06');
    expect(result.breaches).toBe(true);
    expect(result.offendingDate).toBe('2026-07-06');
  });

  test('allows a request that lands exactly on the cap boundary', () => {
    const db = freshTestDb();
    seedTeam(db, 'Operations', 10); // cap = floor(3.0) = 3
    approveLeave(db, 'Operations-0', '2026-07-06', '2026-07-06');
    approveLeave(db, 'Operations-1', '2026-07-06', '2026-07-06');

    // A 3rd person requesting the same day brings it to exactly 3/10 = 30%, which should be allowed
    const result = wouldBreachTeamCap(db, 'Operations', '2026-07-06', '2026-07-06');
    expect(result.breaches).toBe(false);
  });

  test('ignores weekends and public holidays when checking the cap', () => {
    const db = freshTestDb();
    seedTeam(db, 'Finance', 4); // cap = 1
    db.prepare("INSERT INTO public_holidays (date, name) VALUES ('2026-07-20', 'Test Holiday')").run();
    approveLeave(db, 'Finance-0', '2026-07-17', '2026-07-17'); // Friday, already 1 person off (at cap)

    // Request spans Fri(17, conflict day) -> Sat(18) -> Sun(19) -> Mon-holiday(20) -> Tue(21)
    // Only Friday and Tuesday are working days that count; Friday is already at cap.
    const result = wouldBreachTeamCap(db, 'Finance', '2026-07-17', '2026-07-21');
    expect(result.breaches).toBe(true);
    expect(result.offendingDate).toBe('2026-07-17');
  });

  test('a request entirely on weekends/holidays never breaches', () => {
    const db = freshTestDb();
    seedTeam(db, 'Finance', 4);
    db.prepare("INSERT INTO public_holidays (date, name) VALUES ('2026-07-20', 'Test Holiday')").run();
    // Sat(18) + Sun(19) + Mon-holiday(20) only
    const result = wouldBreachTeamCap(db, 'Finance', '2026-07-18', '2026-07-20');
    expect(result.breaches).toBe(false);
  });
});
