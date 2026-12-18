import type { Connection, ConnectionStatus, HealthPayload, Range, Tamagotchi, User } from './types'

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
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...init.headers,
      },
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

/** Public demo credentials for the login hint — fetched from the server, not embedded here. */
export async function getDemoLogin(): Promise<{ username: string; password: string; acceptAny?: boolean }> {
  return request('/demo-login')
}

export async function login(username: string, password: string): Promise<User> {
  return request<User>('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) })
}

export async function logout(): Promise<void> {
  await request<void>('/auth/logout', { method: 'POST' })
}

export async function me(): Promise<User> {
  return request<User>('/me')
}

export async function getConnections(): Promise<Connection> {
  return normalizeConnection(await request<unknown>('/connections'))
}

export async function connectGarmin(apiKey: string): Promise<Connection> {
  return normalizeConnection(
    await request<unknown>('/connections/garmin', { method: 'POST', body: JSON.stringify({ api_key: apiKey }) }),
  )
}

export async function getHealth(range: Range): Promise<HealthPayload> {
  return request<HealthPayload>(`/health?range=${range}`)
}

export async function getTamagotchi(): Promise<Tamagotchi> {
  return request<Tamagotchi>('/tamagotchi')
}
