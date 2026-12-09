# Rollcall — Attendance Tracker

A responsive attendance app prototype for instructors and students. A teacher can open a class check-in, show a rotating QR code, and see student arrivals appear on the roster. Students can scan the QR code on supported phones or enter its six-digit fallback.

## Run the app

You only need **Node.js 22 or newer** and npm. From the project folder:

```bash
npm run setup   # installs server + client dependencies, creates and seeds the database
npm run dev     # starts the API (http://127.0.0.1:3000) and the web app (http://localhost:5173)
```

Open the local address printed by Vite (normally `http://localhost:5173`). Vite forwards every `/api/*` request to the API, so the browser only talks to one origin. You do not need Docker or a database server: data is stored in a SQLite file at `server/data/attendance.db`, and it survives restarts.

Prefer two terminals? Run `npm run dev` inside `server/` and `npm run dev` inside `client/`.

Click **Continue as a teacher** or **Continue as a student** on the sign-in page. No password is needed: you go straight in as the demo teacher (Dr. Amara Okafor) or the demo student (Alex Morgan). If the database is empty, the API fills it with the demo data on start-up. For the full flow, sign in as the teacher in one browser, start attendance, then sign in as Alex in a second browser or private window. Scan the QR code or enter the six-digit code shown beneath it. The teacher's roster refreshes automatically.

On the teacher's **Attendance** page, each student has a status selector (Present, Absent, Late, Excused) for the open session, or for the most recent one if none is open. A first mark saves straight away. Changing an existing status asks for a correction reason. The clock icon shows that record's audit history.

Camera check-in uses the browser's `BarcodeDetector` where available. It needs camera permission and a secure browser context; localhost qualifies during development. The six-digit code is the fallback.

## What is running locally

- **Client (`client/`):** React, TypeScript, Vite, and an installable responsive PWA.
- **API (`server/`):** Node.js + Express 5 REST service with validation (zod), role and course-ownership checks, and a central error handler.
- **Database:** SQLite through `better-sqlite3`, with versioned SQL migrations, constraints, and triggers that write an append-only attendance audit trail.
- **UI colors:** Butter Yellow `#F4D879`, Dark Cocoa `#382820`, and Electric Blue `#315CFF`.

