import { after, before, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { ALEX, OTHER_TEACHER, SAM, TEACHER, startTestServer } from './helpers.js'

let t
let teacher
let otherTeacher
let alex
let sam

before(async () => {
  t = await startTestServer()
  ;[teacher, otherTeacher, alex, sam] = await Promise.all([TEACHER, OTHER_TEACHER, ALEX, SAM].map(email => t.login(email)))
})
after(() => t.close())

const startSession = async (body = {}) => {
  const { status, body: session } = await t.call('POST', '/api/sessions', { token: teacher, body })
  assert.equal(status, 201)
  return session
}

describe('platform', () => {
  test('health check reports the database', async () => {
    const { status, body, headers } = await t.call('GET', '/api/health')
    assert.equal(status, 200)
    assert.deepEqual(body, { status: 'ok', database: 'ok' })
    assert.equal(headers.get('x-content-type-options'), 'nosniff')
  })

  test('unknown routes and malformed JSON return JSON errors', async () => {
    assert.equal((await t.call('GET', '/api/nope')).status, 404)
    const bad = await t.call('POST', '/api/auth/login', { raw: '{oops' })
    assert.equal(bad.status, 400)
    assert.match(bad.body.message, /valid JSON/)
  })
})

describe('auth', () => {
  test('login returns a token and the public user', async () => {
    const { status, body } = await t.call('POST', '/api/auth/login', { body: { email: 'TEACHER@attendance.local ', password: 'Demo123!' } })
    assert.equal(status, 200)
    assert.deepEqual(body.user, { id: 'teacher-001', name: 'Dr. Amara Okafor', role: 'Teacher', email: 'teacher@attendance.local' })
    assert.ok(body.accessToken.length >= 40)
    assert.equal(body.user.passwordHash, undefined)
  })

  test('demo sign-in needs no password and returns the demo teacher or student', async () => {
    const asTeacher = await t.call('POST', '/api/auth/demo-login', { body: { role: 'Teacher' } })
    assert.equal(asTeacher.status, 200)
    assert.equal(asTeacher.body.user.id, 'teacher-001')
    assert.equal((await t.call('GET', '/api/dashboard', { token: asTeacher.body.accessToken })).status, 200)
    const asStudent = await t.call('POST', '/api/auth/demo-login', { body: { role: 'Student' } })
    assert.equal(asStudent.body.user.id, 's-001')
    assert.equal((await t.call('POST', '/api/auth/demo-login', { body: { role: 'Admin' } })).status, 400)
  })

  test('wrong password and unknown email get the same response', async () => {
    const wrong = await t.call('POST', '/api/auth/login', { body: { email: TEACHER, password: 'nope' } })
    const unknown = await t.call('POST', '/api/auth/login', { body: { email: 'ghost@attendance.local', password: 'nope' } })
    assert.equal(wrong.status, 401)
    assert.deepEqual(wrong.body, unknown.body)
  })

  test('protected routes need a valid token; logout revokes it', async () => {
    assert.equal((await t.call('GET', '/api/dashboard')).status, 401)
    assert.equal((await t.call('GET', '/api/dashboard', { token: 'forged' })).status, 401)
    const token = await t.login(TEACHER)
    assert.equal((await t.call('GET', '/api/auth/me', { token })).body.user.id, 'teacher-001')
    assert.equal((await t.call('POST', '/api/auth/logout', { token })).status, 204)
    assert.equal((await t.call('GET', '/api/auth/me', { token })).status, 401)
  })

  test('tokens expire', async () => {
    const token = await t.login(SAM)
    t.clock.advance((t.config.tokenTtlMinutes + 1) * 60000)
    assert.equal((await t.call('GET', '/api/auth/me', { token })).status, 401)
    t.clock.advance(-(t.config.tokenTtlMinutes + 1) * 60000)
  })

  test('roles are enforced', async () => {
    assert.equal((await t.call('GET', '/api/dashboard', { token: alex })).status, 403)
    assert.equal((await t.call('POST', '/api/sessions', { token: alex })).status, 403)
    assert.equal((await t.call('POST', '/api/attendance/check-in', { token: teacher, body: { sessionId: 'x', code: '123456' } })).status, 403)
  })
})

describe('dashboard and courses', () => {
  test('dashboard keeps the fields the client uses and computes real metrics', async () => {
    const { status, body } = await t.call('GET', '/api/dashboard', { token: teacher })
    assert.equal(status, 200)
    for (const key of ['course', 'courseCode', 'room', 'teacher', 'totalStudents', 'averageAttendance', 'classesThisWeek', 'checkedIn', 'activeSession', 'attendance', 'students', 'latestSession', 'latestAttendance']) {
      assert.ok(key in body, `dashboard.${key}`)
    }
    assert.equal(body.totalStudents, 8)
    assert.equal(typeof body.averageAttendance, 'number')
    assert.deepEqual(Object.keys(body.students[0]).sort(), ['course', 'email', 'id', 'initials', 'name'])
  })

  test('teachers only see their own courses', async () => {
    const mine = await t.call('GET', '/api/courses', { token: teacher })
    assert.deepEqual(mine.body.map(course => course.code), ['UXD-204'])
    assert.equal((await t.call('GET', '/api/dashboard?courseId=course-dsa-110', { token: teacher })).status, 404)
    assert.equal((await t.call('GET', '/api/courses/course-uxd-204/roster', { token: otherTeacher })).status, 404)
    const alexCourses = await t.call('GET', '/api/courses', { token: alex })
    assert.deepEqual(alexCourses.body.map(course => course.code).sort(), ['DSA-110', 'UXD-204'])
  })
})

describe('sessions and check-in', () => {
  test('full check-in flow, duplicate check-in and closing', async () => {
    const session = await startSession()
    assert.match(session.code, /^\d{6}$/)
    assert.equal(session.isOpen, true)

    const active = await t.call('GET', '/api/sessions/active', { token: alex })
    assert.equal(active.body.id, session.id)
    assert.equal(active.body.code, undefined, 'students never receive the code')

    const wrong = await t.call('POST', '/api/attendance/check-in', { token: alex, body: { sessionId: session.id, code: session.code === '000000' ? '111111' : '000000' } })
    assert.equal(wrong.status, 400)

    const ok = await t.call('POST', '/api/attendance/check-in', { token: alex, body: { sessionId: session.id, code: session.code } })
    assert.equal(ok.status, 201)
    assert.equal(ok.body.entry.status, 'Present')
    const again = await t.call('POST', '/api/attendance/check-in', { token: alex, body: { sessionId: session.id, code: session.code } })
    assert.equal(again.status, 200)
    assert.match(again.body.message, /already checked in/)

    const entries = await t.call('GET', `/api/sessions/${session.id}/attendance`, { token: teacher })
    assert.deepEqual(entries.body.map(entry => entry.studentId), ['s-001'])

    assert.equal((await t.call('POST', `/api/sessions/${session.id}/close`, { token: teacher })).status, 204)
    assert.equal((await t.call('GET', '/api/sessions/active', { token: alex })).status, 204)
    const late = await t.call('POST', '/api/attendance/check-in', { token: sam, body: { sessionId: session.id, code: session.code } })
    assert.equal(late.status, 400)
    assert.match(late.body.message, /ended/)
  })

  test('starting a new session closes the previous one for the course', async () => {
    const first = await startSession()
    const second = await startSession()
    const old = await t.call('GET', `/api/sessions/${first.id}`, { token: teacher })
    assert.equal(old.body.isOpen, false)
    assert.ok(old.body.endsAt)
    await t.call('POST', `/api/sessions/${second.id}/close`, { token: teacher })
  })

  test('codes expire and can be rotated', async () => {
    const session = await startSession()
    t.clock.advance((t.config.checkInCodeTtlSeconds + 1) * 1000)
    const expired = await t.call('POST', '/api/attendance/check-in', { token: sam, body: { sessionId: session.id, code: session.code } })
    assert.equal(expired.status, 400)
    const rotated = await t.call('POST', `/api/sessions/${session.id}/refresh-code`, { token: teacher })
    assert.equal(rotated.status, 200)
    assert.ok(Date.parse(rotated.body.codeExpiresAt) > Date.parse(session.codeExpiresAt))
    const ok = await t.call('POST', '/api/attendance/check-in', { token: sam, body: { sessionId: session.id, code: rotated.body.code } })
    assert.equal(ok.status, 201)
    await t.call('POST', `/api/sessions/${session.id}/close`, { token: teacher })
  })

  test('check-ins after the grace period are Late', async () => {
    const session = await startSession()
    t.clock.advance((t.config.lateAfterMinutes + 1) * 60000)
    const rotated = (await t.call('POST', `/api/sessions/${session.id}/refresh-code`, { token: teacher })).body
    const result = await t.call('POST', '/api/attendance/check-in', { token: alex, body: { sessionId: session.id, code: rotated.code } })
    assert.equal(result.body.entry.status, 'Late')
    await t.call('POST', `/api/sessions/${session.id}/close`, { token: teacher })
  })

  test('students cannot check in to courses they are not enrolled in', async () => {
    const other = (await t.call('POST', '/api/sessions', { token: otherTeacher, body: { courseId: 'course-dsa-110' } })).body
    const result = await t.call('POST', '/api/attendance/check-in', { token: sam, body: { sessionId: other.id, code: other.code } })
    assert.equal(result.status, 403)
    assert.equal((await t.call('POST', `/api/sessions/${other.id}/close`, { token: teacher })).status, 404, 'teachers cannot close other courses\' sessions')
    await t.call('POST', `/api/sessions/${other.id}/close`, { token: otherTeacher })
  })

  test('check-in input is validated', async () => {
    const result = await t.call('POST', '/api/attendance/check-in', { token: alex, body: { sessionId: 'x', code: '12ab' } })
    assert.equal(result.status, 400)
    assert.equal(result.body.details[0].field, 'code')
  })
})

describe('manual attendance and corrections', () => {
  const week = 'session-uxd-204-week-4'
  const path = studentId => `/api/sessions/${week}/attendance/${studentId}`
  let open

  beforeEach(async () => { open = await startSession() })

  test('first mark needs no reason; all four statuses are accepted', async () => {
    const students = ['s-001', 's-002', 's-003', 's-004']
    for (const [index, status] of ['Present', 'Absent', 'Late', 'Excused'].entries()) {
      const result = await t.call('PUT', `/api/sessions/${open.id}/attendance/${students[index]}`, { token: teacher, body: { status } })
      assert.equal(result.status, 201, status)
      assert.equal(result.body.status, status)
      assert.equal(result.body.source, 'Manual')
    }
    const invalid = await t.call('PUT', `/api/sessions/${open.id}/attendance/s-005`, { token: teacher, body: { status: 'Sick' } })
    assert.equal(invalid.status, 400)
  })

  test('mark-absent fills in everyone without a record', async () => {
    await t.call('PUT', `/api/sessions/${open.id}/attendance/s-001`, { token: teacher, body: { status: 'Present' } })
    const result = await t.call('POST', `/api/sessions/${open.id}/attendance/mark-absent`, { token: teacher })
    assert.deepEqual(result.body, { marked: 7 })
    const roster = await t.call('GET', `/api/sessions/${open.id}/roster`, { token: teacher })
    assert.equal(roster.body.filter(row => row.entry?.status === 'Absent').length, 7)
  })

  test('correcting a record requires a reason and is written to the audit trail', async () => {
    const missing = await t.call('PUT', path('s-002'), { token: teacher, body: { status: 'Absent' } })
    assert.equal(missing.status, 400)
    assert.equal(missing.body.details[0].field, 'reason')
    const blank = await t.call('PUT', path('s-002'), { token: teacher, body: { status: 'Absent', reason: '  ' } })
    assert.equal(blank.status, 400)

    const fixed = await t.call('PUT', path('s-002'), { token: teacher, body: { status: 'Absent', reason: 'Left after roll call' } })
    assert.equal(fixed.status, 200)
    assert.equal(fixed.body.status, 'Absent')
    assert.equal(fixed.body.lastChangeReason, 'Left after roll call')

    const excused = await t.call('PUT', path('s-002'), { token: teacher, body: { status: 'Excused', reason: 'Medical note', expectedUpdatedAt: fixed.body.updatedAt } })
    assert.equal(excused.status, 200)

    const history = (await t.call('GET', `${path('s-002')}/history`, { token: teacher })).body
    assert.deepEqual(history.map(item => [item.action, item.oldStatus, item.newStatus, item.reason]), [
      ['Created', null, 'Late', null],
      ['StatusChanged', 'Late', 'Absent', 'Left after roll call'],
      ['StatusChanged', 'Absent', 'Excused', 'Medical note'],
    ])
    assert.equal(history[1].changedBy.name, 'Dr. Amara Okafor')
    assert.ok(history[1].changedAt < history[2].changedAt)

    const courseAudit = (await t.call('GET', '/api/courses/course-uxd-204/audit?action=StatusChanged', { token: teacher })).body
    assert.ok(courseAudit.length >= 2)
    assert.ok(courseAudit.every(item => item.action === 'StatusChanged' && item.reason))
    const sessionAudit = (await t.call('GET', `/api/sessions/${week}/audit`, { token: teacher })).body
    assert.ok(sessionAudit.some(item => item.reason === 'Medical note'))
  })

  test('stale edits and no-op changes are rejected', async () => {
    const stale = await t.call('PUT', path('s-005'), { token: teacher, body: { status: 'Late', reason: 'Bus delay', expectedUpdatedAt: '2020-01-01T00:00:00.000Z' } })
    assert.equal(stale.status, 409)
    const same = await t.call('PUT', path('s-005'), { token: teacher, body: { status: 'Absent', reason: 'Same status' } })
    assert.equal(same.status, 409)
  })

  test('only the course teacher can mark or read audit history; students are not enrollable targets', async () => {
    assert.equal((await t.call('PUT', path('s-001'), { token: otherTeacher, body: { status: 'Absent', reason: 'Not mine' } })).status, 404)
    assert.equal((await t.call('GET', `${path('s-001')}/history`, { token: otherTeacher })).status, 404)
    assert.equal((await t.call('GET', `${path('s-001')}/history`, { token: alex })).status, 403)
    assert.equal((await t.call('PUT', path('teacher-002'), { token: teacher, body: { status: 'Present' } })).status, 400)
  })

  test('a student cannot override a teacher decision by checking in', async () => {
    await t.call('PUT', `/api/sessions/${open.id}/attendance/s-001`, { token: teacher, body: { status: 'Excused', reason: 'Approved leave' } })
    const result = await t.call('POST', '/api/attendance/check-in', { token: alex, body: { sessionId: open.id, code: open.code } })
    assert.equal(result.status, 200)
    assert.equal(result.body.entry.status, 'Excused')
  })

  test('students see their own history including corrections', async () => {
    const mine = (await t.call('GET', '/api/me/attendance', { token: sam })).body
    assert.ok(mine.length >= 6)
    assert.ok(mine.every(row => row.course && row.status && row.startsAt))
  })
})

test('demo sign-in can be switched off', async () => {
  const locked = await startTestServer({ env: { DEMO_LOGIN: 'false' } })
  try {
    assert.equal((await locked.call('POST', '/api/auth/demo-login', { body: { role: 'Teacher' } })).status, 404)
  } finally { await locked.close() }
})
