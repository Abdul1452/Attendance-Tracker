import { Router } from 'express'
import { bearerToken, requireAuth, requireRole } from '../middleware/auth.js'
import { parse } from '../middleware/validate.js'
import * as schemas from './schemas.js'

/**
 * Builds the /api router. Every handler validates its input, calls one
 * service method and shapes the response; business rules live in services.
 */
export function createApiRouter({ services }) {
  const router = Router()
  const signedIn = requireAuth(services.auth)
  const teacher = [signedIn, requireRole('Teacher')]
  const student = [signedIn, requireRole('Student')]

  // Auth
  router.post('/auth/login', async (request, response) => {
    const { email, password } = parse(schemas.loginBody, request.body)
    response.json(await services.auth.login(email, password))
  })
  router.post('/auth/demo-login', (request, response) => {
    const { role } = parse(schemas.demoLoginBody, request.body)
    response.json(services.auth.demoLogin(role))
  })
  router.post('/auth/logout', (request, response) => {
    services.auth.logout(bearerToken(request))
    response.status(204).end()
  })
  router.get('/auth/me', signedIn, (request, response) => { response.json({ user: request.user }) })

  // Courses and dashboard
  router.get('/dashboard', teacher, (request, response) => {
    const { courseId } = parse(schemas.courseQuery, request.query)
    response.json(services.courses.dashboard(request.user, courseId))
  })
  router.get('/courses', signedIn, (request, response) => { response.json(services.courses.listForUser(request.user)) })
  router.get('/courses/:courseId/roster', teacher, (request, response) => {
    const { courseId } = parse(schemas.courseParams, request.params)
    response.json(services.courses.roster(request.user, courseId))
  })
  router.get('/courses/:courseId/sessions', signedIn, (request, response) => {
    const { courseId } = parse(schemas.courseParams, request.params)
    const { limit } = parse(schemas.listQuery, request.query)
    response.json(services.sessions.listForCourse(request.user, courseId, limit))
  })

  // Sessions
  router.get('/sessions/active', signedIn, (request, response) => {
    const { courseId } = parse(schemas.courseQuery, request.query)
    const session = services.sessions.active(request.user, { courseId })
    if (!session) { response.status(204).end(); return }
    response.json(session)
  })
  router.post('/sessions', teacher, (request, response) => {
    const body = parse(schemas.startSessionBody, request.body)
    response.status(201).json(services.sessions.start(request.user, body))
  })
  router.get('/sessions/:sessionId', teacher, (request, response) => {
    const { sessionId } = parse(schemas.sessionParams, request.params)
    response.json(services.sessions.get(request.user, sessionId))
  })
  router.post('/sessions/:sessionId/refresh-code', teacher, (request, response) => {
    const { sessionId } = parse(schemas.sessionParams, request.params)
    response.json(services.sessions.refreshCode(request.user, sessionId))
  })
  router.post('/sessions/:sessionId/close', teacher, (request, response) => {
    const { sessionId } = parse(schemas.sessionParams, request.params)
    services.sessions.close(request.user, sessionId)
    response.status(204).end()
  })

  // Attendance
  router.get('/sessions/:sessionId/attendance', teacher, (request, response) => {
    const { sessionId } = parse(schemas.sessionParams, request.params)
    response.json(services.attendance.listForSession(request.user, sessionId))
  })
  router.get('/sessions/:sessionId/roster', teacher, (request, response) => {
    const { sessionId } = parse(schemas.sessionParams, request.params)
    response.json(services.attendance.sessionRoster(request.user, sessionId))
  })
  router.put('/sessions/:sessionId/attendance/:studentId', teacher, (request, response) => {
    const { sessionId, studentId } = parse(schemas.attendanceParams, request.params)
    const body = parse(schemas.setStatusBody, request.body)
    const result = services.attendance.setStatus(request.user, sessionId, studentId, body)
    response.status(result.created ? 201 : 200).json(result.entry)
  })
  router.post('/sessions/:sessionId/attendance/mark-absent', teacher, (request, response) => {
    const { sessionId } = parse(schemas.sessionParams, request.params)
    const body = parse(schemas.markAbsentBody, request.body)
    response.json(services.attendance.markUnrecordedAbsent(request.user, sessionId, body))
  })

  // Audit trail (read-only)
  router.get('/sessions/:sessionId/attendance/:studentId/history', teacher, (request, response) => {
    const { sessionId, studentId } = parse(schemas.attendanceParams, request.params)
    response.json(services.attendance.recordHistory(request.user, sessionId, studentId))
  })
  router.get('/sessions/:sessionId/audit', teacher, (request, response) => {
    const { sessionId } = parse(schemas.sessionParams, request.params)
    const { limit } = parse(schemas.auditQuery, request.query)
    response.json(services.attendance.sessionAudit(request.user, sessionId, limit))
  })
  router.get('/courses/:courseId/audit', teacher, (request, response) => {
    const { courseId } = parse(schemas.courseParams, request.params)
    response.json(services.attendance.courseAudit(request.user, courseId, parse(schemas.auditQuery, request.query)))
  })
  router.post('/attendance/check-in', student, (request, response) => {
    const body = parse(schemas.checkInBody, request.body)
    const result = services.attendance.checkIn(request.user, body)
    response.status(result.created ? 201 : 200).json({ message: result.message, entry: result.entry })
  })
  router.get('/me/attendance', student, (request, response) => { response.json(services.attendance.mine(request.user)) })

  return router
}
