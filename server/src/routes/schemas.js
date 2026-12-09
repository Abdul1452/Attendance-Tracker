import { z } from 'zod'

export const id = z.string().trim().min(1, 'is required').max(100, 'is too long')

export const loginBody = z.object({
  email: z.string().trim().toLowerCase().min(3, 'is required').max(254).email('must be a valid email address'),
  password: z.string().min(1, 'is required').max(200),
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
