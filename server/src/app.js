import express from 'express'
import { cors, requestLogger, securityHeaders } from './middleware/security.js'
import { errorHandler, notFoundHandler } from './middleware/errors.js'

/**
 * Builds the Express application. Dependencies are injected so tests can run
 * the real app against an isolated database file.
 * @param {{ db: import('better-sqlite3').Database, config: ReturnType<typeof import('./config.js').loadConfig> }} deps
 */
export function createApp({ db, config }) {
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
  api.use(notFoundHandler)

  app.use('/api', api)
  app.use(notFoundHandler)
  app.use(errorHandler)
  return app
}
