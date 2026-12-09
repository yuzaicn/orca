import { describe, expect, it, vi } from 'vitest'
import { BotItemsStore } from '../../../bots/bot-items-store'
import { drainContextBindingHooksForSession } from '../../../bots/bot-item-context-hooks'
import { projectVisibleStructuredSessionTabsBatch } from './structured-session-recovery-tab-projection'
import { OrcaRuntimeWithRestoreStructuredAgentSessionTabsOnce } from './structured-session-tab-restoration'
import { OrcaRuntimeWithCloseStructuredAgentSessionTab } from './structured-session-tab-close'
import { mobileChatTabId } from './agent-session-tab-identity'

vi.mock('../../../../shared/workspace-layout/layout-owner-switch', () => ({
  ORCA_LAYOUT_OWNER_IS_MAIN: true
}))
import type { RuntimeMobileSessionTabsSnapshot } from '../../../../shared/remote-runtime/session-graph/runtime-session-contracts'
import type { BotItemContextBindingFilter } from '../../../../shared/bots/bot-item-context-bindings'

const BOT = { kind: 'bot' as const, botId: 'bot-1', chatId: 'sess-1' }

function fakeRemote(store: BotItemsStore) {
  return {
    detachContextBindings: vi.fn(
      async (filter: Pick<BotItemContextBindingFilter, 'tabId' | 'sessionId' | 'groupId'>) =>
        store.detachContextBindings(filter)
    ),
    rebindContextBindings: vi.fn(
      async (filter: Pick<BotItemContextBindingFilter, 'tabId' | 'sessionId'>) =>
        store.rebindContextBindings(filter)
    ),
    listContextBindings: vi.fn(async (filter?: BotItemContextBindingFilter) =>
      store.listContextBindings(filter)
    )
  }
}

