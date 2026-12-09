# Backend architecture

Owner: Hossain Daloar (real backend and attendance data workstream)

This document records the backend and storage decisions for Rollcall, why they were made, and what we give up by making them.

## Summary

| Concern | Choice |
| --- | --- |
| Runtime | Node.js 22+ (same runtime the client already requires) |
| HTTP framework | Express 5 |
| Storage | SQLite (file database) through `better-sqlite3` |
| Schema changes | Plain, numbered SQL migration files with checksums, applied by a small runner |
| Validation | `zod` schemas at the HTTP boundary |
| Auth (interim) | scrypt password hashes and hashed, expiring bearer tokens stored in the database |
| Tests | Node's built-in `node:test` runner against the real app and a throw-away database file |

```
client (React + Vite)  ──/api/* via Vite dev proxy──▶  server (Express)
                                                         │
                                         routes  →  services  →  repositories
                                                         │
                                                  SQLite file (data/attendance.db)
```

## Layers

The service lives in `server/` and is split by responsibility so each part can be changed without touching the others:

- **`src/routes/`** maps HTTP to service calls. Routes parse input with zod, call one service method, and shape the JSON response. They contain no SQL.
- **`src/services/`** holds business rules: who may do what, when a check-in is Late, when a correction reason is required, and which changes are written to the audit trail. Multi-step changes run inside a single database transaction.
- **`src/repositories/`** holds all SQL. Every query uses bound parameters; nothing is built by string concatenation from user input.
- **`src/db/`** opens the connection (WAL mode, foreign keys on, busy timeout), runs migrations, and seeds demo data.
- **`src/middleware/`** handles authentication, validation, security headers, CORS, logging, and errors. The error handler returns client-safe messages and never leaks stack traces.

`createApp({ db, config })` builds the app from injected dependencies, so tests start the real app against an isolated database.

## Why SQLite

The team's README promises a project that runs with only Node.js and npm. The earlier .NET services were removed for that reason. SQLite keeps that promise and is still a real relational database with transactions, foreign keys, CHECK constraints, unique and partial indexes, and triggers. All of these are used to protect attendance data at the storage layer, not only in application code.

- **Zero setup.** No database server, Docker, or credentials are needed to develop or test. The database is one file under `server/data/`.
- **Real constraints.** One open session per course, one attendance record per student per session, valid status values, enrollment-before-attendance, and an append-only audit table are enforced by the database.
- **Fast, synchronous driver.** `better-sqlite3` makes transactions simple and safe. Its synchronous transaction callback cannot interleave with other requests.
- **Good fit for the load.** One school's attendance traffic is a few writes per second at peak, which SQLite handles easily in WAL mode.

### Alternatives considered

| Option | Why not now |
| --- | --- |
| PostgreSQL | Best long-term choice for multi-instance hosting, but it needs a running server for every developer and test run. Worth revisiting with the Docker Compose workstream. |
| Keep the Vite middleware | It is in-memory, resets on restart, and mixes server logic into the client build config. |
| ORM (Prisma, Sequelize, TypeORM) | Adds code generation or a large dependency. Hand-written SQL migrations keep the constraints visible and reviewable. |
| Restore the .NET API | The team removed it to keep the project Node-only. |
| `node:sqlite` built-in module | No native install step, but it is still marked experimental in Node 22. |

### Trade-offs we accept

- **Single writer.** SQLite allows one writer at a time, and the file lives on one machine. The API should run as **one instance** with the database on a persistent volume. Horizontal scaling needs a move to PostgreSQL.
- **Native module.** `better-sqlite3` downloads a prebuilt binary during `npm install`/`npm ci` for Windows, macOS and Linux on supported Node versions. Only unusual platforms need a C++ toolchain. We pin v12: v13 bundles its binaries, but npm ignores its `gypfile: false` when it installs from a lockfile and tries to compile from source.
- **Migration to PostgreSQL is a contained job.** SQL lives only in `src/repositories/` and `src/db/migrations/`. Services and routes would not change, apart from making repository calls async.

## Data model

```
users ─┬─< courses (teacher_id)
       ├─< enrollments >─ courses
       ├─< auth_tokens
       └─< attendance_records >─ class_sessions >─ courses
                 │
                 └─< attendance_audit (append-only)
```

| Table | Purpose | Key constraints |
| --- | --- | --- |
| `users` | Teachers and students | Unique case-insensitive email; role is `Teacher` or `Student` |
| `auth_tokens` | Hashed bearer tokens with expiry | Cascades when a user is deleted |
| `courses` | A course run taught by one teacher | Unique course code per term; the teacher must have role `Teacher` (trigger) |
| `enrollments` | Students in a course | Composite primary key; the user must have role `Student` (trigger) |
| `class_sessions` | One class meeting or check-in window | Partial unique index: at most **one open session per course**; `ends_at` is set when closed |
| `attendance_records` | Current status of one student in one session | `UNIQUE(session_id, student_id)`; status is one of `Present`, `Absent`, `Late`, `Excused`; the student must be enrolled in the session's course (trigger) |
| `attendance_audit` | Every create or change to an attendance record | Append-only: UPDATE and DELETE are rejected by triggers; a reason is required for every `StatusChanged` row |
| `schema_migrations` | Applied migrations and their checksums | The runner refuses to start if an applied file has been edited |

Timestamps are stored as ISO-8601 UTC strings so they sort correctly and serialize straight to JSON.

## Attendance rules

- **Check-in.** A student checks in with the current six-digit code of an open session for a course they are enrolled in. The code rotates and expires after `CHECK_IN_CODE_TTL_SECONDS`. A check-in more than `LATE_AFTER_MINUTES` after the session start is recorded as `Late`. Checking in again is idempotent.
- **Manual marking.** The course's teacher can set any enrolled student to `Present`, `Absent`, `Late`, or `Excused`, in open or closed sessions. The first mark for a student who has no record needs no reason. The reason field is optional and is stored when given.
- **Corrections.** Changing an existing record's status **requires a reason** of 3–500 characters. Setting the same status again is rejected, so the audit trail does not fill with no-op changes.
- **Audit trail.** Every create (from check-in or manual marking) and every correction writes an audit row in the **same transaction** as the change. Each row records the old status, new status, reason, source, who made the change, and when. The audit table cannot be edited or deleted through SQL, because triggers abort those statements.

## Security notes

- Passwords are hashed with scrypt and a per-user salt. Tokens are 256-bit random values, and only their SHA-256 hash is stored.
- Role checks happen in services. Teachers can act only on courses they teach. Students can check in only to courses they are enrolled in.
- Request bodies are size-limited and validated. Unknown fields are ignored. All SQL is parameterized.
- Sign-in hardening, rate limiting, and QR replay protection belong to the accounts and QR security workstream (Aziz Ullah Muhammad). The auth module here is a deliberately small, replaceable interim layer (`src/services/authService.js`).
