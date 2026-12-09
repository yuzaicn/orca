import { describe, expect, it, vi } from 'vitest'
import { BotItemsStore } from './bot-items-store'
import { deleteBotGroup } from './bot-group-membership'
import {
  detachSessionsContextBindings,
  detachSessionTabContextBindings,
  detachSessionTabTargets,
  drainContextBindingHooksForSession,
  rebindSessionTabContextBindings,
  switchSessionTabCurrentContextBindings
} from './bot-item-context-hooks'
import type { BotGroupRuntime } from './bot-group-runtime'
import type { BotGroup } from '../../shared/bots/bot-group'

const BOT = { kind: 'bot' as const, botId: 'bot-1', chatId: 'bot-group-member-1' }

function makeGroup(): BotGroup {
  return {
    id: 'grp-1',
    name: 'Core',
    hostId: 'local',
    revision: 1,
    folder: 'grp-1',
    folderWorkspaceId: 'ws-grp-1',
    createdAt: 100,
    members: [
      { botId: 'bot-1', sessionId: 'bot-group-member-1' },
      { botId: 'bot-2', sessionId: 'bot-group-member-2' }
    ],
    replyMode: { kind: 'mentions' }
  }
}

function fakeRemote(store: BotItemsStore) {
  return {
    detachContextBindings: vi.fn(
      (filter: { tabId?: string; sessionId?: string; groupId?: string }) =>
        Promise.resolve(store.detachContextBindings(filter))
    ),
    rebindContextBindings: vi.fn((filter: { tabId?: string; sessionId?: string }) =>
      Promise.resolve(store.rebindContextBindings(filter))
    ),
    listContextBindings: vi.fn((filter?: Parameters<BotItemsStore['listContextBindings']>[0]) =>
      Promise.resolve(store.listContextBindings(filter))
    ),
    switchCurrentContextBinding: vi.fn(
      (input: Parameters<BotItemsStore['switchCurrentContextBinding']>[0]) =>
        Promise.resolve(store.switchCurrentContextBinding(input))
    )
  }
}

