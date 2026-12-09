import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const client = process.cwd()
const vite = resolve(client, 'node_modules/vite/bin/vite.js')
const playwright = resolve(client, 'node_modules/@playwright/test/cli.js')
const serverDir = resolve(client, '../server')
for (const file of [vite, playwright]) {
  if (!existsSync(file)) {
    console.error('Run npm install in the client folder before the end-to-end test.')
    process.exit(1)
  }
}
if (!existsSync(resolve(serverDir, 'node_modules'))) {
  console.error('Run npm install in the server folder before the end-to-end test.')
  process.exit(1)
}

// The API runs against a throw-away SQLite database so tests never touch development data.
const apiPort = process.env.E2E_API_PORT ?? '3100'
const dataDir = mkdtempSync(join(tmpdir(), 'attendance-e2e-'))
const apiEnv = { ...process.env, NODE_ENV: 'test', PORT: apiPort, HOST: '127.0.0.1', DATABASE_FILE: join(dataDir, 'e2e.db') }
const seed = spawnSync(process.execPath, ['src/db/cli.js', 'seed'], { cwd: serverDir, env: apiEnv, stdio: 'inherit', windowsHide: true })
if (seed.status !== 0) { rmSync(dataDir, { recursive: true, force: true }); process.exit(seed.status ?? 1) }
const api = spawn(process.execPath, ['src/server.js'], { cwd: serverDir, env: apiEnv, stdio: 'inherit', windowsHide: true })

const server = spawn(process.execPath, [vite, '--host', '127.0.0.1'], { cwd: client, env: { ...process.env, API_URL: `http://127.0.0.1:${apiPort}` }, stdio: 'inherit', windowsHide: true })
const waitForServer = async () => {
  const deadline = Date.now() + 30000
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error('The local web server stopped during startup.')
    if (api.exitCode !== null) throw new Error('The attendance API stopped during startup.')
    try { if ((await fetch('http://127.0.0.1:5173/api/health')).ok) return } catch { /* keep waiting while Vite and the API start */ }
    await new Promise(resolveDelay => setTimeout(resolveDelay, 250))
  }
  throw new Error('Timed out waiting for the local web server.')
}

let resultCode = 1
try {
  await waitForServer()
  const result = spawnSync(process.execPath, [playwright, 'test', '--config', process.env.PLAYWRIGHT_CONFIG ?? resolve(client, 'playwright.config.ts')], { cwd: client, stdio: 'inherit', windowsHide: true })
  if (result.error) throw result.error
  resultCode = result.status ?? 1
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
} finally {
  for (const child of [server, api]) {
    if (child.exitCode === null) child.kill()
    if (child.exitCode === null) await Promise.race([once(child, 'exit'), new Promise(resolveDelay => setTimeout(resolveDelay, 3000))])
  }
  rmSync(dataDir, { recursive: true, force: true })
}
process.exitCode = resultCode
