import { getDemoUser } from './demo.js'
import { getHealth, getTamagotchi, lastFetchedAt } from './data.js'
import { clearSessionCookie, readSession, refuseCrossSiteWrite, sessionCookie } from './session.js'
import { methodNotAllowed, readJson, sendError, sendJson } from './http.js'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

function requireUser(req, res) {
  const session = readSession(req)
  if (!session) {
    sendError(res, 401, 'Not logged in')
    return null
  }
  return session
}

/** One-click demo entry — no password, no credential returned to the client. */
export async function handleDemoLogin(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res)
  if (refuseCrossSiteWrite(req)) return sendError(res, 403, 'Forbidden')
  const demo = getDemoUser()
  await wait(350)
  const cookie = sessionCookie({
    username: demo.username,
    connection: { provider: 'garmin', status: 'idle', last_fetched_at: null },
  })
  sendJson(res, 200, { username: demo.username, is_demo: true }, { 'Set-Cookie': cookie })
}

export async function handleLogout(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res)
  if (refuseCrossSiteWrite(req)) return sendError(res, 403, 'Forbidden')
  sendJson(res, 204, undefined, { 'Set-Cookie': clearSessionCookie() })
}

export async function handleMe(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res)
  const session = requireUser(req, res)
  if (!session) return
  sendJson(res, 200, { username: session.username, is_demo: true })
}

export async function handleConnections(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res)
  const session = requireUser(req, res)
  if (!session) return
  sendJson(res, 200, session.connection ?? { provider: 'garmin', status: 'idle', last_fetched_at: null })
}

export async function handleConnectGarmin(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res)
  if (refuseCrossSiteWrite(req)) return sendError(res, 403, 'Forbidden')
  const session = requireUser(req, res)
  if (!session) return
  const body = await readJson(req)
  if (!body) return sendError(res, 400, 'Expected JSON body')
  const apiKey = String(body.api_key ?? '').trim()
  await wait(3600)
  if (apiKey.length < 6) {
    return sendError(res, 400, "That key doesn't look right. Check it and try again.")
  }
  const connection = { provider: 'garmin', status: 'connected', last_fetched_at: lastFetchedAt() }
  const cookie = sessionCookie({ username: session.username, connection })
  sendJson(res, 200, connection, { 'Set-Cookie': cookie })
}

export async function handleHealth(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res)
  const session = requireUser(req, res)
  if (!session) return
  const url = new URL(req.url || '/', 'http://local')
  const range = url.searchParams.get('range') === '30d' ? '30d' : '7d'
  await wait(200)
  sendJson(res, 200, getHealth(range))
}

export async function handleTamagotchi(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res)
  const session = requireUser(req, res)
  if (!session) return
  await wait(150)
  sendJson(res, 200, getTamagotchi())
}

export async function routeApi(req, res, pathname) {
  const path = pathname.replace(/^\/api/, '') || '/'
  if (path === '/auth/demo') return handleDemoLogin(req, res)
  if (path === '/auth/logout') return handleLogout(req, res)
  if (path === '/me') return handleMe(req, res)
  if (path === '/connections') return handleConnections(req, res)
  if (path === '/connections/garmin') return handleConnectGarmin(req, res)
  if (path === '/health') return handleHealth(req, res)
  if (path === '/tamagotchi') return handleTamagotchi(req, res)
  sendError(res, 404, 'Not found')
}
