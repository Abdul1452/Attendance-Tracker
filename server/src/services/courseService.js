import { initials, startOfWeekUtc, toEntry, toSession } from '../lib/format.js'

const toCourse = course => ({
  id: course.id, code: course.code, name: course.name, term: course.term,
  room: course.defaultRoom, teacher: course.teacherName, studentCount: course.studentCount,
})

export function createCourseService({ repos, access, clock }) {
  const attendanceRate = courseId => {
    const enrolled = repos.courses.roster(courseId).length
    const { closedSessions, attended, excused } = repos.attendance.courseTotals(courseId)
    // Students without a record in a closed session count as absent; excused absences are not expected.
    const expected = closedSessions * enrolled - excused
    return expected > 0 ? Math.round((attended / expected) * 1000) / 10 : null
  }

  return {
    listForUser(user) {
      const courses = user.role === 'Teacher' ? repos.courses.listForTeacher(user.id) : repos.courses.listForStudent(user.id)
      return courses.map(toCourse)
    },

    roster(user, courseId) {
      const course = user.role === 'Teacher' ? access.teacherCourse(user, courseId) : access.courseForUser(user, courseId)
      if (user.role !== 'Teacher') return { course: toCourse(course), students: [] }
      return {
        course: toCourse(course),
        students: repos.courses.roster(course.id).map(student => ({ id: student.id, name: student.name, email: student.email, initials: initials(student.name), enrolledAt: student.enrolledAt })),
      }
    },

    /**
     * Teacher dashboard. Keeps the field names the client already uses and adds
     * `latestSession`/`latestAttendance` (the open session, or the most recent
     * closed one) so attendance can still be corrected after a session ends.
     */
    dashboard(teacher, courseId) {
      const course = access.teacherCourse(teacher, courseId)
      const students = repos.courses.roster(course.id).map(student => ({
        id: student.id, name: student.name, email: student.email, initials: initials(student.name), course: course.name,
      }))
      const active = repos.sessions.findOpenForCourse(course.id)
      const latest = active ?? repos.sessions.findLatestForCourse(course.id)
      const activeEntries = active ? repos.attendance.listForSession(active.id).map(toEntry) : []
      const latestEntries = latest ? (active ? activeEntries : repos.attendance.listForSession(latest.id).map(toEntry)) : []

      return {
        courseId: course.id,
        course: course.name,
        courseCode: course.code,
        term: course.term,
        room: course.defaultRoom,
        teacher: course.teacherName,
        totalStudents: students.length,
        averageAttendance: attendanceRate(course.id),
        classesThisWeek: repos.sessions.countSince(course.id, startOfWeekUtc(clock()).toISOString()),
        checkedIn: activeEntries.filter(entry => entry.status === 'Present' || entry.status === 'Late').length,
        activeSession: active ? toSession(active, { includeCode: true }) : null,
        attendance: activeEntries,
        latestSession: latest ? toSession(latest, { includeCode: true }) : null,
        latestAttendance: latestEntries,
        students,
      }
    },
  }
}
