import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, rmSync, appendFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openDatabase } from '../src/db/connection.js'
import { loadMigrations, migrate, migrationStatus } from '../src/db/migrate.js'
import { seed } from '../src/db/seed.js'
import { PASSWORD } from './helpers.js'

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'db', 'migrations')

describe('migrations', () => {
  test('apply once and are idempotent', () => {
    const db = openDatabase(':memory:')
    const first = migrate(db)
    assert.equal(first.applied.length, loadMigrations().length)
    assert.deepEqual(migrate(db).applied, [])
    assert.ok(migrationStatus(db).every(row => row.appliedAt))
    db.close()
  })

  test('refuse to run when an applied migration was edited', () => {
    const dir = mkdtempSync(join(tmpdir(), 'migrations-'))
    cpSync(migrationsDir, dir, { recursive: true })
    const db = openDatabase(':memory:')
    migrate(db, { dir })
    appendFileSync(join(dir, '001_initial_schema.sql'), '\n-- edited\n')
    assert.throws(() => migrate(db, { dir }), /was modified after it was applied/)
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
})

describe('seed and constraints', () => {
  let db
  before(async () => {
    db = openDatabase(':memory:')
    migrate(db)
    await seed(db, { password: PASSWORD })
  })
  after(() => db.close())

  test('seed is repeatable and never overwrites changed data', async () => {
    db.prepare(`UPDATE attendance_records SET status = 'Excused', change_reason = 'Doctor note', updated_at = '2026-05-01T00:00:00.000Z', updated_by = 'teacher-001'
      WHERE id = 'att-uxd-204-week-1-s-001'`).run()
    const again = await seed(db, { password: PASSWORD })
    assert.deepEqual(again, { users: 0, courses: 0, enrollments: 0, sessions: 0, attendance: 0 })
    assert.equal(db.prepare("SELECT status FROM attendance_records WHERE id = 'att-uxd-204-week-1-s-001'").get().status, 'Excused')
  })

  test('only one open session per course', () => {
    const insert = db.prepare(`INSERT INTO class_sessions (id, course_id, room, starts_at, is_open, check_in_code, code_expires_at, created_by, created_at)
      VALUES (?, 'course-uxd-204', '', '2026-12-01T00:00:00.000Z', 1, '123456', '2026-12-01T00:01:00.000Z', 'teacher-001', '2026-12-01T00:00:00.000Z')`)
    insert.run('open-1')
    assert.throws(() => insert.run('open-2'), /UNIQUE/)
  })

  test('attendance requires enrollment, a valid status and is unique per student and session', () => {
    const insert = db.prepare(`INSERT INTO attendance_records (id, session_id, student_id, status, source, recorded_at, updated_at, updated_by)
      VALUES (?, 'session-uxd-204-week-1', ?, ?, 'Manual', '2026-03-05T09:00:00.000Z', '2026-03-05T09:00:00.000Z', 'teacher-001')`)
    assert.throws(() => insert.run('x1', 'teacher-002', 'Present'), /enrolled/)
    assert.throws(() => insert.run('x2', 's-001', 'Present'), /UNIQUE/)
    db.prepare("INSERT INTO enrollments VALUES ('course-dsa-110', 's-003', '2026-01-01T00:00:00.000Z')").run()
    assert.throws(() => db.prepare(`INSERT INTO attendance_records (id, session_id, student_id, status, source, recorded_at, updated_at, updated_by)
      VALUES ('x3', 'session-uxd-204-week-1', 's-001', 'Sick', 'Manual', 'a', 'a', 'teacher-001')`).run(), /CHECK/)
  })

  test('roles are enforced for courses and enrollments', () => {
    assert.throws(() => db.prepare("INSERT INTO enrollments VALUES ('course-dsa-110', 'teacher-001', 'x')").run(), /Student/)
    assert.throws(() => db.prepare("INSERT INTO courses VALUES ('c-x', 'X-1', 'X', 'T', '', 's-001', 'x')").run(), /Teacher/)
  })

  test('status changes need a reason and are audited; the audit trail is append-only', () => {
    const id = 'att-uxd-204-week-2-s-002'
    assert.throws(() => db.prepare(`UPDATE attendance_records SET status = 'Absent' WHERE id = ?`).run(id), /reason/)
    db.prepare(`UPDATE attendance_records SET status = 'Absent', change_reason = 'Left early', updated_at = '2026-06-01T00:00:00.000Z', updated_by = 'teacher-001' WHERE id = ?`).run(id)
    const rows = db.prepare('SELECT action, old_status, new_status, reason FROM attendance_audit WHERE record_id = ? ORDER BY id').all(id)
    assert.deepEqual(rows.at(-1), { action: 'StatusChanged', old_status: 'Present', new_status: 'Absent', reason: 'Left early' })
    assert.equal(rows[0].action, 'Created')
    assert.throws(() => db.prepare("UPDATE attendance_audit SET reason = 'changed' WHERE record_id = ?").run(id), /append-only/)
    assert.throws(() => db.prepare('DELETE FROM attendance_audit WHERE record_id = ?').run(id), /append-only/)
    assert.throws(() => db.prepare('DELETE FROM attendance_records WHERE id = ?').run(id), /FOREIGN KEY/)
  })
})
