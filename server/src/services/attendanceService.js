import { randomUUID, timingSafeEqual } from 'node:crypto'
import { badRequest } from '../lib/errors.js'
import { initials, toEntry } from '../lib/format.js'

export const ATTENDANCE_STATUSES = Object.freeze(['Present', 'Absent', 'Late', 'Excused'])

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

    /** The signed-in student's own attendance history. */
    mine(student) {
      return repos.attendance.listForStudent(student.id)
    },
  }
}
