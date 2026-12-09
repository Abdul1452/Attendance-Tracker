import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig } from '../src/config.js'
import { createApp } from '../src/app.js'
import { openDatabase } from '../src/db/connection.js'
import { migrate } from '../src/db/migrate.js'
import { seed } from '../src/db/seed.js'

export const PASSWORD = 'Demo123!'
export const TEACHER = 'teacher@attendance.local'
export const OTHER_TEACHER = 'lena@attendance.local'
export const ALEX = 'alex@student.attendance.local'
export const SAM = 'sam@student.attendance.local'

/** A clock tests can move forward. */
export function testClock(start = '2026-12-09T09:00:00.000Z') {
  let now = Date.parse(start)
  const clock = () => new Date(now)
  clock.advance = ms => { now += ms }
  clock.set = iso => { now = Date.parse(iso) }
  return clock
}

/**
 * Starts the real app on a random port against a fresh, migrated and seeded
 * SQLite file in a temporary directory.
 */
export async function startTestServer({ env = {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'attendance-test-'))
  const config = loadConfig({ NODE_ENV: 'test', DATABASE_FILE: join(dir, 'test.db'), ...env })
  const db = openDatabase(config.databaseFile)
  migrate(db)
  await seed(db, { password: PASSWORD })
  const clock = testClock()
  const app = createApp({ db, config, clock })
  const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)) })
  const base = `http://127.0.0.1:${server.address().port}`

  /** JSON request helper: returns { status, body }. */
  const call = async (method, path, { token, body, raw } = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
    })
    const text = await response.text()
    return { status: response.status, body: text ? JSON.parse(text) : undefined, headers: response.headers }
  }
  const login = async email => {
    const { status, body } = await call('POST', '/api/auth/login', { body: { email, password: PASSWORD } })
    if (status !== 200) throw new Error(`login failed for ${email}: ${status}`)
    return body.accessToken
  }
  const close = async () => {
    await new Promise(resolve => server.close(resolve))
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
  return { base, db, config, clock, call, login, close, dir }
}
