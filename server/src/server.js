import { loadConfig } from './config.js'
import { createApp } from './app.js'

const config = loadConfig()
const app = createApp({ config })

const server = app.listen(config.port, config.host, () => {
  console.log(`Attendance API listening on http://${config.host}:${config.port} (${config.nodeEnv})`)
})

const shutdown = signal => {
  console.log(`${signal} received, shutting down.`)
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(1), 5000).unref()
}
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
