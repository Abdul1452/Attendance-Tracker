#!/usr/bin/env node
/*
 * Database commands:
 *   node src/db/cli.js migrate              apply pending migrations
 *   node src/db/cli.js status               list migrations and whether they are applied
 *   node src/db/cli.js seed                 migrate, then insert demo data (idempotent)
 *   node src/db/cli.js reset --yes          delete the database file, migrate and seed
 * Seeding and resetting refuse to run when NODE_ENV=production unless --allow-production is passed.
 */
import { existsSync, rmSync } from 'node:fs'
import { loadConfig } from '../config.js'
import { openDatabase } from './connection.js'
import { migrate, migrationStatus } from './migrate.js'
import { seed } from './seed.js'

const [command, ...flags] = process.argv.slice(2)
const config = loadConfig()
const log = message => console.log(message)

const guardProduction = () => {
  if (config.isProduction && !flags.includes('--allow-production')) {
    throw new Error(`Refusing to run "${command}" with NODE_ENV=production. Pass --allow-production if you really mean it.`)
  }
}

async function main() {
  switch (command) {
    case 'migrate': {
      const db = openDatabase(config.databaseFile)
      const { applied } = migrate(db, { log })
      log(applied.length ? `Database is up to date (${applied.length} applied).` : 'No pending migrations.')
      db.close()
      return
    }
    case 'status': {
      const db = openDatabase(config.databaseFile)
      for (const row of migrationStatus(db)) log(`${row.appliedAt ? 'applied ' : 'pending '} ${row.file}${row.appliedAt ? `  (${row.appliedAt})` : ''}`)
      db.close()
      return
    }
    case 'seed': {
      guardProduction()
      const db = openDatabase(config.databaseFile)
      migrate(db, { log })
      const counts = await seed(db, { password: config.seedPassword })
      log(`Seed complete. New rows: ${Object.entries(counts).map(([key, value]) => `${key}=${value}`).join(', ')}`)
      db.close()
      return
    }
    case 'reset': {
      guardProduction()
      if (!flags.includes('--yes')) throw new Error('reset deletes every row in the database. Re-run with --yes to confirm.')
      if (config.databaseFile !== ':memory:') {
        for (const suffix of ['', '-wal', '-shm']) if (existsSync(config.databaseFile + suffix)) rmSync(config.databaseFile + suffix)
      }
      const db = openDatabase(config.databaseFile)
      migrate(db, { log })
      await seed(db, { password: config.seedPassword })
      log(`Database reset and seeded at ${config.databaseFile}`)
      db.close()
      return
    }
    default:
      throw new Error(`Unknown command "${command ?? ''}". Use one of: migrate, status, seed, reset.`)
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
