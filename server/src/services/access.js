import { forbidden, notFound } from '../lib/errors.js'

/*
 * Ownership checks shared by services. Teachers act only on courses they teach;
 * students only on courses they are enrolled in. A course or session the user
 * cannot see is reported as not found, so ids of other courses are not confirmed.
 */
export function createAccess({ repos }) {
  return {
    teacherCourse(teacher, courseId) {
      if (!courseId) {
        const [first] = repos.courses.listForTeacher(teacher.id)
        if (!first) throw notFound('You are not assigned to any courses yet.')
        return first
      }
      const course = repos.courses.findById(courseId)
      if (!course || course.teacherId !== teacher.id) throw notFound('Course was not found.')
      return course
    },

    teacherSession(teacher, sessionId) {
      const session = repos.sessions.findById(sessionId)
      if (!session || session.teacherId !== teacher.id) throw notFound('Session was not found.')
      return session
    },

    courseForUser(user, courseId) {
      const course = repos.courses.findById(courseId)
      if (!course) throw notFound('Course was not found.')
      if (user.role === 'Teacher' && course.teacherId === user.id) return course
      if (user.role === 'Student' && repos.courses.isEnrolled(course.id, user.id)) return course
      throw notFound('Course was not found.')
    },

    requireEnrolled(student, courseId, message = 'You are not enrolled in this course.') {
      if (!repos.courses.isEnrolled(courseId, student.id)) throw forbidden(message)
    },
  }
}
