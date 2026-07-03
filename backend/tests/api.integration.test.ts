import request from 'supertest';
import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { createApp } from '../src/app';
import { addDays, today } from '../src/utils/dates';

function freshTestDb(): Database.Database {
  const db = new Database(':memory:');
  const schema = fs.readFileSync(path.join(__dirname, '../src/db/schema.sql'), 'utf-8');
  db.exec(schema);
  return db;
}

function seedTeam(db: Database.Database, team: string, count: number): string[] {
  const ids: string[] = [];
  const insert = db.prepare('INSERT INTO employees (id, name, team) VALUES (?, ?, ?)');
  for (let i = 0; i < count; i++) {
    const id = `${team}-${i}`;
    insert.run(id, `Person ${i}`, team);
    ids.push(id);
  }
  return ids;
}

describe('Leave request API (integration)', () => {
  test('submit -> approve happy path', async () => {
    const db = freshTestDb();
    const [empId] = seedTeam(db, 'Engineering', 5);
    const app = createApp(db);

    const submitRes = await request(app)
      .post('/api/leave-requests')
      .send({ employee_id: empId, start_date: '2026-07-06', end_date: '2026-07-07' });
    expect(submitRes.status).toBe(201);
    expect(submitRes.body.status).toBe('pending');

    const approveRes = await request(app).post(`/api/leave-requests/${submitRes.body.id}/approve`);
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.status).toBe('approved');
  });

  test('rejects submission for an unknown employee', async () => {
    const db = freshTestDb();
    const app = createApp(db);

    const res = await request(app)
      .post('/api/leave-requests')
      .send({ employee_id: 'ghost', start_date: '2026-07-06', end_date: '2026-07-07' });
    expect(res.status).toBe(404);
  });

  test('rejects submissions with a start date before today', async () => {
    const db = freshTestDb();
    const [empId] = seedTeam(db, 'Engineering', 3);
    const app = createApp(db);

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    const res = await request(app)
      .post('/api/leave-requests')
      .send({ employee_id: empId, start_date: yesterday, end_date: yesterday });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/today or later/i);
  });

  test('approval fails once the team cap would be breached', async () => {
    const db = freshTestDb();
    const ids = seedTeam(db, 'Operations', 4); // cap = 1
    const app = createApp(db);

    const r1 = await request(app)
      .post('/api/leave-requests')
      .send({ employee_id: ids[0], start_date: '2026-07-06', end_date: '2026-07-06' });
    await request(app).post(`/api/leave-requests/${r1.body.id}/approve`).expect(200);

    const r2 = await request(app)
      .post('/api/leave-requests')
      .send({ employee_id: ids[1], start_date: '2026-07-06', end_date: '2026-07-06' });
    expect(r2.status).toBe(201); // submission itself is allowed (pending)

    const approveR2 = await request(app).post(`/api/leave-requests/${r2.body.id}/approve`);
    expect(approveR2.status).toBe(409); // but approval is blocked by the cap
    expect(approveR2.body.error).toMatch(/30%|cap/i);
  });

  test('submission is rejected if it overlaps an approved request for the same employee', async () => {
    const db = freshTestDb();
    const ids = seedTeam(db, 'Finance', 5);
    const app = createApp(db);

    const r1 = await request(app)
      .post('/api/leave-requests')
      .send({ employee_id: ids[0], start_date: '2026-07-10', end_date: '2026-07-15' });
    await request(app).post(`/api/leave-requests/${r1.body.id}/approve`).expect(200);

    const r2 = await request(app)
      .post('/api/leave-requests')
      .send({ employee_id: ids[0], start_date: '2026-07-12', end_date: '2026-07-13' });
    expect(r2.status).toBe(409);
  });

  test('GET /api/leave-requests returns only approved requests by default', async () => {
    const db = freshTestDb();
    const ids = seedTeam(db, 'Engineering', 3);
    const app = createApp(db);

    const pending = await request(app)
      .post('/api/leave-requests')
      .send({ employee_id: ids[0], start_date: '2026-07-06', end_date: '2026-07-06' });
    expect(pending.status).toBe(201);

    const listRes = await request(app).get('/api/leave-requests');
    expect(listRes.status).toBe(200);
    expect(listRes.body.find((r: any) => r.id === pending.body.id)).toBeUndefined();
  });

  test('GET /api/leave-requests?status=pending returns pending requests', async () => {
    const db = freshTestDb();
    const ids = seedTeam(db, 'Engineering', 3);
    const app = createApp(db);

    const pending = await request(app)
      .post('/api/leave-requests')
      .send({ employee_id: ids[0], start_date: '2026-07-06', end_date: '2026-07-06' });
    expect(pending.status).toBe(201);

    const listRes = await request(app).get('/api/leave-requests?status=pending');
    expect(listRes.status).toBe(200);
    expect(listRes.body.find((r: any) => r.id === pending.body.id)).toBeDefined();
  });

  test('GET /api/leave-requests?status=pending includes approved requests beyond the next 30 days', async () => {
    const db = freshTestDb();
    const [empId] = seedTeam(db, 'Engineering', 3);
    const app = createApp(db);

    const futureStart = addDays(today(), 31);
    const futureEnd = addDays(today(), 32);

    const future = await request(app)
      .post('/api/leave-requests')
      .send({ employee_id: empId, start_date: futureStart, end_date: futureEnd });
    expect(future.status).toBe(201);

    const approveRes = await request(app).post(`/api/leave-requests/${future.body.id}/approve`);
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.status).toBe('approved');

    const listRes = await request(app).get('/api/leave-requests?status=pending');
    expect(listRes.status).toBe(200);
    const entry = listRes.body.find((r: any) => r.id === future.body.id);
    expect(entry).toBeDefined();
    expect(entry.status).toBe('approved');
  });
});
