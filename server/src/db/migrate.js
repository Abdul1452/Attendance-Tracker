import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), 'migrations')
const FILE_PATTERN = /^(\d{3})_([a-z0-9_]+)\.sql$/

/** Reads migration files in version order. */
export function loadMigrations(dir = migrationsDir) {
  const files = readdirSync(dir).filter(file => file.endsWith('.sql')).sort()
  const seen = new Set()
  return files.map(file => {
    const match = FILE_PATTERN.exec(file)
    if (!match) throw new Error(`Migration file "${file}" must be named NNN_description.sql`)
    const version = Number(match[1])
    if (seen.has(version)) throw new Error(`Duplicate migration version ${match[1]}`)
    seen.add(version)
    const sql = readFileSync(join(dir, file), 'utf8')
    return { version, name: match[2], file, sql, checksum: createHash('sha256').update(sql).digest('hex') }
  })
}

const ensureTable = db => db.exec(`
  CREATE TABLE IF NOT EXISTS schema_migrations (
    version    INTEGER PRIMARY KEY,
    name       TEXT NOT NULL,
    checksum   TEXT NOT NULL,
    applied_at TEXT NOT NULL
  ) STRICT;
`)

/**
 * Applies pending migrations, each in its own transaction. Refuses to run if a
 * migration that was already applied has since been edited.
 * @param {import('better-sqlite3').Database} db
 * @returns {{ applied: string[] }}
 */
export function migrate(db, { dir, log = () => {} } = {}) {
  ensureTable(db)
  const migrations = loadMigrations(dir)
  const applied = new Map(db.prepare('SELECT version, checksum, name FROM schema_migrations').all().map(row => [row.version, row]))

  for (const [version, row] of applied) {
    const migration = migrations.find(item => item.version === version)
    if (!migration) throw new Error(`Database has migration ${version} (${row.name}) that is missing from the code base.`)
    if (migration.checksum !== row.checksum) {
      throw new Error(`Migration ${migration.file} was modified after it was applied. Add a new migration instead of editing an old one.`)
    }
  }

  const record = db.prepare('INSERT INTO schema_migrations (version, name, checksum, applied_at) VALUES (?, ?, ?, ?)')
  const newlyApplied = []
  for (const migration of migrations) {
    if (applied.has(migration.version)) continue
    db.transaction(() => {
      db.exec(migration.sql)
      record.run(migration.version, migration.name, migration.checksum, new Date().toISOString())
    })()
    newlyApplied.push(migration.file)
    log(`Applied migration ${migration.file}`)
  }
  return { applied: newlyApplied }
}

/** Lists every migration with whether it has been applied. */
export function migrationStatus(db, { dir } = {}) {
  ensureTable(db)
  const applied = new Map(db.prepare('SELECT version, applied_at FROM schema_migrations').all().map(row => [row.version, row.applied_at]))
  return loadMigrations(dir).map(migration => ({ file: migration.file, appliedAt: applied.get(migration.version) ?? null }))
}
