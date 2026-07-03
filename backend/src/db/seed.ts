/**
 * Loads data/employees.csv and data/public_holidays.json into the database.
 * Run with: npm run seed
 *
 * Idempotent: safe to re-run, uses INSERT OR REPLACE.
 */
import fs from 'fs';
import path from 'path';
import { createConnection } from './connection';

const DATA_DIR = path.join(__dirname, '../../../data');

function parseCsv(content: string): Record<string, string>[] {
  const lines = content.trim().split('\n');
  const headers = lines[0].split(',').map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const values = line.split(',').map((v) => v.trim());
    const row: Record<string, string> = {};
    headers.forEach((h, i) => (row[h] = values[i]));
    return row;
  });
}

function seed(): void {
  const db = createConnection();

  const employeesCsv = fs.readFileSync(path.join(DATA_DIR, 'employees.csv'), 'utf-8');
  const employees = parseCsv(employeesCsv);

  const insertEmployee = db.prepare(
    'INSERT OR REPLACE INTO employees (id, name, team) VALUES (?, ?, ?)'
  );
  const insertManyEmployees = db.transaction((rows: Record<string, string>[]) => {
    for (const row of rows) {
      insertEmployee.run(row.id, row.name, row.team);
    }
  });
  insertManyEmployees(employees);
  console.log(`Seeded ${employees.length} employees.`);

  const holidaysJson = fs.readFileSync(path.join(DATA_DIR, 'public_holidays.json'), 'utf-8');
  const holidays: { date: string; name: string }[] = JSON.parse(holidaysJson);

  const insertHoliday = db.prepare('INSERT OR REPLACE INTO public_holidays (date, name) VALUES (?, ?)');
  const insertManyHolidays = db.transaction((rows: { date: string; name: string }[]) => {
    for (const row of rows) {
      insertHoliday.run(row.date, row.name);
    }
  });
  insertManyHolidays(holidays);
  console.log(`Seeded ${holidays.length} public holidays.`);

  db.close();
}

seed();
