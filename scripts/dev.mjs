// Starts the API (with migrations + idempotent seed) and the Vite client together.
// Usage from the project root: npm run dev
import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const serverDir = resolve(root, 'server')
const clientDir = resolve(root, 'client')
const vite = resolve(clientDir, 'node_modules/vite/bin/vite.js')

if (!existsSync(resolve(serverDir, 'node_modules')) || !existsSync(vite)) {
  console.error('Dependencies are missing. Run "npm run setup" from the project root first.')
  process.exit(1)
}

const seed = spawnSync(process.execPath, ['src/db/cli.js', 'seed'], { cwd: serverDir, stdio: 'inherit', windowsHide: true })
if (seed.status !== 0) process.exit(seed.status ?? 1)

const children = [
  spawn(process.execPath, ['--watch', 'src/server.js'], { cwd: serverDir, stdio: 'inherit', windowsHide: true }),
  spawn(process.execPath, [vite], { cwd: clientDir, stdio: 'inherit', windowsHide: true }),
]

const stop = () => { for (const child of children) if (child.exitCode === null) child.kill() }
for (const child of children) child.on('exit', code => { stop(); process.exitCode = code ?? 0 })
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
