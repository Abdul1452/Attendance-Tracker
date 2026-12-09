import { z } from 'zod'
import { ATTENDANCE_STATUSES } from '../services/attendanceService.js'

export const id = z.string().trim().min(1, 'is required').max(100, 'is too long')

export const loginBody = z.object({
  email: z.string().trim().toLowerCase().min(3, 'is required').max(254).email('must be a valid email address'),
  password: z.string().min(1, 'is required').max(200),
})

export const demoLoginBody = z.object({
  role: z.enum(['Teacher', 'Student'], { error: 'must be Teacher or Student' }),
})

export const startSessionBody = z.object({
  courseId: id.optional(),
  room: z.string().trim().max(100).optional(),
})

export const checkInBody = z.object({
  sessionId: id,
  code: z.string().trim().regex(/^\d{6}$/, 'must be the 6-digit class code'),
})

export const sessionParams = z.object({ sessionId: id })
export const courseParams = z.object({ courseId: id })
export const courseQuery = z.object({ courseId: id.optional() })
export const listQuery = z.object({ limit: z.coerce.number().int().min(1).max(200).default(50) })

export const attendanceParams = z.object({ sessionId: id, studentId: id })
/** Optional free-text reason; blank strings count as "not given". */
const reason = z.preprocess(
  value => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string({ error: 'must be text' }).trim().min(3, 'must be at least 3 characters').max(500, 'must be at most 500 characters').optional(),
)

export const setStatusBody = z.object({
  status: z.enum(ATTENDANCE_STATUSES, { error: `must be one of ${ATTENDANCE_STATUSES.join(', ')}` }),
  reason,
  expectedUpdatedAt: z.string().datetime({ message: 'must be an ISO timestamp' }).optional(),
})
export const markAbsentBody = z.object({ reason })
export const auditQuery = z.object({
  action: z.enum(['Created', 'StatusChanged']).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
})
