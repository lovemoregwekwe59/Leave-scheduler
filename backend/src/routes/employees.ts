import { Router, Request, Response } from 'express';
import Database from 'better-sqlite3';

export function createEmployeeRouter(db: Database.Database): Router {
  const router = Router();

  router.get('/employees', (_req: Request, res: Response) => {
    const rows = db.prepare('SELECT id, name, team FROM employees ORDER BY team, name').all();
    res.json(rows);
  });

  router.get('/public-holidays', (_req: Request, res: Response) => {
    const rows = db.prepare('SELECT date, name FROM public_holidays ORDER BY date').all();
    res.json(rows);
  });

  return router;
}
