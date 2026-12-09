import { describe, expect, it, vi } from 'vitest'
import { BotItemsStore } from '../../../bots/bot-items-store'
import { BOT_ITEMS_LIST_BY_CONTEXT } from './bots-items-context-methods'
import { BOT_ITEMS_METHODS } from './bots-items'

const BOT_A = { kind: 'bot' as const, botId: 'bot-a', chatId: 'sess-a' }
const BOT_B = { kind: 'bot' as const, botId: 'bot-b', chatId: 'sess-b' }

function makeContext(store: BotItemsStore) {
  const remote = {
    listItemsByContext: async (...args: Parameters<BotItemsStore['listItemsByContext']>) =>
      store.listItemsByContext(...args)
  }
  const runtime = {
    bots: { assertEnabled: vi.fn() },
    botItems: {
      store: () => remote,
      views: async (items: readonly { uid: string; status: string }[]) =>
        items.map((item) => ({ ...item }))
    }
  }
  return { runtime } as unknown as Parameters<typeof BOT_ITEMS_LIST_BY_CONTEXT.handler>[1]
}

describe('bots.items.listByContext RPC', () => {
  it('is registered in BOT_ITEMS_METHODS and rejects empty context filters', () => {
    expect(BOT_ITEMS_METHODS.some((m) => m.name === 'bots.items.listByContext')).toBe(true)
    expect(BOT_ITEMS_LIST_BY_CONTEXT.params.safeParse({}).success).toBe(false)
    expect(BOT_ITEMS_LIST_BY_CONTEXT.params.safeParse({ role: 'origin' }).success).toBe(false)
    expect(BOT_ITEMS_LIST_BY_CONTEXT.params.safeParse({ groupId: 'grp-1' }).success).toBe(true)
  })

  it('reverse-looks up bindings and items by groupId, botId, sessionId, tabId, role, and state', async () => {
    const store = BotItemsStore.open(':memory:')
    const uid1 = store.add(
      {
        ownerBotId: 'bot-a',
        chatId: 'sess-a',
        source: { kind: 'chat', title: 'Core' },
        title: 'Group task 1',
        status: 'working',
        links: [],
        initialBinding: {
          groupId: 'grp-1',
          sessionId: 'sess-a',
          tabId: 'tab-a1',
          tabKind: 'group_room'
        }
      },
      BOT_A,
      1000
    ).uid
    const uid2 = store.add(
      {
        ownerBotId: 'bot-b',
        chatId: 'sess-b',
        source: { kind: 'home', title: null },
        title: 'Direct task 2',
        status: 'planned',
        links: [],
        initialBinding: {
          sessionId: 'sess-b',
          tabId: 'tab-b1',
          tabKind: 'chat'
        }
      },
      BOT_B,
      1100
    ).uid
    store.upsertContextBinding(
      {
        itemUid: uid1,
        role: 'execution',
        groupId: 'grp-1',
        botId: 'bot-a',
        sessionId: 'worker-1',
        tabId: 'tab-w1',
        tabKind: 'worker'
      },
      1200
    )
    store.detachContextBindings({ tabId: 'tab-b1' }, 1300)

    const ctx = makeContext(store)

    const byGroup = await BOT_ITEMS_LIST_BY_CONTEXT.handler(
      BOT_ITEMS_LIST_BY_CONTEXT.params.parse({ groupId: 'grp-1' }),
      ctx
    )
    expect(byGroup.items.map((i) => i.uid)).toEqual([uid1])
    expect(byGroup.bindings).toHaveLength(3)

    const byBot = await BOT_ITEMS_LIST_BY_CONTEXT.handler(
      BOT_ITEMS_LIST_BY_CONTEXT.params.parse({ botId: 'bot-b' }),
      ctx
    )
    expect(byBot.items.map((i) => i.uid)).toEqual([uid2])
    expect(byBot.bindings.every((b) => b.botId === 'bot-b')).toBe(true)

    const bySession = await BOT_ITEMS_LIST_BY_CONTEXT.handler(
      BOT_ITEMS_LIST_BY_CONTEXT.params.parse({ sessionId: 'worker-1', role: 'execution' }),
      ctx
    )
    expect(bySession.items.map((i) => i.uid)).toEqual([uid1])
    expect(bySession.bindings).toHaveLength(1)
    expect(bySession.bindings[0]?.role).toBe('execution')

    const byTab = await BOT_ITEMS_LIST_BY_CONTEXT.handler(
      BOT_ITEMS_LIST_BY_CONTEXT.params.parse({ tabId: 'tab-a1', role: 'current', state: 'active' }),
      ctx
    )
    expect(byTab.items.map((i) => i.uid)).toEqual([uid1])
    expect(byTab.bindings).toHaveLength(1)
    expect(byTab.bindings[0]?.tabId).toBe('tab-a1')

    const byStateDetached = await BOT_ITEMS_LIST_BY_CONTEXT.handler(
      BOT_ITEMS_LIST_BY_CONTEXT.params.parse({ botId: 'bot-b', state: 'detached' }),
      ctx
    )
    expect(byStateDetached.items.map((i) => i.uid)).toEqual([uid2])
    expect(byStateDetached.bindings).toHaveLength(1)
    expect(byStateDetached.bindings[0]).toMatchObject({ role: 'current', state: 'detached' })

    const byStateActiveOriginOnly = await BOT_ITEMS_LIST_BY_CONTEXT.handler(
      BOT_ITEMS_LIST_BY_CONTEXT.params.parse({ botId: 'bot-b', state: 'active' }),
      ctx
    )
    expect(byStateActiveOriginOnly.items.map((i) => i.uid)).toEqual([uid2])
    expect(byStateActiveOriginOnly.bindings).toHaveLength(1)
    expect(byStateActiveOriginOnly.bindings[0]).toMatchObject({ role: 'origin', state: 'active' })

    const byStateActiveCurrentMiss = await BOT_ITEMS_LIST_BY_CONTEXT.handler(
      BOT_ITEMS_LIST_BY_CONTEXT.params.parse({ botId: 'bot-b', role: 'current', state: 'active' }),
      ctx
    )
    expect(byStateActiveCurrentMiss).toEqual({ bindings: [], items: [] })

    store.dispose()
  })
})
