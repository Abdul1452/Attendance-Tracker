import { hashPassword } from '../lib/passwords.js'

/*
 * Demo seed data. It is deterministic and idempotent:
 * - every row has a fixed id, and inserts use ON CONFLICT DO NOTHING, so running
 *   the seed again never duplicates rows or overwrites changes made through the app
 *   (for example corrected attendance or changed passwords);
 * - it runs inside one transaction, so a failure leaves the database untouched.
 * The user and course ids match the ids the original demo client used.
 */

export const SEED_COURSE_ID = 'course-uxd-204'

const teachers = [
  { id: 'teacher-001', name: 'Dr. Amara Okafor', email: 'teacher@attendance.local' },
  { id: 'teacher-002', name: 'Prof. Lena Virtanen', email: 'lena@attendance.local' },
]

const students = [
  { id: 's-001', name: 'Alex Morgan', email: 'alex@student.attendance.local' },
  { id: 's-002', name: 'Jamie Chen', email: 'jamie@student.attendance.local' },
  { id: 's-003', name: 'Sam Rivera', email: 'sam@student.attendance.local' },
  { id: 's-004', name: 'Taylor Kim', email: 'taylor@student.attendance.local' },
  { id: 's-005', name: 'Jordan Lee', email: 'jordan@student.attendance.local' },
  { id: 's-006', name: 'Casey Brown', email: 'casey@student.attendance.local' },
  { id: 's-007', name: 'Morgan Patel', email: 'morgan@student.attendance.local' },
  { id: 's-008', name: 'Riley Davis', email: 'riley@student.attendance.local' },
]

const courses = [
  { id: SEED_COURSE_ID, code: 'UXD-204', name: 'Human Computer Interaction', term: 'Spring 2026', room: 'Studio 204', teacherId: 'teacher-001', studentIds: students.map(s => s.id) },
  // A second teacher's course, so access rules between courses can be exercised.
  { id: 'course-dsa-110', code: 'DSA-110', name: 'Data Structures', term: 'Spring 2026', room: 'Lab 3', teacherId: 'teacher-002', studentIds: ['s-001', 's-002'] },
]

// Six past, closed weekly HCI sessions. Each string gives the statuses for s-001…s-008
// (P = Present, L = Late, A = Absent, E = Excused).
const pastSessions = [
  { n: 1, startsAt: '2026-03-05T08:15:00.000Z', marks: 'PPPPPPPP' },
  { n: 2, startsAt: '2026-03-12T08:15:00.000Z', marks: 'PPLPPAPP' },
  { n: 3, startsAt: '2026-03-19T08:15:00.000Z', marks: 'PPPEPPPL' },
  { n: 4, startsAt: '2026-03-26T08:15:00.000Z', marks: 'PLPPAPPP' },
  { n: 5, startsAt: '2026-04-02T08:15:00.000Z', marks: 'PPPPPPEP' },
  { n: 6, startsAt: '2026-04-09T08:15:00.000Z', marks: 'PPAPPPPP' },
]
const STATUS = { P: 'Present', L: 'Late', A: 'Absent', E: 'Excused' }

const addMinutes = (iso, minutes) => new Date(Date.parse(iso) + minutes * 60000).toISOString()

/**
 * @param {import('better-sqlite3').Database} db
 * @param {{ password: string, now?: string }} options
 */
export async function seed(db, { password, now = new Date().toISOString() } = {}) {
  if (!password || password.length < 8) throw new Error('Seed password must be at least 8 characters.')
  // Hash outside the transaction (scrypt is async). Only new users use these hashes.
  const people = [...teachers.map(t => ({ ...t, role: 'Teacher' })), ...students.map(s => ({ ...s, role: 'Student' }))]
  const hashes = new Map()
  for (const person of people) hashes.set(person.id, await hashPassword(password))

  const insertUser = db.prepare(`INSERT INTO users (id, email, name, role, password_hash, created_at)
    VALUES (@id, @email, @name, @role, @hash, @now) ON CONFLICT DO NOTHING`)
  const insertCourse = db.prepare(`INSERT INTO courses (id, code, name, term, default_room, teacher_id, created_at)
    VALUES (@id, @code, @name, @term, @room, @teacherId, @now) ON CONFLICT DO NOTHING`)
  const insertEnrollment = db.prepare(`INSERT INTO enrollments (course_id, student_id, enrolled_at)
    VALUES (?, ?, ?) ON CONFLICT DO NOTHING`)
  const insertSession = db.prepare(`INSERT INTO class_sessions (id, course_id, room, starts_at, ends_at, is_open, check_in_code, code_expires_at, created_by, created_at)
    VALUES (@id, @courseId, @room, @startsAt, @endsAt, 0, NULL, NULL, @createdBy, @startsAt) ON CONFLICT DO NOTHING`)
  const insertAttendance = db.prepare(`INSERT INTO attendance_records (id, session_id, student_id, status, source, recorded_at, updated_at, updated_by)
    VALUES (@id, @sessionId, @studentId, @status, @source, @recordedAt, @recordedAt, @updatedBy) ON CONFLICT DO NOTHING`)

  const counts = { users: 0, courses: 0, enrollments: 0, sessions: 0, attendance: 0 }
  db.transaction(() => {
    for (const person of people) counts.users += insertUser.run({ ...person, hash: hashes.get(person.id), now }).changes
    for (const course of courses) {
      counts.courses += insertCourse.run({ ...course, now }).changes
      for (const studentId of course.studentIds) counts.enrollments += insertEnrollment.run(course.id, studentId, now).changes
    }
    const hci = courses[0]
    for (const past of pastSessions) {
      const sessionId = `session-uxd-204-week-${past.n}`
      counts.sessions += insertSession.run({ id: sessionId, courseId: hci.id, room: hci.room, startsAt: past.startsAt, endsAt: addMinutes(past.startsAt, 90), createdBy: hci.teacherId }).changes
      ;[...past.marks].forEach((mark, index) => {
        const student = students[index]
        const record = {
          id: `att-uxd-204-week-${past.n}-${student.id}`,
          sessionId,
          studentId: student.id,
          status: STATUS[mark],
          source: mark === 'P' || mark === 'L' ? 'CheckIn' : 'Manual',
          recordedAt: addMinutes(past.startsAt, mark === 'L' ? 22 : 3),
          updatedBy: mark === 'P' || mark === 'L' ? student.id : hci.teacherId,
        }
        counts.attendance += insertAttendance.run(record).changes
      })
    }
  })()
  return counts
}
