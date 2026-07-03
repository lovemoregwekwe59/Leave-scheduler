import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import Database from 'better-sqlite3';
import { validateLeaveRequest, ValidationError, hasApprovedOverlap, Employee } from '../services/leaveRules';
import { today, addDays } from '../utils/dates';

export function createLeaveRouter(db: Database.Database): Router {
  const router = Router();

  function getEmployee(employeeId: string): Employee | undefined {
    return db.prepare('SELECT id, name, team FROM employees WHERE id = ?').get(employeeId) as
      | Employee
      | undefined;
  }

  /**
   * POST /api/leave-requests
   * Submit a new leave request. Status starts as 'pending'.
   *
   * Decision: we only block on the OVERLAP rule at submission time (overlap
   * is unambiguous and cheap to check). We deliberately do NOT enforce the
   * 30% cap here — a request can be pending even if approving it right now
   * would breach the cap, because pending requests don't reserve a seat.
   * The cap is enforced at approval time instead. See DECISIONS.md.
   */
  router.post('/leave-requests', (req: Request, res: Response) => {
    const { employee_id, start_date, end_date, reason } = req.body;

    if (!employee_id || !start_date || !end_date) {
      return res.status(400).json({ error: 'employee_id, start_date, and end_date are required.' });
    }

    const employee = getEmployee(employee_id);
    if (!employee) {
      return res.status(404).json({ error: `Unknown employee_id: ${employee_id}` });
    }

    if (start_date > end_date) {
      return res.status(400).json({ error: 'start_date must be on or before end_date.' });
    }

    const todayDate = today();
    if (start_date < todayDate) {
      return res.status(400).json({ error: 'start_date must be today or later.' });
    }

    if (hasApprovedOverlap(db, employee_id, start_date, end_date)) {
      return res.status(409).json({
        error: `This request overlaps an existing approved leave request for ${employee.name}.`,
      });
    }

    const id = uuidv4();
    db.prepare(
      `INSERT INTO leave_requests (id, employee_id, start_date, end_date, status, reason)
       VALUES (?, ?, ?, ?, 'pending', ?)`
    ).run(id, employee_id, start_date, end_date, reason ?? null);

    const created = db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(id);
    return res.status(201).json(created);
  });

  /**
   * POST /api/leave-requests/:id/approve
   * Approves a pending request. Re-validates BOTH rules at the moment of
   * approval, because the world may have changed since the request was
   * submitted (other approvals may have filled the team's quota).
   */
  router.post('/leave-requests/:id/approve', (req: Request, res: Response) => {
    const request = db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(req.params.id) as
      | any
      | undefined;
    if (!request) return res.status(404).json({ error: 'Leave request not found.' });
    if (request.status !== 'pending') {
      return res.status(409).json({ error: `Request is already ${request.status}, not pending.` });
    }

    const employee = getEmployee(request.employee_id)!;

    try {
      validateLeaveRequest(db, employee, request.start_date, request.end_date, request.id);
    } catch (err) {
      if (err instanceof ValidationError) {
        return res.status(409).json({ error: err.message });
      }
      throw err;
    }

    db.prepare(
      `UPDATE leave_requests SET status = 'approved', decided_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`
    ).run(request.id);

    const updated = db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(request.id);
    return res.json(updated);
  });

  /**
   * POST /api/leave-requests/:id/reject
   * Rejects a pending request. Body may optionally include a decision_note.
   */
  router.post('/leave-requests/:id/reject', (req: Request, res: Response) => {
    const request = db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(req.params.id) as
      | any
      | undefined;
    if (!request) return res.status(404).json({ error: 'Leave request not found.' });
    if (request.status !== 'pending') {
      return res.status(409).json({ error: `Request is already ${request.status}, not pending.` });
    }

    const { decision_note } = req.body;
    db.prepare(
      `UPDATE leave_requests
       SET status = 'rejected', decided_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), decision_note = ?
       WHERE id = ?`
    ).run(decision_note ?? null, request.id);

    const updated = db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(request.id);
    return res.json(updated);
  });

  /**
   * GET /api/leave-requests?days=30
   * Lists all leave requests (any status) that fall within the next N days
   * (default 30), joined with employee name/team for display convenience.
   */
  router.get('/leave-requests', (req: Request, res: Response) => {
    const days = req.query.days ? parseInt(req.query.days as string, 10) : 30;
    const start = today();
    const end = addDays(start, days);
    const status = (req.query.status as string | undefined)?.trim().toLowerCase();

    const allowedStatuses = new Set(['pending', 'approved', 'rejected', 'all']);
    if (status && !allowedStatuses.has(status)) {
      return res.status(400).json({ error: 'Invalid status filter.' });
    }

    const conditions: string[] = [];
    const params: any[] = [];

    if (status === 'pending') {
      conditions.push('(lr.status = ? OR (lr.status = ? AND lr.start_date > ?))');
      params.push('pending', 'approved', end);
    } else {
      conditions.push('lr.start_date <= ?');
      params.push(end);
      conditions.push('lr.end_date >= ?');
      params.push(start);

      if (!status || status === 'approved') {
        conditions.push('lr.status = ?');
        params.push('approved');
      } else if (status !== 'all') {
        conditions.push('lr.status = ?');
        params.push(status);
      }
    }

    const rows = db
      .prepare(`
        SELECT lr.*, e.name AS employee_name, e.team AS team
        FROM leave_requests lr
        JOIN employees e ON e.id = lr.employee_id
        WHERE ${conditions.join(' AND ')}
        ORDER BY lr.start_date ASC
      `)
      .all(...params);

    return res.json(rows);
  });

  return router;
}