describe('item_context_bindings external lifecycle hooks', () => {
  it('detaches group bindings on deleteBotGroup without closing items', async () => {
    const store = BotItemsStore.open(':memory:')
    const remote = fakeRemote(store)
    const { uid } = store.add(
      {
        ownerBotId: 'bot-1',
        chatId: 'bot-group-member-1',
        source: { kind: 'chat', title: 'Core' },
        title: 'Group task',
        status: 'working',
        links: [],
        initialBinding: {
          groupId: 'grp-1',
          sessionId: 'bot-group-member-1',
          tabId: 'tab-grp-1',
          tabKind: 'group_room'
        }
      },
      BOT,
      1000
    )

    const group = makeGroup()
    const groups = {
      queues: new Map(),
      store: {
        get: vi.fn(() => group),
        deleteGroup: vi.fn()
      },
      changed: vi.fn(),
      runtime: {
        botItems: { store: vi.fn(() => remote) },
        deleteFolderWorkspace: vi.fn(async () => {})
      }
    } as unknown as BotGroupRuntime

    await deleteBotGroup(groups, 'grp-1')
    await Promise.resolve()

    expect(remote.detachContextBindings).toHaveBeenCalledWith({ groupId: 'grp-1' })
    expect(store.get(uid)?.status).toBe('working')
    const afterDetach = store.listContextBindings({ itemUid: uid })
    expect(afterDetach.find((b) => b.role === 'origin')?.state).toBe('active')
    expect(afterDetach.find((b) => b.role === 'current')?.state).toBe('detached')
    store.dispose()
  })

  it('detaches on tab/session close without closing items and rebinds only open items on reopen', async () => {
    const store = BotItemsStore.open(':memory:')
    const remote = fakeRemote(store)
    const runtime = { botItems: { store: () => remote } }

    const openUid = store.add(
      {
        ownerBotId: 'bot-1',
        chatId: 'sess-tab',
        source: { kind: 'home', title: null },
        title: 'Open tab task',
        status: 'working',
        links: [],
        initialBinding: { sessionId: 'sess-tab', tabId: 'tab-1', tabKind: 'chat' }
      },
      BOT,
      1000
    ).uid

    const closedUid = store.add(
      {
        ownerBotId: 'bot-1',
        chatId: 'sess-tab',
        source: { kind: 'home', title: null },
        title: 'Closed tab task',
        status: 'planned',
        links: [],
        initialBinding: { sessionId: 'sess-tab', tabId: 'tab-1', tabKind: 'chat' }
      },
      BOT,
      1000
    ).uid
    store.close(closedUid, 'done', 'done', BOT, undefined, 1100)

    detachSessionTabContextBindings(runtime, 'sess-tab', ['tab-1'])
    await drainContextBindingHooksForSession('sess-tab')

    expect(store.get(openUid)?.status).toBe('working')
    const openAfterDetach = store.listContextBindings({ itemUid: openUid })
    expect(openAfterDetach.find((b) => b.role === 'origin')?.state).toBe('active')
    expect(openAfterDetach.find((b) => b.role === 'current')?.state).toBe('detached')
    expect(
      store.listContextBindings({ itemUid: closedUid }).every((b) => b.state === 'closed')
    ).toBe(true)

    rebindSessionTabContextBindings(runtime, 'sess-tab', 'tab-1')
    await drainContextBindingHooksForSession('sess-tab')

    expect(store.listContextBindings({ itemUid: openUid }).every((b) => b.state === 'active')).toBe(
      true
    )
    expect(
      store.listContextBindings({ itemUid: closedUid }).every((b) => b.state === 'closed')
    ).toBe(true)
    store.dispose()
  })

  it('detaches leaving member sessions and logs warnings on store errors without throwing', async () => {
    const store = BotItemsStore.open(':memory:')
    const remote = fakeRemote(store)
    const { uid } = store.add(
      {
        ownerBotId: 'bot-2',
        chatId: 'bot-group-member-2',
        source: { kind: 'chat', title: 'Core' },
        title: 'Leaving bot task',
        status: 'planned',
        links: [],
        initialBinding: {
          groupId: 'grp-1',
          sessionId: 'bot-group-member-2',
          tabKind: 'group_room'
        }
      },
      { kind: 'bot', botId: 'bot-2', chatId: 'bot-group-member-2' },
      1000
    )

    detachSessionsContextBindings({ store: () => remote }, [{ sessionId: 'bot-group-member-2' }])
    await drainContextBindingHooksForSession('bot-group-member-2')
    const afterLeave = store.listContextBindings({ itemUid: uid })
    expect(afterLeave.find((b) => b.role === 'origin')?.state).toBe('active')
    expect(afterLeave.find((b) => b.role === 'current')?.state).toBe('detached')

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(() =>
      detachSessionTabContextBindings(
        {
          botItems: {
            store: () => {
              throw new Error('DB closed')
            }
          }
        },
        'sess-x',
        ['tab-x']
      )
    ).not.toThrow()
    await drainContextBindingHooksForSession('sess-x')
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('[bot-item-context-hooks] detach-session-tabs failed'),
      expect.any(Error)
    )
    warnSpy.mockRestore()
    store.dispose()
  })

  it('keeps other tabs of same session unaffected on partial detach and targeted rebind', async () => {
    const store = BotItemsStore.open(':memory:')
    const remote = fakeRemote(store)
    const runtime = { botItems: { store: () => remote } }

    const uidA = store.add(
      {
        ownerBotId: 'bot-1',
        chatId: 'sess-shared',
        source: { kind: 'home', title: null },
        title: 'Tab A item',
        status: 'working',
        links: [],
        initialBinding: { sessionId: 'sess-shared', tabId: 'tab-a', tabKind: 'chat' }
      },
      BOT,
      1000
    ).uid
    const uidB = store.add(
      {
        ownerBotId: 'bot-1',
        chatId: 'sess-shared',
        source: { kind: 'home', title: null },
        title: 'Tab B item',
        status: 'working',
        links: [],
        initialBinding: { sessionId: 'sess-shared', tabId: 'tab-b', tabKind: 'chat' }
      },
      BOT,
      1000
    ).uid

    // Closing only tab-a must NOT detach tab-b; origin stays active on tab-a.
    detachSessionTabTargets(runtime, 'sess-shared', [{ tabId: 'tab-a' }])
    await drainContextBindingHooksForSession('sess-shared')
    const bindingsA1 = store.listContextBindings({ itemUid: uidA })
    expect(bindingsA1.find((b) => b.role === 'origin')?.state).toBe('active')
    expect(bindingsA1.find((b) => b.role === 'current')?.state).toBe('detached')
    expect(store.listContextBindings({ itemUid: uidB }).every((b) => b.state === 'active')).toBe(
      true
    )

    // Close tab-b too, then reopen only tab-a: tab-b's current must stay detached while origin stays active.
    detachSessionTabTargets(runtime, 'sess-shared', [{ tabId: 'tab-b' }])
    rebindSessionTabContextBindings(runtime, 'sess-shared', 'tab-a')
    await drainContextBindingHooksForSession('sess-shared')

    expect(store.listContextBindings({ itemUid: uidA }).every((b) => b.state === 'active')).toBe(
      true
    )
    const bindingsB2 = store.listContextBindings({ itemUid: uidB })
    expect(bindingsB2.find((b) => b.role === 'origin')?.state).toBe('active')
    expect(bindingsB2.find((b) => b.role === 'current')?.state).toBe('detached')
    store.dispose()
  })

  it('serializes detach, rebind, and switch operations per sessionId in FIFO order', async () => {
    const order: string[] = []
    let releaseFirst!: () => void
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve
    })

    const runtime = {
      botItems: {
        store: () => ({
          detachContextBindings: vi.fn(async () => {
            order.push('detach:start')
            await firstGate
            order.push('detach:end')
            return 1
          }),
          rebindContextBindings: vi.fn(async () => {
            order.push('rebind')
            return 1
          }),
          listContextBindings: vi.fn(async () => {
            order.push('switch:list')
            return [
              {
                id: 1,
                itemUid: 'item-1',
                role: 'current' as const,
                groupId: null,
                botId: 'bot-1',
                sessionId: 'sess-serial',
                tabId: 'tab-1',
                tabKind: 'chat' as const,
                state: 'active' as const,
                createdAt: 1,
                updatedAt: 1,
                detachedAt: null,
                closedAt: null
              }
            ]
          }),
          switchCurrentContextBinding: vi.fn(async () => {
            order.push('switch:write')
            return {
              id: 2,
              itemUid: 'item-1',
              role: 'current' as const,
              groupId: null,
              botId: 'bot-1',
              sessionId: 'sess-serial',
              tabId: 'tab-2',
              tabKind: 'chat' as const,
              state: 'active' as const,
              createdAt: 2,
              updatedAt: 2,
              detachedAt: null,
              closedAt: null
            }
          })
        })
      }
    }

    detachSessionTabContextBindings(runtime, 'sess-serial', ['tab-1'])
    rebindSessionTabContextBindings(runtime, 'sess-serial', 'tab-1')
    switchSessionTabCurrentContextBindings(runtime, {
      sessionId: 'sess-serial',
      sourceTabId: 'tab-1',
      targetTabId: 'tab-2'
    })

    await Promise.resolve()
    expect(order).toEqual(['detach:start'])
    releaseFirst()
    await drainContextBindingHooksForSession('sess-serial')

    expect(order).toEqual(['detach:start', 'detach:end', 'rebind', 'switch:list', 'switch:write'])
  })
})
