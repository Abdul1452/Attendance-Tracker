import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import Database from 'better-sqlite3'

/**
 * Opens the SQLite database with the settings every connection needs.
 * @param {string} file Path to the database file, or ':memory:'
 * @returns {import('better-sqlite3').Database}
 */
export function openDatabase(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const db = new Database(file)
  // WAL lets readers continue while one request writes.
  if (file !== ':memory:') db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  db.pragma('busy_timeout = 5000')
  db.pragma('synchronous = NORMAL')
  if (db.pragma('foreign_keys', { simple: true }) !== 1) throw new Error('SQLite foreign key enforcement could not be enabled.')
  return db
}
