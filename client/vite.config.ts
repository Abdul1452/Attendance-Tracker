import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The attendance API lives in ../server (Express + SQLite). During development
// Vite forwards /api requests to it, so the client keeps using same-origin
// paths like `/api/dashboard`. Override the target with API_URL if the API
// runs elsewhere, e.g. API_URL=http://127.0.0.1:4000 npm run dev
const apiTarget = process.env.API_URL ?? 'http://127.0.0.1:3000'

const apiProxy = {
  '/api': {
    target: apiTarget,
    changeOrigin: false,
    configure: (proxy: { on: (event: 'error', listener: (error: Error, request: unknown, response: unknown) => void) => void }) => {
      // Give the UI a readable message instead of a blank 500 when the API is not running.
      proxy.on('error', (_error, _request, response) => {
        const res = response as { headersSent?: boolean; writeHead?: (status: number, headers: Record<string, string>) => void; end?: (body: string) => void }
        if (!res.writeHead || res.headersSent) return
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end?.(JSON.stringify({ message: `The attendance API is not reachable at ${apiTarget}. Start it with "npm run dev" from the project root or "npm run dev" in server/.` }))
      })
    },
  },
}

export default defineConfig({
  plugins: [react()],
  server: { proxy: apiProxy },
  preview: { proxy: apiProxy },
})
