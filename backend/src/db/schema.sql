-- Team Leave Scheduler schema
-- SQLite. See DECISIONS.md for the reasoning behind nullable approval fields
-- and why we store status as TEXT with a CHECK constraint instead of an enum table.

CREATE TABLE IF NOT EXISTS employees (
    id   TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    team TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public_holidays (
    date TEXT PRIMARY KEY,   -- ISO date, e.g. 2026-07-20
    name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS leave_requests (
    id            TEXT PRIMARY KEY,
    employee_id   TEXT NOT NULL REFERENCES employees(id),
    start_date    TEXT NOT NULL,  -- ISO date, inclusive
    end_date      TEXT NOT NULL,  -- ISO date, inclusive
    status        TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')) DEFAULT 'pending',
    reason        TEXT,
    created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    decided_at    TEXT,           -- set when approved/rejected
    decision_note TEXT            -- optional note from the manager, e.g. rejection reason
);

CREATE INDEX IF NOT EXISTS idx_leave_requests_employee ON leave_requests(employee_id);
CREATE INDEX IF NOT EXISTS idx_leave_requests_dates ON leave_requests(start_date, end_date);
