import type { ClassifiedError } from '../../shared/errors/classified-error'

export type CnbHttpClientOptions = {
  // P4: accepts string (backward-compat) or async getter for token refresh / multi-account
  token: string | (() => Promise<string>)
  baseUrl?: string
  timeout?: number
  // P5: set true in dev to log method / url / status / elapsed
  debug?: boolean
}

export type CnbHttpResponse<T = unknown> = {
  data?: T
  error?: ClassifiedError
}

const DEFAULT_BASE_URL = 'https://api.cnb.cool'
const DEFAULT_TIMEOUT_MS = 30_000
// P2: reject responses larger than this to avoid memory exhaustion
const MAX_RESPONSE_BYTES = 10 * 1024 * 1024
// P1: cap error body reads so a large error response cannot exhaust memory
const MAX_ERROR_BYTES = 10 * 1024
const MAX_RETRIES = 2
const RETRY_BASE_MS = 500

export class CnbHttpClient {
  // P1: declare (no runtime initializer emitted) so Object.defineProperty controls enumerability
  declare private readonly token: string | (() => Promise<string>)
  private readonly baseUrl: string
  private readonly timeout: number
  private readonly debug: boolean

  constructor(options: CnbHttpClientOptions) {
    // P1: non-enumerable token — JSON.stringify on this instance cannot leak it
    Object.defineProperty(this, 'token', {
      value: options.token,
      writable: false,
      enumerable: false,
      configurable: false
    })
    this.baseUrl = options.baseUrl ?? DEFAULT_BASE_URL
    this.timeout = options.timeout ?? DEFAULT_TIMEOUT_MS
    this.debug = options.debug ?? false
  }

  async get<T = unknown>(
    path: string,
    params?: Record<string, string | number>
  ): Promise<CnbHttpResponse<T>> {
    const url = this.buildUrl(path, params)
    return this.request<T>(url, { method: 'GET' })
  }

