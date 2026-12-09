import { randomInt, randomUUID } from 'node:crypto'
import { conflict } from '../lib/errors.js'
import { toSession } from '../lib/format.js'

export const makeCheckInCode = () => randomInt(0, 1_000_000).toString().padStart(6, '0')

export function createSessionService({ db, repos, access, config, clock }) {
  const codeExpiry = now => new Date(now.getTime() + config.checkInCodeTtlSeconds * 1000).toISOString()

  return {
    /** Opens a check-in session. Any session still open for the course is closed first. */
    start(teacher, { courseId, room } = {}) {
      const course = access.teacherCourse(teacher, courseId)
      const now = clock()
      const id = randomUUID()
      db.transaction(() => {
        repos.sessions.closeAllForCourse(course.id, now.toISOString())
        repos.sessions.insert({
          id, courseId: course.id, room: room ?? course.defaultRoom, startsAt: now.toISOString(),
          code: makeCheckInCode(), codeExpiresAt: codeExpiry(now), createdBy: teacher.id,
        })
      })()
      return toSession(repos.sessions.findById(id), { includeCode: true })
    },

    refreshCode(teacher, sessionId) {
      const session = access.teacherSession(teacher, sessionId)
      if (!session.isOpen) throw conflict('This session has already ended.')
      const now = clock()
      repos.sessions.updateCode(session.id, makeCheckInCode(), codeExpiry(now))
      return toSession(repos.sessions.findById(session.id), { includeCode: true })
    },

    close(teacher, sessionId) {
      const session = access.teacherSession(teacher, sessionId)
      if (!session.isOpen) return toSession(session)
      repos.sessions.close(session.id, clock().toISOString())
      return toSession(repos.sessions.findById(session.id))
    },

    /** The open session relevant to the user, or undefined. Students never receive the code. */
    active(user, { courseId } = {}) {
      if (user.role === 'Teacher') {
        const session = courseId ? repos.sessions.findOpenForCourse(access.teacherCourse(user, courseId).id) : repos.sessions.findOpenForTeacher(user.id)
        return session ? toSession(session, { includeCode: true }) : undefined
      }
      if (courseId) {
        access.courseForUser(user, courseId)
        const session = repos.sessions.findOpenForCourse(courseId)
        return session ? toSession(session) : undefined
      }
      const session = repos.sessions.findOpenForStudent(user.id)
      return session ? toSession(session) : undefined
    },

    get(teacher, sessionId) {
      return toSession(access.teacherSession(teacher, sessionId), { includeCode: true })
    },

    listForCourse(user, courseId, limit = 50) {
      const course = user.role === 'Teacher' ? access.teacherCourse(user, courseId) : access.courseForUser(user, courseId)
      return repos.sessions.listForCourse(course.id, limit).map(session => ({
        ...toSession(session, { includeCode: user.role === 'Teacher' }),
        attendedCount: session.attendedCount,
      }))
    },
  }
}
