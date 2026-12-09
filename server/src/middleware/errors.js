import { HttpError } from '../lib/errors.js'

/** 404 for unknown /api routes. */
export function notFoundHandler(_request, response) {
  response.status(404).json({ message: 'API route was not found.' })
}

/**
 * Central error handler. Client-safe HttpErrors are returned as-is; anything
 * else is logged and reported as a generic 500 so internals never leak.
 */
// Express identifies error handlers by their four parameters.
// eslint-disable-next-line no-unused-vars
export function errorHandler(error, request, response, _next) {
  if (error instanceof HttpError) {
    response.status(error.status).json({ message: error.message, ...(error.details ? { details: error.details } : {}) })
    return
  }
  // Malformed JSON bodies and oversized payloads from express.json().
  if (error?.type === 'entity.parse.failed') {
    response.status(400).json({ message: 'Request body must be valid JSON.' })
    return
  }
  if (error?.type === 'entity.too.large') {
    response.status(413).json({ message: 'Request body is too large.' })
    return
  }
  if (typeof error?.code === 'string' && error.code.startsWith('SQLITE_CONSTRAINT')) {
    request.log?.('warn', 'Constraint violation', error)
    response.status(409).json({ message: 'The change conflicts with existing data.' })
    return
  }
  request.log?.('error', 'Unhandled error', error)
  if (!request.log) console.error(error)
  response.status(500).json({ message: 'Something went wrong on the server. Please try again.' })
}
