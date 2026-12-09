/*
 * Data access. All SQL lives here, every statement uses bound parameters, and
 * statements are prepared once per database connection.
 */

/** @param {import('better-sqlite3').Database} db */
export function createRepositories(db) {
  return {
    users: usersRepository(db),
    tokens: tokensRepository(db),
    courses: coursesRepository(db),
    sessions: sessionsRepository(db),
    attendance: attendanceRepository(db),
    audit: auditRepository(db),
  }
}

const userColumns = 'u.id, u.email, u.name, u.role'

function usersRepository(db) {
  const byEmail = db.prepare('SELECT id, email, name, role, password_hash AS passwordHash FROM users WHERE email = ?')
  const byId = db.prepare(`SELECT ${userColumns} FROM users u WHERE u.id = ?`)
  return {
    findByEmailWithPassword: email => byEmail.get(email),
    findById: id => byId.get(id),
  }
}

function tokensRepository(db) {
  const insert = db.prepare('INSERT INTO auth_tokens (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
  const findUser = db.prepare(`SELECT ${userColumns} FROM auth_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ? AND t.expires_at > ?`)
  const remove = db.prepare('DELETE FROM auth_tokens WHERE token_hash = ?')
  const removeExpired = db.prepare('DELETE FROM auth_tokens WHERE expires_at <= ?')
  return {
    insert: ({ tokenHash, userId, createdAt, expiresAt }) => insert.run(tokenHash, userId, createdAt, expiresAt),
    findUserByHash: (tokenHash, now) => findUser.get(tokenHash, now),
    remove: tokenHash => remove.run(tokenHash),
    removeExpired: now => removeExpired.run(now).changes,
  }
}

const courseColumns = `c.id, c.code, c.name, c.term, c.default_room AS defaultRoom, c.teacher_id AS teacherId,
  t.name AS teacherName, (SELECT count(*) FROM enrollments e WHERE e.course_id = c.id) AS studentCount`

function coursesRepository(db) {
  const byId = db.prepare(`SELECT ${courseColumns} FROM courses c JOIN users t ON t.id = c.teacher_id WHERE c.id = ?`)
  const forTeacher = db.prepare(`SELECT ${courseColumns} FROM courses c JOIN users t ON t.id = c.teacher_id WHERE c.teacher_id = ? ORDER BY c.term DESC, c.code`)
  const forStudent = db.prepare(`SELECT ${courseColumns} FROM courses c JOIN users t ON t.id = c.teacher_id
    JOIN enrollments e ON e.course_id = c.id WHERE e.student_id = ? ORDER BY c.term DESC, c.code`)
  const roster = db.prepare(`SELECT u.id, u.name, u.email, e.enrolled_at AS enrolledAt FROM enrollments e
    JOIN users u ON u.id = e.student_id WHERE e.course_id = ? ORDER BY u.name, u.id`)
  const enrolled = db.prepare('SELECT 1 FROM enrollments WHERE course_id = ? AND student_id = ?')
  return {
    findById: id => byId.get(id),
    listForTeacher: teacherId => forTeacher.all(teacherId),
    listForStudent: studentId => forStudent.all(studentId),
    roster: courseId => roster.all(courseId),
    isEnrolled: (courseId, studentId) => Boolean(enrolled.get(courseId, studentId)),
  }
}

const sessionColumns = `s.id, s.course_id AS courseId, c.name AS course, c.code AS courseCode, c.teacher_id AS teacherId,
  s.room, s.starts_at AS startsAt, s.ends_at AS endsAt, s.is_open AS isOpen, s.check_in_code AS code,
  s.code_expires_at AS codeExpiresAt`
const sessionFrom = 'FROM class_sessions s JOIN courses c ON c.id = s.course_id'

const toSession = row => (row ? { ...row, isOpen: row.isOpen === 1 } : undefined)

function sessionsRepository(db) {
  const insert = db.prepare(`INSERT INTO class_sessions (id, course_id, room, starts_at, is_open, check_in_code, code_expires_at, created_by, created_at)
    VALUES (@id, @courseId, @room, @startsAt, 1, @code, @codeExpiresAt, @createdBy, @startsAt)`)
  const byId = db.prepare(`SELECT ${sessionColumns} ${sessionFrom} WHERE s.id = ?`)
  const openForCourse = db.prepare(`SELECT ${sessionColumns} ${sessionFrom} WHERE s.course_id = ? AND s.is_open = 1`)
  const openForStudent = db.prepare(`SELECT ${sessionColumns} ${sessionFrom}
    JOIN enrollments e ON e.course_id = s.course_id WHERE e.student_id = ? AND s.is_open = 1 ORDER BY s.starts_at DESC LIMIT 1`)
  const openForTeacher = db.prepare(`SELECT ${sessionColumns} ${sessionFrom} WHERE c.teacher_id = ? AND s.is_open = 1 ORDER BY s.starts_at DESC LIMIT 1`)
  const latestForCourse = db.prepare(`SELECT ${sessionColumns} ${sessionFrom} WHERE s.course_id = ? ORDER BY s.is_open DESC, s.starts_at DESC LIMIT 1`)
  const listForCourse = db.prepare(`SELECT ${sessionColumns},
      (SELECT count(*) FROM attendance_records a WHERE a.session_id = s.id AND a.status IN ('Present', 'Late')) AS attendedCount
    ${sessionFrom} WHERE s.course_id = ? ORDER BY s.starts_at DESC LIMIT ?`)
  const close = db.prepare(`UPDATE class_sessions SET is_open = 0, ends_at = max(@endsAt, starts_at), check_in_code = NULL, code_expires_at = NULL
    WHERE id = @id AND is_open = 1`)
  const closeAllForCourse = db.prepare(`UPDATE class_sessions SET is_open = 0, ends_at = max(@endsAt, starts_at), check_in_code = NULL, code_expires_at = NULL
    WHERE course_id = @courseId AND is_open = 1`)
  const updateCode = db.prepare('UPDATE class_sessions SET check_in_code = @code, code_expires_at = @codeExpiresAt WHERE id = @id AND is_open = 1')
  const countSince = db.prepare('SELECT count(*) AS count FROM class_sessions WHERE course_id = ? AND starts_at >= ?')
  return {
    insert: session => insert.run(session),
    findById: id => toSession(byId.get(id)),
    findOpenForCourse: courseId => toSession(openForCourse.get(courseId)),
    findOpenForStudent: studentId => toSession(openForStudent.get(studentId)),
    findOpenForTeacher: teacherId => toSession(openForTeacher.get(teacherId)),
    findLatestForCourse: courseId => toSession(latestForCourse.get(courseId)),
    listForCourse: (courseId, limit) => listForCourse.all(courseId, limit).map(toSession),
    close: (id, endsAt) => close.run({ id, endsAt }).changes,
    closeAllForCourse: (courseId, endsAt) => closeAllForCourse.run({ courseId, endsAt }).changes,
    updateCode: (id, code, codeExpiresAt) => updateCode.run({ id, code, codeExpiresAt }).changes,
    countSince: (courseId, since) => countSince.get(courseId, since).count,
  }
}

const recordColumns = `a.id, a.session_id AS sessionId, a.student_id AS studentId, u.name AS studentName, a.status, a.source,
  a.recorded_at AS recordedAt, a.updated_at AS updatedAt, a.updated_by AS updatedBy, ub.name AS updatedByName,
  a.change_reason AS changeReason`
const recordFrom = 'FROM attendance_records a JOIN users u ON u.id = a.student_id JOIN users ub ON ub.id = a.updated_by'

function attendanceRepository(db) {
  const find = db.prepare(`SELECT ${recordColumns} ${recordFrom} WHERE a.session_id = ? AND a.student_id = ?`)
  const forSession = db.prepare(`SELECT ${recordColumns} ${recordFrom} WHERE a.session_id = ? ORDER BY a.recorded_at, u.name`)
  const insert = db.prepare(`INSERT INTO attendance_records (id, session_id, student_id, status, source, recorded_at, updated_at, updated_by, change_reason)
    VALUES (@id, @sessionId, @studentId, @status, @source, @recordedAt, @recordedAt, @updatedBy, @changeReason)`)
  // The audit row for a status change is written by a database trigger (migration 002).
  const updateStatus = db.prepare(`UPDATE attendance_records
    SET status = @status, source = 'Manual', updated_at = @updatedAt, updated_by = @updatedBy, change_reason = @reason
    WHERE id = @id AND updated_at = @expectedUpdatedAt`)
  const forStudent = db.prepare(`SELECT a.id, s.id AS sessionId, c.id AS courseId, c.name AS course, c.code AS courseCode, s.room,
      s.starts_at AS startsAt, a.status, a.source, a.recorded_at AS recordedAt, a.updated_at AS updatedAt
    FROM attendance_records a JOIN class_sessions s ON s.id = a.session_id JOIN courses c ON c.id = s.course_id
    WHERE a.student_id = ? ORDER BY s.starts_at DESC`)
  const courseTotals = db.prepare(`SELECT
      (SELECT count(*) FROM class_sessions WHERE course_id = @courseId AND is_open = 0) AS closedSessions,
      (SELECT count(*) FROM attendance_records a JOIN class_sessions s ON s.id = a.session_id
        WHERE s.course_id = @courseId AND s.is_open = 0 AND a.status IN ('Present', 'Late')) AS attended,
      (SELECT count(*) FROM attendance_records a JOIN class_sessions s ON s.id = a.session_id
        WHERE s.course_id = @courseId AND s.is_open = 0 AND a.status = 'Excused') AS excused`)
  return {
    find: (sessionId, studentId) => find.get(sessionId, studentId),
    listForSession: sessionId => forSession.all(sessionId),
    insert: record => insert.run({ changeReason: null, ...record }),
    /** Optimistic update: returns 0 if the record changed since `expectedUpdatedAt` was read. */
    updateStatus: change => updateStatus.run(change).changes,
    listForStudent: studentId => forStudent.all(studentId),
    courseTotals: courseId => courseTotals.get({ courseId }),
  }
}

const auditColumns = `l.id, l.record_id AS recordId, l.session_id AS sessionId, l.student_id AS studentId, st.name AS studentName,
  l.action, l.old_status AS oldStatus, l.new_status AS newStatus, l.reason, l.source,
  l.changed_by AS changedBy, cb.name AS changedByName, cb.role AS changedByRole, l.changed_at AS changedAt`
const auditFrom = 'FROM attendance_audit l JOIN users st ON st.id = l.student_id JOIN users cb ON cb.id = l.changed_by'

function auditRepository(db) {
  const forRecord = db.prepare(`SELECT ${auditColumns} ${auditFrom} WHERE l.session_id = ? AND l.student_id = ? ORDER BY l.id`)
  const forSession = db.prepare(`SELECT ${auditColumns} ${auditFrom} WHERE l.session_id = ? ORDER BY l.id DESC LIMIT ?`)
  const forCourse = db.prepare(`SELECT ${auditColumns}, s.starts_at AS sessionStartsAt ${auditFrom}
    JOIN class_sessions s ON s.id = l.session_id WHERE s.course_id = ? AND (@action IS NULL OR l.action = @action)
    ORDER BY l.id DESC LIMIT @limit`)
  return {
    listForRecord: (sessionId, studentId) => forRecord.all(sessionId, studentId),
    listForSession: (sessionId, limit) => forSession.all(sessionId, limit),
    listForCourse: (courseId, { action = null, limit }) => forCourse.all(courseId, { action, limit }),
  }
}
