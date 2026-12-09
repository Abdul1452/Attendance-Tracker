import express from 'express'
import { cors, requestLogger, securityHeaders } from './middleware/security.js'
import { errorHandler, notFoundHandler } from './middleware/errors.js'
import { createRepositories } from './repositories/index.js'
import { createAccess } from './services/access.js'
import { createAuthService } from './services/authService.js'
import { createSessionService } from './services/sessionService.js'
import { createAttendanceService } from './services/attendanceService.js'
import { createCourseService } from './services/courseService.js'
import { createApiRouter } from './routes/index.js'

/** Wires repositories and services together. `clock` is injectable for tests. */
export function createServices({ db, config, clock = () => new Date() }) {
  const repos = createRepositories(db)
  const access = createAccess({ repos })
  const deps = { db, repos, access, config, clock }
  return {
    auth: createAuthService(deps),
    sessions: createSessionService(deps),
    attendance: createAttendanceService(deps),
    courses: createCourseService(deps),
  }
}

/**
 * Builds the Express application. Dependencies are injected so tests can run
 * the real app against an isolated database file.
 * @param {{ db: import('better-sqlite3').Database, config: ReturnType<typeof import('./config.js').loadConfig>, clock?: () => Date }} deps
 */
export function createApp({ db, config, clock }) {
  const services = createServices({ db, config, clock })
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', 'loopback')

  app.use(requestLogger(config.nodeEnv !== 'test'))
  app.use(securityHeaders)
  app.use(cors(config.corsOrigins))
  app.use(express.json({ limit: '20kb' }))

  const api = express.Router()
  api.get('/health', (_request, response) => {
    db.prepare('SELECT 1').get()
    response.json({ status: 'ok', database: 'ok' })
  })
  api.use(createApiRouter({ services }))
  api.use(notFoundHandler)

  app.use('/api', api)
  app.use(notFoundHandler)
  app.use(errorHandler)
  return app
}
