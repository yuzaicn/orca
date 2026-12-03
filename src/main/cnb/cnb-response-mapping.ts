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
  let list: unknown[]
  if (Array.isArray(parsed)) {
    list = parsed
  } else if (
    parsed !== null &&
    typeof parsed === 'object' &&
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: parsed is a non-null object; status field access is guarded by the typeof check below
    typeof (parsed as { status?: unknown }).status === 'number' &&
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: parsed is a non-null object; data field access is guarded by the Array.isArray check below
    Array.isArray((parsed as { data?: unknown }).data)
  ) {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: Array.isArray check above proves data is an array; cast narrows the element type
    list = (parsed as { data: unknown[] }).data
  } else {
    return []
  }
  const items: T[] = []
  for (const entry of list) {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: CNB JSON shape is validated above; T is the caller's declared item type
    items.push(entry as T)
  }
  return items
}

export function parseCnbStatus(stdout: string): { authenticated: boolean } {
  return { authenticated: !isCnbUnauthenticated(stdout) }
}
