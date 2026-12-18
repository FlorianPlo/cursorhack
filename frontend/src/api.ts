import mockHealth from './mock/lumpi_demo.json'
import { computeTamagotchi } from './mock/score'
import type { Connection, ConnectionStatus, HealthPayload, Range, Tamagotchi, User } from './types'

const mockFlag = import.meta.env.VITE_USE_MOCK as string | undefined
/** Mock data in `npm run dev` by default; a production build talks to FastAPI unless VITE_USE_MOCK=true. */
export const USE_MOCK = mockFlag ? mockFlag === 'true' : import.meta.env.DEV

export const DEMO_LOGIN = { username: 'demo@cursorhack.dev', password: 'demo1234' }

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export const isUnauthorized = (err: unknown) => err instanceof ApiError && err.status === 401

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      credentials: 'same-origin',
      ...init,
      headers: { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
    })
  } catch {
    throw new ApiError(0, 'Could not reach the server. Check your connection and try again.')
  }
  if (!res.ok) {
    let detail = res.statusText
    try {
      const body = await res.json()
      if (typeof body?.detail === 'string') detail = body.detail
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(res.status, detail || `Request failed (${res.status})`)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

function normalizeConnection(raw: unknown): Connection {
  const pick = (r: unknown): Partial<Connection> | undefined => {
    if (typeof r === 'string') return { status: r as ConnectionStatus }
    if (Array.isArray(r)) return pick(r.find((c) => c?.provider === 'garmin') ?? r[0])
    if (r && typeof r === 'object') {
      const obj = r as Record<string, unknown>
      if ('connections' in obj) return pick(obj.connections)
      if ('garmin' in obj) return pick(obj.garmin)
      return obj as Partial<Connection>
    }
    return undefined
  }
  const c = pick(raw) ?? {}
  return {
    provider: c.provider ?? 'garmin',
    status: c.status ?? 'idle',
    last_fetched_at: c.last_fetched_at ?? null,
  }
}

const MOCK_SESSION_KEY = 'cursorhack.mock.session'
const MOCK_CONNECTION_KEY = 'cursorhack.mock.connection'
const mockData = mockHealth as HealthPayload
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

function requireMockSession() {
  if (localStorage.getItem(MOCK_SESSION_KEY) !== '1') throw new ApiError(401, 'Not logged in')
}

function mockConnection(): Connection {
  const stored = localStorage.getItem(MOCK_CONNECTION_KEY)
  if (stored) return JSON.parse(stored) as Connection
  return { provider: 'garmin', status: 'idle', last_fetched_at: null }
}

function sliceRange(data: HealthPayload, range: Range): HealthPayload {
  const n = range === '30d' ? 30 : 7
  return { ...data, days: data.days.slice(-n) }
}

export async function login(username: string, password: string): Promise<User> {
  if (USE_MOCK) {
    await wait(400)
    if (username.trim().toLowerCase() !== DEMO_LOGIN.username || password !== DEMO_LOGIN.password) {
      throw new ApiError(401, 'Wrong username or password.')
    }
    localStorage.setItem(MOCK_SESSION_KEY, '1')
    return { username: DEMO_LOGIN.username, is_demo: true }
  }
  return request<User>('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) })
}

export async function logout(): Promise<void> {
  if (USE_MOCK) {
    // Reset the mock connection too, so the next demo login replays the connect flow.
    localStorage.removeItem(MOCK_SESSION_KEY)
    localStorage.removeItem(MOCK_CONNECTION_KEY)
    return
  }
  await request<void>('/auth/logout', { method: 'POST' })
}

export async function me(): Promise<User> {
  if (USE_MOCK) {
    await wait(150)
    requireMockSession()
    return { username: DEMO_LOGIN.username, is_demo: true }
  }
  return request<User>('/me')
}

export async function getConnections(): Promise<Connection> {
  if (USE_MOCK) {
    await wait(200)
    requireMockSession()
    return mockConnection()
  }
  return normalizeConnection(await request<unknown>('/connections'))
}

export async function connectGarmin(apiKey: string): Promise<Connection> {
  if (USE_MOCK) {
    requireMockSession()
    await wait(3600)
    if (apiKey.trim().length < 6) throw new ApiError(400, "That key doesn't look right. Check it and try again.")
    const conn: Connection = { provider: 'garmin', status: 'connected', last_fetched_at: mockData.generated_at ?? new Date().toISOString() }
    localStorage.setItem(MOCK_CONNECTION_KEY, JSON.stringify(conn))
    return conn
  }
  return normalizeConnection(
    await request<unknown>('/connections/garmin', { method: 'POST', body: JSON.stringify({ api_key: apiKey }) }),
  )
}

export async function getHealth(range: Range): Promise<HealthPayload> {
  if (USE_MOCK) {
    await wait(350)
    requireMockSession()
    return sliceRange(mockData, range)
  }
  return request<HealthPayload>(`/health?range=${range}`)
}

export async function getTamagotchi(): Promise<Tamagotchi> {
  if (USE_MOCK) {
    await wait(200)
    requireMockSession()
    return computeTamagotchi(mockData)
  }
  return request<Tamagotchi>('/tamagotchi')
}
