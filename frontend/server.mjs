import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadLocalEnv } from './api/_lib/load-env.js'
import { routeApi } from './api/_lib/handlers.js'

loadLocalEnv()


const __dirname = fileURLToPath(new URL('.', import.meta.url))
const dist = join(__dirname, 'dist')
const port = Number(process.env.PORT || 4793)

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
}

function safePath(urlPath) {
  let decoded
  try {
    decoded = decodeURIComponent(urlPath.split('?')[0])
  } catch {
    return null
  }
  const filePath = resolve(dist, '.' + normalize('/' + decoded))
  return filePath === dist || filePath.startsWith(dist + sep) ? filePath : null
}

async function serveStatic(req, res, urlPath) {
  const filePath = safePath(urlPath === '/' ? '/index.html' : urlPath)
  try {
    if (!filePath) throw new Error('outside dist')
    const data = await readFile(filePath)
    res.writeHead(200, { 'Content-Type': TYPES[extname(filePath)] || 'application/octet-stream' })
    res.end(data)
  } catch {
    // SPA fallback
    try {
      const data = await readFile(join(dist, 'index.html'))
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(data)
    } catch {
      res.writeHead(404).end('Not found')
    }
  }
}

createServer(async (req, res) => {
  const host = req.headers.host || `127.0.0.1:${port}`
  const url = new URL(req.url || '/', `http://${host}`)
  if (url.pathname.startsWith('/api/') || url.pathname === '/api') {
    // Handlers parse query from req.url — keep path + search.
    req.url = url.pathname + url.search
    return routeApi(req, res, url.pathname)
  }
  return serveStatic(req, res, url.pathname)
}).listen(port, '127.0.0.1', () => {
  console.log(`cursorhack listening on http://127.0.0.1:${port}`)
})