  async post<T = unknown>(path: string, body?: unknown): Promise<CnbHttpResponse<T>> {
    const url = this.buildUrl(path)
    return this.request<T>(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // P1: !== undefined/null so falsy values like 0 or false are still serialized
      body: body !== undefined && body !== null ? JSON.stringify(body) : undefined
    })
  }

  async put<T = unknown>(path: string, body?: unknown): Promise<CnbHttpResponse<T>> {
    const url = this.buildUrl(path)
    return this.request<T>(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      // P1: !== undefined/null so falsy values like 0 or false are still serialized
      body: body !== undefined && body !== null ? JSON.stringify(body) : undefined
    })
  }

  async delete<T = unknown>(path: string): Promise<CnbHttpResponse<T>> {
    const url = this.buildUrl(path)
    return this.request<T>(url, { method: 'DELETE' })
  }

  private buildUrl(path: string, params?: Record<string, string | number>): string {
    // P1: strip leading slash so relative resolution keeps the base path prefix intact
    const base = this.baseUrl.endsWith('/') ? this.baseUrl : `${this.baseUrl}/`
    const normalizedPath = path.startsWith('/') ? path.slice(1) : path
    const url = new URL(normalizedPath, base)
    // P1: check both hostname and port to prevent SSRF via port-redirect bypass
    const expectedUrl = new URL(this.baseUrl)
    if (url.hostname !== expectedUrl.hostname || url.port !== expectedUrl.port) {
      throw new Error(`Invalid request: host must match ${this.baseUrl}`)
    }
    // P1: scheme assertion — blocks TLS downgrade via protocol-changing relative resolution
    if (url.protocol !== expectedUrl.protocol) {
      throw new Error(`Invalid request: protocol must be ${expectedUrl.protocol}`)
    }
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        url.searchParams.append(key, String(value))
      })
    }
    return url.toString()
  }

  // P4: resolve token at request time — supports both static string and async getter
  private async resolveToken(): Promise<string> {
    return typeof this.token === 'function' ? this.token() : this.token
  }

  private async request<T>(
    url: string,
    init: RequestInit,
    attempt = 0
  ): Promise<CnbHttpResponse<T>> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.timeout)
    const startMs = Date.now()

    try {
      const token = await this.resolveToken()

      this.debugLog(`${init.method} ${url} (attempt ${attempt + 1}/${MAX_RETRIES + 1})`)

      const response = await fetch(url, {
        ...init,
        headers: {
          ...init.headers,
          Authorization: `Bearer ${token}`,
          Accept: 'application/json'
        },
        signal: controller.signal,
        // P1: never follow redirects — the allowlist check must not be bypassable by a 3xx
        redirect: 'manual'
      })

      clearTimeout(timer)

      this.debugLog(`${init.method} ${url} → ${response.status} (${Date.now() - startMs}ms)`)

      // P1: redirects are rejected, not followed: a 3xx could carry the request
      // (and the Bearer token) to a host outside the allowlist
      if (response.status >= 300 && response.status < 400) {
        return {
          error: {
            type: 'network_error' as const,
            message: 'Unexpected redirect — request rejected',
            code: 'redirect_rejected'
          }
        }
      }

      // P2: retry on 5xx and 429 with exponential back-off; read Retry-After on 429
      if ((response.status >= 500 || response.status === 429) && attempt < MAX_RETRIES) {
        const delayMs =
          response.status === 429 ? this.parseRetryAfterMs(response) : RETRY_BASE_MS * 2 ** attempt
        this.debugLog(`retrying in ${delayMs}ms (status ${response.status})`)
        await new Promise<void>((resolve) => setTimeout(resolve, delayMs))
        return this.request<T>(url, init, attempt + 1)
      }

      if (!response.ok) {
        return {
          error: {
            type: this.mapHttpStatusToErrorCode(response.status),
            message: await this.extractErrorMessage(response)
          }
        }
      }

      // P2: check declared Content-Length before allocating memory for the body
      const contentLength = response.headers.get('Content-Length')
      if (contentLength && Number(contentLength) > MAX_RESPONSE_BYTES) {
        return {
          error: {
            type: 'network_error' as const,
            message: `Response too large: ${contentLength} bytes`,
            code: 'response_too_large'
          }
        }
      }

      const data = await response.json()
      return { data: data as T }
    } catch (err) {
      clearTimeout(timer)

      if ((err as Error).name === 'AbortError') {
        return {
          error: {
            type: 'network_error' as const,
            message: 'Request timed out',
            code: 'timeout'
          }
        }
      }

      return {
        error: {
          type: 'network_error' as const,
          message: (err as Error).message,
          code: 'network_fail'
        }
      }
    }
  }

  // P2/P3: parse Retry-After as seconds or HTTP-date; falls back to RETRY_BASE_MS
  private parseRetryAfterMs(response: Response): number {
    const header = response.headers.get('Retry-After')
    if (!header) {
      return RETRY_BASE_MS
    }
    const seconds = Number(header)
    if (!Number.isNaN(seconds)) {
      return Math.min(seconds * 1000, 60_000)
    }
    const date = new Date(header)
    if (!Number.isNaN(date.getTime())) {
      return Math.max(date.getTime() - Date.now(), 0)
    }
    return RETRY_BASE_MS
  }

  private mapHttpStatusToErrorCode(status: number): ClassifiedError['type'] {
    if (status === 401 || status === 403) {
      return 'permission_denied'
    }
    if (status === 404) {
      return 'not_found'
    }
    // P2: map CNB-specific status codes to typed error classes
    if (status === 422) {
      return 'validation_error'
    }
    if (status === 429) {
      return 'rate_limited'
    }
    if (status >= 500) {
      return 'unknown'
    }
    return 'unknown'
  }

  // P1: stream error body with hard byte cap so a large error cannot exhaust memory
  private async extractErrorMessage(response: Response): Promise<string> {
    try {
      const reader = response.body?.getReader()
      if (!reader) {
        return `HTTP ${response.status}: ${response.statusText}`
      }

      const decoder = new TextDecoder()
      const parts: string[] = []
      let total = 0

      // eslint-disable-next-line no-constant-condition
      while (true) {
        const { done, value } = await reader.read()
        if (done) {
          break
        }
        const remaining = MAX_ERROR_BYTES - total
        if (remaining <= 0) {
          reader.cancel()
          break
        }
        const slice = value.length > remaining ? value.subarray(0, remaining) : value
        parts.push(decoder.decode(slice, { stream: slice === value }))
        total += slice.length
      }
      parts.push(decoder.decode())

      const text = parts.join('')
      const json = JSON.parse(text)
      return json.message ?? json.error ?? text
    } catch {
      return `HTTP ${response.status}: ${response.statusText}`
    }
  }

  // P5: debug logger — set options.debug = true to trace requests in development
  private debugLog(message: string): void {
    if (this.debug) {
      console.debug(`[CnbHttpClient] ${message}`)
    }
  }
}
