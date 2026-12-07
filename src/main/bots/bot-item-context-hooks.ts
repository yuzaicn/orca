import type {
  BotItemContextBindingFilter,
  BotItemContextBindingInput,
  BotItemContextBindingRecord,
  BotItemContextTabKind
} from '../../shared/bots/bot-item-context-bindings'
import { runKeyedSerializedOperation } from '../../shared/concurrency/keyed-serialized-operations'

export type BotItemsContextBindingHost = {
  store: (startUsageLimitWaits?: boolean) => {
    detachContextBindings?: (
      filter: Pick<BotItemContextBindingFilter, 'tabId' | 'sessionId' | 'groupId'>
    ) => Promise<number>
    rebindContextBindings?: (
      filter: Pick<BotItemContextBindingFilter, 'tabId' | 'sessionId'>
    ) => Promise<number>
    listContextBindings?: (
      filter?: BotItemContextBindingFilter
    ) => Promise<BotItemContextBindingRecord[]>
    switchCurrentContextBinding?: (
      input: Omit<BotItemContextBindingInput, 'role'>
    ) => Promise<BotItemContextBindingRecord | null>
  }
}

const sessionBindingQueues = new Map<string, Promise<void>>()

function queueKeyFor(
  filter: Pick<BotItemContextBindingFilter, 'tabId' | 'sessionId' | 'groupId'>
): string {
  if (filter.sessionId) {
    return `session:${filter.sessionId}`
  }
  if (filter.tabId) {
    return `tab:${filter.tabId}`
  }
  return `group:${filter.groupId ?? 'global'}`
}

function enqueueContextOp(key: string, label: string, op: () => Promise<unknown>): void {
  void runKeyedSerializedOperation(sessionBindingQueues, key, op).catch((error: unknown) => {
    console.warn(`[bot-item-context-hooks] ${label} failed (${key}):`, error)
  })
}

export function detachContextBindingsBestEffort(
  botItems: BotItemsContextBindingHost | undefined,
  filter: Pick<BotItemContextBindingFilter, 'tabId' | 'sessionId' | 'groupId'>
): void {
  enqueueContextOp(queueKeyFor(filter), 'detach', async () => {
    await botItems?.store(false).detachContextBindings?.(filter)
  })
}

export function detachSessionsContextBindings(
  botItems: BotItemsContextBindingHost | undefined,
  sessions: readonly { sessionId: string }[]
): void {
  for (const { sessionId } of sessions) {
    detachContextBindingsBestEffort(botItems, { sessionId })
  }
}

export function detachSessionTabContextBindings(
  runtime: { botItems?: BotItemsContextBindingHost } | undefined,
  sessionId: string,
  tabIds: readonly string[] = [],
  options?: { detachSession?: boolean }
): void {
  const uniqueTabIds = [...new Set(tabIds.filter(Boolean))]
  const shouldDetachSession = options?.detachSession ?? uniqueTabIds.length === 0
  enqueueContextOp(`session:${sessionId}`, 'detach-session-tabs', async () => {
    const store = runtime?.botItems?.store(false)
    if (!store?.detachContextBindings) {
      return
    }
    for (const tabId of uniqueTabIds) {
      await store.detachContextBindings({ tabId })
    }
    if (shouldDetachSession) {
      await store.detachContextBindings({ sessionId })
    }
  })
}

export function detachSessionTabTargets(
  runtime: { botItems?: BotItemsContextBindingHost } | undefined,
  sessionId: string,
  targets: readonly { tabId: string }[],
  options?: { detachSession?: boolean }
): void {
  if (targets.length === 0 && !options?.detachSession) {
    return
  }
  detachSessionTabContextBindings(
    runtime,
    sessionId,
    targets.map((t) => t.tabId),
    { detachSession: options?.detachSession ?? false }
  )
}

export async function withClosedTabContextDetach(
  runtime: { botItems?: BotItemsContextBindingHost } | undefined,
  sessionId: string,
  tabId: string,
  close: Promise<boolean>
): Promise<boolean> {
  const closed = await close
  if (closed) {
    detachSessionTabContextBindings(runtime, sessionId, [tabId], { detachSession: false })
  }
  return closed
}

export function rebindSessionTabContextBindings(
  runtime: { botItems?: BotItemsContextBindingHost } | undefined,
  sessionId: string,
  tabId: string,
  attempted = true
): boolean {
  if (!attempted) {
    return false
  }
  enqueueContextOp(`session:${sessionId}`, 'rebind-tab', async () => {
    const store = runtime?.botItems?.store(false)
    if (!store?.rebindContextBindings) {
      return
    }
    const reboundByTab = await store.rebindContextBindings({ tabId })
    if (reboundByTab === 0 && store.listContextBindings) {
      // Only fall back to session-level rebind for legacy/tab-less rows (tabId === null),
      // never re-activating another tab of the same session that is still closed.
      const detached = await store.listContextBindings({ sessionId, state: 'detached' })
      const hasTabless = detached.some((b) => b.tabId === null)
      const hasOtherTabs = detached.some((b) => b.tabId !== null && b.tabId !== tabId)
      if (hasTabless && !hasOtherTabs) {
        await store.rebindContextBindings({ sessionId })
      }
    }
  })
  return true
}

export function switchSessionTabCurrentContextBindings(
  runtime: { botItems?: BotItemsContextBindingHost } | undefined,
  input: {
    sessionId: string
    sourceTabId?: string | null
    targetTabId: string
    groupId?: string | null
    tabKind?: BotItemContextTabKind
  }
): void {
  enqueueContextOp(`session:${input.sessionId}`, 'switch-current-tab', async () => {
    const store = runtime?.botItems?.store(false)
    if (!store?.listContextBindings || !store.switchCurrentContextBinding) {
      return
    }
    let candidates = input.sourceTabId
      ? await store.listContextBindings({
          sessionId: input.sessionId,
          tabId: input.sourceTabId,
          role: 'current',
          state: 'active'
        })
      : await store.listContextBindings({
          sessionId: input.sessionId,
          role: 'current',
          state: 'active'
        })
    if (candidates.length === 0 && input.sourceTabId) {
      const sessionCurrent = await store.listContextBindings({
        sessionId: input.sessionId,
        role: 'current',
        state: 'active'
      })
      candidates = sessionCurrent.filter((b) => b.tabId === null)
    }
    const seen = new Set<string>()
    for (const binding of candidates) {
      if (seen.has(binding.itemUid)) {
        continue
      }
      seen.add(binding.itemUid)
      await store.switchCurrentContextBinding({
        itemUid: binding.itemUid,
        groupId: input.groupId !== undefined ? input.groupId : binding.groupId,
        botId: binding.botId,
        sessionId: input.sessionId,
        tabId: input.targetTabId,
        tabKind: input.tabKind ?? binding.tabKind
      })
    }
  })
}

export function detachSessionTabTargetsAfter(
  runtime: { botItems?: BotItemsContextBindingHost } | undefined,
  sessionId: string,
  targets: readonly { tabId: string }[],
  work: Promise<unknown>,
  label: string
): void {
  void work.then(
    () => detachSessionTabTargets(runtime, sessionId, targets),
    (error: unknown) => {
      console.warn(`[bot-item-context-hooks] ${label} failed (session:${sessionId}):`, error)
    }
  )
}

export async function drainContextBindingHooksForSession(sessionId: string): Promise<void> {
  const key = `session:${sessionId}`
  let current: Promise<void> | undefined
  do {
    current = sessionBindingQueues.get(key)
    if (current) {
      await current
    }
  } while (sessionBindingQueues.get(key) !== current)
}
