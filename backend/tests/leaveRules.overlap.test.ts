import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { hasApprovedOverlap } from '../src/services/leaveRules';

function freshTestDb(): Database.Database {
  const db = new Database(':memory:');
  const schema = fs.readFileSync(path.join(__dirname, '../src/db/schema.sql'), 'utf-8');
  db.exec(schema);
  db.prepare("INSERT INTO employees (id, name, team) VALUES ('e1', 'Test Person', 'Engineering')").run();
  return db;
}

function insertRequest(
  db: Database.Database,
  id: string,
  employeeId: string,
  start: string,
  end: string,
  status: 'pending' | 'approved' | 'rejected'
): void {
  db.prepare(
    `INSERT INTO leave_requests (id, employee_id, start_date, end_date, status) VALUES (?, ?, ?, ?, ?)`
  ).run(id, employeeId, start, end, status);
}

describe('hasApprovedOverlap — the overlap rule', () => {
  test('detects a direct overlap with an existing approved request', () => {
    const db = freshTestDb();
    insertRequest(db, 'r1', 'e1', '2026-07-10', '2026-07-15', 'approved');

    expect(hasApprovedOverlap(db, 'e1', '2026-07-12', '2026-07-13')).toBe(true);
  });

  test('detects a partial overlap (new request starts before, ends inside)', () => {
    const db = freshTestDb();
    insertRequest(db, 'r1', 'e1', '2026-07-10', '2026-07-15', 'approved');

    expect(hasApprovedOverlap(db, 'e1', '2026-07-05', '2026-07-11')).toBe(true);
  });

  test('allows a request that is adjacent but not overlapping', () => {
    const db = freshTestDb();
    insertRequest(db, 'r1', 'e1', '2026-07-10', '2026-07-15', 'approved');

    // Starts the day after the approved request ends — no overlap.
    expect(hasApprovedOverlap(db, 'e1', '2026-07-16', '2026-07-18')).toBe(false);
  });

  test('does NOT count a pending (not-yet-approved) request as a conflict', () => {
    const db = freshTestDb();
    insertRequest(db, 'r1', 'e1', '2026-07-10', '2026-07-15', 'pending');

    // Decision #5: pending requests don't block other pending/new requests.
    expect(hasApprovedOverlap(db, 'e1', '2026-07-12', '2026-07-13')).toBe(false);
  });

  test('does NOT count a rejected request as a conflict', () => {
    const db = freshTestDb();
    insertRequest(db, 'r1', 'e1', '2026-07-10', '2026-07-15', 'rejected');

    expect(hasApprovedOverlap(db, 'e1', '2026-07-12', '2026-07-13')).toBe(false);
  });

  test('excludeRequestId allows a request to be re-validated against itself during approval', () => {
    const db = freshTestDb();
    insertRequest(db, 'r1', 'e1', '2026-07-10', '2026-07-15', 'approved');

    // Without exclusion, r1 would "overlap itself".
    expect(hasApprovedOverlap(db, 'e1', '2026-07-10', '2026-07-15')).toBe(true);
    // With exclusion, it correctly ignores itself.
    expect(hasApprovedOverlap(db, 'e1', '2026-07-10', '2026-07-15', 'r1')).toBe(false);
  });
});
