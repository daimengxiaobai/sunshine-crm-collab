export interface ApiResponse<T> {
  code: number
  message: string
  data: T
  traceId?: string
}

const TOKEN_KEY = 'sunshine.crm.jwt.token'
const DATA_MODE_OVERRIDE_KEY = 'sunshine.crm.dataMode'

export function isApiMode(): boolean {
  if (typeof window !== 'undefined') {
    const override = window.localStorage.getItem(DATA_MODE_OVERRIDE_KEY)
    if (override === 'mock') return false
    if (override === 'api') return true
  }
  return (import.meta.env.VITE_DATA_MODE || 'mock').toLowerCase() === 'api'
}

export function setDataModeOverride(mode: 'api' | 'mock') {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(DATA_MODE_OVERRIDE_KEY, mode)
    window.location.reload()
  }
}

export function getAuthToken(): string | null {
  if (typeof window === 'undefined') return null
  return window.localStorage.getItem(TOKEN_KEY)
}

export function setAuthToken(token: string | null) {
  if (typeof window === 'undefined') return
  if (token) window.localStorage.setItem(TOKEN_KEY, token)
  else window.localStorage.removeItem(TOKEN_KEY)
}

type UnauthorizedHandler = () => void
let onUnauthorizedCallback: UnauthorizedHandler | null = null

export function setUnauthorizedHandler(fn: UnauthorizedHandler) {
  onUnauthorizedCallback = fn
}

export class ApiError extends Error {
  status: number
  code: number
  constructor(status: number, code: number, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

const BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
    body?: unknown
    query?: Record<string, string | number | boolean | undefined | null>
    skipAuth?: boolean
  } = {}
): Promise<T> {
  const { method = 'GET', body, query, skipAuth = false } = options
  let url = `${BASE_URL}${path}`

  if (query) {
    const params = new URLSearchParams()
    Object.entries(query).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        params.set(k, String(v))
      }
    })
    const qs = params.toString()
    if (qs) url += (url.includes('?') ? '&' : '?') + qs
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  if (!skipAuth) {
    const token = getAuthToken()
    if (token) {
      headers['Authorization'] = `Bearer ${token}`
    }
  }

  const resp = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

  if (resp.status === 401) {
    setAuthToken(null)
    if (!skipAuth && onUnauthorizedCallback) {
      onUnauthorizedCallback()
    }
    throw new ApiError(401, 401, '登录已过期或未授权，请重新登录')
  }

  const text = await resp.text()
  let parsed: ApiResponse<T> | null = null
  if (text) {
    try {
      parsed = JSON.parse(text) as ApiResponse<T>
    } catch {
      // non-json error response
    }
  }

  if (!resp.ok || (parsed && parsed.code !== 0)) {
    const msg =
      parsed?.message ||
      (resp.status === 403
        ? '权限拦截：当前角色无权执行此操作'
        : resp.status === 409
          ? '并发冲突：数据已被他人修改或认领，请刷新'
          : `请求失败 (HTTP ${resp.status})`)
    throw new ApiError(resp.status, parsed?.code ?? resp.status, msg)
  }

  return (parsed ? parsed.data : undefined) as T
}
