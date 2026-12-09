/** "Alex Morgan" -> "AM", "Dr. Amara Okafor" -> "AO" */
export function initials(name) {
  const parts = String(name).replace(/^(dr|prof|mr|mrs|ms)\.?\s+/i, '').split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  const first = parts[0][0]
  const last = parts.length > 1 ? parts[parts.length - 1][0] : ''
  return (first + last).toUpperCase()
}

/** Public user shape returned by the API (never includes the password hash). */
export const toPublicUser = user => ({ id: user.id, name: user.name, role: user.role, email: user.email })

/** Attendance entry shape used by the client roster. */
export const toEntry = record => ({
  id: record.id,
  studentId: record.studentId,
  studentName: record.studentName,
  initials: initials(record.studentName),
  status: record.status,
  source: record.source,
  recordedAt: record.recordedAt,
  updatedAt: record.updatedAt,
  updatedBy: record.updatedByName ?? record.updatedBy,
  lastChangeReason: record.changeReason ?? null,
})

/** Audit trail entry shape. */
export const toAuditEntry = row => ({
  id: row.id,
  recordId: row.recordId,
  sessionId: row.sessionId,
  ...(row.sessionStartsAt ? { sessionStartsAt: row.sessionStartsAt } : {}),
  studentId: row.studentId,
  studentName: row.studentName,
  action: row.action,
  oldStatus: row.oldStatus,
  newStatus: row.newStatus,
  reason: row.reason,
  source: row.source,
  changedBy: { id: row.changedBy, name: row.changedByName, role: row.changedByRole },
  changedAt: row.changedAt,
})

/**
 * Session shape. The six-digit check-in code is only included for the
 * course's teacher.
 */
export function toSession(session, { includeCode = false } = {}) {
  const result = {
    id: session.id,
    courseId: session.courseId,
    course: session.course,
    courseCode: session.courseCode,
    room: session.room,
    startsAt: session.startsAt,
    endsAt: session.endsAt ?? null,
    isOpen: session.isOpen,
    codeExpiresAt: session.codeExpiresAt ?? null,
  }
  if (includeCode && session.isOpen) result.code = session.code
  return result
}

/** Monday 00:00 UTC of the week containing `date`. */
export function startOfWeekUtc(date) {
  const day = (date.getUTCDay() + 6) % 7
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - day))
}
