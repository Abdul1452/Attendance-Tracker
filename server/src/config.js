import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const serverRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const toInt = (value, fallback, name) => {
  if (value === undefined || value === '') return fallback
  const parsed = Number.parseInt(value, 10)
  if (!Number.isFinite(parsed) || parsed < 0) throw new Error(`Environment variable ${name} must be a non-negative integer.`)
  return parsed
}

/**
 * Reads configuration from environment variables. Everything has a safe
 * development default so `npm run dev` works without a .env file.
 * @param {NodeJS.ProcessEnv} env
 */
export function loadConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV ?? 'development'
  const databaseFile = env.DATABASE_FILE ?? resolve(serverRoot, 'data', 'attendance.db')
  return Object.freeze({
    nodeEnv,
    isProduction: nodeEnv === 'production',
    host: env.HOST ?? '127.0.0.1',
    port: toInt(env.PORT, 3000, 'PORT'),
    databaseFile: databaseFile === ':memory:' ? databaseFile : resolve(databaseFile),
    /** Run pending migrations when the server boots. */
    migrateOnStart: (env.MIGRATE_ON_START ?? 'true') !== 'false',
    /** Comma separated list of origins allowed to call the API from another origin. */
    corsOrigins: (env.CORS_ORIGINS ?? '').split(',').map(origin => origin.trim()).filter(Boolean),
    tokenTtlMinutes: toInt(env.TOKEN_TTL_MINUTES, 8 * 60, 'TOKEN_TTL_MINUTES'),
    checkInCodeTtlSeconds: toInt(env.CHECK_IN_CODE_TTL_SECONDS, 60, 'CHECK_IN_CODE_TTL_SECONDS'),
    /** Check-ins later than this many minutes after the session start are recorded as Late. 0 disables. */
    lateAfterMinutes: toInt(env.LATE_AFTER_MINUTES, 15, 'LATE_AFTER_MINUTES'),
    seedPassword: env.SEED_PASSWORD ?? 'Demo123!',
    /** One-click demo sign-in without a password (POST /api/auth/demo-login). Off by default in production. */
    demoLogin: (env.DEMO_LOGIN ?? (nodeEnv === 'production' ? 'false' : 'true')) !== 'false',
    /** Insert the demo seed data on start-up when the database has no users yet. Off by default in production. */
    seedOnStart: (env.SEED_ON_START ?? (nodeEnv === 'production' ? 'false' : 'true')) !== 'false',
  })
}