describe('structured session tab rebind & detach lifecycle fixes', () => {
  it('rebinds on publishStructuredAgentSessionTab even when placedByWindow is true (desktop branch)', async () => {
    const store = BotItemsStore.open(':memory:')
    const remote = fakeRemote(store)
    const { uid } = store.add(
      {
        ownerBotId: 'bot-1',
        chatId: 'sess-desktop',
        source: { kind: 'home', title: null },
        title: 'Desktop reopen task',
        status: 'working',
        links: [],
        initialBinding: { sessionId: 'sess-desktop', tabId: 'tab-desktop-1', tabKind: 'chat' }
      },
      BOT,
      1000
    )
    store.detachContextBindings({ tabId: 'tab-desktop-1' }, 1100)
    const afterDetach = store.listContextBindings({ itemUid: uid })
    expect(afterDetach.find((b) => b.role === 'origin')?.state).toBe('active')
    expect(afterDetach.find((b) => b.role === 'current')?.state).toBe('detached')

    const fakeRuntime = {
      botItems: { store: () => remote },
      publishPersonChatTab: () => false,
      restoreStructuredAgentSessionTabs: vi.fn(),
      prepareStructuredAgentSessionStartupRestoration: vi.fn(),
      hasAuthoritativeWindow: () => true,
      projectStructuredAgentSessionTab: vi.fn(),
      currentLocalStructuredSessionPresentation: () => ({
        tabId: 'tab-desktop-1',
        worktreeId: 'ws-1'
      })
    }

    await OrcaRuntimeWithRestoreStructuredAgentSessionTabsOnce.prototype.publishStructuredAgentSessionTab.call(
      fakeRuntime,
      {
        workspaceId: 'ws-1',
        sessionId: 'sess-desktop',
        agent: 'claude',
        tabId: 'tab-desktop-1',
        activate: true,
        placedByWindow: true,
        person: 'owner'
      } as Parameters<
        OrcaRuntimeWithRestoreStructuredAgentSessionTabsOnce['publishStructuredAgentSessionTab']
      >[0]
    )
    await drainContextBindingHooksForSession('sess-desktop')

    expect(remote.rebindContextBindings).toHaveBeenCalledWith({ tabId: 'tab-desktop-1' })
    expect(store.listContextBindings({ itemUid: uid }).every((b) => b.state === 'active')).toBe(
      true
    )
    store.dispose()
  })

  it('rebinds detached bindings during restart recovery batch tab projection', async () => {
    const store = BotItemsStore.open(':memory:')
    const remote = fakeRemote(store)
    const tabId = mobileChatTabId('sess-recover')
    const { uid } = store.add(
      {
        ownerBotId: 'bot-1',
        chatId: 'sess-recover',
        source: { kind: 'home', title: null },
        title: 'Restart recovery task',
        status: 'working',
        links: [],
        initialBinding: { sessionId: 'sess-recover', tabId, tabKind: 'chat' }
      },
      BOT,
      1000
    )
    store.detachContextBindings({ tabId }, 1100)

    const snapshots = new Map<string, RuntimeMobileSessionTabsSnapshot>()
    const runtime = {
      botItems: { store: () => remote },
      mobileSessionTabsByWorktree: snapshots,
      storeMobileSessionSnapshot: (
        worktreeId: string,
        snapshot: RuntimeMobileSessionTabsSnapshot
      ) => {
        snapshots.set(worktreeId, snapshot)
        return snapshot
      },
      resolveLocalStructuredSessionSnapshotDestination: (workspaceId: string) => workspaceId
    }

    projectVisibleStructuredSessionTabsBatch(
      runtime as unknown as Parameters<typeof projectVisibleStructuredSessionTabsBatch>[0],
      [{ sessionId: 'sess-recover', workspaceId: 'ws-1', agent: 'claude' }],
      {
        readSavedOrder: false,
        getLocalSession: () => undefined,
        fallbackSavedOrder: () => undefined,
        reopenClosedTabs: vi.fn()
      }
    )
    await drainContextBindingHooksForSession('sess-recover')

    expect(remote.rebindContextBindings).toHaveBeenCalledWith({ tabId })
    expect(store.listContextBindings({ itemUid: uid }).every((b) => b.state === 'active')).toBe(
      true
    )
    store.dispose()
  })

  it('does not detach bindings if queueChatTabChanges rejects, and detaches only closed tab when it resolves', async () => {
    const store = BotItemsStore.open(':memory:')
    const remote = fakeRemote(store)
    const { uid: uid1 } = store.add(
      {
        ownerBotId: 'bot-1',
        chatId: 'sess-multi',
        source: { kind: 'home', title: null },
        title: 'Tab 1 task',
        status: 'working',
        links: [],
        initialBinding: { sessionId: 'sess-multi', tabId: 'tab-1', tabKind: 'chat' }
      },
      BOT,
      1000
    )
    const { uid: uid2 } = store.add(
      {
        ownerBotId: 'bot-1',
        chatId: 'sess-multi',
        source: { kind: 'home', title: null },
        title: 'Tab 2 task',
        status: 'working',
        links: [],
        initialBinding: { sessionId: 'sess-multi', tabId: 'tab-2', tabKind: 'chat' }
      },
      BOT,
      1000
    )

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const failingRuntime = {
      botItems: { store: () => remote },
      getWorkspaceSessionForWorktree: () => undefined,
      currentLocalStructuredSessionPresentation: () => null,
      passiveStructuredSessionTabChangeEligible: () => true,
      queueChatTabChanges: vi.fn(() => Promise.reject(new Error('queue_failed'))),
      changeWindowlessChatTabs: vi.fn(() => Promise.reject(new Error('queue_failed')))
    }

    OrcaRuntimeWithCloseStructuredAgentSessionTab.prototype.removeCapturedStructuredSessionSavedTabs.call(
      failingRuntime,
      'sess-multi',
      [{ worktreeId: 'ws-1', tabId: 'tab-1' }]
    )
    await new Promise((r) => setTimeout(r, 10))
    await drainContextBindingHooksForSession('sess-multi')

    expect(store.listContextBindings({ itemUid: uid1 }).every((b) => b.state === 'active')).toBe(
      true
    )
    expect(store.listContextBindings({ itemUid: uid2 }).every((b) => b.state === 'active')).toBe(
      true
    )

    const succeedingRuntime = {
      ...failingRuntime,
      queueChatTabChanges: vi.fn(() => Promise.resolve()),
      changeWindowlessChatTabs: vi.fn(() => Promise.resolve())
    }
    OrcaRuntimeWithCloseStructuredAgentSessionTab.prototype.removeCapturedStructuredSessionSavedTabs.call(
      succeedingRuntime,
      'sess-multi',
      [{ worktreeId: 'ws-1', tabId: 'tab-1' }]
    )
    await new Promise((r) => setTimeout(r, 10))
    await drainContextBindingHooksForSession('sess-multi')

    const uid1After = store.listContextBindings({ itemUid: uid1 })
    expect(uid1After.find((b) => b.role === 'origin')?.state).toBe('active')
    expect(uid1After.find((b) => b.role === 'current')?.state).toBe('detached')
    expect(store.listContextBindings({ itemUid: uid2 }).every((b) => b.state === 'active')).toBe(
      true
    )
    warnSpy.mockRestore()
    store.dispose()
  })
})
