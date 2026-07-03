<<<<<<< HEAD
# Team Leave Scheduler

A small internal tool for a manager to view approved leave for the next
30 days, submit new leave requests from today onward, and approve or reject
pending requests.

See **DECISIONS.md** for how the ambiguous business rule was interpreted,
and **AI_USAGE.md** for how AI tooling was used to build this.

## Stack

- **Backend:** Node.js + TypeScript + Express
- **Database:** SQLite (via `better-sqlite3`)
- **Frontend:** Plain HTML/CSS/JS (no framework — function over form, per
  the brief's explicit "do not build a polished UI" instruction)
- **Tests:** Jest + Supertest

> The brief's preferred stack was C#/.NET; this was built in Node/TypeScript
> instead per "use what you are strongest in." Everything else (SQL
> database, REST API, seeded test data, rule tests) follows the brief as
> specified.

## Project structure

```
leave-scheduler/
├── backend/
│   ├── src/
│   │   ├── index.ts              # server entry point
│   │   ├── app.ts                # Express app factory (testable, no listen())
│   │   ├── db/
│   │   │   ├── schema.sql        # table definitions
│   │   │   ├── connection.ts     # SQLite connection + schema bootstrap
│   │   │   └── seed.ts           # loads data/employees.csv + public_holidays.json
│   │   ├── routes/
│   │   │   ├── leaveRequests.ts  # POST submit/approve/reject, GET list
│   │   │   └── employees.ts      # GET employees, GET public holidays
│   │   ├── services/
│   │   │   └── leaveRules.ts     # the 30% cap + overlap rule engine
│   │   └── utils/
│   │       └── dates.ts          # working-day / weekend / holiday date math
│   ├── tests/
│   │   ├── leaveRules.cap.test.ts       # unit tests for the 30% rule
│   │   ├── leaveRules.overlap.test.ts   # unit tests for the overlap rule
│   │   └── api.integration.test.ts      # full HTTP-layer integration tests
│   ├── package.json
│   ├── tsconfig.json
│   └── jest.config.js
├── frontend/
│   ├── index.html      # one screen: submit form + 30-day request list
│   ├── app.js           # fetch calls to the API, render table, approve/reject
│   └── styles.css
├── data/
│   ├── employees.csv          # 15 employees across Engineering/Operations/Finance
│   └── public_holidays.json   # holidays for the next ~60 days
├── DECISIONS.md
├── AI_USAGE.md
└── README.md   (this file)
```

## Running it

```bash
cd backend
npm install
npm run seed     # loads ../data/employees.csv and public_holidays.json into SQLite
npm run build
npm start
```

Then open **http://localhost:3001** — the backend serves the frontend
statically from the same port, so there's nothing separate to run for the
UI.

For active development with auto-reload:

```bash
npm run dev
```

### Running the tests

```bash
cd backend
npm install
npm test
```

This runs the unit tests for both rules (`leaveRules.cap.test.ts`,
`leaveRules.overlap.test.ts`) plus the full-stack API integration tests
(`api.integration.test.ts`), each using an isolated in-memory SQLite
database so tests don't interfere with each other or with your seeded
`leave_scheduler.db`.

> **Note on this build environment:** the sandbox this repo was built in
> has no outbound network access, so `npm install` could not actually be
> run here and the Jest suite has not been executed against the real
> dependencies in this environment. The core date/cap logic was instead
> extracted into dependency-free files and verified directly with Node
> against hand-calculated expected values (see AI_USAGE.md for the
> specifics). Run `npm install && npm test` as the first step after
> cloning — the tests are written and ready to run, just not yet
> confirmed green by an actual CI/test run.

## API

| Method | Path                              | Description                                  |
|--------|-----------------------------------|-----------------------------------------------|
| GET    | `/api/employees`                  | List all employees                            |
| GET    | `/api/public-holidays`            | List all public holidays                      |
| GET    | `/api/leave-requests?days=30`     | List approved requests in the next N days (default 30) |
| GET    | `/api/leave-requests?days=30&status=pending` | List pending requests in the next N days |
| POST   | `/api/leave-requests`             | Submit a new leave request                    |
| POST   | `/api/leave-requests/:id/approve` | Approve a pending request                     |
| POST   | `/api/leave-requests/:id/reject`  | Reject a pending request                      |

`POST /api/leave-requests` body:
```json
{ "employee_id": "e01", "start_date": "2026-07-10", "end_date": "2026-07-12", "reason": "optional" }
```

## The business rule, in one paragraph

The 30% cap is checked **per working day** (weekends and public holidays
never count), with `cap = max(1, floor(0.3 × team_size))`, and is enforced
at **approval** time rather than submission time — a request can be
submitted (and sit pending) even if approving it immediately would breach
the cap. The overlap rule only blocks against an employee's existing
**approved** leave; two pending requests for the same person can coexist
until a manager acts on one of them. Requests may only start on or after
today. Full reasoning and alternatives considered are in DECISIONS.md.
=======
# Leave-scheduler
>>>>>>> b2379cd4df340345d45e5234959d5e4db5672332
