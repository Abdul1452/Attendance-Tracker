import { randomUUID, timingSafeEqual } from 'node:crypto'
import { badRequest, conflict } from '../lib/errors.js'
import { initials, toAuditEntry, toEntry } from '../lib/format.js'

export const ATTENDANCE_STATUSES = Object.freeze(['Present', 'Absent', 'Late', 'Excused'])

/** A timestamp strictly after `previous`, so successive changes always order correctly. */
const nextTimestamp = (now, previous) => new Date(Math.max(now.getTime(), Date.parse(previous) + 1)).toISOString()

const codesMatch = (expected, given) => {
  if (typeof expected !== 'string' || typeof given !== 'string' || expected.length !== given.length) return false
  return timingSafeEqual(Buffer.from(expected), Buffer.from(given))
}

export function createAttendanceService({ db, repos, access, config, clock }) {
  /** Status for a check-in at `now`: Late once the grace period after the start has passed. */
  const checkInStatus = (session, now) => {
    if (!config.lateAfterMinutes) return 'Present'
    return now.getTime() > Date.parse(session.startsAt) + config.lateAfterMinutes * 60000 ? 'Late' : 'Present'
  }

  return {
    /** A student checks in with the six-digit code of an open session. */
    checkIn(student, { sessionId, code }) {
      const session = repos.sessions.findById(sessionId)
      if (!session || !session.isOpen) throw badRequest('This check-in session has ended.')
      access.requireEnrolled(student, session.courseId)

      const now = clock()
      if (now.getTime() >= Date.parse(session.codeExpiresAt) || !codesMatch(session.code, code)) {
        throw badRequest('That code has expired. Ask your teacher to show the latest QR code.')
      }

      return db.transaction(() => {
        const existing = repos.attendance.find(session.id, student.id)
        if (existing) {
          const message = existing.status === 'Present' || existing.status === 'Late'
            ? 'You are already checked in.'
            : `Your teacher has already recorded you as ${existing.status} for this class.`
          return { created: false, message, entry: toEntry(existing) }
        }
        const record = {
          id: randomUUID(), sessionId: session.id, studentId: student.id, status: checkInStatus(session, now),
          source: 'CheckIn', recordedAt: now.toISOString(), updatedBy: student.id,
        }
        repos.attendance.insert(record)
        const message = record.status === 'Late' ? "You're checked in, but marked late. Have a great class!" : "You're checked in. Have a great class!"
        return { created: true, message, entry: toEntry(repos.attendance.find(session.id, student.id)) }
      })()
    },

    /**
     * Teacher sets a student's status for a session (Present, Absent, Late or
     * Excused). Creates the record if the student has none yet, otherwise
     * corrects it. Works for open and closed sessions so mistakes can be fixed.
     *
     * Correcting an existing record requires a reason; the reason, old and new
     * status, author and time are written to the audit trail by the database in
     * the same transaction. A reason is optional for a first mark.
     *
     * Pass `expectedUpdatedAt` (from the entry the teacher was looking at) to
     * reject the change if someone else edited the record in the meantime.
     */
    setStatus(teacher, sessionId, studentId, { status, reason, expectedUpdatedAt }) {
      const session = access.teacherSession(teacher, sessionId)
      if (!repos.courses.isEnrolled(session.courseId, studentId)) throw badRequest('That student is not enrolled in this course.')
      const now = clock()

      return db.transaction(() => {
        const existing = repos.attendance.find(session.id, studentId)
        if (!existing) {
          repos.attendance.insert({ id: randomUUID(), sessionId: session.id, studentId, status, source: 'Manual', recordedAt: now.toISOString(), updatedBy: teacher.id, changeReason: reason ?? null })
          return { created: true, entry: toEntry(repos.attendance.find(session.id, studentId)) }
        }
        if (expectedUpdatedAt && expectedUpdatedAt !== existing.updatedAt) {
          throw conflict('This attendance record was changed by someone else. Refresh and try again.', { current: toEntry(existing) })
        }
        if (existing.status === status) throw conflict(`The student is already marked ${status}.`, { current: toEntry(existing) })
        if (!reason) throw badRequest('A reason is required when correcting an existing attendance record.', [{ field: 'reason', message: 'is required when correcting an existing attendance record' }])
        const changed = repos.attendance.updateStatus({
          id: existing.id, status, reason, updatedBy: teacher.id,
          updatedAt: nextTimestamp(now, existing.updatedAt), expectedUpdatedAt: existing.updatedAt,
        })
        if (!changed) throw conflict('This attendance record was changed by someone else. Refresh and try again.')
        return { created: false, entry: toEntry(repos.attendance.find(session.id, studentId)) }
      })()
    },

    /** Marks every enrolled student without a record as Absent (typically after closing a session). */
    markUnrecordedAbsent(teacher, sessionId, { reason } = {}) {
      const session = access.teacherSession(teacher, sessionId)
      const now = clock().toISOString()
      return db.transaction(() => {
        const recorded = new Set(repos.attendance.listForSession(session.id).map(record => record.studentId))
        const missing = repos.courses.roster(session.courseId).filter(student => !recorded.has(student.id))
        for (const student of missing) {
          repos.attendance.insert({ id: randomUUID(), sessionId: session.id, studentId: student.id, status: 'Absent', source: 'Manual', recordedAt: now, updatedBy: teacher.id, changeReason: reason ?? null })
        }
        return { marked: missing.length }
      })()
    },

    /** Attendance entries recorded for a session (teacher of the course only). */
    listForSession(teacher, sessionId) {
      const session = access.teacherSession(teacher, sessionId)
      return repos.attendance.listForSession(session.id).map(toEntry)
    },

    /** Every enrolled student with their record for the session, or null if none yet. */
    sessionRoster(teacher, sessionId) {
      const session = access.teacherSession(teacher, sessionId)
      const records = new Map(repos.attendance.listForSession(session.id).map(record => [record.studentId, toEntry(record)]))
      return repos.courses.roster(session.courseId).map(student => ({
        studentId: student.id, studentName: student.name, email: student.email, initials: initials(student.name),
        entry: records.get(student.id) ?? null,
      }))
    },

    /** Audit trail for one student's record in a session, oldest first. */
    recordHistory(teacher, sessionId, studentId) {
      const session = access.teacherSession(teacher, sessionId)
      return repos.audit.listForRecord(session.id, studentId).map(toAuditEntry)
    },

    /** Audit trail for a whole session, newest first. */
    sessionAudit(teacher, sessionId, limit = 200) {
      const session = access.teacherSession(teacher, sessionId)
      return repos.audit.listForSession(session.id, limit).map(toAuditEntry)
    },

    /** Audit trail across a course, newest first. `action` filters to Created or StatusChanged. */
    courseAudit(teacher, courseId, { action, limit = 100 } = {}) {
      const course = access.teacherCourse(teacher, courseId)
      return repos.audit.listForCourse(course.id, { action, limit }).map(toAuditEntry)
    },

    /** The signed-in student's own attendance history. */
    mine(student) {
      return repos.attendance.listForStudent(student.id)
    },
  }
}
