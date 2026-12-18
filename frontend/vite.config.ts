import react from '@vitejs/plugin-react'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { defineConfig, type Plugin } from 'vite'

/**
 * Serves `/api/*` during `npm run dev` from the same handlers used in production.
 * Demo credentials and sessions never enter the client bundle.
 */
function localApiPlugin(): Plugin {
  return {
    name: 'cursorhack-local-api',
    async configureServer(server) {
      const { loadLocalEnv } = await import('./api/_lib/load-env.js' as string)
      ;(loadLocalEnv as () => void)()
      server.middlewares.use(async (req, res, next) => {
        const url = req.url || ''
        if (!url.startsWith('/api')) return next()
        try {
          // JS handlers shared with production — no types on purpose.
          const { routeApi } = await import('./api/_lib/handlers.js' as string)
          const pathname = url.split('?')[0]
          await (routeApi as (req: IncomingMessage, res: ServerResponse, path: string) => Promise<void>)(
            req as IncomingMessage,
            res as ServerResponse,
            pathname,
          )
        } catch (err) {
          console.error('[api]', err)
          if (!res.headersSent) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ detail: 'API error' }))
          }
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), localApiPlugin()],
  server: {
    host: '127.0.0.1',
    port: 4791,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 4792,
    strictPort: true,
  },
})
