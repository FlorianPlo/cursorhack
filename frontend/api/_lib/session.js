import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto'

const COOKIE = 'ch_session'
const MAX_AGE_SEC = 60 * 60 * 24

let cachedSecret

function secret() {
  if (cachedSecret) return cachedSecret
  if (process.env.SESSION_SECRET) {
    cachedSecret = process.env.SESSION_SECRET
  } else if (process.env.DEMO_PASSWORD) {
    // Stable across serverless instances without asking the user for a separate session key.
    cachedSecret = createHmac('sha256', 'cursorhack-session').update(process.env.DEMO_PASSWORD).digest('hex')
  } else {
    cachedSecret = randomBytes(32).toString('hex')
  }
  return cachedSecret
}

function b64url(buf) {
  return Buffer.from(buf).toString('base64url')
}

function fromB64url(s) {
  return Buffer.from(s, 'base64url')
}

function sign(payload) {
  return createHmac('sha256', secret()).update(payload).digest('base64url')
}

export function readSession(req) {
  const raw = cookieValue(req, COOKIE)
  if (!raw) return null
  const [body, sig] = raw.split('.')
  if (!body || !sig) return null
  const expected = sign(body)
  try {
    const a = fromB64url(sig)
    const b = fromB64url(expected)
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  } catch {
    return null
  }
  try {
    const data = JSON.parse(fromB64url(body).toString('utf8'))
    if (!data?.username || !data?.exp || data.exp < Date.now()) return null
    return data
  } catch {
    return null
  }
}

export function sessionCookie(data) {
  const payload = {
    username: data.username,
    connection: data.connection ?? { provider: 'garmin', status: 'idle', last_fetched_at: null },
    exp: Date.now() + MAX_AGE_SEC * 1000,
    nonce: randomBytes(8).toString('hex'),
  }
  const body = b64url(JSON.stringify(payload))
  const value = `${body}.${sign(body)}`
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE_SEC}${secure}`
}

export function clearSessionCookie() {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`
}

function cookieValue(req, name) {
  const header = req.headers?.cookie || req.headers?.Cookie || ''
  const parts = String(header).split(';')
  for (const part of parts) {
    const [k, ...rest] = part.trim().split('=')
    if (k === name) return rest.join('=')
  }
  return null
}

/** Refuse cross-site state-changing requests when the browser sends Sec-Fetch-Site. */
export function refuseCrossSiteWrite(req) {
  const site = req.headers?.['sec-fetch-site'] || req.headers?.['Sec-Fetch-Site']
  if (site && site !== 'same-origin' && site !== 'none') {
    return true
  }
  return false
}
