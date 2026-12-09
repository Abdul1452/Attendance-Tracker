/** Conservative security headers for a JSON-only API. */
export function securityHeaders(_request, response, next) {
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('X-Frame-Options', 'DENY')
  response.setHeader('Referrer-Policy', 'no-referrer')
  response.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  response.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
  response.setHeader('Cache-Control', 'no-store')
  next()
}

/**
 * Minimal CORS support. By default the client reaches the API through the Vite
 * proxy (same origin) so no origins are allowed. Set CORS_ORIGINS to permit
 * specific cross-origin callers, e.g. a separately hosted web client.
 * @param {string[]} allowedOrigins
 */
export function cors(allowedOrigins) {
  const allowed = new Set(allowedOrigins)
  return (request, response, next) => {
    const origin = request.headers.origin
    if (origin && allowed.has(origin)) {
      response.setHeader('Access-Control-Allow-Origin', origin)
      response.setHeader('Vary', 'Origin')
      response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
      response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS')
      response.setHeader('Access-Control-Max-Age', '600')
    }
    if (request.method === 'OPTIONS') { response.status(204).end(); return }
    next()
  }
}

/** Structured one-line request logging; silent in tests. */
export function requestLogger(enabled) {
  return (request, response, next) => {
    const started = process.hrtime.bigint()
    request.log = (level, message, error) => {
      if (!enabled && level !== 'error') return
      const line = JSON.stringify({ level, message, method: request.method, path: request.path, error: error instanceof Error ? error.message : undefined })
      if (level === 'error') console.error(line, error instanceof Error ? error.stack : '')
      else console.log(line)
    }
    if (enabled) {
      response.on('finish', () => {
        const ms = Number(process.hrtime.bigint() - started) / 1e6
        console.log(JSON.stringify({ level: 'info', method: request.method, path: request.path, status: response.statusCode, ms: Math.round(ms) }))
      })
    }
    next()
  }
}
