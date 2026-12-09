import { badRequest } from '../lib/errors.js'

/**
 * Parses `input` with a zod schema and throws a 400 with field-level details
 * when it does not match.
 * @template T
 * @param {import('zod').ZodType<T>} schema
 * @param {unknown} input
 * @returns {T}
 */
export function parse(schema, input) {
  const result = schema.safeParse(input ?? {})
  if (result.success) return result.data
  const details = result.error.issues.map(issue => ({ field: issue.path.join('.') || '(body)', message: issue.message }))
  const first = details[0]
  throw badRequest(first ? `${first.field === '(body)' ? 'Request' : first.field}: ${first.message}` : 'Request is invalid.', details)
}
