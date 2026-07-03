import express, { Express } from 'express';
import Database from 'better-sqlite3';
import path from 'path';
import { createLeaveRouter } from './routes/leaveRequests';
import { createEmployeeRouter } from './routes/employees';

export function createApp(db: Database.Database): Express {
  const app = express();
  app.use(express.json());

  app.use('/api', createLeaveRouter(db));
  app.use('/api', createEmployeeRouter(db));

  app.use(express.static(path.join(__dirname, '../../frontend')));

  app.get('/health', (_req, res) => res.json({ status: 'ok' }));

  return app;
}
