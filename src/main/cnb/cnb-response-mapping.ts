const UNAUTHENTICATED_MARKERS = ['未登录', 'not logged', 'not authenticated']

export function isCnbUnauthenticated(output: string): boolean {
  const text = output.toLowerCase()
  return UNAUTHENTICATED_MARKERS.some((marker) => text.includes(marker))
}

// CNB mixes {"status", "data"} envelopes with bare arrays depending on the command.
export function parseCnbJsonList<T>(stdout: string): T[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(stdout)
  } catch {
    return []
  }
  if (Array.isArray(parsed)) {
    return parsed as T[]
  }
  if (parsed === null || typeof parsed !== 'object') {
    return []
  }
  const envelope = parsed as { status?: unknown; data?: unknown }
  if (typeof envelope.status === 'number') {
    return Array.isArray(envelope.data) ? (envelope.data as T[]) : []
  }
  return []
}

export function parseCnbStatus(stdout: string): { authenticated: boolean } {
  return { authenticated: !isCnbUnauthenticated(stdout) }
}