The design reference is [Attendance Tracker Prototype in Figma](https://www.figma.com/make/PorOMg0hT9GjNiXGa06Z98/Attendance-Tracker-Prototype?t=HyRmVDl3OcgbmsN9-0).

Why SQLite, how the code is layered, the data model, and the trade-offs are documented in [docs/backend-architecture.md](docs/backend-architecture.md). The student home page still shows some sample values (for example its attendance percentage and schedule card). These are tracked in the product-completion workstream.

## Backend setup

### Configuration

The API reads environment variables. Every variable has a development default, so no `.env` file is needed locally.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` / `HOST` | `3000` / `127.0.0.1` | Where the API listens. Use `HOST=0.0.0.0` inside a container. |
| `DATABASE_FILE` | `server/data/attendance.db` | SQLite file. Put it on a persistent volume in deployments. |
| `NODE_ENV` | `development` | `production` blocks the seed and reset commands. `test` silences request logs. |
| `MIGRATE_ON_START` | `true` | Apply pending migrations when the API boots. |
| `CORS_ORIGINS` | *(empty)* | Comma-separated origins allowed to call the API cross-origin. Not needed with the Vite proxy. |
| `TOKEN_TTL_MINUTES` | `480` | Sign-in token lifetime. |
| `CHECK_IN_CODE_TTL_SECONDS` | `60` | How long a six-digit check-in code stays valid. |
| `LATE_AFTER_MINUTES` | `15` | Check-ins later than this after the session start are recorded as `Late` (`0` disables). |
| `SEED_PASSWORD` | `Demo123!` | Password given to seeded demo accounts (used only by `POST /auth/login`). |
| `DEMO_LOGIN` | `true` (`false` in production) | One-click passwordless sign-in for the demo teacher and student. |
| `SEED_ON_START` | `true` (`false` in production) | Insert the demo seed data on start-up when the database has no users. |
| `API_URL` *(client)* | `http://127.0.0.1:3000` | Where the Vite dev proxy forwards `/api`. |

### Migrations and seed data

Run these from `server/`:

```bash
npm run db:migrate   # apply pending migrations
npm run db:status    # list migrations and when they were applied
npm run db:seed      # migrate, then insert demo data (safe to run repeatedly)
npm run db:reset -- --yes   # delete the local database, then migrate and seed again
```

- Migrations are plain SQL files in `server/src/db/migrations/`, named `NNN_description.sql`. Each runs in a transaction and is recorded with a checksum in `schema_migrations`. If an applied migration is edited later, the API refuses to start, so **add a new file instead of changing an old one**.
- The seed uses fixed ids and `ON CONFLICT DO NOTHING` inside one transaction. Re-running it never duplicates rows or overwrites changes made in the app. It creates two teachers (`teacher@attendance.local`, `lena@attendance.local`), eight students (`alex@`, `jamie@`, `sam@`, `taylor@`, `jordan@`, `casey@`, `morgan@` and `riley@student.attendance.local`), the HCI and Data Structures courses, and six past HCI sessions with attendance.
- `db:seed` and `db:reset` refuse to run with `NODE_ENV=production` unless you pass `--allow-production`.

### Tests

```bash
npm test             # from the project root or server/: API and database tests (node:test)
npm run test:e2e     # browser test; see "End-to-end check" below
```

The API tests start the real app against a fresh temporary SQLite file for each run.

## End-to-end check

Install the Playwright browser once:

```bash
cd client
npx playwright install chromium
npm run test:e2e
```

Run `npm install` in `server/` too (or `npm run setup` from the root). The test command seeds a throw-away database, starts the API and the Vite app, then runs the specs in `client/e2e/`. The specs check a teacher-started session, submit a student's six-digit code, verify the saved confirmation, confirm the teacher roster receives the attendance, and correct a status with a reason that appears in the audit history. Set `PLAYWRIGHT_CONFIG` to use a different Playwright config, for example one that uses an installed Chrome channel.

## Team backlog

The first local demo is intentionally small. These four suggested workstreams leave at least five concrete tasks per teammate; agree on owners and acceptance criteria together.

### Hossain Daloar — Real backend and attendance data

Status: implemented. See [docs/backend-architecture.md](docs/backend-architecture.md) and the API reference below.

1. Choose the team's backend and storage approach and document the trade-offs.
2. Replace the Vite demo handlers with a maintainable API service.
3. Add persistent storage, schema migrations, and safe repeatable seed data.
4. Model courses, enrollments, class sessions, and attendance with database constraints.
5. Implement manual Present, Absent, Late, and Excused status changes.
6. Add correction reasons and an audit trail for attendance edits.

### Aziz Ullah Muhammad — Accounts, access, and QR security

1. Replace demo buttons and sample accounts with the team's chosen sign-in flow.
2. Enforce student and teacher permissions on server routes.
3. Restrict teacher access to their own course rosters.
4. Store signing keys and configuration outside source code.
5. Add rate limits and replay/guessing protection for QR check-in.
6. Test expired codes, duplicate attendance, wrong roles, and cross-course access.

### Abdulwasiu Abdullahi Olamilekan — Containers and deployment

1. Create a multi-stage Dockerfile for the web client.
2. Create a Dockerfile for the API once the team selects its backend.
3. Add Docker Compose with persistent storage and service health checks.
4. Configure environment-specific ports, API addresses, and secrets.
5. Add a deployment guide for the team's chosen host.
6. Add CI to install dependencies, build the app, run checks, and build container images.

### Emmanuel Ebere — Product completion and quality

1. Finish attendance history, reports, date filters, and exports.
2. Add roster management, enrollment, student schedule, and profile flows.
3. Expand end-to-end cases for duplicates, expired codes, closed sessions, and role access.
4. Test phone camera scanning on real devices and improve permission/error fallbacks.
5. Review contrast, keyboard flow, focus states, labels, and screen-reader announcements against WCAG 2.2 AA.
6. Finish loading, offline, error, empty, and no-results states plus the dark theme.
7. Document API examples and refresh the runbook after the backend is selected.

## API reference

The base path is `/api`. Requests and responses use JSON. Authenticated routes need `Authorization: Bearer <accessToken>` from `POST /api/auth/login`. Errors always look like `{ "message": "...", "details"?: [...] }`.

| Status | Meaning |
| --- | --- |
| 400 | Invalid input. `details` lists each invalid `field`. |
| 401 | Not signed in, or the token has expired. |
| 403 | Wrong role, or the student is not enrolled. |
| 404 | Not found, or not one of your courses. |
| 409 | Conflicting change, for example a stale edit or the same status set again. |

Teachers can only reach courses they teach. Students can only reach courses they are enrolled in.

### Auth

| Method & path | Role | Description |
| --- | --- | --- |
| `POST /auth/demo-login` | — | Body `{ role: "Teacher" \| "Student" }` → `{ accessToken, expiresAt, user }` for the demo account, with no password. Used by the sign-in buttons. Returns `404` when `DEMO_LOGIN=false`. |
| `POST /auth/login` | — | Body `{ email, password }` → `{ accessToken, expiresAt, user }` |
| `POST /auth/logout` | any | Revokes the current token → `204` |
| `GET /auth/me` | any | `{ user }` |
| `GET /health` | — | `{ status: "ok", database: "ok" }` |

### Courses and dashboard

| Method & path | Role | Description |
| --- | --- | --- |
| `GET /dashboard?courseId=` | Teacher | Course summary: `totalStudents`, `averageAttendance` (% of expected attendance in closed sessions; Excused is not counted as expected), `classesThisWeek`, `checkedIn`, `activeSession` (with `code`), `attendance` (active session entries), `latestSession`, `latestAttendance`, `students`. Defaults to the teacher's first course. |
| `GET /courses` | any | The teacher's courses, or the student's enrolled courses |
| `GET /courses/{courseId}/roster` | Teacher | Enrolled students |
| `GET /courses/{courseId}/sessions?limit=` | any | Sessions, newest first, with `attendedCount` |
| `GET /courses/{courseId}/audit?action=&limit=` | Teacher | Course audit trail, newest first. `action` is `Created` or `StatusChanged`. |

### Sessions and check-in

| Method & path | Role | Description |
| --- | --- | --- |
| `POST /sessions` | Teacher | Body `{ courseId?, room? }`. Opens a session with a six-digit `code` and closes any other open session for the course → `201` |
| `GET /sessions/active?courseId=` | any | Current open session, or `204` if none. Students never receive `code`. |
| `GET /sessions/{id}` | Teacher | One session |
| `POST /sessions/{id}/refresh-code` | Teacher | New code and expiry |
| `POST /sessions/{id}/close` | Teacher | Ends the session → `204` |
| `POST /attendance/check-in` | Student | Body `{ sessionId, code }` → `201 { message, entry }`. Returns `200` if already recorded. Status is `Late` after the grace period. |
| `GET /me/attendance` | Student | The student's own records across courses |

### Attendance management and audit trail

| Method & path | Role | Description |
| --- | --- | --- |
| `GET /sessions/{id}/attendance` | Teacher | Recorded entries `{ id, studentId, studentName, initials, status, source, recordedAt, updatedAt, updatedBy, lastChangeReason }` |
| `GET /sessions/{id}/roster` | Teacher | Every enrolled student with `entry` or `null` |
| `PUT /sessions/{id}/attendance/{studentId}` | Teacher | Body `{ status, reason?, expectedUpdatedAt? }`. `status` is `Present`, `Absent`, `Late` or `Excused`. Creates the record (`201`, reason optional) or corrects it (`200`, **reason required**, 3–500 characters). A stale `expectedUpdatedAt` or an unchanged status returns `409`. |
| `POST /sessions/{id}/attendance/mark-absent` | Teacher | Body `{ reason? }`. Records `Absent` for every enrolled student without a record → `{ marked }` |
| `GET /sessions/{id}/attendance/{studentId}/history` | Teacher | Audit trail for one record, oldest first |
| `GET /sessions/{id}/audit?limit=` | Teacher | Audit trail for a session, newest first |

Audit entries look like `{ id, recordId, sessionId, studentId, studentName, action, oldStatus, newStatus, reason, source, changedBy: { id, name, role }, changedAt }`. Database triggers write them in the same transaction as the change, and they cannot be edited or deleted.

Example correction:

```bash
curl -X PUT http://127.0.0.1:3000/api/sessions/session-uxd-204-week-2/attendance/s-006 \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"status":"Excused","reason":"Medical certificate received"}'
```
